import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import run_fixtures


class VectorsTest(unittest.TestCase):
    def test_every_fixture_case(self):
        total = 0
        for name in run_fixtures.FILES:
            for case in run_fixtures.loadCases(name):
                total += 1
                with self.subTest(file=name, case=case["id"]):
                    self.assertEqual(
                        run_fixtures.canonical(run_fixtures.runCase(case)),
                        run_fixtures.canonical(case["expected"]),
                    )
        self.assertGreaterEqual(total, 420)

    def test_ids_are_unique(self):
        for name in run_fixtures.FILES:
            ids = [case["id"] for case in run_fixtures.loadCases(name)]
            self.assertEqual(len(ids), len(set(ids)))

    def test_spec_vectors_are_present(self):
        wanted = {
            "gauge": ["spec-roundDiv-4", "spec-roundToRepeat-5", "acceptance-9"],
            "shaping": ["spec-V1", "spec-V2", "spec-V3", "spec-V4"],
            "chart": ["spec-L1", "spec-L2", "spec-L3", "spec-L4", "spec-L5", "spec-mirror-1", "spec-tile-2"],
            "written": ["spec-W1", "spec-W2", "spec-W3", "spec-W4"],
            "yarn": ["spec-est-1", "spec-A1", "spec-A2", "spec-A3", "spec-A4"],
        }
        for name, ids in wanted.items():
            present = {case["id"] for case in run_fixtures.loadCases(name)}
            self.assertLessEqual(set(ids), present)


if __name__ == "__main__":
    unittest.main()
