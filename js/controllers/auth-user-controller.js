// js/controllers/auth-user-controller.js
// Controller for pages/auth-user.html: signup wizard, login, password reset,
// Google OAuth start/callback and public stats.
import {
  register,
  login,
  forgotPassword as sendPasswordReset,
  googleAuthUrl,
  googleCallback,
  publicStats,
} from '../services/auth-service.js';

// Helper functions
function delay(ms) { return new Promise(r => setTimeout(r, ms)); }
function slugify(s) { return s.toLowerCase().replace(/\s+/g,'-').replace(/[^a-z0-9-]/g,''); }

function setLoading(btnId, on) {
  const btn = document.getElementById(btnId);
  if (!btn) return;
  btn.disabled = on;
  btn.classList.toggle('loading', on);
}

function showErr(id, msg) {
  const el = document.getElementById(id);
  document.getElementById(id + 'Msg').textContent = msg;
  el.classList.add('show');
}

function hideErr(id) {
  const el = document.getElementById(id);
  if(el) el.classList.remove('show');
}

function markError(id) {
  const el = document.getElementById(id);
  if(el) {
    el.classList.add('error');
    setTimeout(()=>el.classList.remove('error'),800);
  }
}

// Tabs
function switchTab(tab) {
  const isSignup = tab === 'signup';
  document.getElementById('tabSignup').classList.toggle('active', isSignup);
  document.getElementById('tabLogin').classList.toggle('active', !isSignup);
  document.getElementById('sectionSignup').classList.toggle('active', isSignup);
  document.getElementById('sectionLogin').classList.toggle('active', !isSignup);
  document.getElementById('signupSwitch').style.display = isSignup ? '' : 'none';
  hideErr('signupErr');
  hideErr('loginErr');
}

// Password
function togglePw(id, btn) {
  const el = document.getElementById(id);
  const show = el.type === 'password';
  el.type = show ? 'text' : 'password';
  btn.textContent = show ? '🙈' : '👁';
}

function checkStrength() {
  const v = document.getElementById('suPass').value;
  const bars = ['sb1','sb2','sb3','sb4'].map(id => document.getElementById(id));
  const lbl = document.getElementById('strengthLbl');
  let score = 0;
  if (v.length >= 8) score++;
  if (/[A-Z]/.test(v)) score++;
  if (/[0-9]/.test(v)) score++;
  if (/[^a-zA-Z0-9]/.test(v)) score++;
  const colors = ['var(--red)','var(--yellow)','#7cd67c','var(--g)'];
  const labels = ['Too short','Weak','Good','Strong 💪'];
  bars.forEach((b, i) => { if(b) b.style.background = i < score ? colors[score-1] : 'var(--bd2)'; });
  if(lbl) lbl.textContent = v.length === 0 ? 'Enter a password' : (labels[score-1] || 'Too short');
}

function validateEmailField() {
  const v = document.getElementById('suEmail').value;
  const hint = document.getElementById('emailHint');
  const valid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
  if (!v) { if(hint) hint.textContent = ''; return; }
  if(hint) {
    hint.textContent = valid ? '✓ Looks good' : 'Enter a valid email address';
    hint.className = 'field-hint ' + (valid ? 'success' : 'err');
  }
}

function previewSlug() {
  const v = document.getElementById('suStoreName').value;
  const hint = document.getElementById('slugHint');
  const slug = slugify(v) || 'your-store';
  if(hint) hint.textContent = `Your link: storelink.ng/${slug}`;
}

// Emoji picker
const EMOJIS = ['🛍️','📱','👗','🍔','💄','💻','⌚','🎧','🏠','🌿','💎','📚','🎮','🧴','✈️','🐾','🌸','🍕','☕','🔧','⚡','🔋','🎵','📦','🎁','🏋️','🌾','🧣','🥬','💊'];
function buildEmojiPicker() {
  const grid = document.getElementById('emojiPick');
  if(grid) grid.innerHTML = EMOJIS.map(e => `<div class="ep-opt ${e==='🛍️'?'sel':''}" onclick="pickEmoji('${e}',this)">${e}</div>`).join('');
}
function pickEmoji(e, el) {
  document.querySelectorAll('.ep-opt').forEach(x => x.classList.remove('sel'));
  el.classList.add('sel');
  document.getElementById('suEmoji').value = e;
}

