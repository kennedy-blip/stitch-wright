import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from stitchwright.mathx import EngineError, ceilDiv, clamp, floorDiv, roundDiv


class MathxTest(unittest.TestCase):
    def test_spec_vectors(self):
        for a, b, expected in ((5, 2, 3), (3, 2, 2), (1, 3, 0), (240000, 101, 2376)):
            self.assertEqual(roundDiv(a, b), expected)
        self.assertEqual(ceilDiv(116, 6), 20)
        self.assertEqual(ceilDiv(120, 6), 20)

    def test_floor_and_ceil_bracket_the_quotient(self):
        for a in range(0, 200):
            for b in range(1, 25):
                low, high = floorDiv(a, b), ceilDiv(a, b)
                self.assertLessEqual(low * b, a)
                self.assertGreaterEqual(high * b, a)
                self.assertEqual(high - low, 0 if a % b == 0 else 1)

    def test_round_is_half_up(self):
        for a in range(0, 200):
            for b in range(1, 25):
                value = roundDiv(a, b)
                self.assertLessEqual(2 * value * b - b, 2 * a)
                self.assertGreater(2 * value * b + b, 2 * a)

    def test_domain_is_enforced(self):
        for function in (floorDiv, ceilDiv, roundDiv):
            for a, b in ((1, 0), (-1, 2), (4, -2), (1.5, 2), (True, 2), (2**60, 2)):
                with self.assertRaises(EngineError) as caught:
                    function(a, b)
                self.assertEqual(caught.exception.code, "MATH_DOMAIN")

    def test_clamp(self):
        self.assertEqual([clamp(v, 1, 4) for v in (-3, 1, 2, 4, 9)], [1, 1, 2, 4, 4])

    def test_engine_uses_no_rational_or_float_helpers(self):
        source = Path(__file__).resolve().parents[1] / "stitchwright"
        for path in source.glob("*.py"):
            text = path.read_text(encoding="ascii")
            self.assertNotIn("fractions", text)
            self.assertNotIn("import math", text)
            self.assertNotIn("float(", text)


if __name__ == "__main__":
    unittest.main()
