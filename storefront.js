(() => {
  const input = document.getElementById('promoCode');
  const apply = document.getElementById('promoApply');
  const remove = document.getElementById('promoRemove');
  const status = document.getElementById('promoStatus');
  let applied = null;
  let revision = 0;

  const refresh = () => renderCheckoutOrderSummary();
  const setCode = code => {
    revision++;
    applied = null;
    input.value = code;
    status.textContent = '';
    remove.hidden = !input.value.trim();
    refresh();
  };
  const callable = (order) => firebase.app().functions('us-central1').httpsCallable(order?.deliveryAt != null?'scheduledDeliveryCheckoutV1':'couponCheckoutV1', {timeout:20000});
  window.BGCheckoutCoupon = {
    current(key) {
      if (applied && applied.key !== key) {
        applied = null;
        remove.hidden = !input.value.trim();
        status.textContent = 'Cart or delivery location changed. Apply your code again.';
      }
      return applied;
    },
    hasCode: () => Boolean(input.value.trim()),
    reset: () => setCode(''),
    submit: async (coupon, order) => (await callable(order)({
      code:coupon.code, order, expectedDiscount:coupon.discount, installationId:coupon.installationId ?? null
    })).data
  };
  input.addEventListener('input', () => setCode(input.value.toUpperCase()));
  input.addEventListener('keydown', event => {
    if (event.key === 'Enter') {
      event.preventDefault();
      apply.click();
    }
  });
  remove.addEventListener('click', () => setCode(''));
  apply.addEventListener('click', async () => {
    const code = input.value.trim().toUpperCase();
    setCode(code);
    if (!/^[A-Z0-9-][A-Z0-9_-]{0,31}$/.test(code)) {
      status.textContent = 'Enter a valid coupon code.';
      return;
    }
    const {items, subtotal, location, orderType, key} = checkoutCouponCart();
    if (!items.length) {
      status.textContent = 'Add items to your cart first.';
      return;
    }
    const attempt = revision;
    apply.disabled = true;
    status.textContent = 'Checking coupon…';
    try {
      await window.customerAuthReady;
      if (!window.auth?.currentUser?.phoneNumber) {
        status.textContent = 'Verify your mobile number, then apply your coupon.';
        await window.BakeGrillCustomerAccount?.requestCheckoutOtp?.();
        return;
      }
      const installationId = await window.BGAppInstallation?.forCheckout() ?? null;
      const {data} = await callable()({code, items, subtotal, location, orderType, installationId});
      if (attempt !== revision) return;
      applied = {...data, key, installationId};
      remove.hidden = false;
      status.textContent = code + ' applied · You save ' + money(data.discount);
      refresh();
    } catch (error) {
      if (attempt === revision) status.textContent = ['functions/failed-precondition', 'functions/unavailable'].includes(error.code)
        ? error.message : 'Coupon verification is unavailable. Try again.';
    } finally {
      apply.disabled = false;
    }
  });

  const view = document.getElementById('viewCoupons');
  const suggestions = document.getElementById('couponSuggestions');
  const close = document.getElementById('closeCoupons');
  const list = document.getElementById('couponSuggestionList');
  const suggestionStatus = document.getElementById('couponSuggestionStatus');
  let suggestionRevision = 0;
  function closeSuggestions(restoreFocus = false) {
    suggestionRevision++;
    suggestions.hidden = true;
    view.setAttribute('aria-expanded', 'false');
    if (restoreFocus) view.focus();
  }
  close.addEventListener('click', () => closeSuggestions(true));
  view.addEventListener('click', async () => {
    if (!suggestions.hidden) { closeSuggestions(); return; }
    const attempt = ++suggestionRevision;
    suggestions.hidden = false;
    view.setAttribute('aria-expanded', 'true');
    list.replaceChildren();
    suggestionStatus.textContent = 'Finding offers for your order…';
    const {items, subtotal, location, orderType, key} = checkoutCouponCart();
    try {
      await window.customerAuthReady;
      if (attempt !== suggestionRevision) return;
      if (!window.auth?.currentUser?.phoneNumber) {
        suggestionStatus.textContent = 'Verify your mobile number, then reopen View coupons.';
        await window.BakeGrillCustomerAccount?.requestCheckoutOtp?.();
        return;
      }
      if (!items.length) { suggestionStatus.textContent = 'Add items to see available coupons.'; return; }
      const installationId = await window.BGAppInstallation?.forCheckout() ?? null;
      const {data} = await callable()({suggestions:true, items, subtotal, location, orderType, installationId});
      if (attempt !== suggestionRevision) return;
      if (key !== checkoutCouponCart().key) { suggestionStatus.textContent = 'Cart changed. Reopen View coupons for current offers.'; return; }
      const offers = data?.coupons ?? [];
      suggestionStatus.textContent = offers.length ? 'One coupon per order.' : 'No suggested coupons for this order. You can still enter a code above.';
      offers.forEach((offer, index) => {
        const card = document.createElement('article');
        const title = document.createElement('strong');
        title.textContent = offer.code;
        const detail = document.createElement('p');
        card.append(title, detail);
        if (offer.remaining) {
          detail.textContent = 'Add ' + money(offer.remaining) + ' to ' + (offer.offerValue ? 'save ' + money(offer.offerValue) : 'unlock this offer');
          const progress = document.createElement('progress');
          progress.max = offer.minimum;
          progress.value = data.subtotal;
          progress.setAttribute('aria-label', 'Minimum spend progress');
          card.append(progress);
        } else {
          detail.textContent = (index === 0 ? 'Best for this order · ' : '') + 'Save ' + money(offer.discount);
          const button = document.createElement('button');
          button.type = 'button';
          button.textContent = 'Apply';
          button.setAttribute('aria-label', 'Apply ' + offer.code);
          button.addEventListener('click', () => {
            if (checkoutCouponCart().key !== key) {
              list.replaceChildren();
              suggestionStatus.textContent = 'Cart changed. Reopen View coupons for current offers.';
              return;
            }
            setCode(offer.code);
            closeSuggestions();
            input.focus();
            apply.click();
          });
          card.append(button);
        }
        list.append(card);
      });
    } catch {
      if (attempt === suggestionRevision) suggestionStatus.textContent = 'Could not load suggestions. You can still enter a code above.';
    }
  });

  const hero = document.getElementById('storefrontHero');
  const carousel = document.querySelector('.hero-carousel');
  const section = document.getElementById('storefrontOffers');
  const cards = document.getElementById('storefrontCards');
  function safeImage(url) {
    try {
      const parsed = new URL(url);
      return parsed.protocol === 'https:' && parsed.hostname === 'firebasestorage.googleapis.com' ? parsed.href : '';
    } catch { return ''; }
  }
  function imageFor(media) {
    const image = new Image();
    image.alt = media.title || '';
    image.decoding = 'async';
    return image;
  }
  let heroVersion = 0;
  let headerLoaded = false;
  function updateHeroVisibility() {
    const showHeader = headerLoaded && !carousel.hasAttribute('data-custom-slides');
    hero.hidden = !showHeader;
    carousel.hidden = showHeader;
  }
  carousel.addEventListener('hero-slides-updated', updateHeroVisibility);
  window.db?.collection('settings').doc('storefront').onSnapshot(snap => {
    const media = snap.data() || {};
    const version = ++heroVersion;
    const header = safeImage(media.header?.url);
    if (header) {
      const image = imageFor(media.header);
      image.onload = () => {
        if (version !== heroVersion) return;
        hero.replaceChildren(image);
        headerLoaded = true;
        updateHeroVisibility();
      };
      image.onerror = () => {
        if (version !== heroVersion) return;
        headerLoaded = false;
        updateHeroVisibility();
      };
      image.src = header;
    } else {
      headerLoaded = false;
      updateHeroVisibility();
    }
    cards.replaceChildren();
    for (const slot of ['offer', 'coupon']) {
      const item = media[slot];
      const url = safeImage(item?.url);
      if (!url) continue;
      const card = document.createElement('article');
      const image = imageFor(item);
      image.loading = 'lazy';
      image.src = url;
      card.append(image);
      const title = document.createElement('strong');
      title.textContent = item.title;
      card.append(title);
      if (slot === 'coupon' && /^[A-Z0-9-][A-Z0-9_-]{0,31}$/.test(item.code)) {
        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = 'Use code ' + item.code;
        button.addEventListener('click', async () => {
          setCode(item.code);
          await openCheckout();
          if (document.getElementById('checkoutModal').getAttribute('aria-hidden') === 'false') input.focus();
        });
        card.append(button);
      }
      cards.append(card);
    }
    section.hidden = !cards.childElementCount;
  }, error => console.warn('Storefront settings:', error));
})();
