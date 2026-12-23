import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

import stitchwright as engine

FIXTURES = Path(__file__).resolve().parent.parent / "fixtures"
FILES = ("gauge", "shaping", "chart", "written", "yarn")


def canonical(value):
    return json.dumps(value, sort_keys=True, separators=(",", ":"), ensure_ascii=False)


def resolve(value):
    if isinstance(value, dict) and "call" in value:
        return callEngine(value)
    return value


def callEngine(spec):
    if spec["call"] not in engine.__all__:
        raise KeyError(spec["call"])
    return getattr(engine, spec["call"])(*[resolve(item) for item in spec["args"]])


def runCase(case):
    try:
        return callEngine(case["input"])
    except engine.EngineError as error:
        return {"error": error.code}


def loadCases(name):
    return json.loads((FIXTURES / (name + "-vectors.json")).read_text(encoding="utf-8"))["cases"]


def main():
    out = []
    for name in FILES:
        for case in loadCases(name):
            out.append(canonical({"file": name, "id": case["id"], "output": runCase(case)}))
    sys.stdout.buffer.write(("\n".join(out) + "\n").encode("utf-8"))


if __name__ == "__main__":
    main()
