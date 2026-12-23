import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from stitchwright import EngineError, chartLedger, mirrorChart, tileChart, tileChartVertical, validateChart


class TransformsTest(unittest.TestCase):
    def fails(self, code, function, *args):
        with self.assertRaises(EngineError) as caught:
            function(*args)
        self.assertEqual(caught.exception.code, code)

    def test_mirror_vectors(self):
        self.assertEqual(
            mirrorChart([["K", "P", "C4L", "OO", "OO", "OO", "K"]]),
            [["K", "C4R", "OO", "OO", "OO", "P", "K"]],
        )
        self.assertEqual(mirrorChart([["K", "C2L", "OO", "P"]]), [["P", "C2R", "OO", "K"]])
        self.fails("CHART_MIRROR_ORPHAN_COVERED", mirrorChart, [["K", "OO", "P"]])
        self.fails("CHART_MIRROR_ORPHAN_CABLE", mirrorChart, [["C2L", "K"]])

    def test_mirror_twice_is_identity_and_keeps_counts(self):
        rows = [
            ["C3R", "OO", "OO", "K", "YO", "K2T"],
            ["C2L", "OO", "C4R", "OO", "OO", "OO"],
        ]
        once = mirrorChart(rows)
        self.assertEqual(validateChart(once), [])
        self.assertEqual(mirrorChart(once), rows)
        self.assertEqual(chartLedger(once, 6)["rows"], chartLedger(rows, 6)["rows"])

    def test_error_reports_the_row(self):
        with self.assertRaises(EngineError) as caught:
            mirrorChart([["K"], ["OO"]])
        self.assertEqual(caught.exception.details, {"row": 2})

    def test_tiling(self):
        self.assertEqual(tileChart([["K", "P"]], 3), [["K", "P", "K", "P", "K", "P"]])
        self.assertEqual(tileChartVertical([["K"], ["P"]], 2), [["K"], ["P"], ["K"], ["P"]])

    def test_tiled_rows_do_not_share_storage(self):
        tiled = tileChartVertical([["K"]], 2)
        tiled[0][0] = "P"
        self.assertEqual(tiled[1], ["K"])

    def test_tiling_limits(self):
        for factor in (0, 13):
            self.fails("TILE_FACTOR_RANGE", tileChart, [["K"]], factor)
            self.fails("TILE_FACTOR_RANGE", tileChartVertical, [["K"]], factor)
        self.fails("CHART_TOO_MANY_COLS", tileChart, [["K"] * 101], 3)
        self.fails("CHART_TOO_MANY_ROWS", tileChartVertical, [["K"]] * 251, 2)
        self.fails("CHART_TOO_LARGE", tileChartVertical, [["K"] * 300] * 200, 2)


if __name__ == "__main__":
    unittest.main()
