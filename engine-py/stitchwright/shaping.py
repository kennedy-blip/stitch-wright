from .mathx import EngineError, ceilDiv, clamp, floorDiv

PER_ROW_LIMIT = 4


def runsOf(values, key):
    runs = []
    for value in values:
        if runs and runs[-1][key] == value:
            runs[-1]["count"] += 1
        else:
            runs.append({key: value, "count": 1})
    return runs


def scheduleShaping(spec):
    delta = spec["delta"]
    rows = spec["rows"]
    perRowMax = spec["perRowMax"]
    if delta <= 0:
        raise EngineError("SHAPING_DELTA_ZERO", "Enter at least 1 stitch to add or remove.")
    if perRowMax < 1 or perRowMax > PER_ROW_LIMIT:
        raise EngineError("SHAPING_PER_ROW_MAX", "The per-row cap must be between 1 and 4.")
    if rows < 1:
        raise EngineError("SHAPING_ROWS_INVALID", "Shaping needs at least 1 row.")
    shapingRows = ceilDiv(delta, perRowMax)
    if shapingRows > rows:
        raise EngineError(
            "SHAPING_ROWS_INSUFFICIENT",
            "This change needs " + str(shapingRows) + " shaping rows but only " + str(rows) + " are available.",
        )
    edge = clamp(spec["edgeRows"], 0, floorDiv(rows - shapingRows, 2))
    extra = rows - 2 * edge - shapingRows
    gaps = [
        floorDiv((j + 1) * extra, shapingRows + 1) - floorDiv(j * extra, shapingRows + 1)
        for j in range(shapingRows + 1)
    ]
    base = floorDiv(delta, shapingRows)
    remainder = delta % shapingRows
    events = []
    row = edge
    for i in range(shapingRows):
        row += 1 + gaps[i]
        bump = floorDiv((i + 1) * remainder, shapingRows) > floorDiv(i * remainder, shapingRows)
        events.append([row, base + 1 if bump else base])
    spacings = [events[i][0] - events[i - 1][0] for i in range(1, shapingRows)]
    return {
        "totalDelta": delta,
        "shapingRows": shapingRows,
        "edgeUsed": edge,
        "events": events,
        "deltaRuns": runsOf([amount for _, amount in events], "delta"),
        "gapRuns": runsOf(spacings, "gap"),
    }
