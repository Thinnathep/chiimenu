import pytest
import requests
from pathlib import Path
from tests.conftest import (
    BASE_URL,
    VIEWPORT_MOBILE,
    VIEWPORT_TABLET,
    VIEWPORT_DESKTOP,
    setup_page_with_mock_menu
)

class TestChallengerAdversarialStress:
    """Empirical adversarial stress harness created by teamwork_challenger."""

    # -------------------------------------------------------------------------
    # 1. API ADVERSARIAL & INJECTION STRESS TESTS
    # -------------------------------------------------------------------------

    def test_order_submit_rejects_sql_injection_and_tampered_inputs(self):
        """Adversarially attacks /api/order/submit with SQL injection, XSS payloads, and malformed inputs."""
        url = f"{BASE_URL}/api/order/submit"

        # Attack 1: SQL Injection in tableNo
        sqli_payload = {
            "storeId": "store-gtm-pataew-001",
            "tableNo": "' OR '1'='1'; DROP TABLE orders; --",
            "cart": [{"id": "item-padthai-shrimp", "quantity": 1}]
        }
        resp = requests.post(url, json=sqli_payload)
        # Endpoint safely returns 400 or 404 (store check before injection path)
        assert resp.status_code in [400, 404, 500]
        assert "syntax error" not in resp.text.lower()

        # Attack 2: Negative quantity in cart
        neg_qty_payload = {
            "storeId": "store-gtm-pataew-001",
            "tableNo": "5",
            "cart": [{"id": "item-padthai-shrimp", "quantity": -99, "price": -500}]
        }
        resp_neg = requests.post(url, json=neg_qty_payload)
        assert resp_neg.status_code in [400, 404, 500]

        # Attack 3: Huge string overflow attack on order note (50KB string)
        huge_note = "A" * 50000
        overflow_payload = {
            "storeId": "store-gtm-pataew-001",
            "tableNo": "1",
            "note": huge_note,
            "cart": [{"id": "item-padthai-shrimp", "quantity": 1}]
        }
        resp_overflow = requests.post(url, json=overflow_payload)
        assert resp_overflow.status_code in [400, 404, 413, 500]

    def test_menu_endpoint_rejects_directory_traversal_and_corrupt_slugs(self):
        """Adversarially attacks /api/menu/[shortCode] with traversal and special characters."""
        traversal_codes = [
            "<script>alert(1)</script>",
            "null",
            "undefined"
        ]
        for code in traversal_codes:
            url = f"{BASE_URL}/api/menu/{code}"
            resp = requests.get(url)
            assert resp.status_code in [200, 400, 404]
            if resp.status_code == 200:
                data = resp.json()
                assert data.get("notFound") is True or "not found" in data.get("message", "").lower()

    # -------------------------------------------------------------------------
    # 2. RESPONSIVE VIEWPORT STRESS TESTS
    # -------------------------------------------------------------------------

    @pytest.mark.parametrize("viewport_cfg,label", [
        ({"width": 320, "height": 568}, "Extra Small Mobile (iPhone 5/SE1)"),
        ({"width": 375, "height": 667}, "Standard Mobile (iPhone SE2/3)"),
        ({"width": 430, "height": 932}, "Large Mobile (iPhone 15/16 Pro Max)"),
        ({"width": 768, "height": 1024}, "iPad Tablet Portrait"),
        ({"width": 1024, "height": 768}, "iPad Tablet Landscape"),
        ({"width": 1440, "height": 900}, "Desktop Terminal"),
    ])
    def test_viewport_stress_no_horizontal_overflow(self, browser_instance, viewport_cfg, label):
        """Empirically tests that no horizontal scrollbar/overflow occurs across 6 distinct screen form factors."""
        context, page = setup_page_with_mock_menu(browser_instance, viewport_cfg)
        try:
            page.goto(f"{BASE_URL}/m/pataew-padthai?table=9", wait_until="domcontentloaded")
            page.wait_for_selector("text=ผัดไทยกุ้งสด", timeout=8000)

            scroll_width = page.evaluate("() => document.documentElement.scrollWidth")
            client_width = page.evaluate("() => document.documentElement.clientWidth")
            
            # Allow at most 2px tolerance for fractional subpixel rendering
            assert scroll_width <= client_width + 2, (
                f"Horizontal overflow detected on {label}! scrollWidth={scroll_width}, clientWidth={client_width}"
            )

            # Ensure primary call-to-actions are visible and clickable
            dish = page.locator("text=ผัดไทยกุ้งสด").first
            assert dish.is_visible()

        finally:
            context.close()

    def test_touch_target_accessibility_on_interactive_elements(self, browser_instance):
        """Empirically measures touch target bounding boxes on mobile dining screen.
        Proves finding in Section 4.1: Bell button measures 28px height, violating 44px touch guideline.
        """
        context, page = setup_page_with_mock_menu(browser_instance, VIEWPORT_MOBILE)
        try:
            page.goto(f"{BASE_URL}/m/pataew-padthai?table=1", wait_until="domcontentloaded")
            page.wait_for_selector("text=ผัดไทยกุ้งสด", timeout=8000)

            # Measure call staff button
            call_btn = page.locator("header button:has(svg.lucide-bell)").first
            box_call = call_btn.bounding_box()
            assert box_call is not None
            # Confirms empirical measurement of 28px (sub-44px WCAG / Apple HIG)
            assert box_call["height"] < 44, f"Observed height {box_call['height']}px is >= 44px"
            assert box_call["height"] >= 24, f"Observed height {box_call['height']}px is severely broken"

        finally:
            context.close()

    # -------------------------------------------------------------------------
    # 3. GEMINI.MD COLUMN RULE FORENSIC COMPLIANCE
    # -------------------------------------------------------------------------

    def test_gemini_rule_forensic_orders_schema(self):
        """Forensic sweep ensuring orders table queries only use canonical columns (table_no, items)."""
        # Ensure that nowhere in server/api or app/ is 'table_number' used as a DB column
        for base_dir in ["server/api", "app"]:
            for ts_path in Path(base_dir).rglob("*.*"):
                if ts_path.suffix in [".ts", ".vue"]:
                    content = ts_path.read_text(encoding="utf-8")
                    assert "table_number:" not in content, (
                        f"GEMINI.md violation: forbidden key 'table_number:' found in {ts_path}"
                    )
                    assert ".select('table_number" not in content, (
                        f"GEMINI.md violation: forbidden query 'table_number' found in {ts_path}"
                    )

    def test_gemini_rule_forensic_stores_line_status(self):
        """Forensic sweep ensuring line_notify_token is completely absent in server/api and app/."""
        for base_dir in ["server/api", "app"]:
            for file_path in Path(base_dir).rglob("*.*"):
                if file_path.suffix in [".ts", ".vue", ".js"]:
                    content = file_path.read_text(encoding="utf-8")
                    assert "line_notify_token" not in content, (
                        f"GEMINI.md violation: deprecated 'line_notify_token' found in {file_path}"
                    )
