import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from stitchwright import YARN_FACTORS, EngineError, allocateYarn, chartLedger, estimateMetres, totalStitchesForChart


def lot(ident, colourway, dye, metres):
    return {"id": ident, "colourwayLower": colourway, "dyeLot": dye, "metresRemaining": metres}


A = lot("A", "oat", "L1", 400)
B = lot("B", "oat", "L1", 600)
C = lot("C", "oat", "L2", 300)
D = lot("D", "ash", "L9", 5000)


class YarnTest(unittest.TestCase):
    def fails(self, code, function, *args):
        with self.assertRaises(EngineError) as caught:
            function(*args)
        self.assertEqual(caught.exception.code, code)

    def summary(self, result):
        return result["code"], [(entry["id"], entry["metres"]) for entry in result["allocations"]], result["shortage"]

    def test_factors_and_estimates(self):
        self.assertEqual(
            YARN_FACTORS,
            {"stockinette": 26, "garter": 30, "rib": 34, "cable": 40, "lace": 18, "colourwork": 34},
        )
        self.assertEqual(estimateMetres(18000, "stockinette", 1000), {"base": 468, "withSafety": 515})
        self.assertEqual(estimateMetres(9000, "cable", 0), {"base": 360, "withSafety": 360})
        self.fails("YARN_FAMILY_UNKNOWN", estimateMetres, 10, "felt", 0)
        self.fails("YARN_SAFETY_RANGE", estimateMetres, 10, "lace", 5001)

    def test_total_counts_worked_stitches(self):
        self.assertEqual(totalStitchesForChart(chartLedger([["K2T", "K"], ["K", "K"]], 3)), 5)

    def test_a1_same_dye_lot(self):
        result = allocateYarn(900, [A, B], "oat")
        self.assertEqual(self.summary(result), ("OK_SAME_DYE_LOT", [("B", 600), ("A", 300)], 0))
        self.assertFalse(result["dyeLotMixed"])

    def test_a2_mixed(self):
        result = allocateYarn(1200, [A, B, C, D], "oat")
        self.assertEqual(self.summary(result), ("OK_MIXED_DYE_LOTS", [("B", 600), ("A", 400), ("C", 200)], 0))
        self.assertTrue(result["colourwayMatched"] and result["dyeLotMixed"])

    def test_a3_short(self):
        self.assertEqual(self.summary(allocateYarn(2000, [A, B, C, D], "oat")), ("SHORT", [("B", 600), ("A", 400), ("C", 300)], 700))

    def test_a4_single(self):
        self.assertEqual(self.summary(allocateYarn(900, [D], "ash")), ("OK_SINGLE_LOT", [("D", 900)], 0))

    def test_unmatched_colourway_falls_back_to_all_lots(self):
        result = allocateYarn(100, [A, D], "teal")
        self.assertEqual(self.summary(result), ("OK_SINGLE_LOT", [("D", 100)], 0))
        self.assertFalse(result["colourwayMatched"])

    def test_draws_never_exceed_a_lot(self):
        lots = [A, B, C, D]
        for need in range(1, 7000, 173):
            result = allocateYarn(need, lots)
            remaining = {entry["id"]: entry["metresRemaining"] for entry in lots}
            self.assertTrue(all(0 < entry["metres"] <= remaining[entry["id"]] for entry in result["allocations"]))
            self.assertEqual(sum(entry["metres"] for entry in result["allocations"]) + result["shortage"], need)

    def test_input_order_does_not_matter(self):
        self.assertEqual(allocateYarn(1200, [A, B, C, D], "oat"), allocateYarn(1200, [D, C, B, A], "oat"))

    def test_errors(self):
        self.fails("YARN_NEED_RANGE", allocateYarn, 0, [A], None)
        self.fails("YARN_NO_STOCK", allocateYarn, 5, [lot("Z", "oat", "L1", 0)], None)


if __name__ == "__main__":
    unittest.main()
