# Customer growth rollout

Referral and Comeback controls are in Master → Promotions → Growth & Marketing. Use Customer campaigns for Welcome Reward, Website Exclusive Price, Daily Mystery Deal, Flash Sale, Spin & Win, Digital Scratch Card, Birthday Reward, Digital Stamp Card, Pizza Club, and shared cart links.

New reward campaigns start disabled. Group Ordering preserves the existing shared-link flow and now has a Master switch. It shares selections without a live collaborative cart. Pizza Club uses manual payment confirmation and activation in Master. One member coupon is available per paid membership period.

Website Exclusive Price applies a coupon to a configured menu item at checkout. A stamp reward covers one qualifying item’s verified base price. Add-ons stay payable. Website orders retain the total and coupon fields consumed by the POS bridge. Counter-sale rewards and POS membership management require separate integration.

Before merging, test the Firebase callable functions and rules in an emulator and run checkout regressions on delivery, takeaway, scheduling, inventory, original coupons and generated coupons. Verify transaction retries, simultaneous claims, cancellations, expired rewards, mobile verification and order completion. Verify the actual POS import and billing flow with a discounted website order. The deploy workflow includes the growth functions for rollout after review.
