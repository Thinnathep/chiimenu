from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
MIG47 = ROOT / "_database_scripts/47_byo_line_and_usage_monitoring.sql"
LINE_UTIL = ROOT / "server/utils/lineMessaging.ts"
USAGE_API = ROOT / "server/api/admin/usage.get.ts"
TOKEN_GET = ROOT / "server/api/merchant/line-token.get.ts"
TOKEN_POST = ROOT / "server/api/merchant/line-token.post.ts"
ORDER_API = ROOT / "server/api/order/submit.post.ts"
SERVICE_API = ROOT / "server/api/service/call.post.ts"
ADMIN_UI = ROOT / "app/pages/admin/stores.vue"
SETTINGS_UI = ROOT / "app/pages/merchant/store/settings.vue"


def read(p: Path) -> str:
    return p.read_text(encoding="utf-8")


def test_admin_usage_enforces_three_layer_admin_and_satang_math():
    src = read(USAGE_API)
    assert "verifyThreeLayerAdmin" in src
    assert "statusCode: 401" in src and "statusCode: 403" in src
    assert "toSatang(" in src and "fromSatang(" in src


def test_migration_47_rls_revokes_anon_and_has_rollback():
    sql = read(MIG47)
    assert "ENABLE ROW LEVEL SECURITY" in sql
    assert "REVOKE ALL ON TABLE public.store_line_secrets FROM anon" in sql
    assert "TO anon" not in sql
    assert "ROLLBACK INSTRUCTIONS" in sql


def test_merchant_line_token_never_exposes_raw_secret_and_soft_deactivates():
    get_src = read(TOKEN_GET)
    post_src = read(TOKEN_POST)
    assert "last4" in get_src and "channelAccessToken:" not in get_src
    assert "last4" in post_src and "channelAccessToken:" not in post_src
    assert ".delete(" not in post_src
    assert "is_active: false" in post_src


def test_byo_line_and_central_circuit_breaker_wired():
    util = read(LINE_UTIL)
    assert "CENTRAL_LINE_MONTHLY_CAP = 250" in util
    assert "store_line_secrets" in util
    assert "central_capped" in util
    assert "sendStoreLinePush" in read(ORDER_API)
    assert "sendStoreLinePush" in read(SERVICE_API)


def test_no_deprecated_columns_across_changed_files():
    for path in (MIG47, LINE_UTIL, USAGE_API, TOKEN_GET, TOKEN_POST, ORDER_API, SERVICE_API, ADMIN_UI, SETTINGS_UI):
        content = read(path)
        assert "table_number" not in content, f"table_number found in {path.name}"
        assert "line_notify_token" not in content, f"line_notify_token found in {path.name}"
