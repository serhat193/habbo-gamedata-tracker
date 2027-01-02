"""Per-run telemetry, published with the Pages heartbeat, never in Git."""
import json
import os
from datetime import datetime, timezone
from pathlib import Path


def record(stage, **fields):
    target = os.getenv("SCAN_REPORT")
    if not target:
        return
    path = Path(target)
    report = json.loads(path.read_text("utf8")) if path.exists() else {}
    report[stage] = dict(at=datetime.now(timezone.utc).isoformat(timespec="seconds"), **fields)
    report["run"] = os.getenv("GITHUB_RUN_ID")
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(report, separators=(",", ":")), encoding="utf8")
    tmp.replace(path)