// Step navigation
function updateStepUI(step) {
  const dots = ['sd1','sd2','sd3'].map(id => document.getElementById(id));
  const lines = ['sl1','sl2'].map(id => document.getElementById(id));
  const labels = ['slbl1','slbl2','slbl3'].map(id => document.getElementById(id));
  dots.forEach((d, i) => {
    if(d) {
      d.className = 'step-dot ' + (i+1 < step ? 'done' : i+1 === step ? 'active' : 'todo');
      d.textContent = i+1 < step ? '✓' : i+1;
    }
  });
  lines.forEach((l, i) => { if(l) l.classList.toggle('done', i+1 < step); });
  labels.forEach((l, i) => { if(l) l.classList.toggle('active', i+1 === step); });
}

function goStep2() {
  const first = document.getElementById('suFirstName').value.trim();
  const last = document.getElementById('suLastName').value.trim();
  const email = document.getElementById('suEmail').value.trim();
  const wa = document.getElementById('suWA').value.trim();
  const pass = document.getElementById('suPass').value;

  if (!first) { markError('suFirstName'); return; }
  if (!last) { markError('suLastName'); return; }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { markError('suEmail'); showErr('signupErr','Please enter a valid email address.'); return; }
  if (!wa || wa.length < 9) { markError('suWA'); showErr('signupErr','Enter a valid WhatsApp number.'); return; }
  if (pass.length < 8) { markError('suPass'); showErr('signupErr','Password must be at least 8 characters.'); return; }

  hideErr('signupErr');
  document.getElementById('step1').style.display = 'none';
  document.getElementById('step2').style.display = '';
  updateStepUI(2);
}

function goStep1() {
  document.getElementById('step2').style.display = 'none';
  document.getElementById('step1').style.display = '';
  updateStepUI(1);
}

// CREATE ACCOUNT
async function createAccount() {
  const storeName = document.getElementById('suStoreName').value.trim();
  if (!storeName) { markError('suStoreName'); return; }
  if (!document.getElementById('suTerms').checked) {
    showErr('signupErr','Please accept the Terms of Service to continue.');
    return;
  }
  hideErr('signupErr');
  setLoading('btnCreateStore', true);

  // Format payload to match the backend's expected format
  const payload = {
    name: document.getElementById('suFirstName').value.trim() + ' ' + document.getElementById('suLastName').value.trim(),
    email: document.getElementById('suEmail').value.trim(),
    password: document.getElementById('suPass').value,
    waNumber: '234' + document.getElementById('suWA').value.trim(),
    city: document.getElementById('suCity').value.trim(),
    storeName: storeName,
    storeEmoji: document.getElementById('suEmoji').value,
    storeType: document.getElementById('suStoreType').value,
    plan: 'free'
  };

  // Forward a referral code only when the page actually has such a field.
  const referralField =
    document.getElementById('suReferral') ||
    document.getElementById('referralCode') ||
    document.getElementById('refCode') ||
    document.querySelector('input[name="referralCode"]');
  if (referralField && referralField.value.trim()) payload.referralCode = referralField.value.trim();

  try {
    const result = await register(payload);
    setLoading('btnCreateStore', false);

    if (result.error) {
      showErr('signupErr', result.error || 'Registration failed. Please try again.');
      return;
    }

    if (result.success) {
      // Show success
      document.getElementById('step2').style.display = 'none';
      document.getElementById('step3').style.display = '';
      updateStepUI(3);
      const firstName = result.user.name.split(' ')[0];
      document.getElementById('successMsg').textContent =
        `Welcome, ${firstName}! 🎉 Your store "${result.store.name}" is live at storelink.ng/${result.store.slug}. Head to your dashboard to add products.`;
      document.getElementById('signupSwitch').style.display = 'none';
    } else {
      showErr('signupErr', result.error || 'Something went wrong');
    }
  } catch (err) {
    setLoading('btnCreateStore', false);
    if (err.status) {
      showErr('signupErr', (err.data && err.data.error) || 'Registration failed. Please try again.');
    } else {
      showErr('signupErr', 'Network error. Please check your connection.');
      console.error('Signup error:', err);
    }
  }
}

