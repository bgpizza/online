(() => {
  'use strict';

  function init() {
    const host = document.getElementById('accountDashboard');
    if (!host || !window.auth || !window.firebase?.functions) return;
    const api = firebase.app().functions('us-central1').httpsCallable('marketingCustomerV1');
    const panel = document.createElement('section');
    panel.className = 'customer-account-panel';
    panel.hidden = true;
    panel.innerHTML = '<h2>Offers and rewards</h2><div></div><p role="status"></p>';
    const body = panel.querySelector('div');
    const status = panel.querySelector('p');
    host.prepend(panel);
    let session = 0;

    function addButton(parent, label, action, current) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'btn';
      button.textContent = label;
      button.addEventListener('click', async () => {
        button.disabled = true;
        status.textContent = '';
        try {
          await action();
        } catch (error) {
          if (current === session) status.textContent = error.message || 'Please try again.';
        } finally {
          button.disabled = false;
        }
      });
      parent.append(button);
    }

    async function refresh(current) {
      const {data} = await api({action: 'get'});
      if (current !== session) return;
      panel.hidden = !data.campaigns.length && !data.rewards.length;
      body.replaceChildren();
      for (const campaign of data.campaigns) {
        const card = document.createElement('article');
        const title = document.createElement('h3');
        title.textContent = campaign.label;
        const terms = document.createElement('p');
        terms.textContent = 'Minimum order ₹' + campaign.minimum + '.';
        const menuItem = window.menuData?.find?.(item => String(item.id) === campaign.itemId);
        if (campaign.itemId) terms.textContent += ' Applies to ' + (menuItem?.name || 'menu item ' + campaign.itemId) + '.';
        if (campaign.goal) terms.textContent += ' Stamps: ' + Math.min(campaign.goal, campaign.progress) + ' / ' + campaign.goal + '.';
        card.append(title, terms);
        if (campaign.id === 'club' && !campaign.member) {
          terms.textContent = '₹' + campaign.membershipPrice + ' for ' + campaign.membershipDays + ' days. Contact Bake & Grill to join.';
          body.append(card);
          continue;
        }
        let date;
        if (campaign.id === 'birthday' && !data.birthday) {
          const label = document.createElement('label');
          label.textContent = 'Birthday (MM-DD)';
          date = document.createElement('input');
          date.placeholder = '08-25';
          date.maxLength = 5;
          date.autocomplete = 'bday';
          label.append(date);
          card.append(label);
        }
        const buttonLabel = {spin: 'Spin for a coupon', scratch: 'Reveal my reward', mystery: 'Reveal today’s deal'};
        addButton(card, buttonLabel[campaign.id] || 'Claim coupon', async () => {
          const {data: reward} = await api({action: 'claim', id: campaign.id, birthday: date?.value || null});
          if (current !== session) return;
          await refresh(current);
          if (current === session) status.textContent = reward.label + ' coupon: ' + reward.code;
        }, current);
        body.append(card);
      }
      for (const reward of data.rewards) {
        const row = document.createElement('p');
        row.textContent = reward.label + (reward.freeItem ? ' · Free item ' + reward.freeItem : ' · ₹' + reward.amount + ' off') + ' · ' + reward.code + ' ';
        addButton(row, 'Copy code', async () => {
          await navigator.clipboard.writeText(reward.code);
          if (current === session) status.textContent = 'Code copied. Apply it at checkout.';
        }, current);
        body.append(row);
      }
    }

    window.auth.onAuthStateChanged(user => {
      const current = ++session;
      panel.hidden = true;
      body.replaceChildren();
      status.textContent = '';
      if (user?.phoneNumber) refresh(current).catch(error => {
        if (current !== session || error.code === 'functions/not-found') return;
        panel.hidden = false;
        status.textContent = 'Rewards are temporarily unavailable.';
      });
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
