MAX_SAFE = 9007199254740991


class EngineError(ValueError):
    def __init__(self, code, message=None, details=None):
        super().__init__(message or code)
        self.code = code
        self.message = message or code
        self.details = details or {}


def isInt(value):
    return isinstance(value, int) and not isinstance(value, bool) and abs(value) <= MAX_SAFE


def requireDomain(a, b):
    if not isInt(a) or not isInt(b) or a < 0 or b <= 0:
        raise EngineError("MATH_DOMAIN", "Integer division needs a dividend of 0 or more and a divisor above 0.")


def floorDiv(a, b):
    requireDomain(a, b)
    return a // b


def ceilDiv(a, b):
    requireDomain(a, b)
    return max(0, -((-a) // b))


def roundDiv(a, b):
    requireDomain(a, b)
    return (2 * a + b) // (2 * b)


def clamp(v, lo, hi):
    return max(lo, min(hi, v))
