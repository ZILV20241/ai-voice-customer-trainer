from __future__ import annotations

import csv
import os
import uuid
from pathlib import Path

from .auth import hash_password
from .database import Database


def _employee_roster() -> list[tuple[str, str]]:
    """Read public demo accounts from EMPLOYEE_ROSTER.

    Format: comma-separated username=display-name pairs. Real employee rosters
    must stay in deployment configuration and never be committed to the repo.
    """
    roster: list[tuple[str, str]] = []
    for item in os.getenv("EMPLOYEE_ROSTER", "demo=演示员工").split(","):
        username, separator, display_name = item.partition("=")
        if separator and username.strip() and display_name.strip():
            roster.append((username.strip(), display_name.strip()))
    return roster


INITIAL_PASSWORD = os.getenv("INITIAL_PASSWORD", "ChangeMe123")


def account_id(username: str) -> str:
    return uuid.uuid5(
        uuid.NAMESPACE_URL, f"stone-trainer-account:{username}"
    ).hex


def seed_accounts(
    db: Database, credential_csv: Path | None
) -> list[dict[str, str]]:
    """幂等创建管理员和员工账号；只输出本次新建账号的初始密码。"""
    roster = [("admin", "系统管理员", "admin")] + [
        (username, display_name, "employee")
        for username, display_name in _employee_roster()
    ]
    created: list[dict[str, str]] = []
    for username, display_name, role in roster:
        employee_id = account_id(username)
        inserted = db.create_employee(
            employee_id,
            username,
            display_name,
            hash_password(INITIAL_PASSWORD),
            role=role,
            must_change_password=True,
        )
        if inserted:
            created.append(
                {
                    "username": username,
                    "display_name": display_name,
                    "role": role,
                    "initial_password": INITIAL_PASSWORD,
                }
            )

    if created and credential_csv is not None:
        credential_csv.parent.mkdir(parents=True, exist_ok=True)
        with credential_csv.open("w", encoding="utf-8-sig", newline="") as file:
            writer = csv.DictWriter(
                file,
                fieldnames=[
                    "username",
                    "display_name",
                    "role",
                    "initial_password",
                ],
            )
            writer.writeheader()
            writer.writerows(created)

    admin_id = account_id("admin")
    db.assign_legacy_sessions(admin_id, "系统管理员")
    return created
