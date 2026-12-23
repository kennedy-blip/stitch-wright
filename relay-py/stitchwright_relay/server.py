import hashlib
import hmac
import json
import os
import re
import secrets
import sys
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlsplit

if __package__ in (None, ""):
    sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
    from stitchwright_relay.store import OperationStore
else:
    from .store import OperationStore

RESOURCES = ("patterns", "charts", "yarn", "revisions")
KINDS = ("put", "delete")
ID_PATTERN = re.compile(r"[a-f0-9-]{36}")
UUID_PATTERN = re.compile(r"[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}")
ROUTE = re.compile(r"/v1/([^/]+)/([^/]+)/operations")
CURSOR = re.compile(r"[0-9]{1,18}")
MAX_PAYLOAD = 256 * 1024
MAX_BATCH = 500
MAX_BODY = 8 * 1024 * 1024
DEFAULT_LIMIT = 100
MAX_LIMIT = 500
MIN_TOKEN = 32
WORKSPACE_HEADER = "X-Stitchwright-Workspace"


class RelayError(Exception):
    def __init__(self, status, code):
        super().__init__(code)
        self.status = status
        self.code = code


class Settings:
    def __init__(self, token, database, origins=()):
        if len(token or "") < MIN_TOKEN:
            raise ValueError("STITCHWRIGHT_RELAY_TOKEN must hold at least 32 characters.")
        if not database:
            raise ValueError("STITCHWRIGHT_RELAY_DB must name the SQLite file.")
        if "*" in origins:
            raise ValueError("STITCHWRIGHT_ALLOWED_ORIGINS must list exact origins, never *.")
        self.tokenDigest = hashlib.sha256(token.encode("utf-8")).digest()
        self.database = database
        self.origins = frozenset(origins)

    @classmethod
    def fromEnvironment(cls, environment=os.environ):
        origins = [item.strip() for item in environment.get("STITCHWRIGHT_ALLOWED_ORIGINS", "").split(",")]
        return cls(
            environment.get("STITCHWRIGHT_RELAY_TOKEN", ""),
            environment.get("STITCHWRIGHT_RELAY_DB", ""),
            [item for item in origins if item],
        )

    def accepts(self, presented):
        digest = hashlib.sha256(presented.encode("utf-8", "surrogateescape")).digest()
        return hmac.compare_digest(digest, self.tokenDigest)


def parseOperations(body):
    batch = body.get("operations") if isinstance(body, dict) and "operations" in body else [body]
    if not isinstance(batch, list) or not batch:
        raise RelayError(400, "OPERATIONS_REQUIRED")
    if len(batch) > MAX_BATCH:
        raise RelayError(413, "BATCH_TOO_LARGE")
    parsed = []
    for entry in batch:
        if not isinstance(entry, dict):
            raise RelayError(400, "OPERATION_INVALID")
        operationId = entry.get("operationId")
        payload = entry.get("payload")
        if not isinstance(operationId, str) or not UUID_PATTERN.fullmatch(operationId):
            raise RelayError(400, "OPERATION_ID_INVALID")
        if entry.get("kind") not in KINDS:
            raise RelayError(400, "OPERATION_KIND_INVALID")
        if not isinstance(payload, str) or not payload:
            raise RelayError(400, "PAYLOAD_INVALID")
        if len(payload.encode("utf-8", "surrogatepass")) > MAX_PAYLOAD:
            raise RelayError(413, "PAYLOAD_TOO_LARGE")
        parsed.append({"operationId": operationId, "kind": entry["kind"], "payload": payload})
    return parsed


def parseCursor(query, name, fallback):
    values = query.get(name)
    if not values:
        return fallback
    if len(values) != 1 or not CURSOR.fullmatch(values[0]):
        raise RelayError(400, name.upper() + "_INVALID")
    return int(values[0])


