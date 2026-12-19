// js/controllers/payment-controller.js
// Upgrade / payment page. Payment details and coupon config come from admin
// localStorage (sl_admin_v2), seller details from sl_biz_v1; checkout,
// provider discovery and verification go through payment-service.
import { getProviders, initializePayment, verifyPayment } from '../services/payment-service.js';

/* ══════════════════════════════════════════════════════
   CONFIG — reads from admin localStorage (sl_admin_v2)
   Falls back to defaults if admin data not found.
══════════════════════════════════════════════════════ */

const DEFAULTS = {
  accountName:   'Mandela',
  accountNumber: '9038749015',
  bankName:      'OPay Digital Bank',
  waNumber:      '2349038749015', // support WhatsApp — no +, no leading 0
  couponEnabled: true,            // admin can disable coupon feature
  coupons: {                      // coupon code : discount %
    'LAUNCH30':  30,
    'WELCOME20': 20,
    'VIP50':     50,
  }
};

const PLANS = {
  pro: {
    id: 'pro', icon: '✅', name: 'Pro Plan', price: 5000,
    desc: 'Unlimited products · Full analytics · Broadcast · Pixels · Custom domain',
    feats: ['1 store', 'Unlimited products', 'Analytics', 'Broadcast', 'Pixel tracking', 'Custom domain']
  },
  business: {
    id: 'business', icon: '💎', name: 'Business Plan', price: 12000,
    desc: 'Everything in Pro + 2 stores · Team accounts (3 members) · CSV export · Priority support',
    feats: ['2 stores', 'Team accounts', 'Analytics export', 'Priority support', 'API access']
  }
};

/* ── Read admin config ── */
function readAdminConfig() {
  try {
    const raw = localStorage.getItem('sl_admin_v2');
    if (!raw) return DEFAULTS;
    const admin = JSON.parse(raw);

    // Read payment settings from admin platform settings
    const cfg = { ...DEFAULTS };

    // Support WhatsApp from admin platform settings
    if (admin.settings?.platSupportWA) {
      cfg.waNumber = admin.settings.platSupportWA.replace(/\D/g, '');
      if (cfg.waNumber.startsWith('0')) cfg.waNumber = '234' + cfg.waNumber.slice(1);
    }

    // Could extend: admin could store payment details in settings
    // For now we fall back to defaults unless explicitly stored
    if (admin.paymentDetails) {
      cfg.accountName   = admin.paymentDetails.accountName   || cfg.accountName;
      cfg.accountNumber = admin.paymentDetails.accountNumber || cfg.accountNumber;
      cfg.bankName      = admin.paymentDetails.bankName      || cfg.bankName;
    }

    // Coupon toggle from admin feature flags
    if (admin.featureFlags) {
      const couponFlag = admin.featureFlags.find(f => f.id === 'coupon');
      if (couponFlag) cfg.couponEnabled = couponFlag.enabled;
    }

    // Coupon codes if stored in admin
    if (admin.coupons) cfg.coupons = admin.coupons;

    return cfg;
  } catch(e) {
    return DEFAULTS;
  }
}

/* ── Read seller info ── */
function readSellerInfo() {
  try {
    const raw = localStorage.getItem('sl_biz_v1');
    if (!raw) return {};
    const d = JSON.parse(raw);
    return {
      storeName: d.settings?.storeName || '',
      email: d.userEmail || '',
      name: d.settings?.storeName || '',
      plan: d.plan || 'free'
    };
  } catch(e) {
    return {};
  }
}

/* ── Read plan from URL or localStorage ── */
function readPlanFromContext() {
  // Priority 1: URL query string ?plan=pro or ?plan=business
  const params = new URLSearchParams(window.location.search);
  const urlPlan = params.get('plan');
  if (urlPlan && PLANS[urlPlan]) return urlPlan;

  // Priority 2: URL hash #pro or #business
  const hash = window.location.hash.replace('#', '');
  if (hash && PLANS[hash]) return hash;

  // Priority 3: Saved in sessionStorage (e.g. set before redirect)
  const ssPlan = sessionStorage.getItem('sl_upgrade_plan');
  if (ssPlan && PLANS[ssPlan]) return ssPlan;

  // Priority 4: Detect from seller's current plan — suggest the next tier
  const sellerInfo = readSellerInfo();
  if (sellerInfo.plan === 'pro') return 'business';
  if (sellerInfo.plan === 'free') return 'pro';

  // Default: pro
  return 'pro';
}

/* ── State ── */
let CONFIG = readAdminConfig();
let activePlan = readPlanFromContext();
let appliedCoupon = null; // { code, discount }
const seller = readSellerInfo();

