'use strict';

const {createHash, randomBytes, randomInt} = require('node:crypto');
const {onCall, HttpsError} = require('firebase-functions/v2/https');
const {getFirestore} = require('firebase-admin/firestore');
const {coupon} = require('./growth');

const dayMs = 86400000;
const labels = {
  welcome: 'Welcome Reward',
  exclusive: 'Website Exclusive Price',
  mystery: 'Daily Mystery Deal',
  flash: 'Flash Sale',
  spin: 'Spin & Win',
  scratch: 'Digital Scratch Card',
  birthday: 'Birthday Reward',
  stamps: 'Digital Stamp Card',
  club: 'Pizza Club'
};
const numeric = {
  amount: [1, 500, 30], minimum: [99, 10000, 299], validity: [1, 30, 7],
  limit: [1, 10000, 50], membershipPrice: [1, 10000, 199], membershipDays: [7, 365, 30], stamps: [2, 20, 5], minimumPrize: [1, 500, 10]
};
const specialFields = {
  stamps: ['stamps'], club: ['membershipPrice', 'membershipDays'], spin: ['minimumPrize'], scratch: ['minimumPrize']
};
const scheduled = new Set(['exclusive', 'mystery', 'flash']);
const hash = value => createHash('sha256').update(value).digest('hex');
const fail = (message, code = 'failed-precondition') => { throw new HttpsError(code, message); };

function settingsFor(id, input) {
  const value = input || {};
  const result = {
    enabled: value.enabled === true,
    startsAt: value.startsAt ?? 0,
    endsAt: value.endsAt ?? 0,
    itemId: value.itemId ?? '',
    launchedAt: value.launchedAt ?? 0
  };
  for (const key of ['amount', 'minimum', 'validity', 'limit', ...(specialFields[id] || [])]) {
    const [low, high, fallback] = numeric[key];
    const n = value[key] ?? fallback;
    if (!Number.isSafeInteger(n) || n < low || n > high) fail('Invalid ' + key, 'invalid-argument');
    result[key] = n;
  }
  if (result.amount >= result.minimum || result.minimumPrize > result.amount) fail('Check the discount and minimum spend.', 'invalid-argument');
  if (![result.startsAt, result.endsAt].every(t => Number.isSafeInteger(t) && t >= 0 && t <= 8640000000000000)
      || (result.endsAt && result.endsAt <= result.startsAt)
      || (id === 'flash' && result.enabled && (!result.startsAt || !result.endsAt))) {
    fail('Check campaign start and end times.', 'invalid-argument');
  }
  if (typeof result.itemId !== 'string' || !/^[A-Za-z0-9_-]{0,80}$/.test(result.itemId)
      || (['exclusive', 'stamps'].includes(id) && result.enabled && !result.itemId)) fail('Enter a valid menu item ID.', 'invalid-argument');
  return result;
}

function indiaDate(now) {
  return new Date(now + 19800000).toISOString().slice(0, 10);
}

function validBirthday(value) {
  const date = new Date('2000-' + value + 'T00:00:00Z');
  return Number.isFinite(date.getTime()) && date.toISOString().slice(5, 10) === value;
}

function active(settings, now) {
  return settings.enabled && now >= settings.startsAt && (!settings.endsAt || now < settings.endsAt);
}

function completedOrders(snapshot, settings) {
  const after = Math.max(settings.startsAt, settings.launchedAt);
  return snapshot.docs.filter(doc => {
    const order = doc.data();
    return order.status === 'DELIVERED' && order.posReceipt?.state !== 'voided'
      && (order.createdAt?.toMillis() || 0) >= after
      && Number.isFinite(order.subtotal) && order.subtotal >= settings.minimum;
  });
}

