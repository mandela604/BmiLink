// js/controllers/seller-dashboard-controller.js
// Seller dashboard (pages/seller-dashboard.html): boot/auth guard, page
// navigation for every tab, products/categories/orders/contacts CRUD,
// broadcast, analytics, activity feed, cart tracker, stores, team accounts,
// plans & billing and settings. All API calls go through dashboard-service;
// every function used by an inline handler is exposed on window at the bottom.
import {
  refreshSession,
  getDashboard,
  getStoreLink,
  listProducts, getProduct, createProduct, updateProduct, deleteProduct,
  createCategory, deleteCategory,
  listOrders, createOrder, deleteOrder as deleteOrderApi, exportOrdersCSV,
  listContacts, createContact, deleteContact,
  getBroadcastRecipients, getBroadcastTags,
  getAnalytics, exportAnalyticsCSV,
  listActivity, simulateActivity,
  listCartSessions, simulateCartSession,
  listStoreTypes, createStore as createStoreApi, switchStore as switchStoreApi, deleteStore as deleteStoreApi,
  listTeam, createTeamMember, updateTeamMember, deleteTeamMember as deleteTeamMemberApi,
  getSettings, saveStoreIdentity, savePromoBanner as savePromoBannerApi, saveWAGroup as saveWAGroupApi,
  saveCustomDomain, saveTrackingPixels, savePreferences as savePreferencesApi,
  downgradePlan,
  uploadImage, deleteImage,
} from '../services/dashboard-service.js';

/* ════════════════════════════════════════════════════════════
   REQUEST WRAPPER
   dashboard-service rejects on failure; this keeps the page's
   original behaviour: 401 goes to login, anything else toasts
   and the caller gets null.
════════════════════════════════════════════════════════════ */
function redirectToLogin() { window.location.href = '/auth-user.html'; }

async function request(promise) {
  try {
    return await promise;
  } catch (err) {
    if (err.status === 401) { redirectToLogin(); return null; }
    if (!err.status) { toast('Network error — check your connection', '❌'); return null; }
    toast(err.message || 'Request failed', '❌');
    return null;
  }
}

/* ════════════════════════════════════════════════════════════
   STATE  — loaded from backend only, never localStorage
════════════════════════════════════════════════════════════ */
let D = {
  plan: 'free',
  expiryDays: null,
  expiryDate: null,
  activeStoreId: null,
  settings: {},
  stores: [],
  categories: [],
  products: [],
  orderLog: [],
  contacts: [],
  team: [],
  analytics: { visits7: [], orders7: [], totalVisits: 0, totalOrders: 0 },
  feed: [],           // populated from backend recentActivity
  limits: {},
  features: {},
  _totalProducts: 0,
  _orderRevenue: 0,
  _orderCount: 0,
  _storeLink: '',
  userEmail: '',
};

/* ════════════════════════════════════════════════════════════
   LOCAL PLAN LIMITS  (UI fallback only — server is source of truth)
════════════════════════════════════════════════════════════ */
const PLAN_LIMITS_LOCAL = {
  free:     { maxProducts: 10, maxImagesPerProduct: 2, maxSpecsPerProduct: 6, maxOrderLogs: 25, maxCategories: 5, maxContacts: 25, maxStores: 1, maxTeamMembers: 0, canExportCSV: false, canBroadcast: false, canActivity: false, canCartTracker: false, canCreateStore: false, canCustomDomain: false, canPromoBanner: false, canWAGroupCTA: false, canTrackingPixels: false, allowedPixels: [] },
  pro:      { maxProducts: 120, maxImagesPerProduct: 5, maxSpecsPerProduct: 12, maxOrderLogs: 150, maxCategories: 15, maxContacts: 150, maxStores: 1, maxTeamMembers: 1, canExportCSV: false, canBroadcast: false, canActivity: true, canCartTracker: true, canCreateStore: false, canCustomDomain: true, canPromoBanner: true, canWAGroupCTA: true, canTrackingPixels: true, allowedPixels: ['meta'] },
  business: { maxProducts: Infinity, maxImagesPerProduct: 5, maxSpecsPerProduct: Infinity, maxOrderLogs: Infinity, maxCategories: Infinity, maxContacts: Infinity, maxStores: 2, maxTeamMembers: 3, canExportCSV: true, canBroadcast: false, canActivity: true, canCartTracker: true, canCreateStore: true, canCustomDomain: true, canPromoBanner: true, canWAGroupCTA: true, canTrackingPixels: true, allowedPixels: ['meta', 'tiktok', 'ga'] },
};
function getLimits() { return D.limits && Object.keys(D.limits).length ? D.limits : (PLAN_LIMITS_LOCAL[D.plan] || PLAN_LIMITS_LOCAL.free); }

/* ════════════════════════════════════════════════════════════
   PAGINATION STATE
════════════════════════════════════════════════════════════ */
const PG_SIZE = { products: 8, orders: 10, contacts: 10, activity: 15, cart: 15 };
let pages = { products: 1, orders: 1, contacts: 1, activity: 1, cart: 1 };
let filterCat = 'all', cartFilter = 'all';
let editingProdId = null, editingTeamId = null;
let currentImgs = [], currentSpecRows = [];
let bcSelected = new Set();

// Inline spec-row inputs reference currentSpecRows directly, so keep the
// window reference in sync whenever the array is replaced.
function setSpecRows(rows) { currentSpecRows = rows; window.currentSpecRows = rows; }

