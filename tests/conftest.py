import pytest
import json
from playwright.sync_api import sync_playwright

BASE_URL = "http://127.0.0.1:3000"

VIEWPORT_MOBILE = {"width": 375, "height": 667}
VIEWPORT_TABLET = {"width": 768, "height": 1024}
VIEWPORT_DESKTOP = {"width": 1440, "height": 900}

MOCK_STORE_PAYLOAD = {
    "success": True,
    "store": {
        "id": "store-gtm-pataew-001",
        "name": "ป้าแต๋ว ผัดไทย (Pa Taew Pad Thai)",
        "name_en": "Pa Taew Pad Thai",
        "name_zh": "帕淘泰式炒河粉",
        "slug": "pataew-padthai",
        "is_active": True,
        "default_language": "th",
        "promptpay_number": "0962386554",
        "address": "ถ.พหลโยธิน ต.เวียง อ.เมือง จ.เชียงราย",
        "address_en": "Phaholyothin Rd., Wiang, Mueang, Chiang Rai",
        "address_zh": "清莱府城市中央路",
        "description": "ผัดไทยเตาถ่านสูตรโบราณ รสชาติต้นตำรับกว่า 30 ปี",
        "description_en": "Traditional charcoal-fired Pad Thai with authentic recipe for over 30 years",
        "description_zh": "30年传承正宗炭火炒河粉"
    },
    "categories": [
        {"id": "cat-main", "store_id": "store-gtm-pataew-001", "name_th": "จานหลัก", "name_en": "Main Dishes", "name_zh": "招牌主菜", "sort_order": 1, "is_active": True},
        {"id": "cat-soup", "store_id": "store-gtm-pataew-001", "name_th": "ต้ม & แกง", "name_en": "Soups & Curries", "name_zh": "汤与咖喱", "sort_order": 2, "is_active": True},
        {"id": "cat-drink", "store_id": "store-gtm-pataew-001", "name_th": "เครื่องดื่ม", "name_en": "Beverages", "name_zh": "特色饮品", "sort_order": 3, "is_active": True}
    ],
    "menuItems": [
        {
            "id": "item-padthai-shrimp",
            "store_id": "store-gtm-pataew-001",
            "category_id": "cat-main",
            "name_th": "ผัดไทยกุ้งสด",
            "name_en": "Pad Thai with Fresh Shrimp",
            "name_zh": "鲜虾泰式炒河粉",
            "description_th": "ผัดไทยเส้นจันท์เหนียวนุ่ม ผัดเตาถ่านใส่กุ้งสดตัวโตและเต้าหู้เหลือง",
            "description_en": "Chewy rice noodles stir-fried on charcoal stove with jumbo fresh prawns",
            "description_zh": "经典炭火鲜虾泰式炒河粉，配大虾与嫩豆腐",
            "price": 85,
            "is_available": True,
            "is_spicy": True,
            "is_featured": True,
            "sort_order": 1,
            "menu_item_allergens": [{"allergens": {"name_th": "กุ้ง (Crustaceans)", "icon": "🦐"}}],
            "menu_item_customizations": [
                {
                    "customization_groups": {
                        "id": "group-noodles",
                        "name_th": "เลือกประเภทเส้น",
                        "name_en": "Choose Noodle Type",
                        "name_zh": "面条种类",
                        "is_required": False,
                        "customization_options": [
                            {"id": "opt-chan", "name_th": "เส้นจันท์ (ดั้งเดิม)", "name_en": "Chanthaburi Noodle", "name_zh": "传统尖竹汶米粉", "price_delta": 0},
                            {"id": "opt-glass", "name_th": "วุ้นเส้น", "name_en": "Glass Noodles", "name_zh": "粉丝", "price_delta": 10}
                        ]
                    }
                }
            ]
        },
        {
            "id": "item-tomyum-goong",
            "store_id": "store-gtm-pataew-001",
            "category_id": "cat-soup",
            "name_th": "ต้มยำกุ้งน้ำข้น",
            "name_en": "Creamy Tom Yum Goong",
            "name_zh": "浓汤冬阴功虾汤",
            "description_th": "ต้มยำกุ้งแม่น้ำน้ำข้น รสจัดจ้านถึงเครื่องสมุนไพรสด",
            "description_en": "Spicy and sour soup with river prawns and aromatic lemongrass",
            "description_zh": "泰式经典浓汤冬阴功河虾汤，酸辣浓郁",
            "price": 160,
            "is_available": True,
            "is_spicy": True,
            "is_featured": True,
            "sort_order": 2,
            "menu_item_allergens": [{"allergens": {"name_th": "กุ้ง", "icon": "🦐"}}],
            "menu_item_customizations": []
        },
        {
            "id": "item-coconut-juice",
            "store_id": "store-gtm-pataew-001",
            "category_id": "cat-drink",
            "name_th": "น้ำมะพร้าวสดลูกโต",
            "name_en": "Fresh Aromatic Coconut",
            "name_zh": "原只新鲜香水椰青",
            "description_th": "น้ำมะพร้าวน้ำหอมแท้ 100% หวานชื่นใจ เสิร์ฟทั้งลูกพร้อมเนื้อ",
            "description_en": "100% pure fragrant young coconut juice served chilled with fresh pulp",
            "description_zh": "100%原味香水椰子，甘甜爽口带椰肉",
            "price": 55,
            "is_available": True,
            "is_spicy": False,
            "is_featured": False,
            "sort_order": 3,
            "menu_item_allergens": [],
            "menu_item_customizations": []
        }
    ]
}

@pytest.fixture(scope="session")
def base_url():
    return BASE_URL

@pytest.fixture(scope="session")
def mock_store_data():
    return MOCK_STORE_PAYLOAD

@pytest.fixture(scope="session")
def browser_instance():
    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)
        yield browser
        browser.close()

def setup_page_with_mock_menu(browser, viewport, store_data=MOCK_STORE_PAYLOAD):
    context = browser.new_context(viewport=viewport)
    page = context.new_page()
    page.route("**/api/menu/**", lambda route: route.fulfill(
        status=200,
        content_type="application/json",
        json=store_data
    ))
    return context, page
