from __future__ import annotations

import hashlib
import os
import re
import secrets
import sqlite3
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any

BASE_DIR = Path(__file__).resolve().parent
VENDOR_DIR = BASE_DIR / "vendor"
if VENDOR_DIR.is_dir() and str(VENDOR_DIR) not in sys.path:
    sys.path.insert(0, str(VENDOR_DIR))

import bcrypt
from flask import Flask, g, jsonify, request
from flask_login import (
    LoginManager,
    UserMixin,
    current_user,
    login_required,
    login_user,
    logout_user,
)

default_db = (
    BASE_DIR / "notes.db"
    if os.access(BASE_DIR, os.W_OK)
    else Path("/tmp/written_note.db")
)
DB_PATH = Path(os.environ.get("NOTES_DB_PATH", str(default_db)))

app = Flask(__name__)
app.config["SECRET_KEY"] = os.environ.get("SESSION_SECRET") or secrets.token_hex(32)
app.config["SESSION_COOKIE_HTTPONLY"] = True
app.config["SESSION_COOKIE_SECURE"] = True
app.config["SESSION_COOKIE_SAMESITE"] = "None"

login_manager = LoginManager()
login_manager.init_app(app)

USERNAME_RE = re.compile(r"^[A-Za-z0-9_-]{3,32}$")
EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
TAG_RE = re.compile(r"^[a-z0-9][a-z0-9 _-]{0,31}$")
SESSION_TTL_DAYS = 7


def utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def hash_token(raw_token: str) -> str:
    return hashlib.sha256(raw_token.encode("utf-8")).hexdigest()


def get_db() -> sqlite3.Connection:
    if "db" not in g:
        conn = sqlite3.connect(DB_PATH)
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA foreign_keys = ON")
        g.db = conn
    return g.db


@app.teardown_appcontext
def close_db(_exc: BaseException | None) -> None:
    db = g.pop("db", None)
    if db is not None:
        db.close()


def init_db() -> None:
    DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(DB_PATH)
    conn.execute("PRAGMA foreign_keys = ON")
    conn.execute("PRAGMA journal_mode = WAL")
    conn.executescript(
        """
        CREATE TABLE IF NOT EXISTS users (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            username TEXT NOT NULL UNIQUE,
            email TEXT NOT NULL UNIQUE,
            password_hash TEXT NOT NULL,
            created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS user_sessions (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER NOT NULL,
            token_hash TEXT NOT NULL UNIQUE,
            expires_at TEXT NOT NULL,
            created_at TEXT NOT NULL,
            FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
        );

        CREATE INDEX IF NOT EXISTS idx_user_sessions_token_hash
            ON user_sessions(token_hash);

        CREATE TABLE IF NOT EXISTS notes (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER NOT NULL,
            title TEXT NOT NULL,
            content TEXT NOT NULL,
            is_pinned INTEGER NOT NULL DEFAULT 0,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL,
            FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
        );

        CREATE INDEX IF NOT EXISTS idx_notes_user_updated
            ON notes(user_id, is_pinned DESC, updated_at DESC);

        CREATE TABLE IF NOT EXISTS tags (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER NOT NULL,
            name TEXT NOT NULL,
            UNIQUE(user_id, name),
            FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
        );

        CREATE TABLE IF NOT EXISTS note_tags (
            note_id INTEGER NOT NULL,
            tag_id INTEGER NOT NULL,
            PRIMARY KEY (note_id, tag_id),
            FOREIGN KEY (note_id) REFERENCES notes(id) ON DELETE CASCADE,
            FOREIGN KEY (tag_id) REFERENCES tags(id) ON DELETE CASCADE
        );
        """
    )
    conn.commit()
    conn.close()


class User(UserMixin):
    def __init__(self, user_id: int, username: str, email: str, created_at: str) -> None:
        self.id = str(user_id)
        self.user_id = user_id
        self.username = username
        self.email = email
        self.created_at = created_at

    def to_dict(self) -> dict[str, Any]:
        return {
            "id": self.user_id,
            "username": self.username,
            "email": self.email,
            "created_at": self.created_at,
        }