function createMarketingFunctions(masterUid) {
  const marketingAdminV1 = onCall({region: 'us-central1'}, async req => {
    if (req.auth?.uid !== masterUid || req.auth?.token?.firebase?.sign_in_provider !== 'password') {
      fail('Master access required.', 'permission-denied');
    }
    const db = getFirestore();
    const config = db.collection('growthPrivate').doc('marketing');
    const metrics = db.collection('growthPrivate').doc('marketingMetrics');
    const storefront = db.collection('settings').doc('storefront');
    if (req.data?.action === 'group') {
      if (typeof req.data.enabled !== 'boolean') fail('Choose a group ordering setting.', 'invalid-argument');
      await storefront.set({groupOrderingEnabled: req.data.enabled}, {merge: true});
    } else if (req.data?.action === 'activateClub') {
      const {phone, receipt} = req.data;
      if (typeof phone !== 'string' || !/^\d{10}$/.test(phone)
          || typeof receipt !== 'string' || !/^[A-Za-z0-9-]{3,60}$/.test(receipt)) {
        fail('Enter a 10-digit phone number and payment reference.', 'invalid-argument');
      }
      const member = db.collection('marketingMembers').doc(hash(phone));
      const payment = db.collection('marketingClubPayments').doc(hash(receipt.toUpperCase()));
      await db.runTransaction(async tx => {
        const [current, prior, used] = await Promise.all([tx.get(config), tx.get(member), tx.get(payment)]);
        const s = settingsFor('club', current.data()?.club);
        const now = Date.now();
        if (!active(s, now)) fail('Pizza Club is not accepting memberships.');
        if (used.exists) {
          if (used.data().member === member.id) return;
          fail('This payment reference has already been used.', 'already-exists');
        }
        if (prior.data()?.clubExpiresAt > now) fail('This customer already has an active membership.');
        const clubExpiresAt = now + s.membershipDays * dayMs;
        tx.create(payment, {member: member.id, price: s.membershipPrice, expiresAt: clubExpiresAt});
        tx.set(member, {clubExpiresAt, clubPayment: payment.id}, {merge: true});
      });
    } else if (req.data?.action === 'save') {
      const id = req.data.id;
      if (!Object.hasOwn(labels, id)) fail('Unknown campaign.', 'invalid-argument');
      const settings = settingsFor(id, req.data.settings);
      if (['exclusive', 'stamps'].includes(id) && settings.enabled && !(await db.collection('menu').doc(settings.itemId).get()).exists) {
        fail('Publish the menu item in Master before enabling this offer.');
      }
      await db.runTransaction(async tx => {
        const previous = (await tx.get(config)).data()?.[id];
        settings.launchedAt = previous?.launchedAt || (settings.enabled ? Date.now() : 0);
        tx.set(config, {[id]: settings}, {merge: true});
      });
    } else if (req.data?.action !== 'get') {
      fail('Unknown action.', 'invalid-argument');
    }
    const [configSnap, metricsSnap, storefrontSnap] = await Promise.all([config.get(), metrics.get(), storefront.get()]);
    const campaigns = Object.entries(labels).map(([id, label]) => ({
      id, label, settings: settingsFor(id, configSnap.data()?.[id]), claims: metricsSnap.data()?.[id] || 0
    }));
    return {campaigns, groupOrderingEnabled: storefrontSnap.data()?.groupOrderingEnabled !== false};
  });

  const marketingCustomerV1 = onCall({region: 'us-central1', maxInstances: 5}, async req => {
    const token = req.auth?.token;
    if (token?.firebase?.sign_in_provider !== 'phone' || !/^\+91\d{10}$/.test(token.phone_number || '')) {
      fail('Verify your mobile number first.', 'unauthenticated');
    }
    const db = getFirestore();
    const phone = token.phone_number.slice(3);
    const now = Date.now();
    const date = indiaDate(now);
    const config = db.collection('growthPrivate').doc('marketing');
    const metrics = db.collection('growthPrivate').doc('marketingMetrics');
    const member = db.collection('marketingMembers').doc(hash(phone));
    const wallet = member.collection('rewards');
    const history = db.collection('orders').where('phone', '==', phone).select('status', 'createdAt', 'subtotal', 'posReceipt');
    if (req.data?.action === 'get') {
      const [configSnap, rewards, customer] = await Promise.all([
        config.get(), wallet.where('expiresAt', '>', now).orderBy('expiresAt', 'desc').limit(40).get(), member.get()
      ]);
      const campaigns = Object.entries(labels).map(([id, label]) => {
        const s = settingsFor(id, configSnap.data()?.[id]);
        return {id, label, active: active(s, now), minimum: s.minimum, goal: s.stamps || null, itemId: s.itemId};
      }).filter(campaign => campaign.active);
      const stamps = campaigns.find(campaign => campaign.id === 'stamps');
      if (stamps) {
        const eligible = completedOrders(await history.get(), settingsFor('stamps', configSnap.data()?.stamps));
        const used = await member.collection('stampOrders').get();
        const spent = new Set(used.docs.map(doc => doc.id));
        stamps.progress = eligible.filter(doc => !spent.has(doc.id)).length;
      }
      const club = campaigns.find(campaign => campaign.id === 'club');
      if (club) {
        const settings = settingsFor('club', configSnap.data()?.club);
        club.membershipPrice = settings.membershipPrice;
        club.membershipDays = settings.membershipDays;
        club.member = customer.data()?.clubExpiresAt > now;
      }
      return {campaigns, birthday: customer.data()?.birthday || null, rewards: rewards.docs.map(doc => doc.data())};
    }
    const id = req.data?.id;
    if (req.data?.action !== 'claim' || !Object.hasOwn(labels, id)) fail('Unknown campaign.', 'invalid-argument');

    return db.runTransaction(async tx => {
      const [configSnap, metricSnap, memberSnap] = await Promise.all([tx.get(config), tx.get(metrics), tx.get(member)]);
      const s = settingsFor(id, configSnap.data()?.[id]);
      const memberData = memberSnap.data() || {};
      if (!active(s, now)) fail('This campaign is currently unavailable.');

      let claimId = id;
      let prize = s.amount;
      let birthday;
      let stampRefs = [];
      if (id === 'welcome') {
        const orders = await tx.get(history);
        if (orders.docs.some(doc => doc.data().status !== 'CANCELLED')) fail('This reward is for your first order.');
      } else if (id === 'club') {
        if (!(memberData.clubExpiresAt > now) || !memberData.clubPayment) fail('An active Pizza Club membership is required.');
        claimId += '-' + memberData.clubPayment;
      } else if (id === 'birthday') {
        birthday = memberData.birthday || req.data.birthday;
        if (typeof birthday !== 'string' || !/^(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(birthday)
            || !validBirthday(birthday)) {
          fail('Enter a valid birthday.', 'invalid-argument');
        }
        if (date.slice(5) !== birthday) fail('Birthday rewards are available on your birthday.');
        claimId += '-' + date.slice(0, 4);
      } else if (id === 'scratch' || id === 'stamps') {
        const bucket = member.collection(id === 'stamps' ? 'stampOrders' : 'scratchOrders');
        const [orders, used] = await Promise.all([tx.get(history), tx.get(bucket)]);
        const spent = new Set(used.docs.map(doc => doc.id));
        const eligible = completedOrders(orders, s).filter(doc => !spent.has(doc.id)).sort((a,b) => a.id.localeCompare(b.id));
        const required = id === 'stamps' ? s.stamps : 1;
        if (eligible.length < required) fail('Complete ' + (required - eligible.length) + ' more qualifying order(s).');
        stampRefs = eligible.slice(0, required).map(doc => bucket.doc(doc.id));
        claimId += '-' + stampRefs[0].id;
      } else if (id === 'mystery' || id === 'spin') {
        claimId += '-' + date;
      } else if (scheduled.has(id)) {
        claimId += '-' + s.startsAt;
      }

      if (s.minimumPrize != null) prize = randomInt(s.minimumPrize, s.amount + 1);
      const ref = wallet.doc(claimId);
      const previous = await tx.get(ref);
      if (previous.exists) return previous.data();
      const count = metricSnap.data()?.[id] || 0;
      if (count >= s.limit) fail('This campaign has reached its claim limit.');
      const couponCode = 'MK' + randomBytes(12).toString('hex').toUpperCase();
      const expiresAt = Math.min(
        now + s.validity * dayMs,
        scheduled.has(id) && s.endsAt ? s.endsAt : Infinity,
        id === 'club' ? memberData.clubExpiresAt : Infinity
      );
      const reward = {id, label: labels[id], code: couponCode, amount: prize, expiresAt};
      const terms = coupon(phone, prize, s.minimum, expiresAt, id === 'welcome');
      if (['exclusive', 'stamps'].includes(id)) terms.requiredMenuItem = s.itemId;
      if (id === 'stamps') {
        terms.freeMenuItem = true;
        reward.freeItem = s.itemId;
      }
      tx.create(db.collection('coupons').doc(couponCode), terms);
      tx.create(ref, reward);
      for (const stamp of stampRefs) tx.create(stamp, {claimId});
      if (birthday && !memberData.birthday) tx.set(member, {birthday}, {merge: true});
      tx.set(metrics, {[id]: count + 1}, {merge: true});
      return reward;
    });
  });

  return {marketingAdminV1, marketingCustomerV1};
}

module.exports = {createMarketingFunctions};
