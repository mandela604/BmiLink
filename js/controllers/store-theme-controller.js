// js/controllers/store-theme-controller.js
import { saveTheme } from '../services/store-service.js';

const colorInput = document.getElementById('accent');
const msg = document.getElementById('msg');
const btn = document.getElementById('saveBtn');

function preview(accent) {
  document.documentElement.style.setProperty('--g', accent);
}

colorInput.addEventListener('input', () => preview(colorInput.value));

document.getElementById('themeForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  btn.disabled = true;
  try {
    const data = await saveTheme(colorInput.value);
    msg.className = 'msg ok';
    msg.textContent = `Saved. Your storefront accent is now ${data.theme.accent}.`;
  } catch (err) {
    if (err.status === 401) { window.location.href = '/auth-user.html'; return; }
    msg.className = 'msg err';
    msg.textContent = err.message;
  } finally {
    btn.disabled = false;
  }
});

preview(colorInput.value);
