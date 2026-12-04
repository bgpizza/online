(function () {
  const minute = 60000;
  const day = 1440 * minute;
  const indiaOffset = 330 * minute;
  const interval = 15 * minute;
  const format = new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata', hour: 'numeric', minute: '2-digit', hour12: true
  });

  const dateFormat = new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', year: 'numeric'
  });
  const midnightInIndia = time => Math.floor((time + indiaOffset) / day) * day - indiaOffset;
  const prepTime = 30 * minute;
  const deliveryOn = (settings, now) => settings.enabled !== false
    && !(Number.isSafeInteger(settings.deliveryResumeAt) && settings.deliveryResumeAt > now);

  function shopHours(settings) {
    const asMinutes = (value, fallback) => {
      if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(value)) return fallback;
      const [hours, minutes] = value.split(':').map(Number);
      return hours * 60 + minutes;
    };
    return {
      opens: asMinutes(settings.shopOpensAt, 600),
      closes: asMinutes(settings.shopClosesAt, 1320)
    };
  }

  function shopIsOpen({opens, closes}, now) {
    const time = (now - midnightInIndia(now)) / minute;
    return closes < opens ? time >= opens || time < closes : time >= opens && time < closes;
  }

  function pickupSlots(settings, now) {
    if (settings.shopEnabled === false) return [];
    const hours = shopHours(settings);
    const midnight = midnightInIndia(now);
    const {opens, closes} = hours;
    const firstMinute = Math.max(opens + 30, 630);
    const resume = settings.shopEnabled !== true && Number.isSafeInteger(settings.deliveryResumeAt) && settings.deliveryResumeAt > now
      ? settings.deliveryResumeAt + prepTime : 0;
    const lastMinute = Math.min(closes < opens ? 1440 : closes, 1320);
    const slots = [];
    const addDay = start => {
      const earliest = Math.max(now + prepTime, start + firstMinute * minute, resume);
      const first = Math.ceil(earliest / interval) * interval;
      const last = start + lastMinute * minute;
      for (let slot = first; slot <= last; slot += interval) slots.push(slot);
    };
    addDay(midnight);
    if (!deliveryOn(settings, now) || !shopIsOpen(hours, now) || !slots.length) addDay(midnight + day);
    return slots;
  }

  function pickupAcceptanceDeadline(settings, now, slot) {
    if (deliveryOn(settings, now) && shopIsOpen(shopHours(settings), now) && midnightInIndia(slot) === midnightInIndia(now)) {
      return null;
    }
    return slot - prepTime + 2 * minute;
  }

  function pickupLabel(slot, includeDate = false) {
    if (!Number.isSafeInteger(slot) || slot <= 0 || slot > 8640000000000000) return '';
    return (includeDate ? dateFormat.format(slot) + ' · ' : '') + format.format(slot) + ' IST';
  }

  function deliveryTravelMinutes(routeMinutes) {
    return Number.isFinite(routeMinutes) && routeMinutes > 0 ? Math.ceil(routeMinutes) : 0;
  }

  function scheduledDeliverySlots(settings, now, routeMinutes) {
    if (settings.shopEnabled === false || !deliveryOn(settings, now)) return [];
    const {opens, closes} = shopHours(settings);
    const midnight = midnightInIndia(now);
    const travel = deliveryTravelMinutes(routeMinutes);
    const handling = (20 + travel) * minute;
    const first = Math.ceil(Math.max(now + Math.max(60 * minute, handling), midnight + opens * minute + handling) / interval) * interval;
    const last = midnight + (closes < opens ? 1440 : closes) * minute;
    const slots = [];
    for (let slot = first; slot < midnight + day && slot <= last; slot += interval) slots.push(slot);
    return slots;
  }

  function deliverySlotStillPossible(settings, now, slot, routeMinutes) {
    if (!Number.isSafeInteger(slot) || slot % interval !== 0 || settings.shopEnabled === false || !deliveryOn(settings, now)) return false;
    const {opens, closes} = shopHours(settings);
    const midnight = midnightInIndia(now);
    const handling = (20 + deliveryTravelMinutes(routeMinutes)) * minute;
    return slot >= Math.max(now, midnight + opens * minute) + handling
      && slot < midnight + day && slot <= midnight + (closes < opens ? 1440 : closes) * minute;
  }

  const api = {pickupSlots, pickupLabel, pickupAcceptanceDeadline, scheduledDeliverySlots, deliverySlotStillPossible};
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else window.BGPickup = api;
})();
