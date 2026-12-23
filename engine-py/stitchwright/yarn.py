from .mathx import EngineError, roundDiv

YARN_FACTORS = {"stockinette": 26, "garter": 30, "rib": 34, "cable": 40, "lace": 18, "colourwork": 34}
SAFETY_LIMIT_BPS = 5000


def estimateMetres(totalStitches, family, safetyBps):
    if family not in YARN_FACTORS:
        raise EngineError("YARN_FAMILY_UNKNOWN", "Choose a stitch family from the factors table.")
    if safetyBps < 0 or safetyBps > SAFETY_LIMIT_BPS:
        raise EngineError("YARN_SAFETY_RANGE", "The safety margin must be between 0 and 50 percent.")
    base = roundDiv(totalStitches * YARN_FACTORS[family], 1000)
    return {"base": base, "withSafety": base + roundDiv(base * safetyBps, 10000)}


def totalStitchesForChart(ledger):
    return sum(entry["consumes"] for entry in ledger["rows"])


def drawFrom(lots, needMetres):
    allocations = []
    left = needMetres
    for lot in lots:
        if left <= 0:
            break
        metres = min(left, lot["metresRemaining"])
        allocations.append({"id": lot["id"], "metres": metres})
        left -= metres
    return allocations, left


def allocateYarn(needMetres, lots, targetColourwayLower=None):
    if needMetres <= 0:
        raise EngineError("YARN_NEED_RANGE", "Enter the metres the project needs.")
    stocked = [lot for lot in lots if lot["metresRemaining"] > 0]
    if not stocked:
        raise EngineError("YARN_NO_STOCK", "No lot has metres remaining.")
    matching = [lot for lot in stocked if targetColourwayLower and lot["colourwayLower"] == targetColourwayLower]
    candidates = matching or stocked

    def result(code, allocations, shortage, mixed):
        return {
            "code": code,
            "allocations": allocations,
            "shortage": shortage,
            "colourwayMatched": bool(matching),
            "dyeLotMixed": mixed,
        }

    ranked = sorted(candidates, key=lambda lot: (-lot["metresRemaining"], lot["colourwayLower"], lot["dyeLot"], lot["id"]))
    if ranked[0]["metresRemaining"] >= needMetres:
        return result("OK_SINGLE_LOT", [{"id": ranked[0]["id"], "metres": needMetres}], 0, False)

    groups = {}
    for lot in ranked:
        groups.setdefault((lot["colourwayLower"], lot["dyeLot"]), []).append(lot)
    best = min(groups.items(), key=lambda item: (-sum(lot["metresRemaining"] for lot in item[1]), item[0]))[1]
    if sum(lot["metresRemaining"] for lot in best) >= needMetres:
        best.sort(key=lambda lot: (-lot["metresRemaining"], lot["id"]))
        return result("OK_SAME_DYE_LOT", drawFrom(best, needMetres)[0], 0, False)

    allocations, shortage = drawFrom(ranked, needMetres)
    used = {entry["id"] for entry in allocations}
    pairs = {(lot["colourwayLower"], lot["dyeLot"]) for lot in ranked if lot["id"] in used}
    return result("SHORT" if shortage > 0 else "OK_MIXED_DYE_LOTS", allocations, shortage, len(pairs) > 1)
