from .symbols import TABLE, symbolFor

MAX_ROWS = 500
MAX_COLS = 300
MAX_CELLS = 100000


def issue(code, row, col, message):
    return {"code": code, "row": row, "col": col, "message": message}


def place(row, col):
    return "Row " + str(row) + ", column " + str(col + 1) + ": "


def sizeErrors(rows):
    if not any(len(cells) for cells in rows):
        return [issue("CHART_EMPTY", 0, 0, "The chart has no cells.")]
    errors = []
    if len(rows) > MAX_ROWS:
        errors.append(issue("CHART_TOO_MANY_ROWS", 0, 0, "The chart has " + str(len(rows)) + " rows; the limit is 500."))
    for index, cells in enumerate(rows):
        if len(cells) > MAX_COLS:
            text = "Row " + str(index + 1) + " has " + str(len(cells)) + " columns; the limit is 300."
            errors.append(issue("CHART_TOO_MANY_COLS", index + 1, 0, text))
            break
    total = sum(len(cells) for cells in rows)
    if total > MAX_CELLS:
        errors.append(issue("CHART_TOO_LARGE", 0, 0, "The chart has " + str(total) + " cells; the limit is 100000."))
    return errors


def validateChart(rows):
    tooBig = sizeErrors(rows)
    if tooBig:
        return tooBig
    widths, unknown, bounds, mismatch, orphans = [], [], [], [], []
    first = len(rows[0])
    for index, cells in enumerate(rows):
        row = index + 1
        width = len(cells)
        if width != first:
            text = "Row " + str(row) + " has " + str(width) + " columns; row 1 has " + str(first) + "."
            widths.append(issue("CHART_ROW_WIDTH_MISMATCH", row, 0, text))
        col = 0
        while col < width:
            code = cells[col]
            symbol = TABLE.get(code)
            covered = 0
            if symbol is None:
                unknown.append(issue("CHART_UNKNOWN_SYMBOL", row, col, place(row, col) + "unknown symbol " + str(code) + "."))
            elif code == "OO":
                orphans.append(issue("CHART_ORPHAN_COVERED", row, col, place(row, col) + "covered cell without a cable."))
            elif symbol["span"] > 1:
                while col + 1 + covered < width and cells[col + 1 + covered] == "OO":
                    covered += 1
                need = symbol["span"] - 1
                if col + symbol["span"] > width:
                    text = place(row, col) + code + " needs " + str(symbol["span"]) + " cells and runs past the row."
                    bounds.append(issue("CHART_SPAN_OUT_OF_BOUNDS", row, col, text))
                elif covered != need:
                    text = place(row, col) + code + " needs " + str(need) + " covered cells and has " + str(covered) + "."
                    mismatch.append(issue("CHART_SPAN_MISMATCH", row, col, text))
            col += 1 + covered
    return widths + unknown + bounds + mismatch + orphans


def chartLedger(rows, startStitches):
    before = startStitches
    entries = []
    errors = []
    for index, cells in enumerate(rows):
        consumes = 0
        produces = 0
        for code in cells:
            symbol = symbolFor(code)
            consumes += symbol["consumes"]
            produces += symbol["produces"]
        if consumes != before:
            text = "Row " + str(index + 1) + " works " + str(consumes) + " stitches but " + str(before) + " are on the needle."
            entry = issue("CHART_CONSUMED_MISMATCH", index + 1, 0, text)
            entry.update({"expected": before, "found": consumes})
            errors.append(entry)
        after = before - consumes + produces
        entries.append({
            "index": index + 1,
            "before": before,
            "consumes": consumes,
            "produces": produces,
            "delta": produces - consumes,
            "after": after,
        })
        before = after
    return {"rows": entries, "errors": errors}


def chartVsShaping(ledger, schedule, startStitches, rowsBeforeChart):
    sign = -1 if schedule.get("kind") == "decrease" else 1
    events = schedule["events"]
    drift = []
    cursor = 0
    expected = startStitches
    for entry in ledger["rows"]:
        absolute = rowsBeforeChart + entry["index"]
        while cursor < len(events) and events[cursor][0] <= absolute:
            expected += sign * events[cursor][1]
            cursor += 1
        if entry["after"] != expected:
            drift.append({"code": "CHART_SHAPING_DRIFT", "row": entry["index"], "expected": expected, "found": entry["after"]})
    return drift
