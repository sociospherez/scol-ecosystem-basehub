"""Local preview: python server.py. Keep the database outside the web root."""
import json
import re
import secrets
import sqlite3
from contextlib import closing
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parent
DB = Path.home() / ".scol-preview" / "contacts.sqlite3"


def initialise(path):
    path.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
    with closing(sqlite3.connect(path)) as db:
        db.executescript("""
            CREATE TABLE IF NOT EXISTS enquiries (
                reference TEXT PRIMARY KEY, name TEXT, email TEXT, postcode TEXT,
                property TEXT, service TEXT, details TEXT, received DEFAULT CURRENT_TIMESTAMP
            );
            CREATE TABLE IF NOT EXISTS newsletter (
                email TEXT PRIMARY KEY COLLATE NOCASE, consent TEXT, subscribed DEFAULT CURRENT_TIMESTAMP
            );
        """)


def save(path, route, data):
    if not isinstance(data, dict):
        raise ValueError

    def field(key, limit, required=True):
        value = data.get(key, "")
        if not isinstance(value, str) or len(value) > limit or (required and not value.strip()):
            raise ValueError
        return value.strip()

    email = field("email", 254)
    if not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", email):
        raise ValueError
    with closing(sqlite3.connect(path)) as db, db:
        if route == "/api/newsletter":
            if data.get("consent") is not True:
                raise ValueError
            db.execute("INSERT INTO newsletter(email, consent) VALUES (?, ?) ON CONFLICT(email) DO NOTHING",
                       (email, "Footer signup for Solutions Callout security and connectivity emails v1"))
            return {"subscribed": True}
        if route != "/api/enquiries":
            raise ValueError
        reference = "SC-" + secrets.token_hex(6).upper()
        db.execute("""INSERT INTO enquiries(reference,name,email,postcode,property,service,details)
                      VALUES (?,?,?,?,?,?,?)""",
                   (reference, field("name", 120), email, field("postcode", 12),
                    field("property", 40), field("service", 100), field("details", 3000, False)))
        return {"reference": reference}


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def list_directory(self, path):
        self.send_error(404)

    def send_head(self):
        file = Path(self.translate_path(self.path)).resolve()
        if not file.is_relative_to(ROOT) or file.suffix.lower() in {".php", ".py", ".pyc", ".sqlite3"}:
            return self.send_error(404)
        return super().send_head()

    def do_POST(self):
        if self.path not in ("/api/newsletter", "/api/enquiries"):
            return self.send_error(404)
        if (self.headers.get_content_type() != "application/json" or
                self.headers.get("Origin") != "http://127.0.0.1:8767"):
            return self.send_error(403)
        try:
            size = int(self.headers.get("Content-Length", "0"))
            if not 0 < size <= 20000:
                raise ValueError
            result = save(DB, self.path, json.loads(self.rfile.read(size)))
        except (ValueError, RecursionError):
            return self.send_error(400)
        except sqlite3.Error:
            return self.send_error(503)
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(json.dumps(result).encode())


if __name__ == "__main__":
    initialise(DB)
    ThreadingHTTPServer(("127.0.0.1", 8767), Handler).serve_forever()
