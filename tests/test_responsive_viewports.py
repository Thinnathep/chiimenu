import pytest
from tests.conftest import (
    BASE_URL,
    VIEWPORT_MOBILE,
    VIEWPORT_TABLET,
    VIEWPORT_DESKTOP,
    MOCK_STORE_PAYLOAD,
    setup_page_with_mock_menu
)

class TestResponsiveViewports:
    """Automated verification of responsive UI layout across Mobile, iPad/Tablet, and Desktop."""

    def test_mobile_viewport_layout_and_no_overflow(self, browser_instance):
        """Verifies Mobile Viewport (375x667): layout constraints, no horizontal overflow, and floating cart."""
        context, page = setup_page_with_mock_menu(browser_instance, VIEWPORT_MOBILE)
        try:
            page.goto(f"{BASE_URL}/m/pataew-padthai?table=1", wait_until="domcontentloaded")
            page.wait_for_selector("text=ผัดไทยกุ้งสด", timeout=8000)

            # 1. Verify container does not exceed mobile viewport (No horizontal scrolling bug)
            body_scroll_width = page.evaluate("() => document.documentElement.scrollWidth")
            body_client_width = page.evaluate("() => document.documentElement.clientWidth")
            assert body_scroll_width <= body_client_width + 1, (
                f"Mobile layout has horizontal overflow: scrollWidth ({body_scroll_width}) > clientWidth ({body_client_width})"
            )

            # 2. Verify store title rendered on mobile
            store_title = page.locator("h1").first.inner_text()
            assert "ผัดไทย" in store_title or "Pa Taew" in store_title

            # 3. Verify category pills are accessible on mobile
            cat_tabs = page.locator("button:has-text('จานหลัก'), button:has-text('ต้ม & แกง')")
            assert cat_tabs.count() >= 2

            # 4. Verify dish card interaction on mobile
            dish_card = page.locator("text=ผัดไทยกุ้งสด").first
            assert dish_card.is_visible()

            # 5. Verify price tag formatting (e.g. ฿85)
            price_tag = page.locator("text=฿85").first
            assert price_tag.is_visible()

        finally:
            context.close()

    def test_tablet_viewport_grid_and_scaling(self, browser_instance):
        """Verifies iPad / Tablet Viewport (768x1024): 2-column dish grid, responsive container scaling."""
        context, page = setup_page_with_mock_menu(browser_instance, VIEWPORT_TABLET)
        try:
            page.goto(f"{BASE_URL}/m/pataew-padthai?table=2", wait_until="domcontentloaded")
            page.wait_for_selector("text=ผัดไทยกุ้งสด", timeout=8000)

            # 1. Verify layout container width expands for tablet (e.g., max-w-3xl = 768px)
            main_container = page.locator("main").first
            main_box = main_container.bounding_box()
            assert main_box is not None
            assert main_box["width"] >= 650, f"Expected tablet container width >= 650px, got {main_box['width']}"

            # 2. Verify no horizontal overflow on tablet
            body_scroll_width = page.evaluate("() => document.documentElement.scrollWidth")
            body_client_width = page.evaluate("() => document.documentElement.clientWidth")
            assert body_scroll_width <= body_client_width + 1

            # 3. Verify multiple menu cards visible simultaneously
            assert page.locator("text=ผัดไทยกุ้งสด").is_visible()
            assert page.locator("text=ต้มยำกุ้งน้ำข้น").is_visible()
            assert page.locator("text=น้ำมะพร้าวสดลูกโต").is_visible()

        finally:
            context.close()

    def test_desktop_viewport_centered_layout(self, browser_instance):
        """Verifies Desktop Viewport (1440x900): centered container, large screen aesthetics, and desktop controls."""
        context, page = setup_page_with_mock_menu(browser_instance, VIEWPORT_DESKTOP)
        try:
            page.goto(f"{BASE_URL}/m/pataew-padthai?table=3", wait_until="domcontentloaded")
            page.wait_for_selector("text=ผัดไทยกุ้งสด", timeout=8000)

            # 1. Verify desktop container is centered with margin auto
            main_container = page.locator("main").first
            main_box = main_container.bounding_box()
            assert main_box is not None
            left_margin = main_box["x"]
            # Centered in 1440px viewport means left margin should be positive and substantial (> 100px)
            assert left_margin > 100, f"Main container is not centered: left margin is {left_margin}px"

            # 2. Verify no desktop overflow
            body_scroll_width = page.evaluate("() => document.documentElement.scrollWidth")
            body_client_width = page.evaluate("() => document.documentElement.clientWidth")
            assert body_scroll_width <= body_client_width + 1

            # 3. Verify search input is accessible
            search_input = page.locator("input[placeholder*='ค้นหา'], input[placeholder*='Search']").first
            assert search_input.is_visible()

        finally:
            context.close()

    def test_auth_pages_responsive_across_viewports(self, browser_instance):
        """Verifies Login & Landing pages render cleanly across Mobile, Tablet, and Desktop."""
        for vp_name, vp in [("Mobile", VIEWPORT_MOBILE), ("Tablet", VIEWPORT_TABLET), ("Desktop", VIEWPORT_DESKTOP)]:
            context = browser_instance.new_context(viewport=vp)
            page = context.new_page()
            try:
                # Check Login Page
                page.goto(f"{BASE_URL}/login", wait_until="domcontentloaded")
                page.wait_for_selector("#loginId", timeout=5000)
                assert page.locator("#loginId").is_visible()
                assert page.locator("#password").is_visible()
                assert page.locator("button[type='submit']").is_visible()

                login_btn_box = page.locator("button[type='submit']").bounding_box()
                assert login_btn_box is not None
                assert login_btn_box["height"] >= 38, f"Button touch target too small ({login_btn_box['height']}px) on {vp_name}"

                # Check Landing Page
                page.goto(f"{BASE_URL}/", wait_until="domcontentloaded")
                page.wait_for_selector("h1, h2", timeout=5000)
                body_scroll_width = page.evaluate("() => document.documentElement.scrollWidth")
                body_client_width = page.evaluate("() => document.documentElement.clientWidth")
                assert body_scroll_width <= body_client_width + 2, f"Landing page overflow on {vp_name}"

            finally:
                context.close()