def fetch_user_by_id(user_id: int) -> User | None:
    db = get_db()
    row = db.execute(
        "SELECT id, username, email, created_at FROM users WHERE id = ?",
        (user_id,),
    ).fetchone()
    if row is None:
        return None
    return User(row["id"], row["username"], row["email"], row["created_at"])


@login_manager.user_loader
def load_user(user_id: str) -> User | None:
    if request.headers.get("Authorization"):
        return None
    try:
        uid = int(user_id)
    except (TypeError, ValueError):
        return None
    return fetch_user_by_id(uid)


@login_manager.request_loader
def load_user_from_request(req: Any) -> User | None:
    auth_header = req.headers.get("Authorization", "")
    if not auth_header.startswith("Bearer "):
        return None
    raw_token = auth_header[7:].strip()
    if not raw_token:
        return None

    db = get_db()
    now_iso = utc_now_iso()
    row = db.execute(
        """
        SELECT u.id, u.username, u.email, u.created_at
        FROM user_sessions s
        JOIN users u ON u.id = s.user_id
        WHERE s.token_hash = ? AND s.expires_at > ?
        """,
        (hash_token(raw_token), now_iso),
    ).fetchone()
    if row is None:
        return None
    return User(row["id"], row["username"], row["email"], row["created_at"])


@login_manager.unauthorized_handler
def handle_unauthorized() -> tuple[Any, int]:
    return jsonify({"error": "Authentication required"}), 401


def create_session_token(user_id: int) -> str:
    db = get_db()
    raw_token = secrets.token_urlsafe(32)
    now = datetime.now(timezone.utc)
    expires = now + timedelta(days=SESSION_TTL_DAYS)
    db.execute(
        "DELETE FROM user_sessions WHERE user_id = ? AND expires_at <= ?",
        (user_id, now.isoformat()),
    )
    db.execute(
        """
        INSERT INTO user_sessions (user_id, token_hash, expires_at, created_at)
        VALUES (?, ?, ?, ?)
        """,
        (user_id, hash_token(raw_token), expires.isoformat(), now.isoformat()),
    )
    db.commit()
    return raw_token


def normalize_tags(raw_tags: Any) -> list[str]:
    if raw_tags is None:
        return []
    if isinstance(raw_tags, str):
        candidates = raw_tags.split(",")
    elif isinstance(raw_tags, list):
        candidates = [str(item) for item in raw_tags if isinstance(item, (str, int, float))]
    else:
        raise ValueError("Tags must be a list of strings or comma-separated text")

    cleaned: list[str] = []
    seen: set[str] = set()
    for item in candidates:
        tag = re.sub(r"\s+", " ", item.strip().lstrip("#").lower())
        if not tag:
            continue
        if len(tag) > 32:
            raise ValueError(f"Tag '{tag[:20]}...' exceeds 32 characters")
        if not TAG_RE.match(tag):
            raise ValueError(
                f"Tag '{tag}' may only contain letters, numbers, spaces, hyphens, or underscores"
            )
        if tag not in seen:
            seen.add(tag)
            cleaned.append(tag)
        if len(cleaned) > 20:
            raise ValueError("A note can have at most 20 tags")
    return cleaned


def sync_note_tags(db: sqlite3.Connection, user_id: int, note_id: int, tag_names: list[str]) -> None:
    db.execute("DELETE FROM note_tags WHERE note_id = ?", (note_id,))
    for tag_name in tag_names:
        db.execute(
            "INSERT OR IGNORE INTO tags (user_id, name) VALUES (?, ?)",
            (user_id, tag_name),
        )
        tag_row = db.execute(
            "SELECT id FROM tags WHERE user_id = ? AND name = ?",
            (user_id, tag_name),
        ).fetchone()
        if tag_row is not None:
            db.execute(
                "INSERT OR IGNORE INTO note_tags (note_id, tag_id) VALUES (?, ?)",
                (note_id, tag_row["id"]),
            )
    cleanup_unused_tags(db, user_id)


def cleanup_unused_tags(db: sqlite3.Connection, user_id: int) -> None:
    db.execute(
        """
        DELETE FROM tags
        WHERE user_id = ?
          AND id NOT IN (SELECT DISTINCT tag_id FROM note_tags)
        """,
        (user_id,),
    )


