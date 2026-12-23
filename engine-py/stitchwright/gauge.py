from .mathx import EngineError, ceilDiv, roundDiv

EASE_LIMIT_MM = 1200


def gaugeFromSwatch(count, spanMm):
    return roundDiv(count * 10000, spanMm)


def countFromMeasure(measureMm, per10cm100):
    return roundDiv(measureMm * per10cm100, 10000)


def roundToRepeat(n, minimum, multiple):
    if multiple < 2:
        raise EngineError("REPEAT_MULTIPLE_INVALID", "A repeat needs a multiple of at least 2 stitches.")
    if n <= minimum:
        return minimum
    return minimum + ceilDiv(n - minimum, multiple) * multiple


def finishedMm(bodyMm, easeMm):
    finished = bodyMm + easeMm
    if finished <= 0:
        raise EngineError("MEASURE_NON_POSITIVE", "Body plus ease must be more than 0 mm.")
    if abs(easeMm) > EASE_LIMIT_MM:
        raise EngineError("MEASURE_EASE_RANGE", "Ease must stay between -1200 and 1200 mm.")
    return finished


def gradeMeasurements(baseMm, stepMm, sizes):
    if sizes < 1:
        raise EngineError("GRADE_SIZE_COUNT", "Grading needs at least one size.")
    if stepMm < 0:
        raise EngineError("GRADE_STEP_NEGATIVE", "The step between sizes cannot be negative.")
    return [baseMm + stepMm * i for i in range(sizes)]


def reconcileGauge(targetStitches, patternGauge100, yourGauge100):
    return roundDiv(targetStitches * yourGauge100, patternGauge100)


def finishedWidthMm(stitches, gauge100):
    return roundDiv(stitches * 10000, gauge100)


def measurementResult(measurement, gauge, repeat):
    finished = finishedMm(measurement["bodyMm"], measurement["easeMm"])
    onStitches = measurement["axis"] == "stitch"
    raw = countFromMeasure(finished, gauge["sts100"] if onStitches else gauge["rows100"])
    final = raw
    if measurement["applyRepeat"] and onStitches and repeat:
        final = roundToRepeat(raw, repeat["min"], repeat["multiple"])
    return {"finished": finished, "raw": raw, "final": final}