// LOGIN
async function loginUser() {
  const email = document.getElementById('liEmail').value.trim();
  const pass = document.getElementById('liPass').value;
  if (!email) { markError('liEmail'); return; }
  if (!pass) { markError('liPass'); return; }
  hideErr('loginErr');
  setLoading('btnLogin', true);

  try {
    const result = await login(email, pass);
    setLoading('btnLogin', false);

    if (result.error) {
      showErr('loginErr', result.error || 'Invalid email or password');
      return;
    }

    if (result.success) {
      window.location.href = '/seller-dashboard.html';
    } else {
      showErr('loginErr', result.error || 'Login failed');
    }
  } catch (err) {
    setLoading('btnLogin', false);
    if (err.status) {
      showErr('loginErr', (err.data && err.data.error) || 'Invalid email or password');
    } else {
      showErr('loginErr', 'Network error. Please check your connection.');
      console.error('Login error:', err);
    }
  }
}

// GOOGLE OAUTH
async function googleLogin() {
  const btn = document.getElementById('btnGoogle');
  btn.disabled = true;
  try {
    const data = await googleAuthUrl('/seller-dashboard.html');
    if (!data.authUrl) {
      showErr('loginErr', 'Could not start Google login');
      btn.disabled = false;
      return;
    }
    window.location.href = data.authUrl;
  } catch (err) {
    btn.disabled = false;
    if (err.status) {
      const code = err.data && err.data.error;
      showErr('loginErr', code === 'google_not_configured' ? 'Google login is not configured yet.' : (code || 'Could not start Google login'));
    } else {
      showErr('loginErr', 'Network error. Please try again.');
    }
  }
}

async function handleGoogleCallback() {
  const params = new URLSearchParams(window.location.search);
  const code = params.get('code');
  const state = params.get('state');
  if (!code) return;

  history.replaceState(null, '', window.location.pathname);
  try {
    const data = await googleCallback({ code, state });
    window.location.href = data.next || '/seller-dashboard.html';
  } catch (err) {
    if (err.status) {
      showErr('loginErr', (err.data && err.data.error) || 'Google login failed');
    } else {
      showErr('loginErr', 'Network error during Google login');
    }
  }
}
handleGoogleCallback();

// FORGOT PASSWORD
async function forgotPassword() {
  const email = document.getElementById('liEmail').value.trim();
  if (!email) {
    document.getElementById('liEmail').focus();
    showErr('loginErr', 'Enter your email address first, then tap "Forgot password?"');
    return;
  }

  setLoading('btnLogin', true);
  try {
    const result = await sendPasswordReset(email);
    setLoading('btnLogin', false);

    if (result.success) {
      alert(`✅ If "${email}" is registered, a reset link has been sent. Check your inbox.`);
    } else {
      alert(`⚠️ ${result.error || 'Could not send reset link. Please try again.'}`);
    }
  } catch (err) {
    setLoading('btnLogin', false);
    if (err.status) {
      alert(`⚠️ ${(err.data && err.data.error) || 'Could not send reset link. Please try again.'}`);
    } else {
      alert('Network error. Please try again.');
      console.error('Forgot password error:', err);
    }
  }
}

// LOAD STATS
async function loadStats() {
  try {
    const stats = await publicStats();
    const count = (stats.totalUsers || 3247).toLocaleString();
    const el = document.getElementById('leftPanelCount');
    if (el) el.textContent = count;
  } catch(e) {
    console.warn('Stats endpoint not available yet');
  }
}

function goToDashboard() {
  window.location.href = '/seller-dashboard.html';
}

// Enter key support
document.addEventListener('keydown', e => {
  if (e.key !== 'Enter') return;
  const signup = document.getElementById('sectionSignup').classList.contains('active');
  const login = document.getElementById('sectionLogin').classList.contains('active');
  if (signup && document.getElementById('step1').style.display !== 'none') goStep2();
  else if (signup && document.getElementById('step2').style.display !== 'none') createAccount();
  else if (login) loginUser();
});

// INIT
buildEmojiPicker();
loadStats();

const urlParams = new URLSearchParams(window.location.search);
if (urlParams.get('tab') === 'login') switchTab('login');

// The markup kept its inline handlers, so the functions they call must be global.
Object.assign(window, {
  switchTab,
  togglePw,
  checkStrength,
  validateEmailField,
  previewSlug,
  pickEmoji,
  goStep2,
  goStep1,
  createAccount,
  loginUser,
  googleLogin,
  forgotPassword,
  goToDashboard,
});
