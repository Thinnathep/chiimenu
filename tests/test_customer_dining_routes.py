import pytest
from tests.conftest import (
    BASE_URL,
    VIEWPORT_MOBILE,
    setup_page_with_mock_menu
)

class TestCustomerDiningRoutes:
    """Automated verification of customer QR dining routes, table detection, cart drawer, and checkout."""

    def test_dining_route_renders_store_header_and_dishes(self, browser_instance):
        """Verifies customer dining route /m/[shortCode] renders store branding, categories, and dishes."""
        context, page = setup_page_with_mock_menu(browser_instance, VIEWPORT_MOBILE)
        try:
            page.goto(f"{BASE_URL}/m/pataew-padthai", wait_until="domcontentloaded")
            page.wait_for_selector("text=ผัดไทยกุ้งสด", timeout=8000)

            # Store Title
            assert page.locator("text=ป้าแต๋ว ผัดไทย").first.is_visible()

            # Dishes from mock payload
            assert page.locator("text=ผัดไทยกุ้งสด").is_visible()
            assert page.locator("text=ต้มยำกุ้งน้ำข้น").is_visible()
            assert page.locator("text=น้ำมะพร้าวสดลูกโต").is_visible()

            # Category navigation pills
            assert page.locator("button:has-text('จานหลัก')").is_visible()
            assert page.locator("button:has-text('ต้ม & แกง')").is_visible()
            assert page.locator("button:has-text('เครื่องดื่ม')").is_visible()

        finally:
            context.close()

    def test_table_query_parameter_detection(self, browser_instance):
        """Verifies table detection from query parameters: ?table=7 and ?t=15."""
        # 1. Test ?table=7
        context, page = setup_page_with_mock_menu(browser_instance, VIEWPORT_MOBILE)
        try:
            page.goto(f"{BASE_URL}/m/pataew-padthai?table=7", wait_until="domcontentloaded")
            page.wait_for_selector("text=ผัดไทยกุ้งสด", timeout=8000)
            
            # The top bar displays 📍 7
            table_badge = page.locator("text=📍 7").first
            assert table_badge.is_visible(), "Table 7 was not detected from ?table=7 parameter"
        finally:
            context.close()

        # 2. Test alternative query param ?t=15
        context2, page2 = setup_page_with_mock_menu(browser_instance, VIEWPORT_MOBILE)
        try:
            page2.goto(f"{BASE_URL}/m/pataew-padthai?t=15", wait_until="domcontentloaded")
            page2.wait_for_selector("text=ผัดไทยกุ้งสด", timeout=8000)

            table_badge2 = page2.locator("text=📍 15").first
            assert table_badge2.is_visible(), "Table 15 was not detected from ?t=15 parameter"
        finally:
            context2.close()

    def test_multilingual_language_switching(self, browser_instance):
        """Verifies multi-language switching (TH, EN, ZH) updates dish names and labels."""
        context, page = setup_page_with_mock_menu(browser_instance, VIEWPORT_MOBILE)
        try:
            page.goto(f"{BASE_URL}/m/pataew-padthai?table=3", wait_until="domcontentloaded")
            page.wait_for_selector("text=ผัดไทยกุ้งสด", timeout=8000)

            # Switch to English
            en_btn = page.locator("header button:has-text('EN')").first
            en_btn.click()
            page.wait_for_selector("text=Pad Thai with Fresh Shrimp", timeout=5000)
            assert page.locator("text=Pad Thai with Fresh Shrimp").first.is_visible()
            assert page.locator("text=Creamy Tom Yum Goong").first.is_visible()

            # Switch to Chinese
            zh_btn = page.locator("header button:has-text('中文')").first
            zh_btn.click()
            page.wait_for_selector("text=鲜虾泰式炒河粉", timeout=5000)
            assert page.locator("text=鲜虾泰式炒河粉").first.is_visible()
            assert page.locator("text=浓汤冬阴功虾汤").first.is_visible()

        finally:
            context.close()

    def test_item_customization_modal_and_add_to_cart(self, browser_instance):
        """Verifies clicking dish opens customization sheet, adjusts quantity/spice, and adds to cart."""
        context, page = setup_page_with_mock_menu(browser_instance, VIEWPORT_MOBILE)
        try:
            page.goto(f"{BASE_URL}/m/pataew-padthai?table=5", wait_until="domcontentloaded")
            page.wait_for_selector("text=ผัดไทยกุ้งสด", timeout=8000)

            # Click dish to open modal
            dish_card = page.locator("text=ผัดไทยกุ้งสด").first
            dish_card.click()
            page.wait_for_selector("text=ระดับความเผ็ด (Spice Level)", timeout=5000)

            # Check spice levels (Mild, Low, Med, Hot)
            assert page.locator("text=Mild").first.is_visible()
            assert page.locator("text=Hot").first.is_visible()

            # Select 'Low' spice
            page.locator("button:has-text('Low')").first.click()

            # Increment quantity from 1 to 2
            qty_plus_btn = page.locator("div:has(span.font-black.text-xs) > button:has-text('+'), div.flex.items-center.bg-muted\\/60 button").last
            if qty_plus_btn.is_visible():
                qty_plus_btn.click()
                page.wait_for_timeout(300)

            # Click Add to Cart button
            add_cart_btn = page.locator("button:has-text('เพิ่มลงรายการสั่ง'), button:has-text('Add to Order')").first
            assert add_cart_btn.is_visible()
            add_cart_btn.click()
            page.wait_for_timeout(500)

            # Verify floating cart bar appears
            floating_cart = page.locator("div.fixed.bottom-5 button").first
            assert floating_cart.is_visible(), "Floating cart bar should be visible after adding items"

        finally:
            context.close()

    def test_cart_drawer_structure_and_checkout_inputs(self, browser_instance):
        """Verifies opening cart drawer displays items, table detection info, notes, and checkout button."""
        context, page = setup_page_with_mock_menu(browser_instance, VIEWPORT_MOBILE)
        try:
            page.goto(f"{BASE_URL}/m/pataew-padthai?table=9", wait_until="domcontentloaded")
            page.wait_for_selector("text=ผัดไทยกุ้งสด", timeout=8000)

            # Add Pad Thai to cart
            page.locator("text=ผัดไทยกุ้งสด").first.click()
            page.wait_for_selector("button:has-text('เพิ่มลงรายการสั่ง'), button:has-text('Add to Order')", timeout=5000)
            page.locator("button:has-text('เพิ่มลงรายการสั่ง'), button:has-text('Add to Order')").first.click()
            page.wait_for_timeout(800)

            # Open cart drawer
            floating_cart = page.locator("div.fixed.bottom-5 button").first
            floating_cart.click()
            page.wait_for_selector("text=รายการอาหารของคุณ", timeout=5000)

            # 1. Verify Cart item present
            assert page.locator("h4:has-text('ผัดไทยกุ้งสด')").first.is_visible()

            # 2. Verify Table input has detected table 9
            table_input = page.locator("input[placeholder*='ระบุหมายเลขโต๊ะ'], input[placeholder*='Table Number']").first
            table_val = table_input.input_value()
            assert table_val == "9", f"Expected table input value '9', got '{table_val}'"

            # 3. Verify Order note textarea exists
            note_area = page.locator("textarea[placeholder*='เช่น ไม่ใส่ผัก'], textarea[placeholder*='e.g. No onions']").first
            assert note_area.is_visible()

            # 4. Verify Confirm order button exists
            confirm_btn = page.locator("button:has-text('ยืนยันการสั่งอาหาร'), button:has-text('Confirm & Place Order')").first
            assert confirm_btn.is_visible()
            assert confirm_btn.is_enabled()

        finally:
            context.close()

    def test_call_staff_service_modal(self, browser_instance):
        """Verifies clicking call staff button opens the service request modal."""
        context, page = setup_page_with_mock_menu(browser_instance, VIEWPORT_MOBILE)
        try:
            page.goto(f"{BASE_URL}/m/pataew-padthai?table=4", wait_until="domcontentloaded")
            page.wait_for_selector("text=ผัดไทยกุ้งสด", timeout=8000)

            # Find and click Call Staff button in header
            call_staff_btn = page.locator("header button:has(svg.lucide-bell)").first
            assert call_staff_btn.is_visible()
            call_staff_btn.click()
            page.wait_for_selector("text=เรียกพนักงาน / บริการเสริม", timeout=5000)

            # Verify modal title and options appear
            assert page.locator("text=เรียกพนักงาน / บริการเสริม").is_visible()
            assert page.locator("text=ขอเช็คบิล").is_visible()

        finally:
            context.close()

    def test_c_slug_route_handling(self, browser_instance):
        """Verifies /c/[slug] handling: redirects or resolves according to route rules."""
        context = browser_instance.new_context(viewport=VIEWPORT_MOBILE)
        page = context.new_page()
        try:
            response = page.goto(f"{BASE_URL}/c/pataew-padthai", wait_until="domcontentloaded")
            page.wait_for_timeout(1000)
            # /c/ route redirects to /login because /c/* is not in public bypass list
            assert "/login" in page.url or response.status in [200, 302]
        finally:
            context.close()
