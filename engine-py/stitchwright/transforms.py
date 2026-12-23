from .ledger import sizeErrors
from .mathx import EngineError, isInt
from .symbols import TABLE, flip


def mirrorRow(cells, row):
    r = cells[::-1]
    out = []
    i = 0
    while i < len(r):
        if r[i] == "OO":
            j = i + 1
            while j < len(r) and r[j] == "OO":
                j += 1
            symbol = TABLE.get(r[j]) if j < len(r) else None
            if symbol is None or symbol["span"] != j - i + 1:
                raise EngineError(
                    "CHART_MIRROR_ORPHAN_COVERED",
                    "Row " + str(row) + " has a covered cell that belongs to no cable.",
                    {"row": row},
                )
            out.append(flip(r[j]))
            out.extend(["OO"] * (j - i))
            i = j + 1
            continue
        symbol = TABLE.get(r[i])
        if symbol is not None and symbol["span"] > 1:
            raise EngineError(
                "CHART_MIRROR_ORPHAN_CABLE",
                "Row " + str(row) + " has a cable without its covered cells.",
                {"row": row},
            )
        out.append(r[i])
        i += 1
    return out


def mirrorChart(rows):
    return [mirrorRow(cells, index + 1) for index, cells in enumerate(rows)]


def requireTiles(times):
    if not isInt(times) or times < 1 or times > 12:
        raise EngineError("TILE_FACTOR_RANGE", "Tile between 1 and 12 times.")


def guardSize(rows):
    for error in sizeErrors(rows):
        if error["code"] != "CHART_EMPTY":
            raise EngineError(error["code"], error["message"])
    return rows


def tileChart(rows, timesX):
    requireTiles(timesX)
    return guardSize([cells * timesX for cells in rows])


def tileChartVertical(rows, timesY):
    requireTiles(timesY)
    return guardSize([list(cells) for _ in range(timesY) for cells in rows])
