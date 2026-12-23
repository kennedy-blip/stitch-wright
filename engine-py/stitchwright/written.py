from .symbols import symbolFor


def sideFor(rowNumber, firstRowSide):
    odd = rowNumber % 2 == 1
    return "RS" if odd == (firstRowSide == "RS") else "WS"


def emitRow(cells, side):
    ordered = cells[::-1] if side == "RS" else cells
    worked = [symbol for symbol in map(symbolFor, ordered) if symbol["written"]]
    groups = []
    for symbol in worked:
        if groups and symbol["mergeable"] and groups[-1][0] is symbol:
            groups[-1][1] += 1
        else:
            groups.append([symbol, 1])
    return ", ".join(symbol["written"].replace("{n}", str(count)) for symbol, count in groups)


def writtenInstructions(rows, firstRowSide, options=None):
    startRow = (options or {}).get("startRow", 1)
    lines = []
    for index, cells in enumerate(rows):
        side = sideFor(index + 1, firstRowSide)
        joined = emitRow(cells, side) or "no stitches worked"
        lines.append("Row " + str(startRow + index) + " (" + side + "): " + joined + ".")
    return lines
