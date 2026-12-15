(() => {
  const panel = document.getElementById('viewDashboard');
  const report = document.getElementById('masterDashboard');
  const period = document.getElementById('overviewPeriod');
  const status = document.getElementById('overviewReportStatus');
  const queue = [...document.querySelectorAll('#overviewQueue button')];
  const number = new Intl.NumberFormat('en-IN');
  const currency = new Intl.NumberFormat('en-IN', {style:'currency', currency:'INR', maximumFractionDigits:2});
  const headingDate = new Intl.DateTimeFormat('en-IN', {timeZone:'Asia/Kolkata', weekday:'long', day:'numeric', month:'long', year:'numeric'});
  const shortDate = new Intl.DateTimeFormat('en-IN', {timeZone:'UTC', day:'numeric', month:'short'});
  const hour = 3600000;
  const day = 24 * hour;
  const offset = 5.5 * hour;
  const indiaDay = time => Math.floor((time + offset) / day);
  const {toMillis, milestoneTimes} = window.BGOrderTracking;
  let previousMarkup;

  function cancellationReason(order) {
    const reason = String(order.cancelReason || '');
    if (order.cancelledBy === 'customer') return 'Cancelled by customer';
    if (/too many orders/i.test(reason)) return 'Rapid repeat submissions';
    if (/confirm the order by phone/i.test(reason)) return 'Phone verification expired';
    if (/did not accept/i.test(reason)) return 'Acceptance timed out';
    if (Array.isArray(order.statusHistory) && order.statusHistory.some(event => event?.status === 'CANCELLED' && event.by)) return 'Cancelled by shop';
    return 'Other / reason unavailable';
  }

  function summarize(orders, now, days) {
    const today = indiaDay(now);
    const hourly = days === 1;
    const firstDay = today - days + 1;
    const bucketCount = hourly ? Math.floor(((now + offset) % day) / hour) + 1 : days;
    const trend = Array.from({length:bucketCount}, (_, index) => ({
      label:hourly ? String(index).padStart(2, '0') + ':00' : shortDate.format((firstDay + index) * day),
      sales:0, completed:0
    }));
    const channels = {Delivery:0, Takeaway:0};
    const items = new Map();
    const cancellations = new Map();
    let placed = 0, sales = 0, completed = 0, cancelled = 0;
    const inRange = time => time && time <= now && indiaDay(time) >= firstDay;
    for (const order of orders) {
      const created = toMillis(order.createdAt);
      if (inRange(created)) placed++;
      if (order.status !== 'DELIVERED' && order.status !== 'CANCELLED') continue;
      const milestones = milestoneTimes(order);
      const resolved = toMillis(milestones[order.status]) ||
        (order.status === 'CANCELLED' ? toMillis(order.cancelledAt) : 0) ||
        toMillis(order.updatedAt) || created;
      if (!inRange(resolved)) continue;
      if (order.status === 'CANCELLED') {
        cancelled++;
        const reason = cancellationReason(order);
        cancellations.set(reason, (cancellations.get(reason) || 0) + 1);
        continue;
      }
      const rawAmount = Number(BGRiderStop.payable(order));
      const amount = Number.isFinite(rawAmount) && rawAmount > 0 ? rawAmount : 0;
      completed++;
      sales += amount;
      channels[order.orderType === 'takeaway' ? 'Takeaway' : 'Delivery']++;
      const index = hourly ? Math.floor(((resolved + offset) % day) / hour) : indiaDay(resolved) - firstDay;
      trend[index].sales += amount;
      trend[index].completed++;
      for (const item of Array.isArray(order.items) ? order.items : []) {
        const name = String(item?.name || item?.itemName || '').trim();
        const quantity = Number(item?.qty ?? item?.quantity ?? 1);
        if (name && Number.isFinite(quantity) && quantity > 0) {
          items.set(name, (items.get(name) || 0) + quantity);
        }
      }
    }
    return {placed, sales, completed, cancelled, trend, channels, items, cancellations};
  }

  function rankedRows(values, empty, suffix = '') {
    const rows = [...values].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 5);
    if (!rows.length || !rows.some(([, value]) => value)) return '<p class="overview-empty">' + empty + '</p>';
    const max = rows[0][1];
    return '<ul class="overview-ranks">' + rows.map(([label, value]) =>
      '<li><div><span>' + esc(label) + '</span><strong>' + number.format(value) + suffix +
      '</strong></div><div class="overview-rank-track" aria-hidden="true"><i style="width:' +
      (value / max * 100) + '%"></i></div></li>').join('') + '</ul>';
  }

  function salesChart(trend, days) {
    const maximum = Math.max(1, ...trend.map(point => point.sales));
    const steps = Math.ceil(trend.length / 6);
    const bars = trend.map((point, index) => {
      const label = point.label + ' · ' + currency.format(point.sales);
      const showLabel = index % steps === 0 && (index === 0 || index < trend.length - Math.ceil(steps / 2));
      return '<div class="overview-bar-column" title="' + esc(label) + '"><div class="overview-bar-track"><i style="height:' +
        (point.sales / maximum * 100) + '%"></i></div>' +
        (showLabel ? '<span>' + point.label + '</span>' : '') + '</div>';
    }).join('');
    const rows = trend.map(point => '<tr><th scope="row">' + point.label + '</th><td>' +
      currency.format(point.sales) + '</td><td>' + number.format(point.completed) + '</td></tr>').join('');
    return '<section class="overview-card overview-trend"><h3>Completed sales</h3><p>' +
      (days === 1 ? 'Hourly totals by completion time (IST)' : 'Daily totals by completion date (IST)') +
      '</p>' + (trend.some(point => point.sales) ?
      '<div class="overview-chart" aria-hidden="true"><div class="overview-chart-scale"><span>' +
      currency.format(maximum) + '</span><span>₹0</span></div><div class="overview-bars" style="--overview-points:' +
      trend.length + '">' + bars + '</div></div>' :
      '<p class="overview-empty">No completed sales in this period.</p>') +
      '<details><summary>View chart data</summary><table><thead><tr><th scope="col">' +
      (days === 1 ? 'Hour' : 'Date') + '</th><th scope="col">Sales</th><th scope="col">Orders</th></tr></thead><tbody>' +
      rows + '</tbody></table></details></section>';
  }

  function renderReport(data, days) {
    const metrics = [
      ['Orders placed', number.format(data.placed)],
      ['Completed sales', currency.format(data.sales)],
      ['Completed orders', number.format(data.completed)],
      ['Average completed order', data.completed ? currency.format(data.sales / data.completed) : '—']
    ];
    return '<dl class="overview-kpis">' + metrics.map(([label, value]) =>
      '<div><dt>' + label + '</dt><dd>' + value + '</dd></div>').join('') + '</dl>' +
      '<div class="overview-charts">' + salesChart(data.trend, days) +
      '<section class="overview-card"><h3>Delivery &amp; takeaway</h3><p>Completed orders by fulfilment</p>' +
      rankedRows(Object.entries(data.channels), 'No completed orders in this period.') + '</section>' +
      '<section class="overview-card"><h3>Best-selling items</h3><p>Quantities from completed orders</p>' +
      rankedRows(data.items, 'No item sales in this period.', '×') + '</section>' +
      '<section class="overview-card"><h3>Cancellations <span>' + number.format(data.cancelled) +
      '</span></h3><p>By cancellation date</p>' +
      rankedRows(data.cancellations, 'No cancellations in this period.') + '</section></div>';
  }

  window.renderMasterDashboard = () => {
    if (!panel.classList.contains('active-view')) return;
    const now = Date.now();
    const ordersAvailable = lastOrdersSnapshot && !masterOrderLoadFailed;
    document.getElementById('masterOverviewDate').textContent = headingDate.format(now) + ' · IST';
    const counts = new Map();
    let corrections = 0;
    if (ordersAvailable) {
      for (const order of currentOrders) {
        counts.set(order.status, (counts.get(order.status) || 0) + 1);
        if (order.correction?.state === 'pending') corrections++;
      }
    }
    for (const button of queue) {
      const {overviewStatus, overviewView} = button.dataset;
      const count = overviewView === 'inventory'
        ? (masterStockLoaded ? allMenuAdminItems().filter(item => !masterItemAvailable(item.id)).length : null)
        : (ordersAvailable ? overviewStatus ? counts.get(overviewStatus) || 0 : corrections : null);
      button.querySelector('strong').textContent = count === null ? '—' : number.format(count);
      button.classList.toggle('has-work', count > 0);
    }

    status.textContent = masterOrderLoadFailed ? 'Could not load website orders. Reopen Master to retry.' :
      !ordersAvailable ? 'Loading order records…' :
      lastOrdersSnapshot.metadata?.fromCache ? 'Showing cached website orders · IST' : 'Website orders · India Standard Time';
    const days = Number(period.value);
    const markup = ordersAvailable ? renderReport(summarize(currentOrders, now, days), days) : '';
    if (previousMarkup === markup) return;
    previousMarkup = markup;
    const detailOpen = report.querySelector('details')?.open;
    const summaryFocused = document.activeElement === report.querySelector('summary');
    report.innerHTML = markup;
    const detail = report.querySelector('details');
    if (detail) {
      detail.open = Boolean(detailOpen);
      if (summaryFocused) detail.querySelector('summary').focus({preventScroll:true});
    }
  };
  period.addEventListener('change', window.renderMasterDashboard);
  setInterval(() => {
    if (document.visibilityState === 'visible' && lastOrdersSnapshot) window.renderMasterDashboard();
  }, 60000);
  window.renderMasterDashboard();
})();