def fetch_note_by_id(db: sqlite3.Connection, user_id: int, note_id: int) -> dict[str, Any] | None:
    row = db.execute(
        """
        SELECT id, user_id, title, content, is_pinned, created_at, updated_at
        FROM notes
        WHERE id = ? AND user_id = ?
        """,
        (note_id, user_id),
    ).fetchone()
    if row is None:
        return None
    tag_rows = db.execute(
        """
        SELECT t.name
        FROM tags t
        JOIN note_tags nt ON nt.tag_id = t.id
        WHERE nt.note_id = ? AND t.user_id = ?
        ORDER BY t.name ASC
        """,
        (note_id, user_id),
    ).fetchall()
    return {
        "id": row["id"],
        "user_id": row["user_id"],
        "title": row["title"],
        "content": row["content"],
        "is_pinned": bool(row["is_pinned"]),
        "tags": [t["name"] for t in tag_rows],
        "created_at": row["created_at"],
        "updated_at": row["updated_at"],
    }


def fetch_user_tags(db: sqlite3.Connection, user_id: int) -> list[dict[str, Any]]:
    rows = db.execute(
        """
        SELECT t.name, COUNT(nt.note_id) AS note_count
        FROM tags t
        JOIN note_tags nt ON nt.tag_id = t.id
        JOIN notes n ON n.id = nt.note_id
        WHERE t.user_id = ? AND n.user_id = ?
        GROUP BY t.id, t.name
        HAVING COUNT(nt.note_id) > 0
        ORDER BY note_count DESC, t.name ASC
        """,
        (user_id, user_id),
    ).fetchall()
    return [{"name": r["name"], "count": r["note_count"]} for r in rows]


@app.get("/api/health")
def health() -> tuple[Any, int]:
    return jsonify({"status": "ok"}), 200


@app.post("/api/auth/register")
def register() -> tuple[Any, int]:
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return jsonify({"error": "Invalid JSON payload"}), 400

    username = str(data.get("username", "")).strip()
    email = str(data.get("email", "")).strip().lower()
    password = data.get("password", "")

    if not USERNAME_RE.match(username):
        return (
            jsonify(
                {
                    "error": "Username must be 3–32 characters and use letters, numbers, hyphens, or underscores."
                }
            ),
            400,
        )
    if len(email) > 120 or not EMAIL_RE.match(email):
        return jsonify({"error": "Please enter a valid email address."}), 400
    if not isinstance(password, str) or len(password) < 8 or len(password) > 128:
        return jsonify({"error": "Password must be between 8 and 128 characters."}), 400

    password_hash = bcrypt.hashpw(password.encode("utf-8"), bcrypt.gensalt()).decode("utf-8")
    now = utc_now_iso()
    db = get_db()

    existing = db.execute(
        "SELECT id, username, email FROM users WHERE lower(username) = lower(?) OR email = ?",
        (username, email),
    ).fetchone()
    if existing is not None:
        if existing["email"] == email:
            return jsonify({"error": "An account with this email already exists."}), 409
        return jsonify({"error": "That username is already taken."}), 409

    cursor = db.execute(
        """
        INSERT INTO users (username, email, password_hash, created_at)
        VALUES (?, ?, ?, ?)
        """,
        (username, email, password_hash, now),
    )
    db.commit()
    user = fetch_user_by_id(int(cursor.lastrowid))
    if user is None:
        return jsonify({"error": "Failed to create account"}), 500

    login_user(user)
    token = create_session_token(user.user_id)
    return jsonify({"user": user.to_dict(), "token": token}), 201


@app.post("/api/auth/login")
def login() -> tuple[Any, int]:
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return jsonify({"error": "Invalid JSON payload"}), 400

    identifier = str(data.get("identifier", "")).strip()
    password = data.get("password", "")

    if not identifier or not isinstance(password, str) or not password:
        return jsonify({"error": "Username or email and password are required."}), 400

    db = get_db()
    row = db.execute(
        """
        SELECT id, username, email, password_hash, created_at
        FROM users
        WHERE lower(username) = lower(?) OR email = lower(?)
        """,
        (identifier, identifier),
    ).fetchone()

    if row is None or not bcrypt.checkpw(
        password.encode("utf-8"), row["password_hash"].encode("utf-8")
    ):
        return jsonify({"error": "Invalid username/email or password."}), 401

    user = User(row["id"], row["username"], row["email"], row["created_at"])
    login_user(user)
    token = create_session_token(user.user_id)
    return jsonify({"user": user.to_dict(), "token": token}), 200


