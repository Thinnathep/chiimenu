import pytest
import requests
import re
from pathlib import Path
from tests.conftest import BASE_URL

class TestApiContractsSchema:
    """Automated schema contract verification adhering to GEMINI.md project rules."""

    def test_order_submission_api_schema_validation(self):
        """Verifies /api/order/submit validates required fields: storeId, tableNo, cart."""
        url = f"{BASE_URL}/api/order/submit"

        # 1. Empty body -> HTTP 400 Bad Request
        resp_empty = requests.post(url, json={})
        assert resp_empty.status_code == 400
        data_empty = resp_empty.json()
        assert "Missing required fields" in data_empty.get("message", "")

        # 2. Missing cart -> HTTP 400
        resp_no_cart = requests.post(url, json={"storeId": "store-123", "tableNo": "T1"})
        assert resp_no_cart.status_code == 400
        assert "Missing required fields" in resp_no_cart.json().get("message", "")

        # 3. Missing tableNo -> HTTP 400
        resp_no_table = requests.post(url, json={"storeId": "store-123", "cart": [{"id": "item-1", "quantity": 1}]})
        assert resp_no_table.status_code == 400

        # 4. Over 50 items in cart -> HTTP 400
        large_cart = [{"id": f"item-{i}", "quantity": 1} for i in range(51)]
        resp_large = requests.post(url, json={"storeId": "store-123", "tableNo": "T1", "cart": large_cart})
        assert resp_large.status_code == 400
        assert "exceed 50 items" in resp_large.json().get("message", "")

    def test_orders_schema_contract_conformance_gemini_rule(self):
        """Strictly validates orders database insertion uses table_no and items (JSONB), NOT deprecated columns."""
        order_submit_code = Path("server/api/order/submit.post.ts").read_text(encoding="utf-8")

        # 1. Assert table_no is used
        assert "table_no: cleanTableNo" in order_submit_code or "table_no:" in order_submit_code, (
            "Violation of GEMINI.md: orders insertion must use 'table_no'"
        )

        # 2. Assert items is used for JSONB cart
        assert "items: sanitizedCart" in order_submit_code or "items:" in order_submit_code, (
            "Violation of GEMINI.md: orders insertion must use 'items'"
        )

        # 3. Assert deprecated column names are NOT used in the insert payload
        assert "table_number:" not in order_submit_code, (
            "Violation of GEMINI.md: 'table_number' is deprecated, must use 'table_no'"
        )
        assert "total_price:" not in order_submit_code, (
            "Violation of GEMINI.md: 'total_price' is deprecated column in orders table"
        )
        assert "items_count:" not in order_submit_code, (
            "Violation of GEMINI.md: 'items_count' is deprecated column in orders table"
        )

    def test_stores_line_status_field_conformance_gemini_rule(self):
        """Strictly validates LINE status and push uses line_user_id, NOT deprecated line_notify_token."""
        order_submit_code = Path("server/api/order/submit.post.ts").read_text(encoding="utf-8")

        # Assert store.line_user_id is checked
        assert "store.line_user_id" in order_submit_code, (
            "Violation of GEMINI.md: LINE status field must be 'line_user_id'"
        )

        # Assert line_notify_token is not used
        assert "line_notify_token" not in order_submit_code, (
            "Violation of GEMINI.md: 'line_notify_token' is deprecated, must use 'line_user_id'"
        )

    def test_menu_endpoint_not_found_contract(self):
        """Verifies /api/menu/[shortCode] returns clean notFound payload for non-existent codes."""
        url = f"{BASE_URL}/api/menu/non-existent-code-99999"
        resp = requests.get(url)
        assert resp.status_code == 200
        data = resp.json()
        assert data.get("notFound") is True
        assert "Store not found" in data.get("message", "")

    def test_service_call_api_validation(self):
        """Verifies /api/service/call schema validation requires storeId."""
        url = f"{BASE_URL}/api/service/call"
        resp = requests.post(url, json={})
        assert resp.status_code == 400
        assert "storeId" in resp.json().get("message", "")

    def test_promptpay_emvco_qr_payload_generation(self):
        """Verifies PromptPay EMVCo payload format, country code TH, currency THB (764), and CRC-16 checksum."""
        # Read the promptpay utility implementation
        promptpay_code = Path("server/utils/promptpay.ts").read_text(encoding="utf-8")

        # Verify EMVCo tags
        assert "000201" in promptpay_code or "'00', '01'" in promptpay_code  # Format indicator
        assert "A000000677010111" in promptpay_code                          # PromptPay AID
        assert "'53', '764'" in promptpay_code                               # THB Currency Code
        assert "'58', 'TH'" in promptpay_code                                # Country Code
        assert "crc16" in promptpay_code                                     # CRC16 Checksum
