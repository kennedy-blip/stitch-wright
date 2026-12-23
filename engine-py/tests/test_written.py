import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from stitchwright import SYMBOLS, sideFor, writtenInstructions

W1 = ["K", "K", "P", "C4L", "OO", "OO", "OO", "MRK", "K"]
W2 = ["K", "P", "SLF", "SLF", "BO"]


class WrittenTest(unittest.TestCase):
    def test_w1_to_w4(self):
        self.assertEqual(
            writtenInstructions([W1, W1], "RS"),
            ["Row 1 (RS): k1, pm, c4l, p1, k2.", "Row 2 (WS): k2, p1, c4l, pm, k1."],
        )
        self.assertEqual(
            writtenInstructions([W2, W2], "RS"),
            ["Row 1 (RS): bo1, sl2 wyif, p1, k1.", "Row 2 (WS): k1, p1, sl2 wyif, bo1."],
        )
        self.assertEqual(writtenInstructions([["X", "K", "K", "X", "X", "X"]], "RS"), ["Row 1 (RS): k2."])
        self.assertEqual(writtenInstructions([["X", "X"]], "RS"), ["Row 1 (RS): no stitches worked."])

    def test_sides_alternate_from_the_first_row(self):
        self.assertEqual([sideFor(n, "RS") for n in (1, 2, 3)], ["RS", "WS", "RS"])
        self.assertEqual([sideFor(n, "WS") for n in (1, 2, 3)], ["WS", "RS", "WS"])

    def test_empty_cells_never_break_a_run(self):
        self.assertEqual(writtenInstructions([["K", "X", "K", "OO", "K"]], "WS"), ["Row 1 (WS): k3."])

    def test_unmergeable_codes_repeat(self):
        self.assertEqual(writtenInstructions([["YO", "YO", "K"]], "WS"), ["Row 1 (WS): yo, yo, k1."])

    def test_start_row_changes_the_label_only(self):
        self.assertEqual(writtenInstructions([["K"]], "RS", {"startRow": 42}), ["Row 42 (RS): k1."])

    def test_every_symbol_writes_plain_ascii(self):
        for symbol in SYMBOLS:
            line = writtenInstructions([[symbol["code"]]], "RS")[0]
            self.assertTrue(line.isascii())
            self.assertNotIn("{", line)


if __name__ == "__main__":
    unittest.main()