/* ── Init ── */
function init() {
  // Hide coupon if disabled by admin
  const couponSec = document.getElementById('couponSection');
  if (!CONFIG.couponEnabled) couponSec.style.display = 'none';

  // Set payment details from config
  document.getElementById('accName').textContent     = CONFIG.accountName;
  document.getElementById('accNum').textContent      = CONFIG.accountNumber;
  document.getElementById('bankName').textContent    = CONFIG.bankName;
  document.getElementById('bankNameTitle').textContent = CONFIG.bankName + ' Payment Details';

  // Apply plan
  selectPlan(activePlan);
}

/* ── Select plan ── */
function selectPlan(planId) {
  if (!PLANS[planId]) return;
  activePlan = planId;
  const plan = PLANS[planId];

  // Update switcher buttons
  document.querySelectorAll('.ps-btn').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.plan === planId);
  });

  // Update plan card
  const card = document.getElementById('planCard');
  card.dataset.active = planId;

  document.getElementById('planIcon').textContent          = plan.icon;
  document.getElementById('planNameEl').textContent        = plan.name;
  document.getElementById('planNameEl').dataset.plan       = planId;
  document.getElementById('planDescEl').textContent        = plan.desc;
  document.getElementById('planPriceEl').textContent       = '₦' + plan.price.toLocaleString('en-NG');
  document.getElementById('planPriceEl').dataset.plan      = planId;

  // Features
  document.getElementById('planFeatsEl').innerHTML = plan.feats
    .map(f => `<span class="plan-feat">${f}</span>`).join('');

  // Reset coupon on plan change
  appliedCoupon = null;
  const couponInput = document.getElementById('couponInput');
  if (couponInput) { couponInput.value = ''; couponInput.className = 'coupon-input'; }
  document.getElementById('couponFeedback').textContent = '';
  document.getElementById('couponFeedback').className = 'coupon-feedback';

  updateSummary();
}

/* ── Coupon ── */
function resetCoupon() {
  appliedCoupon = null;
  const fb = document.getElementById('couponFeedback');
  fb.textContent = ''; fb.className = 'coupon-feedback';
  const inp = document.getElementById('couponInput');
  inp.className = 'coupon-input';
  updateSummary();
}

function applyCoupon() {
  if (!CONFIG.couponEnabled) { toast('Coupons are currently disabled','⚠️'); return; }
  const code = (document.getElementById('couponInput').value || '').trim().toUpperCase();
  if (!code) { toast('Enter a coupon code','⚠️'); return; }

  const inp = document.getElementById('couponInput');
  const fb  = document.getElementById('couponFeedback');

  const discount = CONFIG.coupons[code];
  if (discount !== undefined) {
    appliedCoupon = { code, discount };
    inp.className = 'coupon-input valid';
    fb.className = 'coupon-feedback ok';
    fb.innerHTML = `✓ ${discount}% discount applied — ${code}`;
    toast(`Coupon applied: ${discount}% off`, '🎟️');
  } else {
    appliedCoupon = null;
    inp.className = 'coupon-input invalid';
    fb.className = 'coupon-feedback err';
    fb.textContent = '✕ Invalid or expired coupon code';
    toast('Invalid coupon code','⚠️');
  }
  updateSummary();
}

/* ── Summary ── */
function updateSummary() {
  const plan = PLANS[activePlan];
  const base = plan.price;
  const discPct = appliedCoupon ? appliedCoupon.discount : 0;
  const discAmt = Math.round(base * discPct / 100);
  const total   = base - discAmt;

  document.getElementById('summaryPlanName').textContent = plan.name + ' (monthly)';
  document.getElementById('summaryBasePrice').textContent = '₦' + base.toLocaleString('en-NG');
  document.getElementById('amountDisplay').textContent    = '₦' + total.toLocaleString('en-NG');
  document.getElementById('summaryTotal').textContent     = '₦' + total.toLocaleString('en-NG');

  const discLine = document.getElementById('discountLine');
  if (discAmt > 0) {
    discLine.style.display = '';
    document.getElementById('discountLabel').textContent = `🎟️ ${appliedCoupon.code} (${discPct}% off)`;
    document.getElementById('discountAmt').textContent   = '−₦' + discAmt.toLocaleString('en-NG');
  } else {
    discLine.style.display = 'none';
  }
}

/* ── Copy helpers ── */
function copyVal(elId, btnId) {
  const val = document.getElementById(elId)?.textContent?.trim() || '';
  navigator.clipboard.writeText(val).catch(() => {});
  const btn = document.getElementById(btnId);
  const orig = btn.textContent;
  btn.textContent = '✓ Copied'; btn.classList.add('copied');
  setTimeout(() => { btn.textContent = orig; btn.classList.remove('copied'); }, 1800);
  toast('Copied!', '✓');
}