@app.post("/api/auth/logout")
def logout() -> tuple[Any, int]:
    auth_header = request.headers.get("Authorization", "")
    if auth_header.startswith("Bearer "):
        raw_token = auth_header[7:].strip()
        if raw_token:
            db = get_db()
            db.execute("DELETE FROM user_sessions WHERE token_hash = ?", (hash_token(raw_token),))
            db.commit()
    logout_user()
    return jsonify({"message": "Signed out"}), 200


@app.get("/api/auth/me")
@login_required
def me() -> tuple[Any, int]:
    return jsonify({"user": current_user.to_dict()}), 200


@app.get("/api/tags")
@login_required
def list_tags() -> tuple[Any, int]:
    db = get_db()
    return jsonify({"tags": fetch_user_tags(db, current_user.user_id)}), 200


@app.get("/api/notes")
@login_required
def list_notes() -> tuple[Any, int]:
    db = get_db()
    user_id = current_user.user_id

    tag_param = request.args.get("tag", "").strip().lower()
    tags_param = request.args.get("tags", "").strip()
    search_q = request.args.get("q", "").strip().lower()
    pinned_only = request.args.get("pinned", "").strip().lower() == "true"

    selected_tags: list[str] = []
    if tags_param:
        selected_tags = [t.strip().lower() for t in tags_param.split(",") if t.strip()]
    elif tag_param:
        selected_tags = [tag_param]

    query = """
        SELECT id, user_id, title, content, is_pinned, created_at, updated_at
        FROM notes
        WHERE user_id = ?
    """
    params: list[Any] = [user_id]

    if pinned_only:
        query += " AND is_pinned = 1"

    if search_q:
        like_term = f"%{search_q}%"
        query += " AND (lower(title) LIKE ? OR lower(content) LIKE ?)"
        params.extend([like_term, like_term])

    if selected_tags:
        placeholders = ",".join("?" for _ in selected_tags)
        query += f"""
            AND id IN (
                SELECT nt.note_id
                FROM note_tags nt
                JOIN tags t ON t.id = nt.tag_id
                WHERE t.user_id = ? AND t.name IN ({placeholders})
                GROUP BY nt.note_id
                HAVING COUNT(DISTINCT t.name) = ?
            )
        """
        params.append(user_id)
        params.extend(selected_tags)
        params.append(len(set(selected_tags)))

    query += " ORDER BY is_pinned DESC, updated_at DESC, id DESC"
    rows = db.execute(query, params).fetchall()

    note_ids = [r["id"] for r in rows]
    tags_by_note: dict[int, list[str]] = {nid: [] for nid in note_ids}
    if note_ids:
        placeholders = ",".join("?" for _ in note_ids)
        tag_rows = db.execute(
            f"""
            SELECT nt.note_id, t.name
            FROM note_tags nt
            JOIN tags t ON t.id = nt.tag_id
            WHERE nt.note_id IN ({placeholders}) AND t.user_id = ?
            ORDER BY t.name ASC
            """,
            [*note_ids, user_id],
        ).fetchall()
        for tr in tag_rows:
            tags_by_note[tr["note_id"]].append(tr["name"])

    notes = [
        {
            "id": r["id"],
            "user_id": r["user_id"],
            "title": r["title"],
            "content": r["content"],
            "is_pinned": bool(r["is_pinned"]),
            "tags": tags_by_note.get(r["id"], []),
            "created_at": r["created_at"],
            "updated_at": r["updated_at"],
        }
        for r in rows
    ]

    return jsonify({"notes": notes, "tags": fetch_user_tags(db, user_id)}), 200


