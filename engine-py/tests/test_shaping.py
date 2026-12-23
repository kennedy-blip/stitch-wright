import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from stitchwright import EngineError, scheduleShaping


def spec(delta, rows, perRowMax, edgeRows):
    return {"delta": delta, "rows": rows, "perRowMax": perRowMax, "edgeRows": edgeRows}


class ShapingTest(unittest.TestCase):
    def fails(self, code, *args):
        with self.assertRaises(EngineError) as caught:
            scheduleShaping(spec(*args))
        self.assertEqual(caught.exception.code, code)

    def test_v1(self):
        result = scheduleShaping(spec(20, 60, 2, 4))
        self.assertEqual([row for row, _ in result["events"]], [8, 13, 18, 23, 28, 32, 37, 42, 47, 52])
        self.assertEqual(result["deltaRuns"], [{"delta": 2, "count": 10}])
        self.assertEqual(
            result["gapRuns"],
            [{"gap": 5, "count": 4}, {"gap": 4, "count": 1}, {"gap": 5, "count": 4}],
        )

    def test_v3_places_the_odd_stitch_first(self):
        result = scheduleShaping(spec(13, 40, 2, 4))
        self.assertEqual(result["events"][0], [8, 1])
        self.assertEqual(result["deltaRuns"], [{"delta": 1, "count": 1}, {"delta": 2, "count": 6}])

    def test_v4_packs_consecutive_rows(self):
        self.assertEqual(scheduleShaping(spec(8, 12, 2, 4))["events"], [[5, 2], [6, 2], [7, 2], [8, 2]])

    def test_single_event_has_no_gap_runs(self):
        self.assertEqual(scheduleShaping(spec(1, 9, 1, 0))["gapRuns"], [])

    def test_errors(self):
        self.fails("SHAPING_DELTA_ZERO", 0, 20, 2, 4)
        self.fails("SHAPING_ROWS_INSUFFICIENT", 30, 10, 2, 4)
        self.fails("SHAPING_PER_ROW_MAX", 5, 20, 0, 4)
        self.fails("SHAPING_PER_ROW_MAX", 5, 20, 5, 4)
        self.fails("SHAPING_ROWS_INVALID", 5, 0, 2, 4)

    def test_invariants_over_a_grid(self):
        for delta in range(1, 26, 3):
            for rows in range(1, 61, 7):
                for cap in range(1, 5):
                    for edge in (0, 3, 12):
                        if -(-delta // cap) > rows:
                            self.fails("SHAPING_ROWS_INSUFFICIENT", delta, rows, cap, edge)
                            continue
                        result = scheduleShaping(spec(delta, rows, cap, edge))
                        positions = [row for row, _ in result["events"]]
                        amounts = [amount for _, amount in result["events"]]
                        self.assertEqual(sum(amounts), delta)
                        self.assertLessEqual(max(amounts), cap)
                        self.assertLessEqual(max(amounts) - min(amounts), 1)
                        self.assertEqual(positions, sorted(set(positions)))
                        self.assertGreater(positions[0], result["edgeUsed"])
                        self.assertLessEqual(positions[-1], rows - result["edgeUsed"])
                        gaps = [b - a for a, b in zip(positions, positions[1:])]
                        self.assertLessEqual(max(gaps, default=0) - min(gaps, default=0), 1)
                        self.assertEqual(sum(run["count"] for run in result["gapRuns"]), len(gaps))


if __name__ == "__main__":
    unittest.main()
