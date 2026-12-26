"""Offline release checks. No request or vendor script execution."""
import runpy
import tempfile
from pathlib import Path
from unittest import TestCase, main

build = runpy.run_path(str(Path(__file__).resolve().parents[1] / 'tools' / 'build.py'))
assemble = build['assemble']


class PackageTests(TestCase):
    def test_repeatable(self):
        self.assertEqual(assemble(), assemble())

    def test_requires_matching_module_and_counter(self):
        with tempfile.TemporaryDirectory() as location:
            tag = Path(location) / 'tag.js'
            tag.write_bytes(b' ' * 285758)
            for args in [('10001', None), (None, tag), ('other', tag), ('10001', tag)]:
                with self.assertRaises(ValueError):
                    assemble(*args)


if __name__ == '__main__':
    main()
