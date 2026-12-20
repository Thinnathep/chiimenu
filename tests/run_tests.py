import sys
import os
import time
import subprocess

if sys.platform == "win32":
    sys.stdout.reconfigure(encoding="utf-8")

def main():
    print("=" * 75)
    print("🥢 CHIIMENU AUTOMATED VERIFICATION SUITE (MILESTONE 2)")
    print("=" * 75)
    print("Test Suite Scope:")
    print("  1. Responsive Viewports (Mobile 375x667, iPad/Tablet 768x1024, Desktop 1440x900)")
    print("  2. Customer QR Dining Routes (/m/[shortCode], /c/[slug]), Table Detection, Cart, Checkout")
    print("  3. Merchant Portal Routes & Auth Redirection (/merchant/*, /admin/*, /login)")
    print("  4. API Health & Schema Contracts (orders: table_no & items; stores: line_user_id)")
    print("  5. Zero Regressions on Working Features (CRUD, PromptPay, SlipOK, AI, Push)")
    print("=" * 75)

    start_time = time.time()

    cmd = [
        sys.executable,
        "-m",
        "pytest",
        "tests/",
        "-v",
        "--tb=short"
    ]

    print(f"\n[EXEC] Running Command: {' '.join(cmd)}\n")

    result = subprocess.run(cmd, capture_output=True, text=True, encoding="utf-8")

    duration = time.time() - start_time

    print(result.stdout)
    if result.stderr:
        print("STDERR:")
        print(result.stderr)

    print("=" * 75)
    print(f"Test Execution Finished in {duration:.2f} seconds.")
    print(f"Exit Code: {result.returncode}")
    if result.returncode == 0:
        print("🎉 STATUS: 100% PASSED — ALL AUTOMATED VERIFICATIONS SUCCESSFUL!")
    else:
        print("❌ STATUS: TESTS FAILED!")
    print("=" * 75)

    return result.returncode

if __name__ == "__main__":
    sys.exit(main())
