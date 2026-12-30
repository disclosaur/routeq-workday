"""Test the single-package workflow locally without executing a vendor script."""
from contextlib import redirect_stdout
import hashlib
import importlib.util
import io
import json
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
from unittest import TestCase, main
from unittest.mock import patch
from zipfile import ZipFile

ROOT = Path(__file__).resolve().parents[1]
SCRIPT = ROOT / 'tools' / 'build.py'
spec = importlib.util.spec_from_file_location('workday_build', SCRIPT)
build = importlib.util.module_from_spec(spec)
spec.loader.exec_module(build)


class PackageTests(TestCase):
    def test_requires_matching_module_and_counter(self):
        with tempfile.TemporaryDirectory() as location:
            tag = Path(location) / 'tag.js'
            tag.write_bytes(b' ' * 285758)
            for args in [(None, None), ('10001', None), (None, tag), ('other', tag), ('0', tag), ('10001', tag)]:
                with self.subTest(counter=args[0], has_tag=args[1] is not None), self.assertRaises(ValueError):
                    build.assemble(*args)

    def test_no_default_or_partial_build(self):
        with tempfile.TemporaryDirectory() as location:
            root = Path(location)
            script = root / 'build.py'
            shutil.copyfile(SCRIPT, script)
            for args in [[], ['--counter', '10001'], ['--tag', 'tag.js']]:
                result = subprocess.run([sys.executable, str(script), *args], capture_output=True)
                self.assertEqual(result.returncode, 2)
                self.assertFalse((root / 'dist').exists())

    def test_rejects_missing_or_replaced_extension_key(self):
        with tempfile.TemporaryDirectory() as location:
            root = Path(location)
            tag = root / 'tag.js'
            tag.write_bytes(b' ' * 285758)
            for name in build.FILES:
                shutil.copyfile(build.SRC / name, root / name)
            template = 'manifest.template.json'
            original = json.loads((build.SRC / template).read_bytes())
            with patch.multiple(build, SRC=root, TAG_SHA=hashlib.sha256(tag.read_bytes()).hexdigest()):
                for change in [{}, {'key': None}, {'key': 'AAAA'}, {'key': '!'}]:
                    modified = original.copy()
                    del modified['key']
                    modified.update(change)
                    (root / template).write_text(json.dumps(modified))
                    with self.subTest(change=change), self.assertRaises(ValueError):
                        build.assemble('10001', tag)

    def test_one_reproducible_zip_with_counter_and_checksum(self):
        # The in-memory test module alone accepts this inert fixture. No network or real counter.
        with tempfile.TemporaryDirectory() as location:
            root = Path(location)
            tag = root / 'tag.js'
            tag.write_bytes(b' ' * 285758)
            for name in build.NOTICES:
                shutil.copyfile(ROOT / name, root / name)
            fixture_sha = hashlib.sha256(tag.read_bytes()).hexdigest()
            with patch.multiple(build, ROOT=root, TAG_SHA=fixture_sha), \
                    patch.object(sys, 'argv', [str(SCRIPT), '--counter', '10001', '--tag', str(tag)]):
                version, expected = build.assemble('10001', tag)
                with redirect_stdout(io.StringIO()):
                    build.main()
            dest = root / 'dist' / f'RouteQ-Workday-{version}.zip'
            checksum = dest.with_suffix('.zip.sha256')
            self.assertEqual(set(dest.parent.iterdir()), {dest, checksum})
            self.assertEqual(dest.read_bytes(), expected)
            self.assertEqual(checksum.read_text(), f'{hashlib.sha256(expected).hexdigest()}  {dest.name}\n')
            with ZipFile(dest) as z:
                self.assertIsNone(z.testzip())
                self.assertNotIn('manifest.template.json', z.namelist())
                self.assertEqual(z.read('tag.js'), tag.read_bytes())
                self.assertIn(b'tag:10001', z.read('pilot.js'))
                self.assertIn(b'const id=10001;', z.read('frame.js'))
                self.assertIn('счётчик 10001', z.read('popup.js').decode())
                manifest = json.loads(z.read('manifest.json'))
                template = json.loads((build.SRC / 'manifest.template.json').read_bytes())
                self.assertEqual(manifest['key'], template['key'])
                self.assertNotIn('update_url', manifest)
                self.assertEqual(manifest['permissions'], ['storage', 'offscreen'])
                modules = [f'plan-fact-{part}.js' for part in ('core', 'file', 'api', 'view')]
                owners = [s for s in manifest['content_scripts'] if 'workspace.js' in s.get('js', [])]
                self.assertEqual(len(owners), 1)
                self.assertEqual(owners[0].get('world', 'ISOLATED'), 'ISOLATED')
                self.assertFalse(owners[0].get('all_frames'))
                self.assertEqual(owners[0]['js'][-5:], modules + ['workspace.js'])
                for module in modules:
                    self.assertEqual(z.read(module), (build.SRC / module).read_bytes())
                policy = manifest['content_security_policy']['sandbox']
                url = 'https://mc.yandex.ru/watch/10001'
                self.assertIn(f'connect-src {url} {url}/1;', policy)


if __name__ == '__main__':
    main()
