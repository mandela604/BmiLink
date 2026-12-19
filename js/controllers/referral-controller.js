// js/controllers/referral-controller.js
import { myReferral, redeem } from '../services/referral-service.js';

const codeEl = document.getElementById('code');
const statsEl = document.getElementById('stats');
const msg = document.getElementById('msg');
const redeemForm = document.getElementById('redeemForm');
const redeemBtn = document.getElementById('redeemBtn');

function show(kind, text) {
  msg.className = 'msg ' + kind;
  msg.textContent = text;
}

async function load() {
  try {
    const data = await myReferral();
    codeEl.textContent = data.code;
    statsEl.textContent = `${data.used} signup${data.used === 1 ? '' : 's'} with your code · ${data.rewardDays} reward days each · ${data.bonusDays} bonus days banked`;
  } catch (err) {
    if (err.status === 401) { window.location.href = '/auth-user.html'; return; }
    show('err', err.message);
  }
}

document.getElementById('copyBtn').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(codeEl.textContent.trim());
    show('ok', 'Code copied.');
  } catch {
    show('err', 'Could not copy — select the code manually.');
  }
});

redeemForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const code = document.getElementById('redeemInput').value.trim();
  if (!code) return;
  redeemBtn.disabled = true;
  try {
    const data = await redeem(code);
    show('ok', `Code applied! Referrer: ${data.ownerName || 'a BmiLink seller'}.`);
    redeemForm.reset();
    await load();
  } catch (err) {
    show('err', err.message);
  } finally {
    redeemBtn.disabled = false;
  }
});

load();
