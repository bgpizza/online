# Growth pilot — draft rollout
Implemented in this branch: phone-verified referral invite/claim, completed-order referral reward, customer-initiated comeback claim, private reward wallet, Master settings and counters. Both campaigns default OFF. Existing checkout's single-coupon, recipient, minimum-order and usage validation is reused.
 
Before production:
- Confirm the live checkout calls couponCheckoutV1 for all reward orders; verify order status and subtotal are server-authoritative. Confirm terminal status and timestamps with real order records, without exposing customer data.
- Run Firebase emulator tests for self-referral, duplicate and concurrent claims, canceled and repeated completion events, expired coupons, cross-account access, and existing coupon/stock/checkout regression. Check phone sign-in, account page, master controls and WhatsApp link on mobile.
- Verify existing private collections have no client read/write grants. Review coupon revocation/refunds and expired reward display.
- Add the three new exports to the explicit Firebase deploy allowlist only after tests pass. No live deployment in this draft.
- Set a small pilot cap and review contribution margin. Existing issued coupons remain redeemable until expiry if new claims are paused.
- Phase 2: stamp card and exclusive combos (stock-aware free item rather than unrestricted coupon), POS integration, automatic consent-based reminders, abandoned-cart events and recovery, analytics, birthday and paid subscriptions. These are not implemented here.