function copyPaymentDetails() {
  const plan = PLANS[activePlan];
  const discPct = appliedCoupon ? appliedCoupon.discount : 0;
  const total = plan.price - Math.round(plan.price * discPct / 100);
  const txt =
    `StoreLink Payment Details\n` +
    `─────────────────────────\n` +
    `Plan:           ${plan.name}\n` +
    `Bank:           ${CONFIG.bankName}\n` +
    `Account Name:   ${CONFIG.accountName}\n` +
    `Account Number: ${CONFIG.accountNumber}\n` +
    `Amount:         ₦${total.toLocaleString('en-NG')}\n` +
    (appliedCoupon ? `Coupon:         ${appliedCoupon.code} (${discPct}% off)\n` : '') +
    `─────────────────────────\n` +
    `Reference: Your store name or email`;
  navigator.clipboard.writeText(txt).catch(() => {});
  toast('Payment details copied!', '📋');
}

/* ── WhatsApp ── */
function sendWhatsApp() {
  const plan  = PLANS[activePlan];
  const discPct = appliedCoupon ? appliedCoupon.discount : 0;
  const discAmt = Math.round(plan.price * discPct / 100);
  const total   = plan.price - discAmt;

  const storeName = seller.storeName || 'My Store';
  const email     = seller.email || '(not provided)';

  const msg =
    `*STORELINK PAYMENT CONFIRMATION* 🔥\n\n` +
    `Hello! I just made a transfer for my plan upgrade.\n\n` +
    `📦 *Plan:* ${plan.name}\n` +
    `💰 *Amount Paid:* ₦${total.toLocaleString('en-NG')}\n` +
    (appliedCoupon ? `🎟️ *Coupon Used:* ${appliedCoupon.code} (${discPct}% off)\n` : '') +
    `\n🏦 *Transfer Details:*\n` +
    `Bank: ${CONFIG.bankName}\n` +
    `Account Name: ${CONFIG.accountName}\n` +
    `Account Number: ${CONFIG.accountNumber}\n\n` +
    `🏪 *Store Name:* ${storeName}\n` +
    `📧 *Email:* ${email}\n\n` +
    `📸 *(Screenshot of payment attached in next message)*\n\n` +
    `Please verify and activate my upgrade. Thank you! 🙏`;

  const waNum = CONFIG.waNumber.replace(/\D/g, '');
  const url = `https://wa.me/${waNum}?text=${encodeURIComponent(msg)}`;
  window.open(url, '_blank');
  toast('WhatsApp opening — send your screenshot!', '💬');
}

/* ── Pay online (Paystack/Bachs/Flutterwave via payment-service) ── */
async function payOnline() {
  const btn = document.getElementById('payOnlineBtn');
  btn.disabled = true;
  btn.textContent = 'Starting checkout…';
  try {
    const data = await initializePayment(activePlan);
    if (!data.authorizationUrl) throw new Error('Could not start payment');
    window.location.href = data.authorizationUrl;
  } catch (err) {
    if (err.status === 401) { window.location.href = '/auth-user.html'; return; }
    toast(err.message, '⚠️');
    btn.disabled = false;
    btn.textContent = '💳 Pay Online';
  }
}

async function handlePaymentReturn() {
  const params = new URLSearchParams(window.location.search);
  const reference = params.get('reference') || params.get('trxref');
  if (!reference) return;
  history.replaceState(null, '', window.location.pathname);
  toast('Verifying payment…', '⏳');
  try {
    const data = await verifyPayment(reference);
    toast(`Upgraded to ${data.plan}! 🎉`, '✅');
  } catch (err) {
    toast(err.message, '⚠️');
  }
}

async function initProviders() {
  try {
    const data = await getProviders();
    const def = (data.providers || []).find(p => p.id === data.default) || (data.providers || [])[0];
    if (def && def.configured) document.getElementById('payOnlineBtn').textContent = `💳 Pay Online with ${def.label}`;
  } catch (e) { /* provider list is optional */ }
}

/* ── Toast ── */
function toast(msg, icon = '✅') {
  const el = document.getElementById('toastEl');
  document.getElementById('toastMsg').textContent = msg;
  document.getElementById('toastIc').textContent  = icon;
  el.classList.add('show');
  clearTimeout(el._t);
  el._t = setTimeout(() => el.classList.remove('show'), 2800);
}

/* The markup keeps its inline handlers (copied unchanged from
   public/payment.html), so the functions they call must be global. */
Object.assign(window, {
  selectPlan, resetCoupon, applyCoupon, copyVal, copyPaymentDetails,
  sendWhatsApp, payOnline,
});

handlePaymentReturn();
initProviders();
init();
