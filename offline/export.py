"""Export only the public case data for the stand-alone practice file."""
import json
import os
import sys
from pathlib import Path

backend = Path(__file__).resolve().parents[1] / "backend"
os.environ["TRAINER_POSTS"] = str(backend / "app/public_posts.json")
sys.path.insert(0, str(backend))
from app.scenarios import SCENARIOS, SOURCES, ROLES, role_scenario

rows = []
for key, url in SOURCES.items():
    assert "?" not in url
    roles = [role_scenario(key, i, "female-natural" if i % 2 == 0 else "male-calm")
             for i in range(len(ROLES))]
    rows.append(dict(**SCENARIOS[key], url=url, roles=roles))
print(json.dumps(rows, ensure_ascii=False))
