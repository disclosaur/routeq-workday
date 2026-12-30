"""Build the extension with a verified local copy of Yandex Metrica. Requires Python 3.10+ and no dependencies."""
import argparse
import base64
import hashlib
import io
import json
from pathlib import Path
import re
from zipfile import ZipFile, ZipInfo

ROOT = Path(__file__).resolve().parents[1]
SRC = ROOT / 'extension'
FILES = """analytics.js cabinet.css frame.html frame.js history.js
offscreen.html offscreen.js popup.css popup.html popup.js settings.js
theme.css theme.js transport.js trips-gps.js trips-map.js trips.js worker.js
workspace.css workspace.js plan-fact-core.js plan-fact-file.js plan-fact-api.js plan-fact-view.js""".split()
NOTICES = ['LICENSE', 'THIRD_PARTY_NOTICES.md', 'PRIVACY.md']
TAG_SHA = 'a0f6656adf44633b8cfe53b5f6f859224fa2e5f0f4d91182d26d3e042e8016d7'
# Pin the complete SHA-256 of the public SubjectPublicKeyInfo, not just the Chromium ID.
PUBLIC_KEY_SHA = 'e8d43a6351337b398ead73c50341c308565fae7a487c827102d068d8d28797e5'


def require(value, message):
    if not value:
        raise ValueError(message)


def read(path):
    require(path.is_file() and not path.is_symlink(), f'Unexpected file {path.name}')
    return path.read_bytes()


def assemble(counter, tag):
    require(isinstance(counter, str) and re.fullmatch(r'[1-9][0-9]{0,11}', counter), 'Invalid counter ID')
    require(isinstance(tag, Path) and tag.is_file() and tag.stat().st_size == 285758, 'Unexpected tag size')
    data = read(tag)
    require(hashlib.sha256(data).hexdigest() == TAG_SHA, 'Unexpected tag content')
    require(not SRC.is_symlink(), 'Unexpected extension directory')
    files = {name: read(SRC / name) for name in FILES}
    files.update({name: read(ROOT / name) for name in NOTICES})
    manifest = json.loads(read(SRC / 'manifest.template.json'))
    version = manifest['version']
    require(re.fullmatch(r'[0-9]{1,3}\.[0-9]{1,3}\.[0-9]{1,3}', version), 'Version')
    require(f"const VERSION='{version}';" in files['workspace.js'].decode(), 'Version mismatch')
    require(manifest['permissions'] == ['storage'] and manifest['manifest_version'] == 3, 'Unexpected permissions')
    require(not set(manifest).intersection({'host_permissions', 'externally_connectable', 'web_accessible_resources',
        'optional_permissions', 'optional_host_permissions', 'update_url'}), 'Unexpected access')
    key = manifest.get('key')
    require(isinstance(key, str) and hashlib.sha256(base64.b64decode(key, validate=True)).hexdigest() == PUBLIC_KEY_SHA,
            'Missing or unexpected extension public key')
    csp = manifest['content_security_policy']
    require(all("connect-src 'none'" in policy for policy in csp.values()), 'Unexpected network policy')

    def replace(name, before, after):
        body = files[name].decode()
        require(body.count(before) == 1, f'Check integration in {name}')
        files[name] = body.replace(before, after).encode()

    files['tag.js'] = data
    replace('frame.js', 'const id=0;', f'const id={counter};')
    replace('popup.js', 'счётчик отключён', f'счётчик {counter}')
    files['pilot.js'] = ('globalThis.RQPilot=Object.freeze(' +
                         json.dumps({'endpoint': 'tag:' + counter}) + ');\n').encode()
    manifest['permissions'].append('offscreen')
    manifest['description'] = ('Неофициальное расширение для Яндекс Маршрутизации. '
                               'При новой установке статистика Метрики включена. Отключается в меню.')
    target = 'https://mc.yandex.ru/watch/' + counter
    csp['sandbox'] = csp['sandbox'].replace("connect-src 'none'", f'connect-src {target} {target}/1')
    files['manifest.json'] = (json.dumps(manifest, indent=2, ensure_ascii=False) + '\n').encode()
    buf = io.BytesIO()
    with ZipFile(buf, 'w') as archive:
        for name, body in sorted(files.items()):
            # Stored, fixed timestamps and modes for a reproducible ZIP across systems.
            record = ZipInfo(name, (2026, 1, 1, 0, 0, 0))
            record.create_system = 3
            record.external_attr = 0o100644 << 16
            archive.writestr(record, body)
    with ZipFile(buf) as archive:
        require(archive.testzip() is None and archive.namelist() == sorted(files), 'Invalid ZIP')
        for name, body in files.items():
            require(archive.read(name) == body, 'Failed byte check')
    return version, buf.getvalue()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--counter', required=True)
    parser.add_argument('--tag', type=Path, required=True)
    args = parser.parse_args()
    version, data = assemble(args.counter, args.tag)
    dist = ROOT / 'dist'
    require(not dist.is_symlink(), 'Unexpected output directory')
    dist.mkdir(exist_ok=True)
    dest = dist / f'RouteQ-Workday-{version}.zip'
    check = dest.with_suffix('.zip.sha256')
    digest = f'{hashlib.sha256(data).hexdigest()}  {dest.name}\n'
    for path, body in [(dest, data), (check, digest.encode())]:
        if path.exists():
            require(read(path) == body, f'{path.name} differs. Move the previous build before replacing it.')
        else:
            with path.open('xb') as f:
                f.write(body)
    print(digest, end='')


if __name__ == '__main__':
    main()
