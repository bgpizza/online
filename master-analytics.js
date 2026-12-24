(() => {
  const q = id => document.getElementById(id);
  const panel = q('bgAnalytics');
  if (!panel) return;

  const number = new Intl.NumberFormat('en-IN', {maximumFractionDigits: 1});
  const money = new Intl.NumberFormat('en-IN', {style: 'currency', currency: 'INR'});
  const time = new Intl.DateTimeFormat('en-IN', {timeStyle: 'medium', timeZone: 'Asia/Kolkata'});
  const date = new Intl.DateTimeFormat('en-IN', {day: 'numeric', month: 'short', timeZone: 'UTC'});
  const metrics = [['Users', 0], ['Cart actions', 1], ['Checkout starts', 2], ['Sessions', 5]];
  let rows = [];
  let inFlight = false;
  let pending = false;

  function element(tag, value) {
    const node = document.createElement(tag);
    node.textContent = value;
    return node;
  }

  function cards(id, entries) {
    q(id).replaceChildren(...entries.map(([label, value]) => {
      const card = document.createElement('div');
      card.append(element('small', label), element('strong', value));
      return card;
    }));
  }

  function renderBreakdown() {
    const sort = q('bgAnalyticsSort').value;
    const dimension = q('bgAnalyticsDimension').value;
    const sorted = [...rows].sort((a, b) => sort === 'label'
      ? a.label.localeCompare(b.label)
      : Number(b.values[sort]) - Number(a.values[sort]) || a.label.localeCompare(b.label));
    const output = sorted.map(row => {
      const tr = document.createElement('tr');
      const label = dimension === 'date' && /^\d{8}$/.test(row.label)
        ? date.format(new Date(row.label.replace(/^(\d{4})(\d\d)(\d\d)$/, '$1-$2-$3')))
        : row.label;
      const name = element('th', label);
      name.scope = 'row';
      tr.append(name, ...metrics.map(([,i]) => element('td', row.values[i] ?? '—')));
      return tr;
    });
    if (!output.length) {
      const tr = document.createElement('tr');
      const cell = element('td', 'No traffic segments available for this selection.');
      cell.colSpan = metrics.length + 1;
      tr.append(cell);
      output.push(tr);
    }
    q('bgAnalyticsRows').replaceChildren(...output);
    q('bgAnalyticsExport').disabled = !rows.length;
  }

  function renderTraffic(data) {
    const values = data.totals === null ? null : data.totals?.[0]?.values ?? [];
    const count = index => values === null ? '—' : number.format(Number(values[index] || 0));
    cards('bgAnalyticsCards', metrics.map(([name, index]) => [name, count(index)]));
    q('bgAnalyticsLive').textContent = data.live == null ? 'Unavailable' : data.live[0]?.values[0] || '0';
    q('bgAnalyticsLegacy').textContent = values === null ? 'GA4 purchase data unavailable.'
      : count(3) + ' historical purchase events · ' + money.format(Number(values[4] || 0)) +
        '. These events could count an order at submission.';
    const sessions = Number(values?.[5]);
    const per100 = index => sessions > 0 ? number.format(Number(values[index] || 0) * 100 / sessions) : '—';
    cards('bgBehaviourRates', [
      ['Cart actions per 100 sessions', per100(1)],
      ['Checkout starts per 100 sessions', per100(2)]
    ]);
    const stages = [metrics[3], metrics[1], metrics[2]];
    const maximum = Math.max(1, ...stages.map(([,i]) => Number(values?.[i] || 0)));
    q('bgAnalyticsFunnel').hidden = values === null;
    q('bgAnalyticsFunnel').replaceChildren(...stages.map(([label, i]) => {
      const card = document.createElement('div');
      const bar = document.createElement('progress');
      bar.max = maximum;
      bar.value = Number(values?.[i] || 0);
      bar.setAttribute('aria-label', label);
      card.append(element('span', label), element('strong', count(i)), bar);
      return card;
    }));
    rows = data.breakdown || [];
    renderBreakdown();
  }

  async function refresh() {
    if (!q('viewAnalytics').classList.contains('active-view') || !firebase.auth().currentUser) return;
    if (inFlight) {
      pending = true;
      return;
    }
    inFlight = true;
    q('bgAnalyticsStatus').textContent = 'Loading analytics…';
    const filters = () => ({days: Number(q('bgAnalyticsDays').value), dimension: q('bgAnalyticsDimension').value});
    const selection = filters();
    const isCurrent = () => JSON.stringify(selection) === JSON.stringify(filters());
    try {
      const {data} = await firebase.functions().httpsCallable('masterAnalyticsV1')(selection);
      if (!isCurrent()) return;
      renderTraffic(data);
      if (data.live === null || data.totals === null || data.breakdown === null) {
        q('bgAnalyticsStatus').textContent = 'Some GA4 reports are unavailable.';
      } else {
        q('bgAnalyticsStatus').textContent = 'Updated ' + time.format(new Date(data.updatedAt)) + ' IST';
      }
    } catch {
      if (!isCurrent()) return;
      renderTraffic({live: null, totals: null, breakdown: null});
      q('bgAnalyticsStatus').textContent = 'GA4 unavailable. Website order results can still load independently.';
    } finally {
      inFlight = false;
      if (pending) {
        pending = false;
        refresh();
      }
    }
  }

  window.renderAnalyticsOrderTotals = () => {
    if (!q('viewAnalytics').classList.contains('active-view')) return;
    const recent=q('bgRecentOrders'),note=q('bgRecentNote');
    if(recent && (!lastOrdersSnapshot||masterOrderLoadFailed)){
      recent.replaceChildren();
      note.textContent=masterOrderLoadFailed?'Order records unavailable.':'Waiting for order records…';
    }else if(recent){
      const now=Date.now(), customers=new Set();
      let placed=0, cancelled=0, delivered=0, active=0;
      for(const order of currentOrders){
        const ts=order.createdAt?.toMillis?.()??new Date(order.createdAt||NaN).getTime();
        if(!(ts>now-1800000&&ts<=now))continue;
        placed++;
        if(order.status==='CANCELLED')cancelled++;
        else if(order.status==='DELIVERED')delivered++;
        else active++;
        if(order.uid||order.customerUid)customers.add(order.uid||order.customerUid);
      }
      const rows=[['Placed',placed],['In progress',active],['Completed',delivered],['Cancelled',cancelled]];
      if(customers.size)rows.push(['Known buyers',customers.size]);
      cards('bgRecentOrders',rows);
      for(const card of recent.children){
        card.style.cssText='display:grid;gap:5px;background:#103c30;color:white;padding:15px;border-radius:16px';
        card.lastChild.style.cssText='font-size:24px;color:white';
        card.firstChild.style.color='#ffda84';
      }
      note.textContent='Orders placed in this window · '+time.format(new Date(now))+' IST · independent of period filter';
    }
    if (!lastOrdersSnapshot) {
      q('bgOrderResults').textContent = masterOrderLoadFailed ? 'Order records unavailable.' : 'Loading order records…';
      q('bgOrderTrend').replaceChildren();
      return;
    }
    const day = 86400000;
    const indiaOffset = 19800000;
    const dayOf = millis => Math.floor((millis + indiaOffset) / day);
    const today = dayOf(Date.now());
    const days = Number(q('bgAnalyticsDays').value);
    const start = today - days + 1;
    const trend = Array.from({length: days}, (_, i) => ({date: date.format(new Date((start + i) * day)), placed: 0, completed: 0}));
    let placed = 0, cancelled = 0, completed = 0, sales = 0, takeaway = 0, delivery = 0;
    for (const order of currentOrders) {
      const placedAt = order.createdAt?.toMillis?.() ?? new Date(order.createdAt || NaN).getTime();
      const bucket = trend[dayOf(placedAt) - start];
      if (!bucket) continue;
      placed++;
      bucket.placed++;
      if (order.orderType === 'takeaway') takeaway++;
      if (String(order.orderType).toLowerCase() === 'delivery') delivery++;
      if (order.status === 'CANCELLED') cancelled++;
      if (order.status === 'DELIVERED') {
        completed++;
        bucket.completed++;
        sales += Number(BGRiderStop.payable(order)) || 0;
      }
    }
    cards('bgOrderResults', [
      ['Placed', placed], ['Cancelled', cancelled], ['Delivered / collected', completed],
      ['Completed sales', money.format(sales)], ['Average completed order', completed ? money.format(sales / completed) : '—'],
      ['Delivery orders', delivery], ['Takeaway orders', takeaway]
    ]);
    const max = Math.max(1, ...trend.map(row => row.placed));
    q('bgOrderTrend').replaceChildren(...trend.map(row => {
      const line = element('div', '');
      line.append(element('span', row.date));
      const bar = document.createElement('progress');
      bar.max = max;
      bar.value = row.placed;
      bar.setAttribute('aria-label', row.date + ' orders placed');
      line.append(bar, element('span', row.placed + ' placed · ' + row.completed + ' completed'));
      return line;
    }));
  };

  window.addEventListener('bgAnalyticsOpen', () => {
    window.renderAnalyticsOrderTotals();
    refresh();
  });
  q('bgAnalyticsDays').addEventListener('change', window.renderAnalyticsOrderTotals);
  for (const id of ['bgAnalyticsDays', 'bgAnalyticsDimension']) q(id).addEventListener('change', () => {
    rows = [];
    renderBreakdown();
    refresh();
  });
  q('bgAnalyticsSort').addEventListener('change', renderBreakdown);
  q('bgAnalyticsRefresh').addEventListener('click', refresh);
  q('bgAnalyticsExport').addEventListener('click', () => {
    if (!rows.length) return;
    const csv = [['Segment', ...metrics.map(([label]) => label)], ...rows.map(row =>
      [row.label, ...metrics.map(([,index]) => row.values[index] ?? '')])]
      .map(row => row.map(value => '"' + String(value).replace(/^[\s]*[=+@-]/, "'$&").replace(/"/g, '""') + '"').join(',')).join('\n');
    const url = URL.createObjectURL(new Blob(['\ufeff', csv], {type: 'text/csv;charset=utf-8'}));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'bake-grill-analytics.csv';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });
  setInterval(() => { if (!document.hidden && firebase.auth().currentUser) { window.renderAnalyticsOrderTotals(); refresh(); } }, 60000);
})();
