import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from stitchwright import (
    EngineError,
    countFromMeasure,
    finishedMm,
    finishedWidthMm,
    gaugeFromSwatch,
    gradeMeasurements,
    measurementResult,
    reconcileGauge,
    roundToRepeat,
)


class GaugeTest(unittest.TestCase):
    def fails(self, code, function, *args):
        with self.assertRaises(EngineError) as caught:
            function(*args)
        self.assertEqual(caught.exception.code, code)

    def test_swatch_vectors(self):
        self.assertEqual(gaugeFromSwatch(24, 101), 2376)
        self.assertEqual(gaugeFromSwatch(32, 100), 3200)
        self.assertEqual(gaugeFromSwatch(20, 97), 2062)

    def test_count_vectors(self):
        self.assertEqual(countFromMeasure(500, 2200), 110)
        self.assertEqual(countFromMeasure(520, 2376), 124)
        self.assertEqual(countFromMeasure(45, 2376), 11)

    def test_repeat_result_is_the_smallest_legal_count(self):
        for minimum in (0, 3, 8):
            for multiple in (2, 6, 11):
                for count in range(0, 90):
                    value = roundToRepeat(count, minimum, multiple)
                    self.assertGreaterEqual(value, max(count, minimum))
                    self.assertEqual((value - minimum) % multiple, 0)
                    self.assertLess(value - multiple, max(count, minimum))

    def test_repeat_rejects_a_multiple_below_two(self):
        self.fails("REPEAT_MULTIPLE_INVALID", roundToRepeat, 10, 0, 1)

    def test_finished_measurement_limits(self):
        self.assertEqual(finishedMm(900, -50), 850)
        self.fails("MEASURE_NON_POSITIVE", finishedMm, 100, -100)
        self.fails("MEASURE_NON_POSITIVE", finishedMm, 500, -1300)
        self.fails("MEASURE_EASE_RANGE", finishedMm, 500, 1201)

    def test_grading(self):
        self.assertEqual(gradeMeasurements(500, 50, 4), [500, 550, 600, 650])
        self.assertEqual(gradeMeasurements(500, 0, 2), [500, 500])
        self.fails("GRADE_SIZE_COUNT", gradeMeasurements, 500, 50, 0)
        self.fails("GRADE_STEP_NEGATIVE", gradeMeasurements, 500, -1, 3)

    def test_reconcile_and_width(self):
        self.assertEqual(reconcileGauge(110, 2200, 2300), 115)
        self.assertEqual(reconcileGauge(100, 2400, 2200), 92)
        self.assertEqual(finishedWidthMm(110, 2300), 478)

    def test_same_gauge_changes_nothing(self):
        for count in range(1, 400, 7):
            self.assertEqual(reconcileGauge(count, 2150, 2150), count)

    def test_measurement_result_rounds_only_stitch_axis(self):
        gauge = {"sts100": 2376, "rows100": 3200}
        repeat = {"min": 8, "multiple": 6}
        line = {"bodyMm": 500, "easeMm": 20, "axis": "stitch", "applyRepeat": True}
        self.assertEqual(measurementResult(line, gauge, repeat), {"finished": 520, "raw": 124, "final": 128})
        line["axis"] = "row"
        self.assertEqual(measurementResult(line, gauge, repeat), {"finished": 520, "raw": 166, "final": 166})
        line.update(axis="stitch", applyRepeat=False)
        self.assertEqual(measurementResult(line, gauge, repeat)["final"], 124)
        line["applyRepeat"] = True
        self.assertEqual(measurementResult(line, gauge, None)["final"], 124)


if __name__ == "__main__":
    unittest.main()
