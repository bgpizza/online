(() => {
  const byId = id => document.getElementById(id);
  const panel = byId('viewCustomers');
  if (!panel) return;
  const metrics = byId('masterCustomerMetrics');
  const demandRows = byId('masterDemandRows');
  const customerRows = byId('masterCustomerRows');
  const search = byId('masterInsightSearch');
  const filter = byId('masterInsightFilter');
  const sort = byId('masterInsightSort');
  const reset = byId('masterInsightReset');
  const status = byId('masterInsightStatus');
  const more = byId('masterInsightMore');
  const DAY = 86400000;
  const INDIA_OFFSET = 19800000;
  const excluded = new Set(['9874866964', '8240266267']);
  const currency = new Intl.NumberFormat('en-IN', {style:'currency', currency:'INR', maximumFractionDigits:2});
  const dateLabel = new Intl.DateTimeFormat('en-IN', {timeZone:'UTC', day:'numeric', month:'short', year:'numeric'});
  const dayLabel = new Intl.DateTimeFormat('en-IN', {timeZone:'UTC', weekday:'short', day:'numeric', month:'short'});
  const pageSize = 24;
  let limit = pageSize;
  let cachedOrders;
  let cachedDay;
  let summary;

  const dayNumber = time => Math.floor((time + INDIA_OFFSET) / DAY);
  const dateFor = day => new Date(day * DAY);
  const phoneFor = order => String(order.phone || '').replace(/\D/g, '').slice(-10);

  function summarize(orders, today) {
    const customers = new Map();
    const daily = new Map();
    let firstDay = Infinity;
    let completed = 0;
    let revenue = 0;

    for (const order of orders) {
      const phone = phoneFor(order);
      if (order.status !== 'DELIVERED' || excluded.has(phone)) continue;
      const millis = order.createdAt?.toMillis?.() ?? new Date(order.createdAt || NaN).getTime();
      if (!Number.isFinite(millis) || millis <= 0) continue;
      const day = dayNumber(millis);
      if (day > today) continue;
      completed++;
      const total = Number.isFinite(Number(BGRiderStop.payable(order))) ? Number(BGRiderStop.payable(order)) : 0;
      revenue += total;
      firstDay = Math.min(firstDay, day);
      daily.set(day, (daily.get(day) || 0) + 1);

      const id = phone.length === 10 ? phone : order.customerId;
      if (!id) continue;
      let row = customers.get(id);
      if (!row) {
        row = {lastTime:0, count:0, total:0, days:new Set(), items:new Map()};
        customers.set(id, row);
      }
      if (millis > row.lastTime) {
        row.lastTime = millis;
        row.name = String(order.name || 'Customer').trim() || 'Customer';
        row.phone = phone.length === 10 ? phone : '';
      }
      row.count++;
      row.total += total;
      row.days.add(day);
      for (const item of Array.isArray(order.items) ? order.items : []) {
        const name = typeof item?.name === 'string' ? item.name.trim() : '';
        if (name) row.items.set(name, (row.items.get(name) || 0) + (Number(item.qty) || 1));
      }
    }

    const rows = [...customers.values()].map(row => {
      const dates = [...row.days].sort((a, b) => a - b);
      const gaps = dates.slice(1).map((day, index) => day - dates[index]).sort((a, b) => a - b);
      const middle = Math.floor(gaps.length / 2);
      const gap = gaps.length >= 2 ? (gaps[middle] + gaps[Math.floor((gaps.length - 1) / 2)]) / 2 : null;
      const favourite = [...row.items].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]?.[0];
      const last = dates[dates.length - 1];
      return {...row, favourite, last, gap, due:gap === null ? null : last + Math.round(gap)};
    });
    return {rows, daily, firstDay, completed, revenue};
  }

  function forecast(day, today, summary) {
    const observations = [];
    for (let sample = day - 7; sample >= Math.max(today - 56, summary.firstDay); sample -= 7) {
      if (sample < today) observations.push(summary.daily.get(sample) || 0);
    }
    if (observations.length < 3) return ['Not enough history', '—', observations.length];
    const average = observations.reduce((total, count) => total + count, 0) / observations.length;
    const low = Math.min(...observations);
    const high = Math.max(...observations);
    return [Math.round(average), low === high ? String(low) : low + '–' + high, observations.length];
  }

  function tableRow(values) {
    const row = document.createElement('tr');
    for (const value of values) {
      const cell = document.createElement('td');
      if (typeof value === 'object') cell.append(value);
      else cell.textContent = value;
      row.append(cell);
    }
    return row;
  }

  function metric(label, value) {
    const card = document.createElement('div');
    const title = document.createElement('dt');
    const number = document.createElement('dd');
    title.textContent = label;
    number.textContent = value;
    card.append(title, number);
    return card;
  }

  function customerCard(row, today) {
    const card = document.createElement('li');
    card.className = 'customer-grid';
    const identity = document.createElement('div');
    identity.className = 'customer-identity';
    const initials = document.createElement('span');
    initials.className = 'customer-initials';
    initials.setAttribute('aria-hidden', 'true');
    initials.textContent = row.name.split(/\s+/).slice(0, 2).map(word => [...word][0]).join('').toLocaleUpperCase();
    const copy = document.createElement('div');
    const name = document.createElement('strong');
    name.textContent = row.name;
    copy.append(name);
    if (row.phone) {
      const mobile = document.createElement('a');
      mobile.href = 'tel:+91' + row.phone;
      mobile.textContent = '+91 ' + row.phone;
      copy.append(mobile);
    }
    identity.append(initials, copy);
    const stats = document.createElement('dl');
    stats.className = 'customer-stats';
    const reorder = row.due === null ? '—' : dateLabel.format(dateFor(row.due));
    const fields = [
      ['Orders', row.count], ['Total spent', currency.format(row.total)],
      ['Favourite item', row.favourite || '—'], ['Last order', dateLabel.format(dateFor(row.last))],
      ['Estimated reorder', reorder]
    ];
    for (const [label, value] of fields) {
      const field = document.createElement('div');
      const title = document.createElement('dt');
      const content = document.createElement('dd');
      title.textContent = label;
      content.textContent = value;
      if (label === 'Estimated reorder' && row.due !== null) {
        const cadence = document.createElement('small');
        cadence.textContent = 'Every ' + row.gap + ' days';
        content.append(cadence);
        field.classList.toggle('customer-reorder-due', row.due <= today);
      }
      field.append(title, content);
      stats.append(field);
    }
    card.append(identity, stats);
    return card;
  }

  function resetFilters() {
    search.value = '';
    filter.value = 'all';
    sort.value = 'recent';
    limit = pageSize;
  }

  window.clearCustomerInsights = () => {
    metrics.replaceChildren();
    demandRows.replaceChildren();
    customerRows.replaceChildren();
    resetFilters();
    cachedOrders = undefined;
    summary = undefined;
    status.textContent = '';
    more.hidden = true;
  };

  window.renderCustomerInsights = () => {
    if (!panel.classList.contains('active-view')) return;
    if (!lastOrdersSnapshot || masterOrderLoadFailed) {
      metrics.replaceChildren();
      demandRows.replaceChildren();
      customerRows.replaceChildren();
      more.hidden = true;
      status.textContent = masterOrderLoadFailed ? 'Could not load website orders.' : 'Loading website order history…';
      return;
    }
    const today = dayNumber(Date.now());
    if (cachedOrders !== currentOrders || cachedDay !== today) {
      cachedOrders = currentOrders;
      cachedDay = today;
      summary = summarize(currentOrders, today);
    }
    const repeat = summary.rows.filter(row => row.count > 1).length;
    const due = summary.rows.filter(row => row.due !== null && row.due <= today).length;
    metrics.replaceChildren(metric('Customers', summary.rows.length),
      metric('Repeat customers', repeat), metric('Estimated due to reorder', due),
      metric('Average completed order', summary.completed
        ? currency.format(summary.revenue / summary.completed) : '—'));
    demandRows.replaceChildren(...Array.from({length:7}, (_, index) => {
      const day = today + index + 1;
      return tableRow([dayLabel.format(dateFor(day)), ...forecast(day, today, summary)]);
    }));

    const needle = search.value.trim().toLowerCase();
    const phoneNeedle = /^[+\d\s().-]+$/.test(needle) ? needle.replace(/\D/g, '').replace(/^91(?=\d{10}$)/, '') : '';
    const compare = {
      recent: (a, b) => b.lastTime - a.lastTime,
      due: (a, b) => (a.due ?? Infinity) - (b.due ?? Infinity),
      spend: (a, b) => b.total - a.total,
      orders: (a, b) => b.count - a.count,
      name: (a, b) => a.name.localeCompare(b.name, 'en-IN')
    }[sort.value];
    const rows = summary.rows.filter(row => {
      if (filter.value === 'repeat' && row.count < 2) return false;
      if (filter.value === 'due' && (row.due === null || row.due > today)) return false;
      if (filter.value === 'new' && row.count !== 1) return false;
      return !needle || row.name.toLowerCase().includes(needle) || (phoneNeedle && row.phone.includes(phoneNeedle));
    }).sort((a, b) => compare(a, b) || b.lastTime - a.lastTime);
    customerRows.replaceChildren(...rows.slice(0, limit).map(row => customerCard(row, today)));
    status.textContent = rows.length ? Math.min(rows.length, limit) + ' of ' + rows.length + ' customers'
      : summary.rows.length ? 'No customers match these filters.' : 'No customers with completed website orders yet.';
    more.hidden = rows.length <= limit;
  };

  for (const control of [search, filter, sort]) {
    control.addEventListener(control === search ? 'input' : 'change', () => {
      limit = pageSize;
      if (control === filter && filter.value === 'due') sort.value = 'due';
      if (control === filter && filter.value !== 'due' && sort.value === 'due') sort.value = 'recent';
      window.renderCustomerInsights();
    });
  }
  reset.addEventListener('click', () => {
    resetFilters();
    window.renderCustomerInsights();
    search.focus();
  });
  more.addEventListener('click', () => {
    const firstNew = limit;
    limit += pageSize;
    window.renderCustomerInsights();
    const next = customerRows.children[firstNew];
    if (next) {
      next.tabIndex = -1;
      next.focus();
    }
  });
})();
