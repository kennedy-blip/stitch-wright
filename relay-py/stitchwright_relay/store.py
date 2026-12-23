import sqlite3
import time
from contextlib import closing

SCHEMA = """
CREATE TABLE IF NOT EXISTS operations (
  workspace TEXT NOT NULL,
  resource TEXT NOT NULL,
  doc_id TEXT NOT NULL,
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  operation_id TEXT NOT NULL UNIQUE,
  kind TEXT NOT NULL,
  payload TEXT NOT NULL,
  received_at INTEGER NOT NULL
)
"""

INDEX = "CREATE INDEX IF NOT EXISTS operations_stream ON operations (workspace, resource, doc_id, seq)"


class OperationStore:
    def __init__(self, path):
        self.path = path
        with closing(self.connect()) as connection:
            connection.execute("PRAGMA journal_mode=WAL")
            connection.execute(SCHEMA)
            connection.execute(INDEX)

    def connect(self):
        connection = sqlite3.connect(self.path, timeout=15, isolation_level=None)
        connection.row_factory = sqlite3.Row
        return connection

    def append(self, workspace, resource, docId, operations):
        results = []
        with closing(self.connect()) as connection:
            connection.execute("BEGIN IMMEDIATE")
            try:
                for operation in operations:
                    cursor = connection.execute(
                        "INSERT INTO operations (workspace, resource, doc_id, operation_id, kind, payload, received_at) "
                        "VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT (operation_id) DO NOTHING",
                        (
                            workspace,
                            resource,
                            docId,
                            operation["operationId"],
                            operation["kind"],
                            operation["payload"],
                            int(time.time() * 1000),
                        ),
                    )
                    stored = cursor.rowcount == 1
                    results.append({
                        "operationId": operation["operationId"],
                        "result": "stored" if stored else "duplicate",
                    })
                connection.execute("COMMIT")
            except Exception:
                connection.execute("ROLLBACK")
                raise
        return results

    def read(self, workspace, resource, docId, after, limit):
        with closing(self.connect()) as connection:
            rows = connection.execute(
                "SELECT seq, operation_id, kind, payload, received_at FROM operations "
                "WHERE workspace = ? AND resource = ? AND doc_id = ? AND seq > ? ORDER BY seq LIMIT ?",
                (workspace, resource, docId, after, limit),
            ).fetchall()
        return [
            {
                "seq": row["seq"],
                "operationId": row["operation_id"],
                "kind": row["kind"],
                "payload": row["payload"],
                "receivedAt": row["received_at"],
            }
            for row in rows
        ]