class RelayHandler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"
    server_version = "stitch-wright-relay"
    sys_version = ""
    timeout = 30

    def log_message(self, *args):
        return

    def respond(self, status, body=None, extra=None):
        data = b"" if body is None else json.dumps(body, separators=(",", ":")).encode("utf-8")
        self.send_response(status)
        origin = self.headers.get("Origin")
        self.send_header("Vary", "Origin")
        if origin in self.server.settings.origins:
            self.send_header("Access-Control-Allow-Origin", origin)
        for name, value in (extra or {}).items():
            self.send_header(name, value)
        if body is not None:
            self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.end_headers()
        self.wfile.write(data)

    def guarded(self, action):
        try:
            action()
        except RelayError as error:
            self.close_connection = True
            self.respond(error.status, {"accepted": False, "error": error.code}, {"Connection": "close"})
        except (BrokenPipeError, ConnectionResetError):
            self.close_connection = True
        except Exception:
            reference = secrets.token_hex(8)
            print("relay internal error " + reference + ": " + type(sys.exc_info()[1]).__name__, file=sys.stderr)
            self.close_connection = True
            self.respond(500, {"accepted": False, "error": "INTERNAL", "reference": reference}, {"Connection": "close"})

    def authorise(self):
        scheme, _, token = (self.headers.get("Authorization") or "").partition(" ")
        if scheme != "Bearer" or not self.server.settings.accepts(token):
            raise RelayError(401, "UNAUTHORIZED")

    def route(self, path):
        match = ROUTE.fullmatch(path)
        if not match:
            raise RelayError(400, "PATH_INVALID")
        resource, docId = match.groups()
        workspace = self.headers.get(WORKSPACE_HEADER) or ""
        if resource not in RESOURCES:
            raise RelayError(400, "RESOURCE_INVALID")
        if not ID_PATTERN.fullmatch(docId):
            raise RelayError(400, "ID_INVALID")
        if not ID_PATTERN.fullmatch(workspace):
            raise RelayError(400, "WORKSPACE_INVALID")
        return workspace, resource, docId

    def readBody(self):
        length = self.headers.get("Content-Length") or ""
        if not CURSOR.fullmatch(length):
            raise RelayError(400, "LENGTH_REQUIRED")
        if int(length) > MAX_BODY:
            raise RelayError(413, "BODY_TOO_LARGE")
        try:
            return json.loads(self.rfile.read(int(length)).decode("utf-8"))
        except (UnicodeDecodeError, json.JSONDecodeError, RecursionError):
            raise RelayError(400, "JSON_INVALID") from None

    def getOperations(self):
        parts = urlsplit(self.path)
        if parts.path == "/health":
            self.respond(200, {"status": "ok"})
            return
        self.authorise()
        workspace, resource, docId = self.route(parts.path)
        query = parse_qs(parts.query, keep_blank_values=True)
        after = parseCursor(query, "after", 0)
        limit = max(1, min(MAX_LIMIT, parseCursor(query, "limit", DEFAULT_LIMIT)))
        operations = self.server.store.read(workspace, resource, docId, after, limit)
        self.respond(200, {"operations": operations, "nextCursor": operations[-1]["seq"] if operations else after})

    def postOperations(self):
        parts = urlsplit(self.path)
        if parts.path == "/health":
            raise RelayError(405, "METHOD_NOT_ALLOWED")
        self.authorise()
        workspace, resource, docId = self.route(parts.path)
        operations = parseOperations(self.readBody())
        results = self.server.store.append(workspace, resource, docId, operations)
        stored = any(entry["result"] == "stored" for entry in results)
        body = {"accepted": True, "result": "stored" if stored else "duplicate", "results": results}
        self.respond(201 if stored else 200, body)

    def preflight(self):
        if self.headers.get("Origin") not in self.server.settings.origins:
            self.respond(403, {"accepted": False, "error": "ORIGIN_DENIED"})
            return
        self.respond(204, None, {
            "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
            "Access-Control-Allow-Headers": "Authorization, Content-Type, " + WORKSPACE_HEADER,
            "Access-Control-Expose-Headers": "Retry-After",
            "Access-Control-Max-Age": "600",
        })

    def refuseMethod(self):
        self.close_connection = True
        self.respond(405, {"accepted": False, "error": "METHOD_NOT_ALLOWED"}, {"Allow": "GET, POST, OPTIONS", "Connection": "close"})

    def do_GET(self):
        self.guarded(self.getOperations)

    def do_POST(self):
        self.guarded(self.postOperations)

    def do_OPTIONS(self):
        self.guarded(self.preflight)

    do_PUT = do_PATCH = do_DELETE = do_HEAD = refuseMethod


class RelayServer(ThreadingHTTPServer):
    daemon_threads = True

    def __init__(self, address, settings):
        self.settings = settings
        self.store = OperationStore(settings.database)
        super().__init__(address, RelayHandler)


def makeServer(settings, host="127.0.0.1", port=0):
    return RelayServer((host, port), settings)


def main():
    try:
        settings = Settings.fromEnvironment()
    except ValueError as error:
        print(str(error), file=sys.stderr)
        return 2
    host = os.environ.get("STITCHWRIGHT_RELAY_HOST", "127.0.0.1")
    port = int(os.environ.get("STITCHWRIGHT_RELAY_PORT", "8787"))
    server = makeServer(settings, host, port)
    print("stitch-wright relay listening on " + host + ":" + str(server.server_address[1]), flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        server.server_close()
    return 0


if __name__ == "__main__":
    sys.exit(main())
