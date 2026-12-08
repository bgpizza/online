(() => {
  'use strict';

  const fields = {
    enabled: 'Enable campaign',
    amount: 'Discount or maximum prize (₹)',
    minimum: 'Minimum order subtotal (₹)',
    validity: 'Coupon validity (days)',
    limit: 'Total claim limit for this campaign',
    startsAt: 'Start (this device’s time zone)',
    endsAt: 'End (this device’s time zone)',
    itemId: 'Eligible menu item ID',
    stamps: 'Orders required for one reward',
    minimumPrize: 'Minimum prize (₹)'
  };

  function init() {
    const host = document.getElementById('viewPromotions');
    if (!host || !window.firebase?.functions) return;
    const api = firebase.app().functions('us-central1').httpsCallable('marketingAdminV1');
    const panel = document.createElement('details');
    panel.className = 'panel';
    panel.innerHTML = '<summary>Customer campaigns</summary><p role="status"></p><div></div>';
    host.insertBefore(panel, host.children[1] || null);
    const status = panel.querySelector('p');
    const list = panel.querySelector('div');
    let loaded = false;

    function render(campaign) {
      const form = document.createElement('form');
      const section = document.createElement('details');
      const summary = document.createElement('summary');
      summary.textContent = campaign.label + ' · ' + campaign.claims + ' claimed';
      section.append(summary, form);
      const inputs = {};
      for (const [key, label] of Object.entries(fields)) {
        if (!(key in campaign.settings) || (key === 'itemId' && !['exclusive', 'stamps'].includes(campaign.id))) continue;
        const wrapper = document.createElement('label');
        wrapper.style.cssText = 'display:flex;justify-content:space-between;gap:12px;margin:8px 0';
        wrapper.textContent = key === 'itemId' && campaign.id === 'stamps' ? 'Free menu item ID' : label;
        const input = document.createElement('input');
        const value = campaign.settings[key];
        if (key === 'enabled') {
          input.type = 'checkbox';
          input.checked = value;
        } else if (key === 'startsAt' || key === 'endsAt') {
          input.type = 'datetime-local';
          if (value) {
            const offset = new Date(value).getTimezoneOffset() * 60000;
            input.value = new Date(value - offset).toISOString().slice(0, 16);
          }
        } else {
          input.type = key === 'itemId' ? 'text' : 'number';
          input.value = value;
          input.required = key !== 'itemId';
        }
        inputs[key] = input;
        wrapper.append(input);
        form.append(wrapper);
      }
      const save = document.createElement('button');
      save.className = 'primary';
      save.textContent = 'Save ' + campaign.label;
      form.append(save);
      form.addEventListener('submit', async event => {
        event.preventDefault();
        save.disabled = true;
        status.textContent = '';
        const settings = {};
        for (const [key, input] of Object.entries(inputs)) {
          if (input.type === 'checkbox') settings[key] = input.checked;
          else if (input.type === 'datetime-local') settings[key] = input.value ? new Date(input.value).getTime() : 0;
          else settings[key] = input.type === 'number' ? input.valueAsNumber : input.value.trim();
        }
        try {
          await api({action: 'save', id: campaign.id, settings});
          status.textContent = campaign.label + ' saved.';
        } catch (error) {
          status.textContent = error.message || 'Could not save campaign.';
        } finally {
          save.disabled = false;
        }
      });
      list.append(section);
    }

    panel.addEventListener('toggle', async () => {
      if (!panel.open || loaded) return;
      loaded = true;
      try {
        const {data} = await api({action: 'get'});
        data.campaigns.forEach(render);
      } catch (error) {
        loaded = false;
        status.textContent = error.message || 'Could not load campaigns.';
      }
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
