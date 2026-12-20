import pytest
from tests.conftest import (
    BASE_URL,
    VIEWPORT_DESKTOP
)

class TestMerchantRoutes:
    """Automated verification of merchant portal routes, authentication protection, and login validation."""

    def test_unauthenticated_merchant_routes_redirect_to_login(self, browser_instance):
        """Verifies that unauthenticated access to all merchant routes is redirected to /login."""
        merchant_routes = [
            "/merchant/dashboard",
            "/merchant/orders",
            "/merchant/menu",
            "/merchant/billing",
            "/merchant/analytics",
            "/merchant/qr"
        ]

        context = browser_instance.new_context(viewport=VIEWPORT_DESKTOP)
        page = context.new_page()
        try:
            for route in merchant_routes:
                page.goto(f"{BASE_URL}{route}", wait_until="domcontentloaded")
                try:
                    page.wait_for_url("**/login", timeout=12000)
                except Exception:
                    pass
                assert "/login" in page.url, f"Route {route} was not redirected to /login! Current URL: {page.url}"
        finally:
            context.close()

    def test_login_page_dom_and_input_structure(self, browser_instance):
        """Verifies login page contains valid credentials input fields, buttons, and brand indicators."""
        context = browser_instance.new_context(viewport=VIEWPORT_DESKTOP)
        page = context.new_page()
        try:
            page.goto(f"{BASE_URL}/login", wait_until="domcontentloaded")
            page.wait_for_selector("#loginId", timeout=5000)

            # 1. Inputs exist
            login_input = page.locator("#loginId")
            assert login_input.is_visible()
            assert "0812345678" in login_input.get_attribute("placeholder") or "email" in login_input.get_attribute("placeholder").lower()

            password_input = page.locator("#password")
            assert password_input.is_visible()
            assert password_input.get_attribute("type") == "password"

            # 2. Submit button
            submit_btn = page.locator("button[type='submit']")
            assert submit_btn.is_visible()
            assert "เข้าสู่ระบบ" in submit_btn.inner_text() or "Log In" in submit_btn.inner_text()

            # 3. Registration link
            register_link = page.locator("a[href*='register']")
            assert register_link.is_visible()

            # 4. Forgot password link
            forgot_link = page.locator("a[href*='forgot-password']")
            assert forgot_link.is_visible()

        finally:
            context.close()

    def test_login_client_side_validation(self, browser_instance):
        """Verifies email/phone validation rules on the login form."""
        context = browser_instance.new_context(viewport=VIEWPORT_DESKTOP)
        page = context.new_page()
        try:
            page.goto(f"{BASE_URL}/login", wait_until="domcontentloaded")
            page.wait_for_selector("#loginId", timeout=5000)
            page.wait_for_timeout(1000)  # Wait for Vue app hydration to attach submit handler

            # 1. Test invalid email format (e.g. "invalid-email@")
            page.fill("#loginId", "invalid-email@")
            page.fill("#password", "dummy-pass")
            page.click("button[type='submit']")
            page.wait_for_selector("text=รูปแบบอีเมลไม่ถูกต้อง", timeout=5000)
            assert page.locator("text=รูปแบบอีเมลไม่ถูกต้อง").is_visible()

            # 2. Test invalid phone number (e.g. "12345" - not 10 digits and not starting with 0)
            page.fill("#loginId", "12345")
            page.fill("#password", "dummy-pass")
            page.click("button[type='submit']")
            page.wait_for_selector("text=เบอร์โทรศัพท์ต้องขึ้นต้นด้วย 0", timeout=5000)
            assert page.locator("text=เบอร์โทรศัพท์ต้องขึ้นต้นด้วย 0").is_visible()

        finally:
            context.close()

    def test_admin_routes_redirect_to_login(self, browser_instance):
        """Verifies that admin control routes are protected from unauthenticated access."""
        admin_routes = ["/admin/stores", "/admin"]
        context = browser_instance.new_context(viewport=VIEWPORT_DESKTOP)
        page = context.new_page()
        try:
            for route in admin_routes:
                page.goto(f"{BASE_URL}{route}", wait_until="domcontentloaded")
                try:
                    page.wait_for_url("**/login", timeout=12000)
                except Exception:
                    pass
                assert "/login" in page.url, f"Admin route {route} was not redirected to /login! Got {page.url}"
        finally:
            context.close()