@app.post("/api/notes")
@login_required
def create_note() -> tuple[Any, int]:
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return jsonify({"error": "Invalid JSON payload"}), 400

    raw_title = data.get("title", "")
    raw_content = data.get("content", "")
    if not isinstance(raw_title, str) or not isinstance(raw_content, str):
        return jsonify({"error": "Title and content must be text"}), 400

    title = raw_title.strip()
    content = raw_content.strip()
    is_pinned = bool(data.get("is_pinned", False))

    if not title and not content:
        return jsonify({"error": "Please enter a title or note content before saving."}), 400
    if not title:
        first_line = content.splitlines()[0].strip()
        title = first_line[:80] if first_line else "Untitled Note"
    if len(title) > 200:
        return jsonify({"error": "Title must be 200 characters or fewer."}), 400
    if len(content) > 20000:
        return jsonify({"error": "Note content must be 20,000 characters or fewer."}), 400

    try:
        tags = normalize_tags(data.get("tags", []))
    except ValueError as exc:
        return jsonify({"error": str(exc)}), 400

    now = utc_now_iso()
    db = get_db()
    cursor = db.execute(
        """
        INSERT INTO notes (user_id, title, content, is_pinned, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?)
        """,
        (current_user.user_id, title, content, 1 if is_pinned else 0, now, now),
    )
    note_id = int(cursor.lastrowid)
    sync_note_tags(db, current_user.user_id, note_id, tags)
    db.commit()

    note = fetch_note_by_id(db, current_user.user_id, note_id)
    return jsonify({"note": note, "tags": fetch_user_tags(db, current_user.user_id)}), 201


@app.put("/api/notes/<int:note_id>")
@login_required
def update_note(note_id: int) -> tuple[Any, int]:
    db = get_db()
    existing = fetch_note_by_id(db, current_user.user_id, note_id)
    if existing is None:
        return jsonify({"error": "Note not found"}), 404

    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return jsonify({"error": "Invalid JSON payload"}), 400

    raw_title = data.get("title", existing["title"])
    raw_content = data.get("content", existing["content"])
    if not isinstance(raw_title, str) or not isinstance(raw_content, str):
        return jsonify({"error": "Title and content must be text"}), 400

    title = raw_title.strip()
    content = raw_content.strip()
    is_pinned = (
        bool(data["is_pinned"]) if "is_pinned" in data else bool(existing["is_pinned"])
    )

    if not title and not content:
        return jsonify({"error": "Note cannot be completely empty."}), 400
    if not title:
        first_line = content.splitlines()[0].strip()
        title = first_line[:80] if first_line else "Untitled Note"
    if len(title) > 200:
        return jsonify({"error": "Title must be 200 characters or fewer."}), 400
    if len(content) > 20000:
        return jsonify({"error": "Note content must be 20,000 characters or fewer."}), 400

    if "tags" in data:
        try:
            tags = normalize_tags(data.get("tags"))
        except ValueError as exc:
            return jsonify({"error": str(exc)}), 400
    else:
        tags = existing["tags"]

    now = utc_now_iso()
    db.execute(
        """
        UPDATE notes
        SET title = ?, content = ?, is_pinned = ?, updated_at = ?
        WHERE id = ? AND user_id = ?
        """,
        (title, content, 1 if is_pinned else 0, now, note_id, current_user.user_id),
    )
    sync_note_tags(db, current_user.user_id, note_id, tags)
    db.commit()

    updated = fetch_note_by_id(db, current_user.user_id, note_id)
    return jsonify({"note": updated, "tags": fetch_user_tags(db, current_user.user_id)}), 200


@app.delete("/api/notes/<int:note_id>")
@login_required
def delete_note(note_id: int) -> tuple[Any, int]:
    db = get_db()
    cursor = db.execute(
        "DELETE FROM notes WHERE id = ? AND user_id = ?",
        (note_id, current_user.user_id),
    )
    if cursor.rowcount == 0:
        return jsonify({"error": "Note not found"}), 404
    cleanup_unused_tags(db, current_user.user_id)
    db.commit()
    return jsonify({"deleted": True, "tags": fetch_user_tags(db, current_user.user_id)}), 200


init_db()

if __name__ == "__main__":
    port = int(os.environ.get("PYTHON_PORT", "5001"))
    app.run(host="127.0.0.1", port=port, debug=False, use_reloader=False)
