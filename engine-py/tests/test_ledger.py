import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from stitchwright import SYMBOLS, chartLedger, chartVsShaping, scheduleShaping, validateChart


def codes(rows):
    return [(error["code"], error["row"], error["col"]) for error in validateChart(rows)]


class LedgerTest(unittest.TestCase):
    def test_symbol_table_has_25_unique_codes(self):
        self.assertEqual(len(SYMBOLS), 25)
        self.assertEqual(len({symbol["code"] for symbol in SYMBOLS}), 25)
        for symbol in SYMBOLS:
            if symbol["span"] > 1:
                self.assertEqual((symbol["consumes"], symbol["produces"]), (symbol["span"], symbol["span"]))

    def test_l1_to_l4(self):
        self.assertEqual(chartLedger([["K", "K", "P", "P"]], 4)["errors"], [])
        two = chartLedger([["K", "K", "YO", "K2T", "K"], ["K"] * 5], 5)
        self.assertEqual([row["after"] for row in two["rows"]], [5, 5])
        bad = chartLedger([["K", "K", "K"]], 4)["errors"][0]
        self.assertEqual((bad["code"], bad["row"], bad["expected"], bad["found"]), ("CHART_CONSUMED_MISMATCH", 1, 4, 3))
        cable = chartLedger([["K", "K", "C4L", "OO", "OO", "OO", "K", "P"]], 8)["rows"][0]
        self.assertEqual((cable["consumes"], cable["produces"], cable["after"]), (8, 8, 8))

    def test_l5_reports_the_cable_once(self):
        self.assertEqual(codes([["C4L", "OO", "OO", "K"]]), [("CHART_SPAN_MISMATCH", 1, 0)])

    def test_size_limits(self):
        self.assertEqual(codes([]), [("CHART_EMPTY", 0, 0)])
        self.assertEqual(codes([["K"]] * 500), [])
        self.assertEqual(codes([["K"]] * 501), [("CHART_TOO_MANY_ROWS", 0, 0)])
        self.assertEqual(codes([["K"] * 301]), [("CHART_TOO_MANY_COLS", 1, 0)])
        self.assertEqual(codes([["K"] * 250] * 400), [])
        self.assertEqual(codes([["K"] * 250] * 401), [("CHART_TOO_LARGE", 0, 0)])

    def test_cell_errors(self):
        self.assertEqual(codes([["K", "K"], ["K"]]), [("CHART_ROW_WIDTH_MISMATCH", 2, 0)])
        self.assertEqual(codes([["K", "Q"]]), [("CHART_UNKNOWN_SYMBOL", 1, 1)])
        self.assertEqual(codes([["K", "C2L"]]), [("CHART_SPAN_OUT_OF_BOUNDS", 1, 1)])
        self.assertEqual(codes([["OO", "K"]]), [("CHART_ORPHAN_COVERED", 1, 0)])

    def test_schedule_reconciles_until_a_row_drifts(self):
        schedule = {**scheduleShaping({"delta": 2, "rows": 5, "perRowMax": 1, "edgeRows": 0}), "kind": "decrease"}
        self.assertEqual(schedule["events"], [[2, 1], [4, 1]])
        rows = [
            ["K"] * 6,
            ["K2T"] + ["K"] * 4 + ["X"],
            ["K"] * 5 + ["X"],
            ["K2T"] + ["K"] * 3 + ["X"] * 2,
            ["K"] * 4 + ["X"] * 2,
        ]
        self.assertEqual(chartVsShaping(chartLedger(rows, 6), schedule, 6, 0), [])
        rows[3] = ["K"] * 5 + ["X"]
        drift = chartVsShaping(chartLedger(rows, 6), schedule, 6, 0)
        self.assertEqual(drift[0], {"code": "CHART_SHAPING_DRIFT", "row": 4, "expected": 4, "found": 5})

    def test_rows_before_chart_shift_the_schedule(self):
        schedule = {**scheduleShaping({"delta": 2, "rows": 5, "perRowMax": 1, "edgeRows": 0}), "kind": "increase"}
        rows = [["K"] * 7, ["K"] * 7]
        self.assertEqual(chartVsShaping(chartLedger(rows, 7), schedule, 6, 1), [])


if __name__ == "__main__":
    unittest.main()
