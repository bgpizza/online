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
    minimumPrize: 'Minimum prize (₹)',
    membershipPrice: 'Membership fee (₹)',
    membershipDays: 'Membership duration (days)'
  };

  function init() {
    const panel = document.getElementById('marketingCampaigns');
    if (!panel || !window.firebase?.functions) return;
    const api = firebase.app().functions('us-central1').httpsCallable('marketingAdminV1');
    const status = panel.querySelector('p');
    const list = panel.querySelector('.mg-campaign-list');
    let loaded = false;

    function render(campaign) {
      const form = document.createElement('form');
      const section = document.createElement('details');
      const summary = document.createElement('summary');
      section.className = 'mg-campaign';
      const heading = document.createElement('span');
      const label = document.createElement('strong');
      const state = document.createElement('span');
      label.textContent = campaign.label;
      state.className = 'mg-state';
      function showState(enabled) {
        state.dataset.enabled = enabled;
        state.textContent = (enabled ? 'Enabled' : 'Off') + ' · ' + campaign.claims.toLocaleString('en-IN') + ' claimed';
      }
      showState(campaign.settings.enabled);
      heading.append(label, state);
      summary.append(heading);
      section.append(summary, form);
      const feedback = document.createElement('p');
      feedback.setAttribute('role', 'status');
      const inputs = {};
      for (const [key, label] of Object.entries(fields)) {
        if (!(key in campaign.settings) || (key === 'itemId' && !['exclusive', 'stamps'].includes(campaign.id))) continue;
        const wrapper = document.createElement('label');
        wrapper.className = key === 'enabled' ? 'mg-switch' : 'mg-field';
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
      form.append(save, feedback);
      form.addEventListener('submit', async event => {
        event.preventDefault();
        save.disabled = true;
        feedback.textContent = 'Saving campaign…';
        const settings = {};
        for (const [key, input] of Object.entries(inputs)) {
          if (input.type === 'checkbox') settings[key] = input.checked;
          else if (input.type === 'datetime-local') settings[key] = input.value ? new Date(input.value).getTime() : 0;
          else settings[key] = input.type === 'number' ? input.valueAsNumber : input.value.trim();
        }
        try {
          await api({action: 'save', id: campaign.id, settings});
          showState(settings.enabled);
          feedback.textContent = campaign.label + ' saved.';
        } catch (error) {
          feedback.textContent = error.message || 'Could not save campaign.';
        } finally {
          save.disabled = false;
        }
      });
      if (campaign.id === 'club') {
        const activation = document.createElement('form');
        activation.innerHTML = '<p>Activate after confirming payment in your payment records.</p><label class="mg-field">Customer phone <input name="phone" inputmode="numeric" pattern="[0-9]{10}" required></label><label class="mg-field">Payment reference <input name="receipt" maxlength="60" required></label><button class="primary">Activate membership</button>';
        activation.addEventListener('submit', async event => {
          event.preventDefault();
          const values = new FormData(activation);
          const button = activation.querySelector('button');
          button.disabled = true;
          try {
            await api({action: 'activateClub', phone: values.get('phone').trim(), receipt: values.get('receipt').trim()});
            activation.reset();
            status.textContent = 'Membership activated.';
          } catch (error) {
            status.textContent = error.message || 'Activation failed.';
          } finally {
            button.disabled = false;
          }
        });
        section.append(activation);
      }
      list.append(section);
    }

    panel.addEventListener('toggle', async () => {
      if (!panel.open || loaded) return;
      loaded = true;
      try {
        status.textContent = 'Loading campaigns…';
        const {data} = await api({action: 'get'});
        status.textContent = '';
        data.campaigns.forEach(render);
        const group = document.createElement('label');
        const toggle = document.createElement('input');
        toggle.type = 'checkbox';
        toggle.checked = data.groupOrderingEnabled;
        group.className = 'mg-switch mg-group';
        group.append('Enable shared cart links', toggle);
        toggle.addEventListener('change', async () => {
          const enabled = toggle.checked;
          toggle.disabled = true;
          try {
            await api({action: 'group', enabled});
            status.textContent = 'Group ordering setting saved.';
          } catch (error) {
            toggle.checked = !enabled;
            status.textContent = error.message || 'Could not save group ordering.';
          } finally {
            toggle.disabled = false;
          }
        });
        list.prepend(group);
      } catch (error) {
        loaded = false;
        status.textContent = error.message || 'Could not load campaigns.';
      }
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
