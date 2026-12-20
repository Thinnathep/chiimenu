import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
STATUS = ROOT / "server/api/order/status/[id].get.ts"
CRON = ROOT / "server/api/cron/daily.post.ts"
MENU = ROOT / "app/pages/m/[shortCode].vue"


def read(p):
    return p.read_text(encoding="utf-8")


def test_status_endpoint_validates_uuid_and_limits_fields():
    s = read(STATUS)
    assert re.search(r"[0-9a-f]\{8\}|uuid", s, re.I)
    assert "cancelReason" in s and "no-store" in s
    assert ".select('status, cancel_reason')" in s


def test_cron_requires_secret():
    c = read(CRON)
    assert "x-cron-secret" in c and "WEBHOOK_SECRET" in c


def test_cart_storage_key_format():
    assert "chiimenu_cart_${" in read(MENU)


def test_no_deprecated_names_in_new_files():
    for p in (STATUS, CRON, MENU):
        t = read(p)
        assert "table_number" not in t and "line_notify_token" not in t


def test_cron_no_hard_delete():
    assert ".delete(" not in read(CRON)
