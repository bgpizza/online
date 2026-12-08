(() => {
  'use strict';

  const groups = [
    ['Refer & Earn', {
      referralEnabled: ['Enable referrals'],
      referralAmount: ['Reward per person (₹)', 1, 100],
      referralMinimum: ['Minimum order (₹)', 299, 10000]
    }],
    ['Comeback Coupon', {
      comebackEnabled: ['Enable comeback rewards'],
      comebackAmount: ['Reward (₹)', 1, 100],
      comebackMinimum: ['Minimum order (₹)', 299, 10000],
      comebackDays: ['Days since last completed order', 15, 180]
    }],
    ['Shared limits', {
      validDays: ['Reward validity (days)', 1, 30],
      pilotLimit: ['Lifetime claim limit per campaign', 1, 500]
    }]
  ];

  function init() {
    const dashboard = document.getElementById('growthMarketing');
    if (!dashboard || !window.firebase?.functions) return;
    const api = firebase.app().functions('us-central1').httpsCallable('growthAdminV1');
    const form = dashboard.querySelector('[data-growth-form]');
    const status = dashboard.querySelector('[data-growth-status]');
    const save = form.querySelector('button');
    const inputs = new Map();
    let loaded = false;
    let loading = false;

    for (const [title, fields] of groups) {
      const card = document.createElement('fieldset');
      card.className = 'mg-settings';
      const legend = document.createElement('legend');
      legend.textContent = title;
      card.append(legend);
      for (const [key, [label, min, max]] of Object.entries(fields)) {
        const wrapper = document.createElement('label');
        wrapper.className = min ? 'mg-field' : 'mg-switch';
        const name = document.createElement('span');
        name.textContent = label;
        const input = document.createElement('input');
        input.type = min ? 'number' : 'checkbox';
        if (min) {
          input.min = min;
          input.max = max;
          input.required = true;
        }
        input.disabled = true;
        wrapper.append(name, input);
        card.append(wrapper);
        inputs.set(key, input);
      }
      form.querySelector('.mg-grid').append(card);
    }

    function render({settings, metrics = {}}) {
      for (const [key, input] of inputs) {
        if (input.type === 'checkbox') input.checked = settings[key];
        else input.value = settings[key];
        input.disabled = false;
      }
      for (const output of dashboard.querySelectorAll('[data-growth-metric]')) {
        output.textContent = Number(metrics[output.dataset.growthMetric] || 0).toLocaleString('en-IN');
      }
      loaded = true;
      save.disabled = false;
    }

    dashboard.addEventListener('toggle', async () => {
      if (!dashboard.open || loaded || loading) return;
      loading = true;
      status.textContent = 'Loading referral and comeback settings…';
      try {
        render((await api({action: 'get'})).data);
        status.textContent = '';
      } catch (error) {
        status.textContent = error.message || 'Could not load settings. Close and reopen this section to retry.';
      } finally {
        loading = false;
      }
    });

    form.addEventListener('submit', async event => {
      event.preventDefault();
      if (!loaded) return;
      save.disabled = true;
      status.textContent = 'Saving settings…';
      const settings = Object.fromEntries(Array.from(inputs, ([key, input]) => [
        key, input.type === 'checkbox' ? input.checked : input.valueAsNumber
      ]));
      try {
        render((await api({action: 'save', settings})).data);
        status.textContent = 'Referral and comeback settings saved.';
      } catch (error) {
        status.textContent = error.message || 'Could not save settings.';
      } finally {
        save.disabled = false;
      }
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
