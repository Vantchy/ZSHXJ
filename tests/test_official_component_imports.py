"""Official component policy must not depend on the application's import order."""
import subprocess
import sys
import unittest
from pathlib import Path


class OfficialComponentImports(unittest.TestCase):
    def test_entry_points_activate_the_same_policy(self):
        root = Path(__file__).resolve().parents[1]
        for entry in ('chapters', 'database', 'level_content', 'circuit_service'):
            with self.subTest(entry=entry):
                result = subprocess.run([
                    sys.executable, '-c',
                    f'import backend.{entry}; from backend import level_content, circuit_service; '
                    'assert level_content._official_components_active; '
                    'assert circuit_service._official_components_active'
                ], cwd=root, capture_output=True, text=True)
                self.assertEqual(result.returncode, 0, result.stderr)
