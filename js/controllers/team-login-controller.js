// js/controllers/team-login-controller.js
// Team members sign in with the WhatsApp number + password the store owner
// gave them. The session cookie then carries their store role.
import { teamLogin } from '../services/auth-service.js';

const form = document.getElementById('teamForm');
const msg = document.getElementById('msg');
const btn = document.getElementById('submitBtn');

function showError(text) {
  msg.className = 'msg err';
  msg.textContent = text;
}

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  msg.className = 'msg';
  msg.textContent = '';

  const wa = document.getElementById('wa').value.trim();
  const password = document.getElementById('password').value;
  const storeId = document.getElementById('storeId').value.trim();

  if (!wa || !password) return showError('Enter your WhatsApp number and password.');

  btn.disabled = true;
  btn.textContent = 'Signing in…';
  try {
    const data = await teamLogin({ wa, password, ...(storeId ? { storeId } : {}) });
    window.location.href = '/seller-dashboard.html';
  } catch (err) {
    showError(err.message);
    btn.disabled = false;
    btn.textContent = 'Sign in';
  }
});
