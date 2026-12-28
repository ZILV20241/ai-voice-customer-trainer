from __future__ import annotations

import json
import sqlite3
import threading
from datetime import datetime, timezone
from pathlib import Path
from typing import Any


def utc_now() -> str:
    return datetime.now(timezone.utc).isoformat()


class Database:
    def __init__(self, path: Path):
        self.path = path
        self.path.parent.mkdir(parents=True, exist_ok=True)
        self._lock = threading.RLock()
        self._init()

    def _connect(self) -> sqlite3.Connection:
        conn = sqlite3.connect(self.path, timeout=20, check_same_thread=False)
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA journal_mode=WAL")
        conn.execute("PRAGMA foreign_keys=ON")
        return conn

    def _init(self) -> None:
        with self._lock, self._connect() as conn:
            conn.executescript(
                """
                CREATE TABLE IF NOT EXISTS sessions (
                    id TEXT PRIMARY KEY,
                    scenario_id TEXT NOT NULL,
                    voice_id TEXT NOT NULL DEFAULT 'female-natural',
                    employee_id TEXT NOT NULL DEFAULT 'legacy',
                    employee_name TEXT NOT NULL DEFAULT '训练员工',
                    status TEXT NOT NULL,
                    status_text TEXT NOT NULL DEFAULT '',
                    created_at TEXT NOT NULL,
                    started_at TEXT,
                    ended_at TEXT,
                    duration_seconds INTEGER NOT NULL DEFAULT 0,
                    report_json TEXT,
                    role_guard_count INTEGER NOT NULL DEFAULT 0
                );
                CREATE TABLE IF NOT EXISTS turns (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    session_id TEXT NOT NULL,
                    role TEXT NOT NULL CHECK(role IN ('employee', 'customer')),
                    text TEXT NOT NULL,
                    created_at TEXT NOT NULL,
                    FOREIGN KEY(session_id) REFERENCES sessions(id) ON DELETE CASCADE
                );
                CREATE TABLE IF NOT EXISTS employees (
                    id TEXT PRIMARY KEY,
                    username TEXT NOT NULL UNIQUE,
                    display_name TEXT NOT NULL,
                    password_hash TEXT NOT NULL,
                    role TEXT NOT NULL DEFAULT 'employee',
                    is_active INTEGER NOT NULL DEFAULT 1,
                    must_change_password INTEGER NOT NULL DEFAULT 1,
                    created_at TEXT NOT NULL,
                    last_login_at TEXT
                );
                CREATE TABLE IF NOT EXISTS auth_sessions (
                    token_hash TEXT PRIMARY KEY,
                    employee_id TEXT NOT NULL,
                    created_at TEXT NOT NULL,
                    expires_at TEXT NOT NULL,
                    FOREIGN KEY(employee_id) REFERENCES employees(id)
                        ON DELETE CASCADE
                );
                CREATE INDEX IF NOT EXISTS idx_turns_session
                    ON turns(session_id, id);
                CREATE INDEX IF NOT EXISTS idx_sessions_created
                    ON sessions(created_at DESC);
                CREATE INDEX IF NOT EXISTS idx_auth_sessions_employee
                    ON auth_sessions(employee_id);
                CREATE INDEX IF NOT EXISTS idx_auth_sessions_expires
                    ON auth_sessions(expires_at);
                """
            )
            columns = {
                row["name"]
                for row in conn.execute("PRAGMA table_info(sessions)").fetchall()
            }
            conn.executescript("""
                CREATE TABLE IF NOT EXISTS practice_tasks (
                    id INTEGER PRIMARY KEY, employee_id TEXT NOT NULL, scenario_id TEXT NOT NULL,
                    assigned_at TEXT NOT NULL, target INTEGER NOT NULL, due TEXT NOT NULL,
                    assigned_by TEXT NOT NULL
                );
                CREATE INDEX IF NOT EXISTS idx_tasks_employee ON practice_tasks(employee_id);
                CREATE TABLE IF NOT EXISTS coach_reviews (
                    id INTEGER PRIMARY KEY, session_id TEXT NOT NULL REFERENCES sessions(id),
                    reviewer TEXT NOT NULL, note TEXT NOT NULL, created_at TEXT NOT NULL
                );
            """)
            if "variant" not in columns:
                conn.execute("ALTER TABLE sessions ADD COLUMN variant INTEGER")
            if "mode" not in columns:
                conn.execute("ALTER TABLE sessions ADD COLUMN mode TEXT NOT NULL DEFAULT 'practice'")
            if "requested_after" not in columns:
                conn.execute("ALTER TABLE sessions ADD COLUMN requested_after INTEGER")
            if "voice_id" not in columns:
                conn.execute(
                    "ALTER TABLE sessions ADD COLUMN voice_id TEXT NOT NULL DEFAULT 'female-natural'"
                )
            if "employee_id" not in columns:
                conn.execute(
                    "ALTER TABLE sessions ADD COLUMN employee_id TEXT NOT NULL DEFAULT 'legacy'"
                )
            if "employee_name" not in columns:
                conn.execute(
                    "ALTER TABLE sessions ADD COLUMN employee_name TEXT NOT NULL DEFAULT '训练员工'"
                )
            conn.execute(
                "CREATE INDEX IF NOT EXISTS idx_sessions_employee_created "
                "ON sessions(employee_id, created_at DESC)"
            )

    def create_session(
        self,
        session_id: str,
        scenario_id: str,
        voice_id: str = "female-natural",
        employee_id: str = "legacy",
        employee_name: str = "训练员工",
        mode: str = "practice",
        variant: int | None = None,
    ) -> None:
        now = utc_now()
        with self._lock, self._connect() as conn:
            conn.execute(
                """
                INSERT INTO sessions
                    (id, scenario_id, voice_id, employee_id, employee_name,
                     mode, variant, status, status_text, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, 'connecting', '正在接通顾客', ?)
                """,
                (
                    session_id,
                    scenario_id,
                    voice_id,
                    employee_id,
                    employee_name,
                    mode,
                    variant,
                    now,
                ),
            )

    def claim_legacy_sessions(self, employee_id: str, employee_name: str) -> int:
        """把升级前未区分员工的训练记录交给第一位打开新工作台的员工。"""
        with self._lock, self._connect() as conn:
            cursor = conn.execute(
                """
                UPDATE sessions
                SET employee_id = ?, employee_name = ?
                WHERE employee_id = 'legacy'
                """,
                (employee_id, employee_name),
            )
            return cursor.rowcount

    def session_exists(self, session_id: str) -> bool:
        with self._lock, self._connect() as conn:
            return (
                conn.execute(
                    "SELECT 1 FROM sessions WHERE id = ?", (session_id,)
                ).fetchone()
                is not None
            )

    def mark_connected(self, session_id: str) -> None:
        with self._lock, self._connect() as conn:
            conn.execute(
                """
                UPDATE sessions
                SET status = 'active', status_text = '顾客正在准备说话',
                    started_at = COALESCE(started_at, ?)
                WHERE id = ? AND status NOT IN ('analyzing', 'completed', 'interrupted')
                """,
                (utc_now(), session_id),
            )

    def update_status(self, session_id: str, status: str, text: str) -> None:
        with self._lock, self._connect() as conn:
            conn.execute(
                """
                UPDATE sessions SET status = ?, status_text = ?
                WHERE id = ? AND status NOT IN ('analyzing', 'completed', 'interrupted')
                """,
                (status, text, session_id),
            )

    def add_turn(self, session_id: str, role: str, text: str) -> bool:
        cleaned = " ".join(text.strip().split())
        if not cleaned:
            return False
        now = utc_now()
        with self._lock, self._connect() as conn:
            last = conn.execute(
                """
                SELECT role, text, created_at FROM turns
                WHERE session_id = ? ORDER BY id DESC LIMIT 1
                """,
                (session_id,),
            ).fetchone()
            if last and last["role"] == role and last["text"] == cleaned:
                try:
                    previous = datetime.fromisoformat(last["created_at"])
                    elapsed = (datetime.now(timezone.utc) - previous).total_seconds()
                    if elapsed < 8:
                        return False
                except ValueError:
                    return False
            conn.execute(
                "INSERT INTO turns(session_id, role, text, created_at) VALUES (?, ?, ?, ?)",
                (session_id, role, cleaned, now),
            )
            return True

    def increment_role_guard(self, session_id: str) -> None:
        with self._lock, self._connect() as conn:
            conn.execute(
                "UPDATE sessions SET role_guard_count = role_guard_count + 1 WHERE id = ?",
                (session_id,),
            )

    def request_post(self, session_id: str) -> bool:
        with self._lock, self._connect() as conn:
            return bool(conn.execute(
                """UPDATE sessions SET requested_after = (SELECT MAX(id) FROM turns WHERE session_id=?)
                   WHERE id=? AND status='active' AND requested_after IS NULL
                   AND EXISTS (SELECT 1 FROM turns WHERE session_id=?)""",
                (session_id, session_id, session_id)
            ).rowcount)

    def get_turns(self, session_id: str) -> list[dict[str, Any]]:
        with self._lock, self._connect() as conn:
            rows = conn.execute(
                """
                SELECT id, role, text, created_at FROM turns
                WHERE session_id = ? ORDER BY id
                """,
                (session_id,),
            ).fetchall()
            return [dict(row) for row in rows]

    def begin_analysis(self, session_id: str, duration_seconds: int) -> None:
        with self._lock, self._connect() as conn:
            conn.execute(
                """
                UPDATE sessions
                SET status = 'analyzing', status_text = '正在生成训练报告',
                    ended_at = COALESCE(ended_at, ?),
                    duration_seconds = CASE WHEN duration_seconds = 0 THEN ? ELSE duration_seconds END
                WHERE id = ?
                """,
                (utc_now(), duration_seconds, session_id),
            )

    def complete_report(self, session_id: str, report: dict[str, Any]) -> None:
        with self._lock, self._connect() as conn:
            conn.execute(
                """
                UPDATE sessions
                SET status = 'completed', status_text = '训练报告已生成',
                    report_json = ?
                WHERE id = ?
                """,
                (json.dumps(report, ensure_ascii=False), session_id),
            )

    def interrupt_session(self, session_id: str) -> None:
        with self._lock, self._connect() as conn:
            conn.execute(
                """
                UPDATE sessions SET status = 'interrupted', status_text = '通话已中断'
                WHERE id = ? AND status IN ('connecting', 'active')
                """,
                (session_id,),
            )

    def get_session(self, session_id: str) -> dict[str, Any] | None:
        with self._lock, self._connect() as conn:
            row = conn.execute(
                "SELECT * FROM sessions WHERE id = ?", (session_id,)
            ).fetchone()
            if not row:
                return None
            result = dict(row)
            result["turns"] = self.get_turns(session_id)
            result["reviews"] = [dict(r) for r in conn.execute(
                "SELECT note,created_at FROM coach_reviews WHERE session_id=? ORDER BY id", (session_id,))]
            raw_report = result.pop("report_json", None)
            result["report"] = json.loads(raw_report) if raw_report else None
            return result

    def list_sessions(
        self, limit: int = 20, employee_id: str | None = None
    ) -> list[dict[str, Any]]:
        with self._lock, self._connect() as conn:
            sql = """
                SELECT id, scenario_id, mode, variant, voice_id, status, created_at, ended_at,
                       duration_seconds, report_json, employee_id, employee_name
                FROM sessions
                WHERE status IN ('completed', 'analyzing')
            """
            params: list[Any] = []
            if employee_id:
                sql += " AND employee_id = ?"
                params.append(employee_id)
            sql += " ORDER BY created_at DESC LIMIT ?"
            params.append(limit)
            rows = conn.execute(sql, params).fetchall()
        result: list[dict[str, Any]] = []
        for row in rows:
            item = dict(row)
            raw_report = item.pop("report_json", None)
            report = json.loads(raw_report) if raw_report else None
            item["score"] = (
                report.get("call_quality_score") if isinstance(report, dict)
                and item["status"] == "completed" and not report.get("error")
                and not report.get("unscored")
                and not str(report.get("summary", "")).startswith("这次通话还没有形成工程师发言")
                else None
            )
            item["grade"] = (report.get("grade") if item["score"] is not None else
                             "分析中" if item["status"] == "analyzing" else
                             "待重试" if report and report.get("error") else "专项反馈" if item["mode"] == "focus" else "未计分")
            item["maximum"] = sum(d.get("max", 0) for d in (report or {}).get("dimensions", {}).values())
            item["report"] = report
            result.append(item)
        return result

    # ---------------------------- 员工账号与登录 ----------------------------

    def create_employee(
        self,
        employee_id: str,
        username: str,
        display_name: str,
        password_hash: str,
        role: str = "employee",
        must_change_password: bool = True,
    ) -> bool:
        """账号不存在时创建；已存在时保持原密码和原 ID 不变。"""
        with self._lock, self._connect() as conn:
            cursor = conn.execute(
                """
                INSERT OR IGNORE INTO employees
                    (id, username, display_name, password_hash, role,
                     is_active, must_change_password, created_at)
                VALUES (?, ?, ?, ?, ?, 1, ?, ?)
                """,
                (
                    employee_id,
                    username.strip().lower(),
                    display_name.strip(),
                    password_hash,
                    role,
                    1 if must_change_password else 0,
                    utc_now(),
                ),
            )
            return cursor.rowcount > 0

    def get_employee_by_username(self, username: str) -> dict[str, Any] | None:
        with self._lock, self._connect() as conn:
            row = conn.execute(
                "SELECT * FROM employees WHERE username = ?",
                (username.strip().lower(),),
            ).fetchone()
            return dict(row) if row else None

    def get_employee(self, employee_id: str) -> dict[str, Any] | None:
        with self._lock, self._connect() as conn:
            row = conn.execute(
                "SELECT * FROM employees WHERE id = ?",
                (employee_id,),
            ).fetchone()
            return dict(row) if row else None

    def list_employees(self, include_admin: bool = False) -> list[dict[str, Any]]:
        with self._lock, self._connect() as conn:
            sql = """
                SELECT id, username, display_name, role, is_active,
                       must_change_password, created_at, last_login_at
                FROM employees
            """
            params: list[Any] = []
            if not include_admin:
                sql += " WHERE role = 'employee'"
            sql += " ORDER BY display_name, username"
            rows = conn.execute(sql, params).fetchall()
            return [dict(row) for row in rows]

    def mark_employee_login(self, employee_id: str) -> None:
        with self._lock, self._connect() as conn:
            conn.execute(
                "UPDATE employees SET last_login_at = ? WHERE id = ?",
                (utc_now(), employee_id),
            )

    def set_employee_password(
        self,
        employee_id: str,
        password_hash: str,
        must_change_password: bool = False,
    ) -> None:
        with self._lock, self._connect() as conn:
            conn.execute(
                """
                UPDATE employees
                SET password_hash = ?, must_change_password = ?
                WHERE id = ?
                """,
                (password_hash, 1 if must_change_password else 0, employee_id),
            )

    def create_auth_session(
        self, token_hash: str, employee_id: str, expires_at: str
    ) -> None:
        with self._lock, self._connect() as conn:
            conn.execute(
                """
                INSERT INTO auth_sessions
                    (token_hash, employee_id, created_at, expires_at)
                VALUES (?, ?, ?, ?)
                """,
                (token_hash, employee_id, utc_now(), expires_at),
            )

    def get_auth_employee(
        self, token_hash: str, now: str | None = None
    ) -> dict[str, Any] | None:
        with self._lock, self._connect() as conn:
            row = conn.execute(
                """
                SELECT e.*
                FROM auth_sessions s
                JOIN employees e ON e.id = s.employee_id
                WHERE s.token_hash = ?
                  AND s.expires_at > ?
                  AND e.is_active = 1
                """,
                (token_hash, now or utc_now()),
            ).fetchone()
            return dict(row) if row else None

    def delete_auth_session(self, token_hash: str) -> None:
        with self._lock, self._connect() as conn:
            conn.execute(
                "DELETE FROM auth_sessions WHERE token_hash = ?",
                (token_hash,),
            )

    def delete_employee_auth_sessions(self, employee_id: str) -> None:
        with self._lock, self._connect() as conn:
            conn.execute(
                "DELETE FROM auth_sessions WHERE employee_id = ?",
                (employee_id,),
            )

    def purge_expired_auth_sessions(self) -> None:
        with self._lock, self._connect() as conn:
            conn.execute(
                "DELETE FROM auth_sessions WHERE expires_at <= ?",
                (utc_now(),),
            )

    def assign_legacy_sessions(self, employee_id: str, display_name: str) -> None:
        with self._lock, self._connect() as conn:
            conn.execute(
                """
                UPDATE sessions
                SET employee_id = ?, employee_name = ?
                WHERE employee_id = 'legacy'
                """,
                (employee_id, display_name),
            )

    def next_variant(self, employee_id, scenario_id):
        with self._lock, self._connect() as conn:
            return conn.execute(
                "SELECT count(*) FROM sessions WHERE employee_id=? AND scenario_id=? AND variant IS NOT NULL",
                (employee_id, scenario_id)
            ).fetchone()[0]

    # Completed attempts, including guided and focus drills. Re-evaluation never adds a session.
    _valid = """s.status='completed' AND s.report_json IS NOT NULL
        AND COALESCE(json_extract(s.report_json,'$.error'),0)=0
        AND json_type(s.report_json,'$.dimensions')='object'
        AND EXISTS(SELECT 1 FROM turns t WHERE t.session_id=s.id AND t.role='employee')"""

    def daily_counts(self):
        with self._lock, self._connect() as conn:
            return dict(conn.execute(f"""SELECT employee_id, count(*) FROM sessions s
                WHERE {self._valid} AND date(s.ended_at,'+8 hours')=date('now','+8 hours')
                GROUP BY employee_id"""))

    def assign(self, employee_id, scenario_id, target, due, reviewer):
        with self._lock, self._connect() as conn:
            conn.execute("""INSERT INTO practice_tasks
                (employee_id,scenario_id,assigned_at,target,due,assigned_by)
                VALUES(?,?,?,?,?,?)""",(employee_id,scenario_id,utc_now(),target,due,reviewer))

    def tasks(self, employee_id=None):
        with self._lock, self._connect() as conn:
            return [dict(row) for row in conn.execute(f"""
                SELECT a.id,a.employee_id,a.scenario_id,a.due,a.target,
                (SELECT count(*) FROM sessions s WHERE s.employee_id=a.employee_id
                  AND s.scenario_id=a.scenario_id AND s.created_at>=a.assigned_at
                  AND {self._valid}) AS done
                FROM practice_tasks a WHERE (? IS NULL OR a.employee_id=?) ORDER BY a.id DESC
            """, (employee_id, employee_id))]

    def review(self, session_id, reviewer, note):
        with self._lock, self._connect() as conn:
            conn.execute("INSERT INTO coach_reviews(session_id,reviewer,note,created_at) VALUES(?,?,?,?)",
                         (session_id, reviewer, note, utc_now()))

    def cleared(self, employee_id):
        """Keep earned levels even after a session leaves the history window."""
        with self._lock, self._connect() as conn:
            return [row[0] for row in conn.execute(f"""
                SELECT DISTINCT scenario_id FROM sessions s
                WHERE employee_id=? AND mode IN ('practice','exam')
                AND {self._valid}
                AND json_extract(report_json,'$.dimensions.closure.max')=10
                AND json_extract(report_json,'$.call_quality_score')>=75
            """, (employee_id,))]
