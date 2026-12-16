"""🧩 PM Parts card on the MD / GM dashboard.

GET /api/pmparts/summary — MD / GM only. Reads PM Parts' read-only summary
(http://127.0.0.1:3030/api/summary, key PMPARTS_SUMMARY_KEY in .env) for this month and today.
PM Parts keeps its own books; nothing here writes to either system.
"""
import os, json, time, datetime, urllib.request
from fastapi import HTTPException

URL = os.environ.get("PMPARTS_URL", "http://127.0.0.1:3030")
_cache = {"at": 0, "data": None}


def _get(path, key):
    req = urllib.request.Request(URL + path, headers={"Authorization": "Bearer " + key})
    with urllib.request.urlopen(req, timeout=6) as r:
        return json.load(r)


def setup(app, g):
    U = g["U"]
    ZI = g["ZoneInfo"](g["TZ"])

    @app.get("/api/pmparts/summary")
    def pmparts_summary():
        u = U()
        if not u or u["role"] not in ("MD", "GM"):
            raise HTTPException(403, "MD / GM သာ ကြည့်လို့ရပါတယ်")
        key = os.environ.get("PMPARTS_SUMMARY_KEY", "")
        if not key:
            return {"ok": False, "error": "PM Parts key မထည့်ရသေးပါ"}
        if _cache["data"] and time.time() - _cache["at"] < 60:
            return _cache["data"]
        d = datetime.datetime.now(ZI).date()
        try:
            month = _get(f"/api/summary?from={d.replace(day=1)}&to={d}", key)
            today = _get(f"/api/summary?from={d}&to={d}", key)
        except Exception:
            return {"ok": False, "error": "PM Parts နဲ့ ချိတ်မရပါ"}
        out = {"ok": True, "month": month, "today": {"sales": today.get("sales"), "net": today.get("net")}, "url": "https://pmparts.pmbusiness.cloud/admin"}
        _cache.update(at=time.time(), data=out)
        return out