/* ════════════════════════════════════════════════════════════
   HELPERS
════════════════════════════════════════════════════════════ */
function escHtml(s) {
  return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

// FIX: fmtMoney no longer double-formats. Strip ALL non-digits before formatting.
function fmtMoney(input) {
  const raw = input.value.replace(/[^0-9]/g, '');
  if (!raw) { input.value = ''; return; }
  input.value = parseInt(raw, 10).toLocaleString('en-NG');
}
function parseMoney(val) { return parseInt((val || '').replace(/[^0-9]/g, '') || '0', 10); }
function abbrMoney(n) {
  if (n >= 1e9) return '₦' + (n / 1e9).toFixed(2).replace(/\.?0+$/, '') + 'b';
  if (n >= 1e6) return '₦' + (n / 1e6).toFixed(2).replace(/\.?0+$/, '') + 'm';
  if (n >= 1e3) return '₦' + (n / 1e3).toFixed(1).replace(/\.?0+$/, '') + 'k';
  return '₦' + (n || 0).toLocaleString();
}
function fmtDate(d) {
  if (!d) return '';
  return new Date(d).toLocaleDateString('en-NG', { day: 'numeric', month: 'short', year: 'numeric' });
}
function fmtDateTime(d) {
  if (!d) return '';
  return new Date(d).toLocaleString('en-NG', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

/* ════════════════════════════════════════════════════════════
   SPEC TEMPLATES
════════════════════════════════════════════════════════════ */
const SPEC_TEMPLATES = {
  phone:       [['Brand',''],['Storage',''],['RAM',''],['Color',''],['Battery',''],['Network','5G/4G'],['OS',''],['Condition','Brand New, Sealed'],['Warranty','1 Year']],
  laptop:      [['Brand',''],['Processor',''],['RAM',''],['Storage',''],['Display',''],['OS',''],['Battery',''],['Color',''],['Condition','Brand New']],
  accessories: [['Brand',''],['Model',''],['Compatibility',''],['Color',''],['Condition','Brand New']],
  watch:       [['Brand',''],['Size',''],['Band',''],['Connectivity','GPS'],['Battery',''],['Condition','Brand New']],
  food:        [['Serves',''],['Prep Time',''],['Contains',''],['Allergens','']],
  fashion:     [['Brand',''],['Size',''],['Material',''],['Color',''],['Condition','Brand New']],
  general:     [['Brand',''],['Model',''],['Color',''],['Condition','Brand New'],['Warranty','']],
};
function getSpecTemplate(catName) {
  const n = (catName || '').toLowerCase();
  if (n.includes('phone') || n.includes('mobile')) return SPEC_TEMPLATES.phone;
  if (n.includes('laptop') || n.includes('computer') || n.includes('mac')) return SPEC_TEMPLATES.laptop;
  if (n.includes('access') || n.includes('audio') || n.includes('earphone')) return SPEC_TEMPLATES.accessories;
  if (n.includes('watch') || n.includes('wear')) return SPEC_TEMPLATES.watch;
  if (n.includes('food') || n.includes('drink')) return SPEC_TEMPLATES.food;
  if (n.includes('fashion') || n.includes('cloth')) return SPEC_TEMPLATES.fashion;
  return SPEC_TEMPLATES.general;
}

const EMOJIS = ['📱','💻','⌚','🎧','⚡','🔋','🛍️','👗','📚','🍔','🎯','💊','🏥','🎨','📷','🎮','🧴','🌿','💎','🔑','📦','🎁','🛠️','🏋️','🎵','✈️','🐾','🌸','🍕','☕','📺','🖱️','⌨️','🔌','📡','💡','🔧','🧲'];

/* ════════════════════════════════════════════════════════════
   TOAST
════════════════════════════════════════════════════════════ */
function toast(msg, icon = '✅') {
  const el = document.getElementById('toastEl');
  document.getElementById('toastMsg').textContent = msg;
  document.getElementById('toastIc').textContent  = icon;
  el.classList.add('show');
  clearTimeout(el._t);
  el._t = setTimeout(() => el.classList.remove('show'), 3200);
}

/* ════════════════════════════════════════════════════════════
   SIDEBAR / NAV
════════════════════════════════════════════════════════════ */
function toggleSB() {
  const sb = document.getElementById('SB'), bd = document.getElementById('SBBd'), hb = document.getElementById('HB');
  const o  = sb.classList.toggle('open');
  bd.classList.toggle('show', o);
  hb.classList.toggle('open', o);
}
function closeSB() {
  document.getElementById('SB').classList.remove('open');
  document.getElementById('SBBd').classList.remove('show');
  document.getElementById('HB').classList.remove('open');
}

const PGT = {
  overview: 'Overview', products: 'Products', categories: 'Categories',
  orders: 'Order Log', contacts: 'Contacts', broadcast: 'Broadcast',
  analytics: 'Analytics', activity: 'Activity', 'cart-tracker': 'Cart Tracker',
  stores: 'Stores', team: 'Team Accounts', plans: 'Plans & Billing', settings: 'Settings',
};

function goPage(id, el) {
  document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
  const pg = document.getElementById('page-' + id);
  if (pg) pg.classList.add('active');
  document.querySelectorAll('.sb-item,.bn-item').forEach(n => n.classList.remove('active'));
  document.querySelectorAll(`[data-p="${id}"]`).forEach(n => n.classList.add('active'));
  document.getElementById('topTitle').textContent = PGT[id] || '';
  closeSB();
  if (id === 'analytics')    { renderBigChart(); loadAnalytics(); }
  if (id === 'activity')     { renderActivityPage(); }
  if (id === 'broadcast')    { renderBroadcastPage(); }
  if (id === 'cart-tracker') { renderCartPage(); }
  if (id === 'settings')     { renderSettingsGrid(); }
  if (id === 'plans')        { renderPlans(); }
  if (id === 'team')         { renderTeamPage(); }
  if (id === 'stores')       { renderStoresPage(); }
  if (id === 'products')     { renderProdList(); }
  if (id === 'categories')   { renderCatGrid(); }
  if (id === 'orders')       { renderOrderLog(); }
  if (id === 'contacts')     { renderContactList(); }
}

// FIX: gateNav only takes one argument — the second was unused and caused confusion
function gateNav(pageId) {
  const lim = getLimits();
  const gated = {
    broadcast:      !lim.canBroadcast,
    activity:       !lim.canActivity,
    'cart-tracker': !lim.canCartTracker,
    stores:         !lim.canCreateStore && D.stores.length <= 1,
    team:           lim.maxTeamMembers === 0,
  };
  if (gated[pageId]) {
    toast('Upgrade your plan to access this feature 🔒', '💎');
    return;
  }
  goPage(pageId);
}

/* ════════════════════════════════════════════════════════════
   SIDEBAR UI
════════════════════════════════════════════════════════════ */
function updateSidebarUI() {
  const p   = D.plan;
  const s   = D.settings || {};
  const lim = getLimits();
  const store = D.stores.find(x => x.id === D.activeStoreId) || D.stores[0] || {};

  // Topbar plan pill
  const pill = document.getElementById('planPill');
  if (pill) {
    if (p === 'business') { pill.className = 'plan-pill business'; pill.textContent = '💎 Biz'; }
    else if (p === 'pro') { pill.className = 'plan-pill pro'; pill.textContent = '✅ Pro'; }
    else                  { pill.className = 'plan-pill free'; pill.textContent = 'Free'; }
  }
  const tbEmoji = document.getElementById('tbStoreEmoji'); if (tbEmoji) tbEmoji.textContent = store.emoji || '🛍️';
  const tbName  = document.getElementById('tbStoreName');  if (tbName)  tbName.textContent  = store.name  || 'My Store';

  // Plan banner
  const banner  = document.getElementById('sbPlanBanner');
  const nameEl  = document.getElementById('sbPlanName');
  const badgeEl = document.getElementById('sbPlanStatusBadge');
  const expEl   = document.getElementById('sbExpiry');
  if (banner) {
    banner.classList.remove('plan-biz', 'plan-pro', 'plan-free');
    nameEl.classList.remove('plan-biz', 'plan-pro', 'plan-free');
    if (p === 'business') {
      banner.classList.add('plan-biz'); nameEl.classList.add('plan-biz');
      nameEl.textContent = '💎 Business Plan'; badgeEl.className = 'badge by'; badgeEl.textContent = 'Active';
    } else if (p === 'pro') {
      banner.classList.add('plan-pro'); nameEl.classList.add('plan-pro');
      nameEl.textContent = '✅ Pro Plan'; badgeEl.className = 'badge bg'; badgeEl.textContent = 'Active';
    } else {
      banner.classList.add('plan-free'); nameEl.classList.add('plan-free');
      nameEl.textContent = '○ Free Plan'; badgeEl.className = 'badge bm'; badgeEl.textContent = 'Free';
    }
    if (expEl) {
      if (D.expiryDays !== null && D.expiryDate) {
        expEl.innerHTML = `⏳ <strong class="${p === 'business' ? 'biz' : 'pro'}">${D.expiryDays} days</strong> until renewal · ${D.expiryDate}`;
        expEl.style.display = '';
      } else {
        expEl.style.display = 'none';
      }
    }
  }

  // Store card
  const sbAvi  = document.getElementById('sbAvi');  if (sbAvi)  sbAvi.textContent  = store.emoji || '🛍️';
  const sbName = document.getElementById('sbName'); if (sbName) sbName.textContent = store.name  || 'My Store';
  const sbType = document.getElementById('sbType'); if (sbType) sbType.textContent = store.type  || 'E-Commerce';

  // Store link
  const link = D._storeLink || '';
  const sbLinkTxt   = document.getElementById('sbLinkTxt');   if (sbLinkTxt)   sbLinkTxt.textContent   = link;
  const linkDisplay = document.getElementById('linkDisplay'); if (linkDisplay) linkDisplay.textContent = link;

  // User info
  const sbUserName = document.getElementById('sbUserName'); if (sbUserName) sbUserName.textContent = s.storeName || store.name || 'My Store';
  const sbUemail = document.getElementById('sbUemail'); if (sbUemail) sbUemail.textContent = D.userEmail || '';
  const sbUav      = document.getElementById('sbUav');
  if (sbUav) {
    const initials = (s.storeName || store.name || 'S').split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase();
    sbUav.textContent = initials;
    const userAv = document.getElementById('userAv');
    if (userAv) userAv.textContent = initials;
  }

  // Add store button
  const maxStores = lim.maxStores;
  const sbAdd     = document.getElementById('sbAddStoreBtn');
  if (sbAdd) {
    const atMax = D.stores.length >= maxStores;
    sbAdd.classList.toggle('disabled', atMax);
    sbAdd.title = atMax ? `Max ${maxStores} stores on ${p} plan` : '';
  }
  const sbStoreCount = document.getElementById('sbStoreCount');
  if (sbStoreCount) sbStoreCount.textContent = `(${D.stores.length}/${maxStores})`;

  // Badges
  const sbProdBadge = document.getElementById('sbProdBadge');
  if (sbProdBadge) sbProdBadge.textContent = D._totalProducts ?? 0;
  const sbTeamBadge = document.getElementById('sbTeamBadge');
  if (sbTeamBadge) sbTeamBadge.textContent = D.team.length ?? 0;

  // Locked nav items
  const lockedMap = {
    sbBroadcast: !lim.canBroadcast,
    sbActivity:  !lim.canActivity,
    sbCart:      !lim.canCartTracker,
    sbStores:    !lim.canCreateStore,
    sbTeam:      lim.maxTeamMembers === 0,
  };
  Object.entries(lockedMap).forEach(([elId, shouldLock]) => {
    const el     = document.getElementById(elId); if (!el) return;
    const lockIc = el.querySelector('.lock-ic');
    el.classList.toggle('locked', shouldLock);
    if (lockIc) lockIc.style.display = shouldLock ? '' : 'none';
  });

  // Greeting
  const greet = document.getElementById('greetText');
  if (greet) {
    const h    = new Date().getHours();
    const name = (s.storeName || store.name || '').split(' ')[0] || 'there';
    greet.textContent = `Good ${h < 12 ? 'morning' : h < 17 ? 'afternoon' : 'evening'}, ${name} 👋`;
  }
  const overviewPlanSub = document.getElementById('overviewPlanSub');
  if (overviewPlanSub) {
    overviewPlanSub.textContent = p === 'business' ? 'Business plan · all features active'
      : p === 'pro' ? 'Pro plan · most features active'
      : 'Free plan · upgrade to unlock more';
  }
  const overviewSyncBar = document.getElementById('overviewSyncBar');
  if (overviewSyncBar) {
    overviewSyncBar.innerHTML = p === 'business'
      ? '🔄 <strong>Business Plan active</strong> — your store is live and synced.'
      : p === 'pro'
        ? '🔄 <strong>Pro Plan active</strong> — most features enabled.'
        : '🔄 <strong>Free Plan</strong> — upgrade to unlock Broadcast, Activity, Cart Tracker, Stores & Team.';
  }

  // Export buttons
  ['orderExportBtn', 'anaExportBtn'].forEach(id => {
    const btn = document.getElementById(id);
    if (btn) { btn.style.opacity = lim.canExportCSV ? '1' : '.4'; btn.title = lim.canExportCSV ? '' : 'Upgrade to Business to export'; }
  });
  const orderExNote = document.getElementById('orderExportNote');
  if (orderExNote) orderExNote.textContent = lim.canExportCSV ? ' Business plan exports CSV.' : ' Upgrade to Business to export CSV.';

  const addStorePageBtn = document.getElementById('addStorePageBtn');
  if (addStorePageBtn) addStorePageBtn.style.opacity = (p !== 'business' || D.stores.length >= maxStores) ? '.4' : '1';
}

function copyLink() {
  const link = document.getElementById('linkDisplay')?.textContent || '';
  if (!link) return;
  navigator.clipboard.writeText(link).catch(() => {});
  toast('Store link copied!', '🔗');
}

/* ════════════════════════════════════════════════════════════
   PAGINATION HELPER
════════════════════════════════════════════════════════════ */
function renderPager(containerId, currentPage, totalPages, onPageChange, totalItems) {
  const el = document.getElementById(containerId); if (!el) return;
  if (totalPages <= 1) { el.innerHTML = ''; return; }
  let html = `<div class="pagination">`;
  html += `<button class="pg-btn" ${currentPage === 1 ? 'disabled' : ''} onclick="(${onPageChange.toString()})(${currentPage - 1})">‹</button>`;
  for (let i = 1; i <= totalPages; i++) {
    if (totalPages > 7 && i > 2 && i < totalPages - 1 && Math.abs(i - currentPage) > 1) {
      if (i === 3 || i === totalPages - 2) html += `<span class="pg-info">…</span>`;
      continue;
    }
    html += `<button class="pg-btn ${i === currentPage ? 'active' : ''}" onclick="(${onPageChange.toString()})(${i})">${i}</button>`;
  }
  html += `<button class="pg-btn" ${currentPage === totalPages ? 'disabled' : ''} onclick="(${onPageChange.toString()})(${currentPage + 1})">›</button>`;
  if (totalItems !== undefined) html += `<span class="pg-info">${totalItems} total</span>`;
  html += `</div>`;
  el.innerHTML = html;
}

/* ════════════════════════════════════════════════════════════
   INIT — single boot call
════════════════════════════════════════════════════════════ */
async function init() {
  // Verify session is valid
  await refreshSession().catch(() => {});

  // Load all dashboard data
  const data = await request(getDashboard());

  console.log('=== STORE DASHBOARD ANALYTICS ===');
  console.log('analytics.visits7:', data.analytics?.visits7);
  console.log('analytics.orders7:', data.analytics?.orders7);
  console.log('analytics.totalVisits:', data.analytics?.totalVisits);
  console.log('analytics.totalOrders:', data.analytics?.totalOrders);
  console.log('analytics.cartSessions:', data.analytics?.cartSessions);
  console.log('================================');

  if (!data) { redirectToLogin(); return; }

  D.plan           = data.plan          || 'free';
  D.expiryDate     = data.expiryDate    || null;
  D.expiryDays     = data.expiryDays    || null;
  D.activeStoreId  = data.activeStoreId || null;
  D.settings       = data.settings      || {};
  D.stores         = data.stores        || [];
  D.categories     = data.categories    || [];
  D.products       = data.products      || [];
  D.orderLog       = data.orderLog      || [];
  D.contacts       = data.contacts      || [];
  D.team           = data.team          || [];
  D.analytics      = data.analytics     || { visits7: [], orders7: [], totalVisits: 0, totalOrders: 0 };
  
  // DEBUG - remove after fixing
  console.log('=== DASHBOARD DATA FROM BACKEND ===');
  console.log('Full response:', JSON.stringify(data, null, 2));
  console.log('analytics:', data.analytics);
  console.log('visits7:', data.analytics?.visits7);
  console.log('orders7:', data.analytics?.orders7);
  console.log('cartSessions:', data.analytics?.cartSessions);
  console.log('products:', data.products?.length, 'items, first:', data.products?.[0]);
  console.log('products clicks sample:', data.products?.map(p => ({name: p.name, clicks: p.clicks})));
  console.log('recentActivity:', data.recentActivity);
  console.log('planLimits:', data.planLimits);
  console.log('features:', data.features);
  console.log('===================================');
  // FIX: recentActivity now comes from backend, no longer an empty array
  D.feed           = data.recentActivity || [];
  D.limits         = data.planLimits    || {};
  D.features       = data.features      || {};
  D._totalProducts = data.products?.length || 0;
  // Seed order stats from dashboard payload
  D._orderRevenue  = data.analytics?.totalRevenue || 0;

  // Fetch store public link
  if (D.activeStoreId) {
    const linkData = await request(getStoreLink(D.activeStoreId));
    if (linkData) D._storeLink = linkData.publicLink || '';
  }

  // Move this OUTSIDE the if block
  D.userEmail = data.user?.email || '';

  // Re-run sidebar update now that email is available
  const sbUemail = document.getElementById('sbUemail');
  if (sbUemail) sbUemail.textContent = D.userEmail;
  updateSidebarUI();
  renderOvChart();
  renderTopProds();
  renderRecentFeed();
  renderProdList();
  renderFilterBar();
  renderCatGrid();
  updateOverviewStats();
  // DEBUG
  const _v7 = (D.analytics.visits7 || []).reduce((s,v)=>s+v,0);
  const _o7 = (D.analytics.orders7 || []).reduce((s,v)=>s+v,0);
  buildEmojiGrid('prodEmojiGrid', 'prodEmoji');
  buildEmojiGrid('catEmojiGrid', 'catEmoji');
  fillCatSelect();
  fillOlProductSel();
  renderOrderLog();
  // FIX: seed order stats from init data so they show before renderOrderLog resolves
  updateOrderStats(D._orderRevenue, D._orderCount);
  renderContactList();
  updateContactSub();
}

/* ════════════════════════════════════════════════════════════
   CHARTS
════════════════════════════════════════════════════════════ */
function renderOvChart() {
  // FIX: uses real backend data, no hardcoded demo values
  const v7  = D.analytics.visits7  || Array(7).fill(0);
  const o7  = D.analytics.orders7  || Array(7).fill(0);
  const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  const mx   = Math.max(...v7, ...o7, 1);
  document.getElementById('ovChart').innerHTML = days.map((day, i) => `
    <div class="cc">
      <div class="cbi">
        <div class="cb2 cbv" style="height:${Math.round((v7[i] || 0) / mx * 100)}%"></div>
        <div class="cb2 cbo" style="height:${Math.round((o7[i] || 0) / mx * 100)}%"></div>
      </div>
      <div class="cd">${day}</div>
    </div>`).join('');
}

function renderBigChart() {
  const el = document.getElementById('bigChart'); if (!el) return;
  el.innerHTML = `<div style="color:var(--muted);font-size:11px;padding:20px">Loading…</div>`;
}

/* ════════════════════════════════════════════════════════════
   OVERVIEW
════════════════════════════════════════════════════════════ */
function updateOverviewStats() {
  const a  = D.analytics || {};
  const v7 = (a.visits7  || []).reduce((s, v) => s + v, 0);
  const o7 = (a.orders7  || []).reduce((s, v) => s + v, 0);

  const el = id => document.getElementById(id);

  if (el('svVisits')) el('svVisits').textContent = v7.toLocaleString();
  if (el('svOrders')) el('svOrders').textContent = o7.toLocaleString();
  if (el('svProds'))  el('svProds').textContent  = D.products.filter(p => p.status === 'active').length;
  
  // Cart Sessions — fallback to total from analytics
  if (el('svCarts'))  el('svCarts').textContent  = (a.cartSessions || a.totalCartSessions || 0).toLocaleString();
}


function renderTopProds() {
  const sorted = [...D.products].sort((a, b) => (b.clicks || 0) - (a.clicks || 0)).slice(0, 5);
  const mx = sorted[0]?.clicks || 1;
  document.getElementById('topProds').innerHTML = sorted.length
    ? sorted.map((p, i) => `
      <div style="display:flex;align-items:center;gap:8px;padding:8px 0;border-bottom:1px solid var(--border)">
        <div style="font-family:var(--fh);font-size:12px;font-weight:800;color:var(--muted);width:14px">${i + 1}</div>
        <div style="font-size:17px">${p.emoji || '📦'}</div>
        <div style="flex:1">
          <div style="font-size:12px;font-weight:700">${escHtml(p.name)}</div>
          <div style="font-size:9px;color:var(--muted)">${p.clicks || 0} taps</div>
        </div>
        <div style="width:40px;height:3px;background:var(--border);border-radius:2px">
          <div style="height:100%;background:var(--green);border-radius:2px;width:${Math.round((p.clicks || 0) / mx * 100)}%"></div>
        </div>
      </div>`).join('')
    : '<div class="empty"><div class="es">No products yet</div></div>';
}

// FIX: D.feed is now populated from backend recentActivity
function renderRecentFeed() {
  document.getElementById('recentFeed').innerHTML = D.feed.slice(0, 5).map(feedHTML).join('')
    || '<div class="empty"><div class="es">No activity yet</div></div>';
}

/* ════════════════════════════════════════════════════════════
   ANALYTICS
════════════════════════════════════════════════════════════ */
async function loadAnalytics() {
  const data = await request(getAnalytics());
  console.log('=== ANALYTICS API RESPONSE ===');
  console.log('Full response:', data);
  console.log('totalVisits:', data?.totalVisits);
  console.log('totalOrders:', data?.totalOrders);
  console.log('conversionRate:', data?.conversionRate);
  console.log('cartConversionRate:', data?.cartConversionRate);
  console.log('topProductName:', data?.topProductName);
  console.log('totalRevenue:', data?.totalRevenue);
  console.log('trend:', data?.trend);
  console.log('================================');

 
  if (!data) return;

  const el = id => document.getElementById(id);
  if (el('anaVisits'))  el('anaVisits').textContent  = (data.totalVisits  || 0).toLocaleString();
  if (el('anaOrders'))  el('anaOrders').textContent  = (data.totalOrders  || 0).toLocaleString();
  if (el('anaRate'))    el('anaRate').textContent     = (data.conversionRate || 0) + '%';
  if (el('anaCartRate')) el('anaCartRate').textContent = (data.cartConversionRate || 0) + '%';
  if (el('anaTopProd')) el('anaTopProd').textContent  = data.topProductName || '—';
  if (el('anaRevenue')) el('anaRevenue').textContent  = abbrMoney(data.totalRevenue || 0);

  const trend = (data.trend || []).map(d => d.count || 0);
  const mx    = Math.max(...trend, 1);
  const bigChart = document.getElementById('bigChart');
  if (bigChart && trend.length) {
    bigChart.innerHTML = trend.map((v, i) => `
      <div class="bcl">
        <div class="bbr" style="height:${Math.round(v / mx * 100)}%;background:linear-gradient(180deg,var(--green),rgba(0,226,122,.2))"></div>
        <div class="bbl">${i === 0 ? 'D1' : i === trend.length - 1 ? 'Now' : ''}</div>
      </div>`).join('');
  } else if (bigChart) {
    bigChart.innerHTML = '<div style="color:var(--muted);font-size:11px;padding:20px">No data yet</div>';
  }

  const analyticsSub = document.getElementById('analyticsPlanSub');
  if (analyticsSub) analyticsSub.textContent = D.plan === 'business' ? 'Business plan — full access + CSV export'
    : D.plan === 'pro' ? 'Pro plan — full analytics'
    : 'Free plan — analytics included';
}

async function exportAnalytics() {
  if (!getLimits().canExportCSV) { toast('Upgrade to Business to export CSV', '💎'); return; }
  const r = await request(exportAnalyticsCSV());
  if (!r || !r.ok) { toast('Export failed', '❌'); return; }
  const blob = await r.blob();
  const url  = URL.createObjectURL(blob);
  const a    = document.createElement('a');
  a.href = url; a.download = `analytics-${Date.now()}.csv`; a.click();
  URL.revokeObjectURL(url);
  toast('Analytics exported', '⬇');
}

/* ════════════════════════════════════════════════════════════
   ACTIVITY
════════════════════════════════════════════════════════════ */
function feedHTML(a) {
  const map = {
    cart:       { bg: 'var(--purple-dim)', ic: '🛒', label: 'Cart',  badgeCls: 'bp', text: () => `Cart: <strong>${(a.items || []).map(i => typeof i === 'object' ? escHtml(i.name || '') : escHtml(i)).join(', ')}</strong>` },
    order_tap:  { bg: 'var(--green-dim)',  ic: '💬', label: 'Order', badgeCls: 'bg', text: () => `Order tap for <strong>${escHtml(a.productId || a.prod || '')}</strong>` },
    order:      { bg: 'var(--green-dim)',  ic: '💬', label: 'Order', badgeCls: 'bg', text: () => `Order tap for <strong>${escHtml(a.prod || '')}</strong>` },
    visit:      { bg: 'var(--blue-dim)',   ic: '👁️', label: 'Visit', badgeCls: 'bb', text: () => `Store visit <em style="color:var(--muted);font-size:9px">(anonymous)</em>` },
  };
  const cfg = map[a.type] || map.visit;
  return `
    <div style="display:flex;gap:9px;align-items:flex-start;padding:10px 0;border-bottom:1px solid var(--border)">
      <div style="width:30px;height:30px;border-radius:8px;flex-shrink:0;display:flex;align-items:center;justify-content:center;font-size:13px;background:${cfg.bg}">${cfg.ic}</div>
      <div style="flex:1">
        <div style="font-size:11px;font-weight:500;line-height:1.4">${cfg.text()}</div>
        <div style="font-size:9px;color:var(--muted);margin-top:2px">${fmtDateTime(a.createdAt) || a.time || ''}</div>
      </div>
      <span class="badge ${cfg.badgeCls}" style="font-size:8px">${cfg.label}</span>
    </div>`;
}

async function renderActivityPage() {
  const content = document.getElementById('activityContent');
  const simBtn  = document.getElementById('simActBtn');
  if (!content) return;
  if (!D.features.canActivity) {
    content.innerHTML = `<div class="page-lock"><div class="pli">🔒</div><div class="plt">Activity Feed is locked</div><div class="pls">Upgrade to Pro or Business plan to see real-time anonymous store activity.</div><button class="btn btn-green btn-sm" onclick="goPage('plans')">Upgrade Plan</button></div>`;
    if (simBtn) simBtn.style.display = 'none';
    return;
  }
  content.innerHTML = `<div class="card"><div class="cb" id="fullFeed"><div style="padding:24px;text-align:center;color:var(--muted)">Loading…</div></div></div><div id="activityPager"></div>`;
  if (simBtn) simBtn.style.display = '';
  await renderFullFeed();
}

async function renderFullFeed() {
  const el = document.getElementById('fullFeed'); if (!el) return;
  const ps = PG_SIZE.activity, pg = pages.activity;
  const data = await request(listActivity({ page: pg, limit: ps }));
  if (!data) return;
  const items = data.activities || [];
  const total = data.total      || 0;
  el.innerHTML = items.map(feedHTML).join('') || '<div class="empty"><div class="ei">🔔</div><div class="es">No activity yet.</div></div>';
  renderPager('activityPager', pg, Math.ceil(total / ps) || 1, p => { pages.activity = p; renderFullFeed(); }, total);
}

// FIX: removed browser-side process.env.NODE_ENV check (it never worked in browser)
// Simulation is blocked on the server side for production — safe to call here
async function simActivity() {
  if (!D.features.canActivity) { toast('Upgrade to Pro or Business to use Activity', '🔒'); return; }
  const res = await request(simulateActivity());
  if (res) {
    const icon = res.type === 'cart' ? '🛒' : res.type === 'order_tap' ? '💬' : '👁️';
    toast(`${icon} ${res.type} simulated`, '⚡');
    renderFullFeed();
  }
}

/* ════════════════════════════════════════════════════════════
   CART TRACKER
════════════════════════════════════════════════════════════ */
async function renderCartPage() {
  const content = document.getElementById('cartContent');
  const simBtn  = document.getElementById('simCartBtn');
  if (!content) return;
  if (!D.features.canCartTracker) {
    content.innerHTML = `<div class="page-lock"><div class="pli">🔒</div><div class="plt">Cart Tracker is locked</div><div class="pls">Upgrade to Pro or Business to track anonymous multi-product cart sessions.</div><button class="btn btn-green btn-sm" onclick="goPage('plans')">Upgrade Plan</button></div>`;
    if (simBtn) simBtn.style.display = 'none';
    return;
  }
  content.innerHTML = `
    <div class="info-box purple"><span style="font-size:17px">🛒</span><div class="ib-txt">Anonymous multi-product browser cart sessions from your store.</div></div>
    <div class="mcg">
      <div class="ms" style="--c:var(--purple)"><div class="msv" id="ctS">…</div><div class="msl">Sessions</div></div>
      <div class="ms" style="--c:var(--green)"><div class="msv" id="ctSnt">…</div><div class="msl">Sent</div></div>
      <div class="ms" style="--c:var(--red)"><div class="msv" id="ctAb">…</div><div class="msl">Abandoned</div></div>
      <div class="ms" style="--c:var(--yellow)"><div class="msv" id="ctAvg">…</div><div class="msl">Avg Items</div></div>
      <div class="ms" style="--c:var(--blue)"><div class="msv" id="ctVal">…</div><div class="msl">Avg Value</div></div>
      <div class="ms" style="--c:var(--orange)"><div class="msv" id="ctCnv">…</div><div class="msl">Conversion</div></div>
    </div>
    <div class="card">
      <div class="ch"><div class="ct">Cart Sessions</div>
        <div style="display:flex;gap:5px">
          <button class="fchip active" onclick="setCartF('all',this)">All</button>
          <button class="fchip" onclick="setCartF('sent',this)">Sent</button>
          <button class="fchip" onclick="setCartF('abandoned',this)">Abandoned</button>
        </div>
      </div>
      <div class="cb" id="cartFeed"><div style="padding:20px;text-align:center;color:var(--muted)">Loading…</div></div>
    </div>
    <div id="cartPager"></div>`;
  if (simBtn) simBtn.style.display = '';
  await loadCartData();
}

async function loadCartData() {
  const ps   = PG_SIZE.cart, pg = pages.cart;
  const data = await request(listCartSessions({ filter: cartFilter, page: pg, limit: ps }));
    console.log('=== CART TRACKER API RESPONSE ===');
  console.log('Full response:', data);
  console.log('stats:', data?.stats);
  console.log('sessions count:', data?.sessions?.length);
  console.log('total:', data?.total);
  console.log('================================');

  
  if (!data) return;

  const s = data.stats || {};
  const setEl = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
  setEl('ctS',   s.total      || 0);
  setEl('ctSnt', s.sent       || 0);
  setEl('ctAb',  s.abandoned  || 0);
  setEl('ctAvg', s.avgItems   || 0);
  setEl('ctVal', abbrMoney(s.avgValue || 0));
  setEl('ctCnv', (s.conversion || 0) + '%');
  // Update overview cart stat
  const svCarts = document.getElementById('svCarts');
  if (svCarts) svCarts.textContent = s.total || 0;

  const sessions  = data.sessions || [];
  const total     = data.total    || 0;
  const cartFeed  = document.getElementById('cartFeed');
  if (cartFeed) {
    cartFeed.innerHTML = sessions.length
      ? sessions.map(e => `
          <div style="display:flex;align-items:flex-start;gap:9px;padding:11px 0;border-bottom:1px solid var(--border)">
            <div style="width:30px;height:30px;border-radius:8px;flex-shrink:0;display:flex;align-items:center;justify-content:center;font-size:13px;background:${e.sent ? 'var(--green-dim)' : 'var(--red-dim)'}">🛒</div>
            <div style="flex:1">
              <div style="font-size:11px;font-weight:600">${abbrMoney(e.total || 0)} · ${(e.items || []).length} item${(e.items || []).length !== 1 ? 's' : ''} · <span style="${e.sent ? 'color:var(--green)' : 'color:var(--red)'}">${e.sent ? 'Sent' : 'Abandoned'}</span></div>
              <div style="display:flex;flex-wrap:wrap;gap:3px;margin-top:4px">${(e.items || []).map(item => `<span style="background:var(--surface3);border:1px solid var(--border);border-radius:5px;padding:1px 6px;font-size:9px;font-weight:700;color:var(--muted2)">${escHtml(typeof item === 'object' ? (item.name || '') : item)}</span>`).join('')}</div>
              <div style="font-size:9px;color:var(--muted);margin-top:3px">${fmtDateTime(e.createdAt)}</div>
            </div>
            <span class="badge ${e.sent ? 'bg' : 'br'}">${e.sent ? '✓' : '✕'}</span>
          </div>`).join('')
      : '<div class="empty"><div class="ei">🛒</div><div class="es">No sessions yet</div></div>';
  }
  renderPager('cartPager', pg, Math.ceil(total / ps) || 1, p => { pages.cart = p; loadCartData(); }, total);
}

function setCartF(f, btn) {
  cartFilter = f; pages.cart = 1;
  document.querySelectorAll('#page-cart-tracker .fchip').forEach(c => c.classList.remove('active'));
  if (btn) btn.classList.add('active');
  loadCartData();
}

async function simCartEvent() {
  if (!D.features.canCartTracker) { toast('Upgrade to Pro or Business to use Cart Tracker', '🔒'); return; }
  const res = await request(simulateCartSession());
  if (res) { toast('🛒 Cart session simulated', '⚡'); loadCartData(); }
}

/* ════════════════════════════════════════════════════════════
   PRODUCTS
════════════════════════════════════════════════════════════ */
async function renderProdList() {
  const lim  = getLimits();
  const ps   = PG_SIZE.products, pg = pages.products;
  const data = await request(listProducts({ page: pg, limit: ps, category: filterCat }));
  if (!data) return;

  const items  = data.products || [];
  const total  = data.total    || 0;
  D._totalProducts = total;
  const sbProdBadge = document.getElementById('sbProdBadge');
  if (sbProdBadge) sbProdBadge.textContent = total;

  const sub = document.getElementById('prodSubLbl');
  if (sub) sub.textContent = `${total} total`;

  const info    = document.getElementById('prodLimitInfo');
  const infoTxt = document.getElementById('prodLimitTxt');
  const maxP    = lim.maxProducts;
  if (info && infoTxt && maxP !== Infinity) {
    const near = total >= maxP * 0.8;
    info.style.display = near ? '' : 'none';
    infoTxt.textContent = `${total}/${maxP} products on ${D.plan} plan.${total >= maxP ? ' Limit reached — upgrade to add more.' : ''}`;
  } else if (info) {
    info.style.display = 'none';
  }

  const statusMap = { active: { c: 'bg', l: 'Active' }, soldout: { c: 'br', l: 'Sold Out' }, hidden: { c: 'bm', l: 'Hidden' } };
  document.getElementById('prodList').innerHTML = items.length
    ? items.map(p => {
        const cat      = D.categories.find(c => String(c.id) === String(p.catId));
        const s        = statusMap[p.status] || statusMap.active;
        const firstImg = p.images?.[0];
        const imgCount = p.images?.length || 0;
        const specCount = (p.specs || []).filter(sp => sp.k && sp.v).length;
        return `<div class="pi">
          <div class="pth">
            ${firstImg ? `<img src="${escHtml(firstImg)}" onerror="this.style.display='none'"/>` : ''}
            <span ${firstImg ? 'style="display:none"' : ''}>${p.emoji || '📦'}</span>
            ${imgCount > 1 ? `<span class="icb">×${imgCount}</span>` : ''}
          </div>
          <div class="pinfo">
            <div class="pn">${escHtml(p.name)}</div>
            <div class="pcr">
              <span class="badge bm" style="font-size:8px">${cat ? cat.emoji + ' ' + escHtml(cat.name) : '—'}</span>
              <span class="badge ${s.c}" style="font-size:8px">${s.l}</span>
              ${p.isHot ? '<span class="badge by" style="font-size:8px">🔥</span>' : ''}
              ${p.isNew ? '<span class="badge bb" style="font-size:8px">New</span>' : ''}
              ${specCount > 0 ? `<span class="badge bm" style="font-size:8px">📋 ${specCount}</span>` : ''}
            </div>
          </div>
          <div class="pp">₦${(p.price || 0).toLocaleString()}</div>
          <div class="pa">
            <button class="ib2" onclick="openEditProd('${p.id}')">✏️</button>
            <button class="ib2 del" onclick="deleteProd('${p.id}')">🗑️</button>
          </div>
        </div>`;
      }).join('')
    : '<div class="empty"><div class="ei">📦</div><div class="et">No products yet</div><div class="es">Tap "+ Product" to add your first listing</div></div>';

  renderPager('prodPager', pg, Math.ceil(total / ps) || 1, p => { pages.products = p; renderProdList(); }, total);
}

function renderFilterBar() {
  const all = D._totalProducts;
  let h = `<button class="fchip ${filterCat === 'all' ? 'active' : ''}" onclick="setFilter('all')">All (${all})</button>`;
  D.categories.forEach(c => {
    const cnt   = D.products.filter(p => String(p.catId) === String(c.id)).length;
    const label = c.name.length > 10 ? c.name.substring(0, 10) + '…' : c.name;
    h += `<button class="fchip ${filterCat == c.id ? 'active' : ''}" onclick="setFilter('${c.id}')" title="${escHtml(c.name)}">${c.emoji} ${escHtml(label)} (${cnt})</button>`;
  });
  document.getElementById('filterBar').innerHTML = h;
}

function setFilter(cat) { filterCat = cat; pages.products = 1; renderFilterBar(); renderProdList(); }

// FIX: fillCatSelect is called after categories are loaded in init(), so there's no race condition
function fillCatSelect() {
  const sel = document.getElementById('pCat');
  if (sel) sel.innerHTML = D.categories.map(c => `<option value="${c.id}">${c.emoji} ${escHtml(c.name)}</option>`).join('');
}

function fillOlProductSel() {
  const sel = document.getElementById('olProduct');
  if (sel) sel.innerHTML = D.products.map(p => `<option value="${p.id}">${p.emoji || '📦'} ${escHtml(p.name)} — ₦${(p.price || 0).toLocaleString()}</option>`).join('');
}

/* ─── Product Modal ─── */
function switchProdTab(idx) {
  ['pmPane0', 'pmPane1'].forEach((id, i) => document.getElementById(id).classList.toggle('active', i === idx));
  ['pmTab0',  'pmTab1'].forEach((id, i) => document.getElementById(id).classList.toggle('active', i === idx));
  if (idx === 1) updateSpecQuickFill();
}

function openProdModal() {
  const lim = getLimits();
  if (lim.maxProducts !== Infinity && D._totalProducts >= lim.maxProducts) {
    toast(`Product limit reached (${lim.maxProducts} max on ${D.plan} plan). Upgrade to add more. 🔒`, '💎');
    return;
  }
  editingProdId = null; currentImgs = []; setSpecRows([]);
  document.getElementById('prodModalTitle').textContent = 'Add Product';
  ['pName', 'pDesc', 'pPromo', 'pPrice', 'pOldPrice', 'pStock', 'imgUrlInput'].forEach(id => {
    const el = document.getElementById(id); if (el) el.value = '';
  });
  document.getElementById('pStatus').value   = 'active';
  document.getElementById('pIsNew').value    = 'false';
  document.getElementById('pIsHot').value    = 'false';
  document.getElementById('prodEmoji').value = '📦';
  document.querySelectorAll('#prodEmojiGrid .em-opt').forEach(e => e.classList.remove('sel'));
  renderImgThumbs(); fillCatSelect(); renderSpecRows(); switchProdTab(0);
  document.getElementById('prodModal').classList.add('open');
}

async function openEditProd(id) {
  editingProdId = id;
  document.getElementById('prodModalTitle').textContent = 'Edit Product';
  document.getElementById('prodModal').classList.add('open');
  const p = await request(getProduct(id));
  if (!p) { document.getElementById('prodModal').classList.remove('open'); return; }

  currentImgs     = (p.images || []).map(src => ({ type: 'url', src }));
  setSpecRows((p.specs  || []).map(s => ({ k: s.k || '', v: s.v || '' })));

  document.getElementById('pName').value      = p.name || '';
  document.getElementById('pPrice').value     = (p.price || 0).toLocaleString('en-NG');
  document.getElementById('pOldPrice').value  = p.originalPrice ? p.originalPrice.toLocaleString('en-NG') : '';
  document.getElementById('pDesc').value      = p.desc  || '';
  document.getElementById('pPromo').value     = p.promo || '';
  document.getElementById('pStock').value     = p.stock || '';
  document.getElementById('pStatus').value    = p.status || 'active';
  document.getElementById('pIsNew').value     = p.isNew ? 'true' : 'false';
  document.getElementById('pIsHot').value     = p.isHot ? 'true' : 'false';
  document.getElementById('prodEmoji').value  = p.emoji || '📦';
  document.getElementById('imgUrlInput').value = '';
  fillCatSelect();
  document.getElementById('pCat').value = p.catId || '';
  document.querySelectorAll('#prodEmojiGrid .em-opt').forEach(e => e.classList.toggle('sel', e.dataset.e === p.emoji));
  renderImgThumbs(); renderSpecRows(); switchProdTab(0);
}

function closeProdModal() { document.getElementById('prodModal').classList.remove('open'); }

async function handleImgUpload(e) {
  const lim       = getLimits();
  const files     = Array.from(e.target.files);
  const remaining = lim.maxImagesPerProduct - currentImgs.length;
  for (const file of files.slice(0, remaining)) {
    if (file.size > 5 * 1024 * 1024) { toast('Image too large (max 5MB)', '⚠️'); continue; }
    const res = await request(uploadImage(file));
    if (res) {
      currentImgs.push({ type: 'url', src: res.url, publicId: res.publicId });
      renderImgThumbs();
    }
  }
  e.target.value = '';
}

function addImgUrl() {
  const url = document.getElementById('imgUrlInput').value.trim();
  if (!url) { toast('Enter an image URL', '⚠️'); return; }
  const lim = getLimits();
  if (currentImgs.length >= lim.maxImagesPerProduct) { toast(`Max ${lim.maxImagesPerProduct} images on ${D.plan} plan`, '⚠️'); return; }
  currentImgs.push({ type: 'url', src: url });
  document.getElementById('imgUrlInput').value = '';
  renderImgThumbs();
}

// FIX: pass publicId correctly in request body
async function removeImg(i) {
  const img = currentImgs[i];
  if (img?.publicId) {
    await request(deleteImage(img.publicId));
  }
  currentImgs.splice(i, 1);
  renderImgThumbs();
}

function renderImgThumbs() {
  document.getElementById('imgThumbStrip').innerHTML = currentImgs.map((img, i) =>
    `<div class="img-thumb"><img src="${escHtml(img.src)}" onerror="this.src=''"/><button class="img-thumb-rm" onclick="removeImg(${i})">✕</button></div>`
  ).join('');
}

async function saveProd() {
  const name  = document.getElementById('pName').value.trim();
  const price = parseMoney(document.getElementById('pPrice').value);
  if (!name || !price) { toast('Enter name and price (Tab 1)', '⚠️'); switchProdTab(0); return; }

  const lim = getLimits();
  if (!editingProdId && lim.maxProducts !== Infinity && D._totalProducts >= lim.maxProducts) {
    toast(`Limit reached: max ${lim.maxProducts} products on ${D.plan} plan`, '💎'); return;
  }

  const op    = parseMoney(document.getElementById('pOldPrice').value) || null;
  const specs = currentSpecRows.filter(r => r.k.trim() && r.v.trim());
  const catId = document.getElementById('pCat').value || (D.categories[0]?.id || '');

  const payload = {
    emoji:         document.getElementById('prodEmoji').value,
    images:        currentImgs.map(i => i.src),
    name,
    price,
    originalPrice: op && op > price ? op : null,
    catId:         String(catId),
    desc:          document.getElementById('pDesc').value.trim(),
    promo:         document.getElementById('pPromo').value.trim() || null,
    status:        document.getElementById('pStatus').value,
    isNew:         document.getElementById('pIsNew').value === 'true',
    isHot:         document.getElementById('pIsHot').value === 'true',
    stock:         parseInt(document.getElementById('pStock').value) || 0,
    specs,
  };

  let res;
  if (editingProdId) {
    res = await request(updateProduct(editingProdId, payload));
    if (res) {
      const idx = D.products.findIndex(p => String(p.id) === String(editingProdId));
      if (idx !== -1) D.products[idx] = res;
      toast('Product updated', '✅');
    }
  } else {
    res = await request(createProduct(payload));
    if (res) {
      D.products.push(res);
      D._totalProducts = (D._totalProducts || 0) + 1;
      toast('Product added & live on store', '✅');
    }
  }

  if (!res) return;
  closeProdModal();
  renderProdList();
  renderFilterBar();
  renderTopProds();
  fillOlProductSel();
  updateOverviewStats();
  const sbProdBadge = document.getElementById('sbProdBadge');
  if (sbProdBadge) sbProdBadge.textContent = D._totalProducts;
}

// FIX: deleteProd now tells backend to clean up Cloudinary images
// (server-side cleanup is fire-and-forget in dashboardRoutes.js)
async function deleteProd(id) {
  if (!confirm('Delete this product?')) return;
  const res = await request(deleteProduct(id));
  if (!res) return;
  D.products = D.products.filter(p => String(p.id) !== String(id));
  D._totalProducts = Math.max(0, (D._totalProducts || 1) - 1);
  renderProdList();
  renderFilterBar();
  renderTopProds();
  fillOlProductSel();
  updateOverviewStats();
  toast('Product deleted', '🗑️');
}

/* ─── Spec Rows ─── */
function addSpecRow(k, v)   { currentSpecRows.push({ k: k || '', v: v || '' }); renderSpecRows(); }
function removeSpecRow(i)   { currentSpecRows.splice(i, 1); renderSpecRows(); }
function renderSpecRows() {
  const container = document.getElementById('specRowsContainer');
  if (!currentSpecRows.length) {
    container.innerHTML = `<div style="text-align:center;padding:18px;color:var(--muted);font-size:12px">No specs yet — tap "+ Add Spec Row".</div>`;
    document.getElementById('specPreviewBox').style.display = 'none';
    return;
  }
  container.innerHTML = currentSpecRows.map((row, i) => `
    <div class="spec-row">
      <input class="fi" style="font-size:12px" placeholder="e.g. Storage" value="${escHtml(row.k)}" oninput="currentSpecRows[${i}].k=this.value;updateSpecPreview()"/>
      <input class="fi" style="font-size:12px" placeholder="e.g. 256GB" value="${escHtml(row.v)}" oninput="currentSpecRows[${i}].v=this.value;updateSpecPreview()"/>
      <button class="spec-rm" onclick="removeSpecRow(${i})">✕</button>
    </div>`).join('');
  updateSpecPreview();
}
function updateSpecPreview() {
  const filled = currentSpecRows.filter(r => r.k && r.v);
  const box    = document.getElementById('specPreviewBox');
  if (!filled.length) { box.style.display = 'none'; return; }
  box.style.display = 'block';
  document.getElementById('specPreviewRows').innerHTML = filled.map(r =>
    `<div class="spec-preview-row"><div class="spec-preview-key">${escHtml(r.k)}</div><div class="spec-preview-val">${escHtml(r.v)}</div></div>`
  ).join('');
}
function updateSpecQuickFill() {
  const catId   = document.getElementById('pCat')?.value;
  const cat     = D.categories.find(c => String(c.id) === String(catId));
  const catName = cat?.name || '';
  const label   = document.getElementById('specCatLabel');
  if (label) label.textContent = catName ? `Quick fill for "${catName}"` : 'pick a category on tab 1';
  const tpl  = getSpecTemplate(catName);
  const cont = document.getElementById('specQuickFill');
  if (cont) cont.innerHTML = tpl.map(([k]) => `<button class="spec-qbtn" onclick="quickFillSpec('${escHtml(k)}')">${k}</button>`).join('');
}
function quickFillSpec(key) {
  const ex = currentSpecRows.findIndex(r => r.k === key);
  if (ex === -1) {
    const catId = document.getElementById('pCat')?.value;
    const cat   = D.categories.find(c => String(c.id) === String(catId));
    const tpl   = getSpecTemplate(cat?.name || '');
    const entry = tpl.find(([k]) => k === key);
    addSpecRow(key, entry ? entry[1] : '');
    toast(`"${key}" added — fill in the value`, '📋');
  } else {
    toast(`"${key}" already in list`, 'ℹ️');
  }
}

/* ════════════════════════════════════════════════════════════
   CATEGORIES
════════════════════════════════════════════════════════════ */
async function renderCatGrid() {
  const lim = getLimits();
  const el  = document.getElementById('catGrid');
  const sub = document.getElementById('catSubLbl');
  if (sub) sub.textContent = `${D.categories.length} total${lim.maxCategories !== Infinity ? ' · max ' + lim.maxCategories : ''}`;

  const catInfo = document.getElementById('catLimitInfo');
  const catTxt  = document.getElementById('catLimitTxt');
  if (catInfo && catTxt) {
    if (lim.maxCategories !== Infinity) {
      const near = D.categories.length >= lim.maxCategories * 0.8;
      catInfo.style.display = near ? '' : 'none';
      catTxt.textContent = `${D.categories.length}/${lim.maxCategories} categories on ${D.plan} plan.${D.categories.length >= lim.maxCategories ? ' Limit reached.' : ''}`;
    } else catInfo.style.display = 'none';
  }

  if (!D.categories.length) {
    el.innerHTML = '<div class="empty" style="grid-column:1/-1"><div class="ei">🏷️</div><div class="et">No categories</div></div>';
    return;
  }
  el.innerHTML = D.categories.map(c => {
    const cnt = D.products.filter(p => String(p.catId) === String(c.id)).length;
    return `<div class="cat-card">
      <div style="font-size:22px">${c.emoji || '📁'}</div>
      <div style="flex:1;min-width:0">
        <div style="font-size:12px;font-weight:700;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${escHtml(c.name)}</div>
        <div style="font-size:9px;color:var(--muted);margin-top:2px">${cnt} product${cnt !== 1 ? 's' : ''}</div>
      </div>
      <button class="ib2 del" onclick="deleteCat('${c.id}')">🗑️</button>
    </div>`;
  }).join('');
}

function openCatModal() {
  const lim = getLimits();
  if (lim.maxCategories !== Infinity && D.categories.length >= lim.maxCategories) {
    toast(`Category limit reached (${lim.maxCategories} max on ${D.plan} plan). Upgrade to add more. 🔒`, '💎');
    return;
  }
  document.getElementById('cName').value = '';
  document.getElementById('catEmoji').value = '📁';
  document.querySelectorAll('#catEmojiGrid .em-opt').forEach(e => e.classList.remove('sel'));
  document.getElementById('catModal').classList.add('open');
}
function closeCatModal() { document.getElementById('catModal').classList.remove('open'); }

async function saveCat() {
  const name = document.getElementById('cName').value.trim();
  if (!name) { toast('Enter a category name', '⚠️'); return; }
  const lim = getLimits();
  if (lim.maxCategories !== Infinity && D.categories.length >= lim.maxCategories) {
    toast(`Limit: ${lim.maxCategories} categories on ${D.plan} plan`, '💎'); return;
  }
  const res = await request(createCategory({ emoji: document.getElementById('catEmoji').value, name }));
  if (!res) return;
  D.categories.push(res);
  closeCatModal();
  renderCatGrid();
  renderFilterBar();
  fillCatSelect();
  toast('Category added', '🏷️');
}

async function deleteCat(id) {
  const res = await request(deleteCategory(id));
  if (!res) return;
  D.categories = D.categories.filter(c => String(c.id) !== String(id));
  renderCatGrid();
  renderFilterBar();
  fillCatSelect();
  toast('Category deleted', '🗑️');
}

/* ════════════════════════════════════════════════════════════
   ORDER LOG
════════════════════════════════════════════════════════════ */
function openOrderModal() {
  const lim = getLimits();
  if (lim.maxOrderLogs !== Infinity && D.orderLog.length >= lim.maxOrderLogs) {
    toast(`Order log limit (${lim.maxOrderLogs}) reached. Upgrade to log more. 🔒`, '💎'); return;
  }
  fillOlProductSel();
  ['olWA', 'olName', 'olNote'].forEach(id => { const el = document.getElementById(id); if (el) el.value = ''; });
  document.getElementById('olQty').value    = '1';
  document.getElementById('olAmount').value = '';
  document.getElementById('orderModal').classList.add('open');
}
function closeOrderModal() { document.getElementById('orderModal').classList.remove('open'); }

async function saveOrder() {
  const prodId = document.getElementById('olProduct').value;
  const qty    = parseInt(document.getElementById('olQty').value) || 1;
  const amount = parseMoney(document.getElementById('olAmount').value);
  if (!amount) { toast('Enter amount paid', '⚠️'); return; }

  const lim = getLimits();
  if (lim.maxOrderLogs !== Infinity && D.orderLog.length >= lim.maxOrderLogs) {
    toast(`Order log limit (${lim.maxOrderLogs}) reached. Upgrade. 🔒`, '💎'); return;
  }

  const res = await request(createOrder({
    prodId:    String(prodId),
    qty,
    amount,
    buyerWa:   document.getElementById('olWA').value.trim()   || null,
    buyerName: document.getElementById('olName').value.trim() || null,
    note:      document.getElementById('olNote').value.trim() || null,
  }));
  if (!res) return;

  D.orderLog.unshift(res);
  closeOrderModal();
  renderOrderLog();
  updateOrderStats();
  renderContactList();
  updateContactSub();
  toast('Order logged', '✅');
}

async function renderOrderLog() {
  const ps   = PG_SIZE.orders, pg = pages.orders;
  const data = await request(listOrders({ page: pg, limit: ps }));
  if (!data) return;

  const items = data.orders || [];
  const total = data.total  || 0;
  const el    = document.getElementById('orderLogList');

  if (!items.length) {
    el.innerHTML = '<div class="empty"><div class="ei">📋</div><div class="et">No orders yet</div><div class="es">Log orders after confirming on WhatsApp</div></div>';
    document.getElementById('orderPager').innerHTML = '';
    return;
  }
  el.innerHTML = items.map(o => `
    <div class="ol-item">
      <div style="font-size:20px;flex-shrink:0">${o.prodEmoji || '📦'}</div>
      <div style="flex:1">
        <div style="font-size:12px;font-weight:700">${escHtml(o.prodName || 'Unknown')} × ${o.qty}</div>
        <div style="font-size:10px;color:var(--muted);margin-top:2px">${escHtml(o.buyerName || o.buyerWa || 'No buyer info')} · ${escHtml(o.note || '')} · ${fmtDate(o.createdAt)}</div>
      </div>
      <div style="display:flex;flex-direction:column;align-items:flex-end;gap:4px">
        <div style="font-family:var(--fh);font-size:12px;font-weight:800;color:var(--green)">${abbrMoney(o.amount)}</div>
        <button class="ib2 del" onclick="deleteOrder('${o.id}')">🗑️</button>
      </div>
    </div>`).join('');

  D._orderRevenue = data.totalRevenue || 0;
  D._orderCount   = total;
  updateOrderStats(data.totalRevenue, total);
  renderPager('orderPager', pg, Math.ceil(total / ps) || 1, p => { pages.orders = p; renderOrderLog(); }, total);
}

function updateOrderStats(rev, cnt) {
  const r = rev !== undefined ? rev : D._orderRevenue || 0;
  const c = cnt !== undefined ? cnt : D._orderCount   || 0;
  const revEl = document.getElementById('olRevenue');
  const cntEl = document.getElementById('olCount');
  if (revEl) revEl.textContent = abbrMoney(r);
  if (cntEl) cntEl.textContent = c;
  const anaRevEl = document.getElementById('anaRevenue');
  if (anaRevEl) anaRevEl.textContent = abbrMoney(r);
}

async function deleteOrder(id) {
  const res = await request(deleteOrderApi(id));
  if (!res) return;
  renderOrderLog();
  toast('Removed', '🗑️');
}

async function exportOrders() {
  if (!getLimits().canExportCSV) { toast('Upgrade to Business to export CSV', '💎'); return; }
  const r = await request(exportOrdersCSV());
  if (!r || !r.ok) { toast('Export failed', '❌'); return; }
  const blob = await r.blob();
  const url  = URL.createObjectURL(blob);
  const a    = document.createElement('a');
  a.href = url; a.download = `orders-${Date.now()}.csv`; a.click();
  URL.revokeObjectURL(url);
  toast('Orders exported', '⬇');
}

/* ════════════════════════════════════════════════════════════
   CONTACTS
════════════════════════════════════════════════════════════ */
async function renderContactList() {
  const ps   = PG_SIZE.contacts, pg = pages.contacts;
  const data = await request(listContacts({ page: pg, limit: ps }));
  if (!data) return;

  const items = data.contacts || [];
  const total = data.total    || 0;
  const el    = document.getElementById('contactList');

  if (pg === 1) D.contacts = items;

  if (!items.length) {
    el.innerHTML = '<div class="empty"><div class="ei">👥</div><div class="et">No contacts yet</div><div class="es">Auto-saved when logging orders with buyer numbers</div></div>';
    document.getElementById('contactPager').innerHTML = '';
    return;
  }
  el.innerHTML = items.map(c => `
    <div class="contact-item">
      <div class="cav">👤</div>
      <div style="flex:1">
        <div style="font-size:12px;font-weight:700">${escHtml(c.name || 'Unknown')}</div>
        <div style="font-size:10px;color:var(--muted);margin-top:1px">${escHtml(c.wa)}</div>
        <div style="display:flex;gap:4px;flex-wrap:wrap;margin-top:3px">${(c.tags || []).map(t => `<span class="badge bm" style="font-size:8px">${escHtml(t)}</span>`).join('')}</div>
      </div>
      <div style="display:flex;gap:4px">
        <button class="ib2" onclick="msgContact('${escHtml(c.wa)}','${escHtml(c.name || '')}')">💬</button>
        <button class="ib2 del" onclick="delContact('${c.id}')">🗑️</button>
      </div>
    </div>`).join('');
  renderPager('contactPager', pg, Math.ceil(total / ps) || 1, p => { pages.contacts = p; renderContactList(); }, total);
  updateContactSub(total);
}

function updateContactSub(total) {
  const n   = total !== undefined ? total : D.contacts.length;
  const sub = document.getElementById('contactSubLbl');
  if (sub) sub.textContent = `${n} saved buyer${n !== 1 ? 's' : ''}`;
}

function openContactModal() {
  const lim = getLimits();
  if (lim.maxContacts !== Infinity && D.contacts.length >= lim.maxContacts) {
    toast(`Contact limit (${lim.maxContacts}) reached. Upgrade to add more. 🔒`, '💎'); return;
  }
  ['cntName', 'cntWA', 'cntTags'].forEach(id => { const el = document.getElementById(id); if (el) el.value = ''; });
  document.getElementById('contactModal').classList.add('open');
}
function closeContactModal() { document.getElementById('contactModal').classList.remove('open'); }

async function saveContact() {
  const wa = document.getElementById('cntWA').value.trim();
  if (!wa) { toast('Enter a WhatsApp number', '⚠️'); return; }
  const lim = getLimits();
  if (lim.maxContacts !== Infinity && D.contacts.length >= lim.maxContacts) {
    toast(`Contact limit (${lim.maxContacts}) reached. Upgrade. 🔒`, '💎'); return;
  }
  const tags = (document.getElementById('cntTags').value || '').split(',').map(t => t.trim()).filter(Boolean);
  const res  = await request(createContact({
    wa,
    name: document.getElementById('cntName').value.trim() || 'Customer',
    tags,
  }));
  if (!res) return;
  D.contacts.unshift(res);
  closeContactModal();
  renderContactList();
  updateBcastTags();
  toast('Contact saved', '👥');
}

async function delContact(id) {
  const res = await request(deleteContact(id));
  if (!res) return;
  D.contacts = D.contacts.filter(c => String(c.id) !== String(id));
  renderContactList();
  updateBcastTags();
  toast('Removed', '🗑️');
}

function msgContact(wa, name) {
  window.open(`https://wa.me/${wa.replace(/\D/g, '')}?text=${encodeURIComponent('Hi ' + (name || 'there') + '! 👋')}`, '_blank');
}

/* ════════════════════════════════════════════════════════════
   BROADCAST
════════════════════════════════════════════════════════════ */
async function renderBroadcastPage() {
  const el = document.getElementById('broadcastContent');
  if (!el) return;
  // FIX: check D.features (set from backend) not a hardcoded flag
  if (!D.features.canBroadcast) {
    const isPro = D.plan === 'pro' || D.plan === 'business';
    el.innerHTML = `<div class="page-lock">
      <div class="pli">${isPro ? '🚀' : '🔒'}</div>
      <div class="plt">${isPro ? 'Broadcast — Coming Soon' : 'Broadcast is locked'}</div>
      <div class="pls">${isPro ? "We're building this feature for your plan. You'll be able to send WhatsApp broadcast messages directly from here soon!" : 'Upgrade your plan to send broadcast messages to your contacts.'}</div>
      ${isPro ? '<span class="badge by" style="font-size:11px">Coming Soon</span>' : '<button class="btn btn-green btn-sm" onclick="goPage(\'plans\')">Upgrade Plan</button>'}
    </div>`;
    return;
  }
  await renderBcastList();
  updateBcastTags();
}

async function updateBcastTags() {
  const tagsRes = await request(getBroadcastTags());
  const tags    = tagsRes?.tags || [];
  const sel     = document.getElementById('bcTagFilter'); if (!sel) return;
  sel.innerHTML = `<option value="all">All contacts</option>${tags.map(t => `<option value="${escHtml(t)}">${escHtml(t)}</option>`).join('')}`;
}

async function renderBcastList() {
  const el = document.getElementById('broadcastList'); if (!el) return;
  const tag  = document.getElementById('bcTagFilter')?.value || 'all';
  const data = await request(getBroadcastRecipients(tag));
  const contacts = data?.contacts || [];

  const selC = document.getElementById('bcSelCount');
  if (selC) selC.textContent = `${bcSelected.size} selected`;

  if (!contacts.length) {
    el.innerHTML = '<div class="empty"><div class="ei">👥</div><div class="es">No contacts</div></div>';
    return;
  }
  el.innerHTML = contacts.map(c => `
    <div class="bc-item">
      <div class="bc-chk ${bcSelected.has(c.id) ? 'checked' : ''}" onclick="togSel('${c.id}')">${bcSelected.has(c.id) ? '✓' : ''}</div>
      <div style="flex:1">
        <div style="font-size:12px;font-weight:700">${escHtml(c.name || 'Unknown')}</div>
        <div style="font-size:10px;color:var(--muted)">${escHtml(c.wa)}</div>
      </div>
      ${(c.tags || []).map(t => `<span class="badge bm" style="font-size:8px">${escHtml(t)}</span>`).join('')}
    </div>`).join('');
}

function togSel(id) {
  if (bcSelected.has(id)) bcSelected.delete(id); else bcSelected.add(id);
  renderBcastList();
}

async function toggleSelAll() {
  const tag  = document.getElementById('bcTagFilter')?.value || 'all';
  const data = await request(getBroadcastRecipients(tag));
  const contacts = data?.contacts || [];
  if (bcSelected.size === contacts.length) bcSelected.clear();
  else contacts.forEach(c => bcSelected.add(c.id));
  renderBcastList();
}

function sendBroadcast() {
  if (!bcSelected.size) { toast('Select contacts first', '⚠️'); return; }
  const msg = document.getElementById('bcMsg')?.value.trim();
  if (!msg) { toast('Write a message', '⚠️'); return; }
  // FIX: use local D.contacts for name lookup (already fetched)
  const sel = D.contacts.filter(c => bcSelected.has(c.id));
  // If contacts aren't in local cache (e.g. beyond page 1), fetch IDs from the list
  const allIds = Array.from(bcSelected);
  let delay = 0;
  // Use the displayed list for WA numbers (safer than full D.contacts which may be partial)
  const rendered = document.querySelectorAll('.bc-item');
  rendered.forEach(row => {
    const chk = row.querySelector('.bc-chk');
    if (!chk?.classList.contains('checked')) return;
    const nameEl = row.querySelector('div > div:first-child');
    const waEl   = row.querySelector('div > div:last-child');
    const name   = nameEl?.textContent || 'there';
    const wa     = waEl?.textContent || '';
    if (!wa) return;
    const text = msg.replace('[Name]', name);
    setTimeout(() => {
      const a = document.createElement('a');
      a.href = `https://wa.me/${wa.replace(/\D/g, '')}?text=${encodeURIComponent(text)}`;
      a.target = '_blank'; a.rel = 'noopener noreferrer'; a.click();
    }, delay);
    delay += 800;
  });
  if (!delay) { toast('No contacts with WhatsApp numbers selected', '⚠️'); return; }
  toast(`WhatsApp opening for contacts…`, '📣');
  // FIX: clear selection after send
  bcSelected.clear();
  renderBcastList();
}

/* ════════════════════════════════════════════════════════════
   STORES
════════════════════════════════════════════════════════════ */
async function renderStoresPage() {
  const content = document.getElementById('storesContent');
  const addBtn  = document.getElementById('addStorePageBtn');
  const sub     = document.getElementById('storesSubLbl');
  if (!content) return;

  const lim = getLimits();
  if (!lim.canCreateStore && D.stores.length <= 1) {
    content.innerHTML = `<div class="page-lock"><div class="pli">🔒</div><div class="plt">Multiple Stores is locked</div><div class="pls">Upgrade to Business plan to create and manage up to 2 stores.</div><button class="btn btn-green btn-sm" onclick="goPage('plans')">Upgrade Plan</button></div>`;
    if (addBtn) addBtn.style.display = 'none';
    return;
  }

  if (sub) sub.textContent = `${D.stores.length}/${lim.maxStores} stores on ${D.plan.charAt(0).toUpperCase() + D.plan.slice(1)} plan`;
  if (addBtn) addBtn.style.display = D.plan === 'business' ? '' : 'none';

  content.innerHTML = `
    <div class="info-box yellow"><span style="font-size:17px">🏪</span><div class="ib-txt">
      <strong style="color:var(--text)">${D.plan === 'business' ? 'Business Plan: Up to 2 stores.' : 'Pro Plan: 1 store only.'}</strong> Each store has its own products, categories, and dashboard.
    </div></div>
    <div class="stores-list" id="storesList"></div>`;

  document.getElementById('storesList').innerHTML = D.stores.map(s => `
    <div class="store-item ${String(s.id) === String(D.activeStoreId) ? 'active-store' : ''}">
      <div class="si-avi">${s.emoji || '🛍️'}</div>
      <div class="si-info">
        <div class="si-name">${escHtml(s.name)} ${String(s.id) === String(D.activeStoreId) ? '<span class="badge bg" style="font-size:8px">Active</span>' : ''}</div>
        <div class="si-link">${escHtml(s.slug || '')}</div>
        <div style="margin-top:3px"><span class="badge bm" style="font-size:8px">${escHtml(s.type || 'ecommerce')}</span></div>
      </div>
      <div class="si-acts">
        ${String(s.id) !== String(D.activeStoreId)
          ? `<button class="btn btn-ghost btn-sm" onclick="switchStore('${s.id}')">Switch</button>`
          : '<span class="badge bg" style="font-size:9px">Current</span>'}
        ${D.stores.length > 1 ? `<button class="ib2 del" onclick="deleteStore('${s.id}')">🗑️</button>` : ''}
      </div>
    </div>`).join('');
}

async function switchStore(id) {
  const res = await request(switchStoreApi(id));
  if (!res) return;
  D.activeStoreId = id;
  updateSidebarUI();
  renderStoresPage();
  const linkData = await request(getStoreLink(id));
  if (linkData) {
    D._storeLink = linkData.publicLink || '';
    updateSidebarUI();
  }
  toast(`Switched to ${D.stores.find(s => String(s.id) === String(id))?.name || 'store'}`, '🏪');
}

async function deleteStore(id) {
  if (D.stores.length <= 1) { toast("Can't delete your only store", '⚠️'); return; }
  if (!confirm('Delete this store? Products and data will be lost.')) return;
  const res = await request(deleteStoreApi(id));
  if (!res) return;
  D.stores = D.stores.filter(s => String(s.id) !== String(id));
  if (String(D.activeStoreId) === String(id)) D.activeStoreId = D.stores[0]?.id;
  updateSidebarUI();
  renderStoresPage();
  toast('Store deleted', '🗑️');
}

async function openAddStoreModal() {
  if (D.plan !== 'business') { toast('Business plan required for multiple stores', '💎'); return; }
  if (D.stores.length >= 2)  { toast('Max 2 stores on Business plan', '⚠️'); return; }
  ['nsName', 'nsEmoji', 'nsWA'].forEach(id => { const el = document.getElementById(id); if (el) el.value = ''; });
  document.getElementById('addStoreModal').classList.add('open');
  const loading = document.getElementById('nsTypeLoading');
  const select  = document.getElementById('nsType');
  const note    = document.getElementById('nsTypeNote');
  loading.style.display = 'flex'; select.style.display = 'none';
  const types = await request(listStoreTypes());
  const list  = Array.isArray(types) ? types : [];
  if (list.length) {
    select.innerHTML = list.map(t => `<option value="${escHtml(t.id)}">${escHtml(t.label)}</option>`).join('');
    if (note) note.textContent = 'Contact support to manage store types.';
  } else {
    select.innerHTML = '<option value="ecommerce">🛍️ E-Commerce</option>';
    if (note) note.textContent = 'Could not load types — default shown.';
  }
  loading.style.display = 'none'; select.style.display = '';
}
function closeAddStoreModal() { document.getElementById('addStoreModal').classList.remove('open'); }

async function createStore() {
  const name = document.getElementById('nsName').value.trim();
  if (!name) { toast('Enter a store name', '⚠️'); return; }
  const res = await request(createStoreApi({
    name,
    emoji:    document.getElementById('nsEmoji').value.trim() || '🏪',
    type:     document.getElementById('nsType').value,
    waNumber: document.getElementById('nsWA').value.trim().replace(/\D/g, ''),
  }));
  if (!res) return;
  D.stores.push(res);
  D.activeStoreId = res.id;
  closeAddStoreModal();
  updateSidebarUI();
  renderStoresPage();
  toast(`${name} created! Now active.`, '🏪');
}

/* ════════════════════════════════════════════════════════════
   TEAM
════════════════════════════════════════════════════════════ */
async function renderTeamPage() {
  const content = document.getElementById('teamContent');
  const addBtn  = document.getElementById('addTeamBtn');
  if (!content) return;

  const lim = getLimits();
  if (lim.maxTeamMembers === 0) {
    content.innerHTML = `<div class="page-lock"><div class="pli">🔒</div><div class="plt">Team Accounts is locked</div><div class="pls">Upgrade to Pro (1 member) or Business (3 members) to add team members with access control.</div><button class="btn btn-green btn-sm" onclick="goPage('plans')">Upgrade Plan</button></div>`;
    if (addBtn) addBtn.style.display = 'none';
    return;
  }

  const maxT = lim.maxTeamMembers;
  const sub  = document.getElementById('teamSubLbl');
  if (sub) sub.textContent = `Create up to ${maxT} team member${maxT !== 1 ? 's' : ''}`;
  if (addBtn) addBtn.style.display = '';

  const data = await request(listTeam());
  if (!data) return;
  D.team = data.team || [];

  content.innerHTML = `
    <div class="info-box blue"><span style="font-size:17px">👤</span><div class="ib-txt">
      <strong style="color:var(--text)">${D.plan === 'business' ? 'Business plan — up to 3 team members.' : 'Pro plan — 1 team member.'}</strong><br/>
      Team members log in with WhatsApp number + password you set.<br/>
      <strong>Full Access:</strong> add, edit, delete products + all features.<br/>
      <strong>Limited Access:</strong> view, log orders, manage contacts.
    </div></div>
    <div class="card" style="margin-bottom:12px;background:var(--surface2);border-color:var(--border2)">
      <div class="cb" style="display:flex;align-items:center;justify-content:space-between">
        <div style="font-size:12px;font-weight:600">Team Members <span class="badge bg" id="teamUsedBadge">${D.team.length}/${maxT}</span></div>
        <a href="#" onclick="toast('Contact support@storelink.ng for enterprise plans','ℹ️');return false;" style="font-size:11px;color:var(--green);font-weight:700">Contact support →</a>
      </div>
    </div>
    <div class="card"><div class="cb" id="teamList"></div></div>`;

  renderTeam();
  const sbTeamBadge = document.getElementById('sbTeamBadge');
  if (sbTeamBadge) sbTeamBadge.textContent = D.team.length;
}

function renderTeam() {
  const el = document.getElementById('teamList'); if (!el) return;
  if (!D.team.length) {
    el.innerHTML = '<div class="empty"><div class="ei">👤</div><div class="et">No team members yet</div><div class="es">Add members with Full or Limited access</div></div>';
    return;
  }
  el.innerHTML = D.team.map(m => `
    <div class="team-member-item">
      <div class="tm-av">👤</div>
      <div class="tm-info">
        <div class="tm-name">${escHtml(m.name)}</div>
        <div class="tm-wa">${escHtml(m.wa)} · Login password set</div>
        <span class="tm-role ${m.role === 'full' ? 'bg' : 'bb'}">${m.role === 'full' ? 'Full Access' : 'Limited Access'}</span>
        <span style="font-size:9px;color:var(--muted);margin-left:5px">· ${escHtml(D.stores.find(s => String(s.id) === String(m.storeId))?.name || 'Unassigned')}</span>
      </div>
      <div class="tm-acts">
        <button class="ib2" onclick="openEditTeam('${m.id}')">✏️</button>
        <button class="ib2 del" onclick="deleteTeamMember('${m.id}')">🗑️</button>
      </div>
    </div>`).join('');
}

function fillTmStoreSelect() {
  const sel = document.getElementById('tmStore');
  if (sel) sel.innerHTML = D.stores.map(s => `<option value="${s.id}">${s.emoji || '🏪'} ${escHtml(s.name)}</option>`).join('');
}

function openTeamModal() {
  const lim = getLimits();
  if (lim.maxTeamMembers === 0)              { toast('Team accounts require Pro or Business plan', '💎'); return; }
  if (D.team.length >= lim.maxTeamMembers)   { toast(`Max ${lim.maxTeamMembers} team member${lim.maxTeamMembers !== 1 ? 's' : ''} on ${D.plan} plan`, '⚠️'); return; }
  editingTeamId = null;
  ['tmName', 'tmWA', 'tmPass'].forEach(id => { const el = document.getElementById(id); if (el) el.value = ''; });
  document.getElementById('tmRole').value = 'limited';
  fillTmStoreSelect();
  document.getElementById('teamModalTitle').textContent = 'Add Team Member';
  document.getElementById('teamModal').classList.add('open');
}

async function openEditTeam(id) {
  editingTeamId = id;
  const m = D.team.find(x => String(x.id) === String(id)); if (!m) return;
  document.getElementById('tmName').value = m.name;
  document.getElementById('tmWA').value   = m.wa;
  document.getElementById('tmPass').value = '';
  document.getElementById('tmRole').value = m.role;
  fillTmStoreSelect();
  document.getElementById('tmStore').value = m.storeId;
  document.getElementById('teamModalTitle').textContent = 'Edit Team Member';
  document.getElementById('teamModal').classList.add('open');
}
function closeTeamModal() { document.getElementById('teamModal').classList.remove('open'); }

async function saveTeamMember() {
  const name    = document.getElementById('tmName').value.trim();
  const wa      = document.getElementById('tmWA').value.trim();
  const pass    = document.getElementById('tmPass').value;
  const role    = document.getElementById('tmRole').value;
  const storeId = document.getElementById('tmStore').value;
  if (!name || !wa) { toast('Enter name and WhatsApp number', '⚠️'); return; }
  if (!editingTeamId && !pass) { toast('Set a password for the new member', '⚠️'); return; }

  const payload = { name, wa, role, storeId };
  if (pass) payload.password = pass;

  let res;
  if (editingTeamId) {
    res = await request(updateTeamMember(editingTeamId, payload));
    if (res) { const idx = D.team.findIndex(m => String(m.id) === String(editingTeamId)); if (idx !== -1) D.team[idx] = res; toast('Team member updated', '✅'); }
  } else {
    res = await request(createTeamMember(payload));
    if (res) { D.team.push(res); toast('Team member added', '✅'); }
  }
  if (!res) return;
  closeTeamModal();
  renderTeam();
  const badge = document.getElementById('teamUsedBadge');
  if (badge) badge.textContent = `${D.team.length}/${getLimits().maxTeamMembers}`;
  const sbTeamBadge = document.getElementById('sbTeamBadge');
  if (sbTeamBadge) sbTeamBadge.textContent = D.team.length;
}

async function deleteTeamMember(id) {
  if (!confirm('Remove this team member?')) return;
  const res = await request(deleteTeamMemberApi(id));
  if (!res) return;
  D.team = D.team.filter(m => String(m.id) !== String(id));
  renderTeam();
  const badge = document.getElementById('teamUsedBadge');
  if (badge) badge.textContent = `${D.team.length}/${getLimits().maxTeamMembers}`;
  toast('Team member removed', '🗑️');
}

/* ════════════════════════════════════════════════════════════
   SETTINGS
════════════════════════════════════════════════════════════ */
async function renderSettingsGrid() {
  const data = await request(getSettings());
  if (data?.settings) D.settings = data.settings;
  const feat = data?.features || D.features || {};

  const lim   = getLimits();
  const s     = D.settings || {};
  const store = D.stores.find(x => String(x.id) === String(D.activeStoreId)) || D.stores[0] || {};
  const link  = D._storeLink || '';

  document.getElementById('linkDisplay').textContent = link;
  document.getElementById('sbLinkTxt').textContent   = link;

  let html = '';

  // 1. Store Identity
  html += `<div class="card"><div class="ch"><div class="ct">Store Identity</div><div class="cs">Syncs to store page</div></div><div class="cb">
    <div class="fg"><label class="fl">Store Name</label><input class="fi" id="setName" value="${escHtml(s.storeName || store.name || '')}" oninput="liveSync()"/></div>
    <div class="fg"><label class="fl">Store Icon / Emoji</label><input class="fi" id="setEmoji" maxlength="4" placeholder="🛍️" value="${escHtml(s.storeEmoji || store.emoji || '')}" oninput="liveSync()"/></div>
    <div class="fg"><label class="fl">Hero Title</label><input class="fi" id="setHeroTitle" value="${escHtml(s.heroTitle || '')}"/></div>
    <div class="fg"><label class="fl">Hero Subtitle</label><textarea class="ft" id="setHeroSub" rows="2">${escHtml(s.heroSub || '')}</textarea></div>
    <div class="fg"><label class="fl">WhatsApp Number</label><input class="fi" id="setWA" value="${escHtml(s.waNumber || store.waNumber || '')}"/></div>
    <div class="fg"><label class="fl">City / Delivery Area</label><input class="fi" id="setCity" value="${escHtml(s.city || '')}"/></div>
    <div class="fg"><label class="fl">Default Order Message</label><textarea class="ft" id="setMsg" style="min-height:76px">${escHtml(s.orderMsg || '')}</textarea><div class="fh2">Use [Product Name] and [Price] as placeholders.</div></div>
    <button class="btn btn-green btn-sm" onclick="saveIdentity()">Save &amp; Sync</button>
  </div></div>`;

  // 2. Promo Banner
  const promoCan = feat.canPromoBanner || lim.canPromoBanner;
  const promo    = s.promo || {};
  html += `<div class="${promoCan ? '' : 'settings-card-locked'}">
    <div class="card"><div class="ch"><div><div class="ct">Promo Banner</div><div class="cs">${promoCan ? 'Syncs to store page' : 'Pro & Business only'}</div></div>${promoCan ? '<span class="badge bg">Active</span>' : '<span class="badge br">🔒 Locked</span>'}</div><div class="cb">
      <div class="promo-preview"><div class="pp-ic" id="prevPromoIc">${escHtml(promo.ic || '🔥')}</div><div class="pp-text"><div class="pp-lbl" id="prevPromoLbl">${escHtml(promo.label || '')}</div><div class="pp-ttl" id="prevPromoTtl">${escHtml(promo.title || 'Your promo title')}</div><div class="pp-sub" id="prevPromoSub">${escHtml(promo.sub || '')}</div></div></div>
      <div class="fg"><label class="fl">Banner Icon</label><input class="fi" id="promoBannerIc" value="${escHtml(promo.ic || '🔥')}" maxlength="4" oninput="livePromo()"/></div>
      <div class="fg"><label class="fl">Label</label><input class="fi" id="promoBannerLabel" value="${escHtml(promo.label || '')}" oninput="livePromo()"/></div>
      <div class="fg"><label class="fl">Title</label><input class="fi" id="promoBannerTitle" value="${escHtml(promo.title || '')}" oninput="livePromo()"/></div>
      <div class="fg"><label class="fl">Subtitle</label><input class="fi" id="promoBannerSub" value="${escHtml(promo.sub || '')}" oninput="livePromo()"/></div>
      <div class="fg"><label class="fl">CTA Button Text</label><input class="fi" id="promoBannerCta" value="${escHtml(promo.cta || 'Shop now')}"/></div>
      <div class="tog-row"><div><div class="tog-lbl">Show banner on store</div></div><label class="tog"><input type="checkbox" id="promoVisible" ${promo.visible !== false ? 'checked' : ''}/><div class="tog-tr"><div class="tog-th"></div></div></label></div>
      ${promoCan ? '<button class="btn btn-green btn-sm" style="margin-top:11px" onclick="savePromoBanner()">Save Banner</button>' : ''}
    </div></div>
    ${!promoCan ? `<button class="card-lock-btn" onclick="toast('Upgrade to Pro or Business to unlock Promo Banner','🔒')">🔒 Upgrade to unlock</button>` : ''}
  </div>`;

  // 3. WhatsApp Group CTA
  const wgCan = feat.canWAGroupCTA || lim.canWAGroupCTA;
  const wg    = s.waGroup || {};
  html += `<div class="${wgCan ? '' : 'settings-card-locked'}">
    <div class="card"><div class="ch"><div><div class="ct">WhatsApp Group CTA</div><div class="cs">${wgCan ? 'Shown at bottom of your store' : 'Pro & Business only'}</div></div>${wgCan ? '' : '<span class="badge br">🔒 Locked</span>'}</div><div class="cb">
      <div class="fg"><label class="fl">WhatsApp Group Link</label><input class="fi" id="setWAGroup" placeholder="https://chat.whatsapp.com/…" value="${escHtml(wg.link || '')}"/></div>
      <div class="fg"><label class="fl">CTA Title</label><input class="fi" id="setWAGroupTitle" value="${escHtml(wg.title || '')}"/></div>
      <div class="fg"><label class="fl">CTA Subtitle</label><textarea class="ft" id="setWAGroupSub" rows="2">${escHtml(wg.sub || '')}</textarea></div>
      <div class="fg"><label class="fl">Member Count Text</label><input class="fi" id="setWAGroupCount" value="${escHtml(wg.count || '')}"/></div>
      <div class="tog-row"><div><div class="tog-lbl">Show WhatsApp Group CTA</div></div><label class="tog"><input type="checkbox" id="waGroupVisible" ${wg.visible !== false ? 'checked' : ''}/><div class="tog-tr"><div class="tog-th"></div></div></label></div>
      ${wgCan ? '<button class="btn btn-green btn-sm" style="margin-top:11px" onclick="saveWAGroup()">Save Group CTA</button>' : ''}
    </div></div>
    ${!wgCan ? `<button class="card-lock-btn" onclick="toast('Upgrade to Pro or Business to unlock WhatsApp Group CTA','🔒')">🔒 Upgrade to unlock</button>` : ''}
  </div>`;

  // 4. Custom Domain
  const domCan = feat.canCustomDomain || lim.canCustomDomain;
  html += `<div class="${domCan ? '' : 'settings-card-locked'}">
    <div class="card"><div class="ch"><div><div class="ct">Custom Domain</div><div class="cs">Pro & Business</div></div><span class="badge ${domCan ? 'bg' : 'br'}">${domCan ? 'Pro+' : '🔒 Locked'}</span></div><div class="cb">
      <div class="pxc">
        <div class="fg"><label class="fl">Your Custom Domain</label><input class="fi" id="setDomain" placeholder="e.g. shop.yourbusiness.com" value="${escHtml(s.domain || '')}"/><div class="fh2">Point your domain's CNAME to <strong>stores.storelink.ng</strong> then enter it here.</div></div>
        <div class="fg"><label class="fl">SSL Status</label><input class="fi" value="🔒 Auto-provisioned (Let's Encrypt)" readonly style="color:var(--green);font-size:12px"/></div>
        ${domCan ? '<button class="btn btn-green btn-sm" onclick="saveDomain()">Connect Domain</button>' : ''}
      </div>
    </div></div>
    ${!domCan ? `<button class="card-lock-btn" onclick="toast('Upgrade to Pro or Business to connect a custom domain','🔒')">🔒 Upgrade to unlock</button>` : ''}
  </div>`;

  // 5. Tracking Pixels
  const pxCan     = feat.canTrackingPixels || lim.canTrackingPixels;
  const allowedPx = feat.allowedPixels     || lim.allowedPixels || [];
  const metaCan   = pxCan && allowedPx.includes('meta');
  const tiktokCan = pxCan && allowedPx.includes('tiktok');
  const gaCan     = pxCan && allowedPx.includes('ga');
  html += `<div class="${pxCan ? '' : 'settings-card-locked'}">
    <div class="card"><div class="ch"><div><div class="ct">Tracking Pixels</div></div><span class="badge ${pxCan ? 'by' : 'br'}">${pxCan ? 'Pro+' : '🔒 Locked'}</span></div><div class="cb">
      <div class="pxc">
        <div class="pxch"><span style="font-size:19px">📘</span><div><div style="font-size:12px;font-weight:700">Meta (Facebook) Pixel</div><div style="font-size:9px;font-weight:700;margin-top:1px" id="metaSt">${s.metaPixId ? 'Connected ✓' : 'Not connected'}</div></div><div style="margin-left:auto"><span class="badge ${s.metaPixId ? 'bg' : 'bm'}" id="metaBdg">${s.metaPixId ? 'On' : 'Off'}</span></div></div>
        <input class="fi" id="metaPixId" placeholder="Pixel ID" value="${escHtml(s.metaPixId || '')}" oninput="pxSt('meta')" ${metaCan ? '' : 'readonly'}/>
      </div>
      <div class="${tiktokCan ? '' : 'grey-section'}" style="position:relative;">
        <div class="pxc">
          <div class="pxch"><span style="font-size:19px">🎵</span><div><div style="font-size:12px;font-weight:700">TikTok Pixel</div><div style="font-size:9px;font-weight:700;margin-top:1px" id="tiktokSt">${tiktokCan ? (s.tiktokPixId ? 'Connected ✓' : 'Not connected') : 'Business only'}</div></div><div style="margin-left:auto"><span class="badge ${tiktokCan ? (s.tiktokPixId ? 'bg' : 'bm') : 'br'}" id="tiktokBdg">${tiktokCan ? (s.tiktokPixId ? 'On' : 'Off') : '🔒'}</span></div></div>
          <input class="fi" id="tiktokPixId" placeholder="Pixel ID" value="${escHtml(s.tiktokPixId || '')}" oninput="pxSt('tiktok')" ${tiktokCan ? '' : 'readonly'}/>
        </div>
      </div>
      <div class="${gaCan ? '' : 'grey-section'}" style="position:relative;">
        <div class="pxc">
          <div class="pxch"><span style="font-size:19px">📊</span><div><div style="font-size:12px;font-weight:700">Google Analytics 4</div><div style="font-size:9px;font-weight:700;margin-top:1px" id="gaSt">${gaCan ? (s.gaId ? 'Connected ✓' : 'Not connected') : 'Business only'}</div></div><div style="margin-left:auto"><span class="badge ${gaCan ? (s.gaId ? 'bg' : 'bm') : 'br'}" id="gaBdg">${gaCan ? (s.gaId ? 'On' : 'Off') : '🔒'}</span></div></div>
          <input class="fi" id="gaId" placeholder="G-XXXXXXXXXX" value="${escHtml(s.gaId || '')}" oninput="pxSt('ga')" ${gaCan ? '' : 'readonly'}/>
        </div>
      </div>
      ${pxCan ? '<button class="btn btn-green btn-sm" onclick="savePixels()">Save Pixels</button>' : ''}
    </div></div>
    ${!pxCan ? `<button class="card-lock-btn" onclick="toast('Upgrade to Pro or Business to add tracking pixels','🔒')">🔒 Upgrade to unlock</button>` : ''}
  </div>`;

  // 6. Preferences
  html += `<div class="card"><div class="ch"><div class="ct">Preferences</div></div><div class="cb">
    <div class="tog-row"><div><div class="tog-lbl">Show prices publicly</div><div class="tog-desc">Hide to quote manually</div></div><label class="tog"><input type="checkbox" id="prefPrices" ${s.prefPrices !== false ? 'checked' : ''} onchange="savePreferences()"/><div class="tog-tr"><div class="tog-th"></div></div></label></div>
    <div class="tog-row"><div><div class="tog-lbl">Enable buyer cart</div><div class="tog-desc">Multi-product orders</div></div><label class="tog"><input type="checkbox" id="prefCart" ${s.prefCart !== false ? 'checked' : ''} onchange="savePreferences()"/><div class="tog-tr"><div class="tog-th"></div></div></label></div>
    <div class="tog-row"><div><div class="tog-lbl">Show "Sold Out" badge</div></div><label class="tog"><input type="checkbox" id="prefSoldout" ${s.prefSoldout !== false ? 'checked' : ''} onchange="savePreferences()"/><div class="tog-tr"><div class="tog-th"></div></div></label></div>
    <div class="tog-row"><div><div class="tog-lbl">Store is live (public)</div></div><label class="tog"><input type="checkbox" id="prefLive" ${s.prefLive !== false ? 'checked' : ''} onchange="savePreferences()"/><div class="tog-tr"><div class="tog-th"></div></div></label></div>
  </div></div>`;

  document.getElementById('settingsGrid').innerHTML = html;
}

/* ── Individual settings saves ── */
async function saveIdentity() {
  const g   = id => document.getElementById(id)?.value || '';
  const res = await request(saveStoreIdentity({
    storeName:  g('setName').trim()    || 'My Store',
    storeEmoji: g('setEmoji').trim()   || '🛍️',
    heroTitle:  g('setHeroTitle').trim(),
    heroSub:    g('setHeroSub').trim(),
    waNumber:   g('setWA').trim(),
    city:       g('setCity').trim(),
    orderMsg:   g('setMsg'),
  }));
  if (res) { if (res.settings) D.settings = { ...D.settings, ...res.settings }; liveSync(); toast('Settings saved & synced to store', '🔄'); }
}
async function savePromoBanner() {
  const g   = id => document.getElementById(id)?.value || '';
  const res = await request(savePromoBannerApi({
    ic:      g('promoBannerIc'),
    label:   g('promoBannerLabel'),
    title:   g('promoBannerTitle'),
    sub:     g('promoBannerSub'),
    cta:     g('promoBannerCta'),
    visible: document.getElementById('promoVisible')?.checked,
  }));
  if (res) { if (res.settings) D.settings = { ...D.settings, ...res.settings }; toast('Promo banner saved', '🔄'); }
}
async function saveWAGroup() {
  const g   = id => document.getElementById(id)?.value || '';
  const res = await request(saveWAGroupApi({
    link:    g('setWAGroup').trim(),
    title:   g('setWAGroupTitle').trim(),
    sub:     g('setWAGroupSub').trim(),
    count:   g('setWAGroupCount').trim(),
    visible: document.getElementById('waGroupVisible')?.checked,
  }));
  if (res) { if (res.settings) D.settings = { ...D.settings, ...res.settings }; toast('WhatsApp Group CTA saved', '🔄'); }
}
async function saveDomain() {
  const domain = document.getElementById('setDomain')?.value.trim();
  if (!domain) { toast('Enter a domain name', '⚠️'); return; }
  const res = await request(saveCustomDomain(domain));
  if (res) { if (res.settings) D.settings = { ...D.settings, ...res.settings }; toast('Domain connected', '🔄'); }
}
async function savePixels() {
  const g   = id => document.getElementById(id)?.value?.trim() || '';
  const res = await request(saveTrackingPixels({
    metaPixId:   g('metaPixId'),
    tiktokPixId: g('tiktokPixId'),
    gaId:        g('gaId'),
  }));
  if (res) { if (res.settings) D.settings = { ...D.settings, ...res.settings }; toast('Pixels saved', '🔄'); }
}
async function savePreferences() {
  const gc  = id => !!document.getElementById(id)?.checked;
  const res = await request(savePreferencesApi({
    prefPrices:  gc('prefPrices'),
    prefCart:    gc('prefCart'),
    prefSoldout: gc('prefSoldout'),
    prefLive:    gc('prefLive'),
  }));
  if (res) { if (res.settings) D.settings = { ...D.settings, ...res.settings }; toast('Preferences saved', '🔄'); }
}

function liveSync() {
  const nm     = document.getElementById('setName')?.value || D.settings.storeName || 'My Store';
  const sbName = document.getElementById('sbName'); if (sbName) sbName.textContent = nm;
  const sa     = document.getElementById('sbAvi');  if (sa)     sa.textContent = document.getElementById('setEmoji')?.value || '🛍️';
}
function livePromo() {
  const g   = id => document.getElementById(id)?.value || '';
  const map = { prevPromoIc: g('promoBannerIc') || '🔥', prevPromoLbl: g('promoBannerLabel'), prevPromoTtl: g('promoBannerTitle') || 'Your promo title', prevPromoSub: g('promoBannerSub') };
  Object.entries(map).forEach(([id, v]) => { const el = document.getElementById(id); if (el) el.textContent = v; });
}
function pxSt(type) {
  const lim       = getLimits();
  const allowedPx = lim.allowedPixels || [];
  const m         = { meta: { inp: 'metaPixId', st: 'metaSt', bdg: 'metaBdg' }, tiktok: { inp: 'tiktokPixId', st: 'tiktokSt', bdg: 'tiktokBdg' }, ga: { inp: 'gaId', st: 'gaSt', bdg: 'gaBdg' } };
  const c = m[type]; if (!c) return;
  const val   = document.getElementById(c.inp)?.value.trim();
  const stEl  = document.getElementById(c.st), bdgEl = document.getElementById(c.bdg);
  if (!stEl || !bdgEl) return;
  if (!allowedPx.includes(type)) { stEl.textContent = 'Plan upgrade required'; return; }
  if (val) { stEl.textContent = 'Connected ✓'; stEl.style.color = 'var(--green)'; bdgEl.textContent = 'On';  bdgEl.className = 'badge bg'; }
  else     { stEl.textContent = 'Not connected'; stEl.style.color = ''; bdgEl.textContent = 'Off'; bdgEl.className = 'badge bm'; }
}

/* ════════════════════════════════════════════════════════════
   PLANS
════════════════════════════════════════════════════════════ */
const PLANS_DISPLAY = [
  { id: 'free',     name: 'Free',     amount: '₦0',      period: '/month', color: 'var(--muted2)', desc: 'For sellers just starting.', feats: ['1 store', 'Up to 10 products', 'Up to 5 categories', 'Up to 25 orders/contacts', 'Basic WhatsApp redirect', 'Anonymous visit counter', 'Analytics dashboard', 'Up to 2 images/product'], no: ['Broadcast', 'Activity feed', 'Cart tracker', 'Multiple stores', 'Team accounts', 'CSV export', 'Promo banner', 'Custom domain', 'Tracking pixels'] },
  { id: 'pro',      name: 'Pro',      amount: '₦5,000',  period: '/month', color: 'var(--green)',  desc: 'For active sellers.', feats: ['1 store', 'Up to 120 products', 'Up to 15 categories', 'Up to 150 orders/contacts', 'Full analytics', 'Activity feed', 'Cart tracker', '1 team member', 'Promo banner editor', 'WhatsApp Group CTA', 'Custom domain', 'Facebook Pixel', 'Up to 5 images/product'], no: ['Multiple stores', 'CSV export', 'TikTok & GA4 pixels', 'Broadcast', 'Full team (3 members)'] },
  { id: 'business', name: 'Business', amount: '₦12,000', period: '/month', color: 'var(--yellow)', desc: 'For serious multi-store sellers.', feats: ['Up to 2 stores', 'Unlimited products & categories', 'Unlimited orders/contacts', 'CSV export', 'Up to 3 team members', 'All pixels (Meta, TikTok, GA4)', 'All Pro features', 'Priority support', 'Early access'], no: [] },
];

function renderPlans() {
  document.getElementById('plansGrid').innerHTML = PLANS_DISPLAY.map(p => {
    const isCurrent = p.id === D.plan;
    const isBiz     = p.id === 'business';
    return `<div class="plan-card ${isCurrent ? 'current' : ''} ${isBiz ? 'biz-card' : ''}" style="--pc:${p.color}">
      ${isCurrent ? `<div class="pc-badge bg">✅ Current</div>` : ''}
      <div class="plan-name" style="color:${p.color}">${p.name}</div>
      <div class="plan-price"><span class="plan-amount">${p.amount}</span><span class="plan-period">${p.period}</span></div>
      <div class="plan-desc">${p.desc}</div>
      <ul class="plan-feats">
        ${p.feats.map(f => `<li>${f}</li>`).join('')}
        ${(p.no || []).map(f => `<li class="no">${f}</li>`).join('')}
      </ul>
      <button class="btn btn-md ${isCurrent ? 'btn-ghost' : isBiz ? 'btn-yellow' : 'btn-green'}" style="width:100%;justify-content:center" onclick="handlePlanClick('${p.id}','${p.name}','${p.amount}')">
        ${isCurrent ? 'Current Plan' : p.id === 'free' ? 'Downgrade to Free' : 'Upgrade to ' + p.name}
      </button>
    </div>`;
  }).join('');

  const pit = document.getElementById('planInfoTxt');
  if (pit) pit.innerHTML = `Currently on <strong style="color:var(--text)">${D.plan.charAt(0).toUpperCase() + D.plan.slice(1)} Plan</strong>. Click a plan to upgrade.`;
}

async function handlePlanClick(planId, planName, planAmount) {
  if (planId === D.plan) { toast(`Already on ${planName} plan`, '✅'); return; }
  if (planId === 'free') {
    if (!confirm(`Downgrade to Free plan? You'll lose access to paid features.`)) return;
    const res = await request(downgradePlan('free'));
    if (res) { toast(res.message || 'Downgrade scheduled', 'ℹ️'); }
    return;
  }
  const params = new URLSearchParams({ plan: planId, name: planName, amount: planAmount, from: 'dashboard' });
  window.location.href = `/payment.html?${params.toString()}`;
}

/* ════════════════════════════════════════════════════════════
   EMOJI GRIDS
════════════════════════════════════════════════════════════ */
function buildEmojiGrid(gid, hid) {
  document.getElementById(gid).innerHTML = EMOJIS.map(e =>
    `<div class="em-opt" data-e="${e}" onclick="pickEmoji('${e}','${gid}','${hid}')">${e}</div>`
  ).join('');
}
function pickEmoji(e, gid, hid) {
  document.getElementById(hid).value = e;
  document.querySelectorAll('#' + gid + ' .em-opt').forEach(el => el.classList.remove('sel'));
  document.querySelector(`#${gid} [data-e="${e}"]`)?.classList.add('sel');
}

/* ════════════════════════════════════════════════════════════
   GLOBAL HANDLERS
   The markup (and HTML rendered by this controller) keeps its
   inline handlers, so everything they call must be on window.
   `pages` and `currentSpecRows` are referenced directly by
   generated inline handlers, so they are exposed too.
════════════════════════════════════════════════════════════ */
Object.assign(window, {
  // Navigation / shell
  toggleSB, closeSB, goPage, gateNav, toast, copyLink,
  // Overview & analytics
  exportAnalytics,
  // Activity / cart tracker
  simActivity, simCartEvent, setCartF, renderFullFeed, loadCartData,
  // Products
  openProdModal, closeProdModal, switchProdTab, handleImgUpload, addImgUrl,
  removeImg, saveProd, openEditProd, deleteProd, fmtMoney,
  addSpecRow, removeSpecRow, updateSpecPreview, updateSpecQuickFill, quickFillSpec,
  renderProdList, setFilter,
  // Categories
  openCatModal, closeCatModal, saveCat, deleteCat,
  // Orders & contacts
  openOrderModal, closeOrderModal, saveOrder, deleteOrder, exportOrders,
  renderOrderLog, openContactModal, closeContactModal, saveContact, delContact,
  msgContact, renderContactList,
  // Broadcast
  renderBcastList, toggleSelAll, togSel, sendBroadcast,
  // Stores
  openAddStoreModal, closeAddStoreModal, createStore, switchStore, deleteStore,
  // Team
  openTeamModal, closeTeamModal, saveTeamMember, openEditTeam, deleteTeamMember,
  // Settings
  saveIdentity, savePromoBanner, saveWAGroup, saveDomain, savePixels,
  savePreferences, liveSync, livePromo, pxSt,
  // Plans
  handlePlanClick,
  // Emoji pickers
  pickEmoji,
  // Pagination callbacks are stringified into inline onclick handlers
  pages, currentSpecRows,
});

/* ════════════════════════════════════════════════════════════
   BOOT
════════════════════════════════════════════════════════════ */
init();
