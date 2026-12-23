from .mathx import EngineError

FIELDS = ("code", "name", "consumes", "produces", "span", "written", "mergeable")

SYMBOLS = [
    dict(zip(FIELDS, entry))
    for entry in (
        ("K", "knit", 1, 1, 1, "k{n}", True),
        ("P", "purl", 1, 1, 1, "p{n}", True),
        ("KB", "knit through back loop", 1, 1, 1, "k1tbl", False),
        ("PB", "purl through back loop", 1, 1, 1, "p1tbl", False),
        ("YO", "yarn over", 0, 1, 1, "yo", False),
        ("K2T", "knit 2 together", 2, 1, 1, "k2tog", False),
        ("SSK", "slip slip knit", 2, 1, 1, "ssk", False),
        ("P2T", "purl 2 together", 2, 1, 1, "p2tog", False),
        ("SSP", "slip slip purl", 2, 1, 1, "ssp", False),
        ("K3T", "knit 3 together", 3, 1, 1, "k3tog", False),
        ("KFB", "knit front and back", 1, 2, 1, "kfb", False),
        ("M1L", "make 1 left", 0, 1, 1, "m1l", False),
        ("M1R", "make 1 right", 0, 1, 1, "m1r", False),
        ("C2L", "cable 2 left", 2, 2, 2, "c2l", False),
        ("C2R", "cable 2 right", 2, 2, 2, "c2r", False),
        ("C3L", "cable 3 left", 3, 3, 3, "c3l", False),
        ("C3R", "cable 3 right", 3, 3, 3, "c3r", False),
        ("C4L", "cable 4 left", 4, 4, 4, "c4l", False),
        ("C4R", "cable 4 right", 4, 4, 4, "c4r", False),
        ("SLF", "slip with yarn in front", 1, 1, 1, "sl{n} wyif", True),
        ("SLB", "slip with yarn in back", 1, 1, 1, "sl{n} wyib", True),
        ("BO", "bind off 1", 1, 0, 1, "bo{n}", True),
        ("MRK", "place marker", 0, 0, 1, "pm", False),
        ("X", "no stitch", 0, 0, 1, "", False),
        ("OO", "covered by cable", 0, 0, 1, "", False),
    )
]

TABLE = {symbol["code"]: symbol for symbol in SYMBOLS}

CABLE_FLIP = {"C2L": "C2R", "C2R": "C2L", "C3L": "C3R", "C3R": "C3L", "C4L": "C4R", "C4R": "C4L"}


def symbolFor(code):
    symbol = TABLE.get(code)
    if symbol is None:
        raise EngineError("CHART_UNKNOWN_SYMBOL", "Unknown symbol " + str(code) + ".")
    return symbol


def flip(code):
    return CABLE_FLIP.get(code, code)
