// js/controllers/index-controller.js
// Marketing landing page (pages/index.html). Every piece of logic that used to
// live in the inline <script> of public/index.html lives here: plan-gated
// feature/pricing rendering, the upgrade gate modal, FAQ accordion, live stats
// and the dev plan switcher. Public data comes from marketing-service.
import { getPublicStats, getPlans } from '../services/marketing-service.js';

/* ════════════════════════════════════════
   API CONFIG
   → In production: set USE_DEMO = false
════════════════════════════════════════ */
const USE_DEMO = false; // ← set false when backend is ready

/* ════════════════════════════════════════
   DEMO DATA (used when USE_DEMO = true)
════════════════════════════════════════ */
const DEMO = {
  stats: {
    totalUsers: 3247,
    activeStores: 3189,
    totalOrders: 48320,
  },
  plans: [
    {
      id: 'free', name: 'Free', price: 0, currency: '₦', period: 'month',
      desc: 'Perfect for getting started. No card needed.',
      requiredPlan: null,
      feats: [
        {label:'Up to 10 product listings', included:true},
        {label:'1 product category', included:true},
        {label:'WhatsApp order button on every product', included:true},
        {label:'Shareable store link', included:true},
        {label:'Cart (multi-item WhatsApp orders)', included:true},
        {label:'Basic visitor counter', included:true},
        {label:'Analytics dashboard', included:false},
        {label:'Multiple categories', included:false},
        {label:'Custom domain', included:false},
        {label:'Remove StoreLink branding', included:false},
      ]
    },
    {
      id: 'pro', name: 'Pro', price: 5000, currency: '₦', period: 'month',
      desc: 'For serious sellers who want more listings and analytics.',
      popular: true,
      requiredPlan: 'pro',
      feats: [
        {label:'Up to 50 product listings', included:true},
        {label:'Up to 10 product categories', included:true},
        {label:'Analytics dashboard', included:true},
        {label:'Contacts & Broadcast', included:true},
        {label:'Custom store colours & banner', included:true},
        {label:'Custom domain', included:true},
        {label:'Remove StoreLink branding', included:true},
        {label:'Tracking pixels (Meta, TikTok, GA)', included:true},
        {label:'Priority support', included:true},
        {label:'Multiple stores', included:false},
        {label:'Analytics CSV export', included:false},
      ]
    },
    {
      id: 'business', name: 'Business', price: 12000, currency: '₦', period: 'month',
      desc: 'For power sellers managing multiple stores at scale.',
      business: true,
      requiredPlan: 'business',
      feats: [
        {label:'Unlimited product listings', included:true},
        {label:'Unlimited categories', included:true},
        {label:'Up to 5 stores under one account', included:true},
        {label:'Advanced analytics + CSV export', included:true},
        {label:'Custom domain on all stores', included:true},
        {label:'Team access / staff accounts', included:true},
        {label:'Inventory management & alerts', included:true},
        {label:'Bulk product import via spreadsheet', included:true},
        {label:'API access for integrations', included:true},
        {label:'VIP WhatsApp support (< 2hr)', included:true},
      ]
    }
  ],
  features: [
    {ic:'🏪', title:'Your own store link', desc:'Get a URL like yourname.bmilink.com. Share it anywhere — Instagram bio, WhatsApp status, SMS.', plan:null},
    {ic:'⚡', title:'Instant WhatsApp orders', desc:'Every Order button sends a pre-filled WhatsApp message with the product, price, and qty. Zero friction.', plan:null},
    {ic:'🛒', title:'Cart & multi-item orders', desc:'Customers add multiple products, then send one combined WhatsApp order. Higher average value.', plan:null},
    {ic:'📊', title:'Analytics dashboard', desc:'See visits, product clicks, cart sessions, and order tap rates — all anonymous, no customer accounts needed.', plan:null},
    {ic:'📸', title:'Product image upload', desc:'Upload real product photos or paste image URLs. Multiple images per product with a swipe gallery.', plan:null },
    {ic:'📣', title:'Contacts & Broadcast', desc:'Build your buyer list from orders. Message everyone at once with a deal or update — straight from your dashboard.', plan:'pro'},
    {ic:'🌐', title:'Custom domain', desc:'Connect yourstore.com to your BmiLink. SSL included, no hosting fees. Looks completely professional.', plan:'pro'},
    {ic:'📈', title:'Analytics export', desc:'Download your visits, orders, and revenue data as CSV. Take it into Excel, Google Sheets, or anywhere.', plan:'business'},
    {ic:'🏗️', title:'Multiple stores', desc:'Run up to 2 completely separate stores under one account. Different brands, different categories, one dashboard.', plan:'business'},
    {ic:'🔌', title:'Tracking pixels', desc:'Connect Meta Pixel, TikTok Pixel, and Google Analytics 4. Retarget your store visitors with ads on social.', plan:'pro'},
    {ic:'🏷️', title:'Promo banner editor', desc:"Set a customisable promo banner at the top of your store. 'Up to 20% off iPhones this week' — that kind of thing.", plan:'pro'},
    {ic:'👥', title:'Team access', desc:'Add staff accounts with different roles. Let your team manage products, log orders, and reply to contacts.', plan:'business'},
  ]
};

/* ════════════════════════════════════════
   STATE
════════════════════════════════════════ */
let currentPlan = 'business'; // Simulated — start on Business to show everything
let platformStats = null;
let plansData = null;

/* ════════════════════════════════════════
   API CALLS (with demo fallback)
════════════════════════════════════════ */
async function fetchStats() {
  if (USE_DEMO) return DEMO.stats;
  try {
    return await getPublicStats();
  } catch(e) {
    console.warn('API unavailable, using demo data:', e.message);
    return DEMO.stats;
  }
}

async function fetchPlans() {
  if (USE_DEMO) return DEMO.plans;
  try {
    return await getPlans();
  } catch(e) {
    console.warn('API unavailable, using demo plans:', e.message);
    return DEMO.plans;
  }
}

/* ════════════════════════════════════════
   PLAN HELPERS
════════════════════════════════════════ */
const PLAN_RANK = {free:0, pro:1, business:2};
function canAccess(requiredPlan) {
  if (!requiredPlan) return true;
  return PLAN_RANK[currentPlan] >= PLAN_RANK[requiredPlan];
}
function planLabel(p) {
  if (!p) return null;
  return {pro:'Pro+', business:'Business'}[p] || p;
}

/* ════════════════════════════════════════
   RENDER USER COUNT
════════════════════════════════════════ */
function fmtCount(n) {
  if (n >= 1000) return Math.floor(n/100)*100/1000 + 'k+';
  return n.toLocaleString()+'+';
}

/* ════════════════════════════════════════
   RENDER USER COUNT
════════════════════════════════════════ */
function updateUserCounts(stats) {
  let count = 20;   // ← This is what controls the number

  // Use real number only when we have many users
  if (stats && stats.totalUsers > 30) {
    count = stats.totalUsers;
  }

  const display = count.toLocaleString() + '+';

  document.getElementById('liveTagText').textContent = `Trusted by ${display} sellers`;
  document.getElementById('heroUserCount').textContent = display;
  document.getElementById('ctaUserCount').textContent = display;
}


/* ════════════════════════════════════════
   RENDER FEATURES GRID
════════════════════════════════════════ */
function renderFeatures() {
  const grid = document.getElementById('featuresGrid');
  if (!grid) return;
  grid.innerHTML = DEMO.features.map(f => {
    const locked = !canAccess(f.plan);
    const lbl = planLabel(f.plan);
    return `
      <div class="feat-card ${locked ? 'feat-locked' : ''}">
        <div class="feat-ic">${f.ic}</div>
        <div class="feat-title">${f.title}</div>
        <p class="feat-desc">${f.desc}</p>
        ${lbl ? `<span class="feat-plan-badge ${f.plan==='business'?'fpb-business':'fpb-pro'}">✦ ${lbl}</span>` : ''}
        ${locked ? `
          <div class="feat-lock-overlay" onclick="showGateModal('${f.title}','${f.plan}')">
            <div class="feat-lock-ic">🔒</div>
            <div class="feat-lock-txt">${lbl} feature</div>
            <div class="feat-lock-cta">Upgrade to unlock →</div>
          </div>` : ''}
      </div>`;
  }).join('');
}

/* ════════════════════════════════════════
   RENDER PLANS GRID
════════════════════════════════════════ */
function renderPlans() {
  if (!plansData) return;
  const grid = document.getElementById('plansGrid');
  if (!grid) return;
  grid.innerHTML = plansData.map(p => {
    const isActive = currentPlan === p.id;
    let ctaClass, ctaText;
    if (p.id === 'free') { ctaClass='plan-cta-ghost'; ctaText='Get started free'; }
    else if (p.id === 'pro') { ctaClass='plan-cta-g'; ctaText='Start Pro — 3 months free'; }
    else { ctaClass='plan-cta-y'; ctaText='Upgrade to Business'; }
    return `
      <div class="plan-card ${p.popular?'popular':''} ${p.business?'biz-plan':''}">
        ${p.popular?'<div class="plan-top-badge ptb-popular">Most Popular</div>':''}
        ${p.business?'<div class="plan-top-badge ptb-biz">Full Access</div>':''}
        <div class="plan-header">
          <div class="plan-name">${p.name}</div>
          <div class="plan-price">
            <sup>${p.currency}</sup>${p.price.toLocaleString()}<span class="period">/ ${p.period}</span>
          </div>
          <p class="plan-desc">${p.desc}</p>
          <button class="plan-cta ${ctaClass}" onclick="goto('auth-user.html')">${ctaText}</button>
        </div>
        <div class="plan-body">
          <div class="plan-feats-label">${p.id==='free'?'What\'s included':'Everything in ${p.id==="pro"?"Free":"Pro"}, plus'}</div>
          <ul class="plan-feats">
            ${p.feats.map(f=>`<li><span class="pf-ic ${f.included?'pf-yes':'pf-no'}">${f.included?'✓':'✕'}</span><span>${f.label}</span></li>`).join('')}
          </ul>
        </div>
      </div>`;
  }).join('');
}

/* ════════════════════════════════════════
   PLAN GATE MODAL
════════════════════════════════════════ */
function showGateModal(featureName, requiredPlan) {
  const labels = {pro:'Pro Plan',business:'Business Plan'};
  document.getElementById('gmTitle').textContent = `${labels[requiredPlan]||'Upgrade'} required`;
  document.getElementById('gmSub').textContent = `"${featureName}" is available on the ${labels[requiredPlan]||requiredPlan} and above.`;
  document.getElementById('gateModalBg').classList.add('open');
}
function closeGateModal(e) {
  if (e.target === document.getElementById('gateModalBg')) {
    document.getElementById('gateModalBg').classList.remove('open');
  }
}
function handlePlanGatedCTA(feature) {
  if (!canAccess('pro')) {
    showGateModal('Custom Domain','pro');
  } else {
    goto('auth-user.html');
  }
}

/* ════════════════════════════════════════
   PLAN SWITCHER (dev simulation)
   → Remove this function + .dev-switcher
     element in production
════════════════════════════════════════ */
function setPlan(plan) {
  currentPlan = plan;
  // update switcher buttons
  document.querySelectorAll('.dev-btn').forEach(b => {
    b.classList.remove('active','active-biz');
  });
  const btn = document.getElementById('dev'+plan.charAt(0).toUpperCase()+plan.slice(1));
  if (btn) {
    if (plan==='business') btn.classList.add('active-biz');
    else btn.classList.add('active');
  }
  renderFeatures();
  renderPlans();
}



function scrollToPlan(planId) {
  // Remove active styles from all buttons
  document.querySelectorAll('.dev-btn').forEach(b => {
    b.classList.remove('active', 'active-biz');
  });

  // Highlight the clicked button
  const btn = document.getElementById('dev' + planId.charAt(0).toUpperCase() + planId.slice(1));
  if (btn) {
    if (planId === 'business') btn.classList.add('active-biz');
    else btn.classList.add('active');
  }

  // Scroll smoothly to the plan card
  const planCards = document.querySelectorAll('.plan-card');
  planCards.forEach(card => {
    if (card.textContent.toLowerCase().includes(planId)) {
      card.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  });
}
/* ════════════════════════════════════════
   MISC
════════════════════════════════════════ */
function goto(url) { window.location.href = url; }
function toggleFaq(btn) {
  const item = btn.closest('.faq-item');
  const isOpen = item.classList.contains('open');
  document.querySelectorAll('.faq-item.open').forEach(el => el.classList.remove('open'));
  if (!isOpen) item.classList.add('open');
}

/* ════════════════════════════════════════
   INIT — fetch live data then render
════════════════════════════════════════ */
async function init() {
  console.log('%c[Bmilink] Landing page started', 'color:#00e27a; font-weight:bold');

  try {
    // Fetch real stats from backend
    let stats = null;
    try {
      stats = await getPublicStats();
    } catch (e) {
      stats = null;
    }

    updateUserCounts(stats || { totalUsers: 1247 });

    // Render plans and features
    plansData = await fetchPlans();
    renderFeatures();
    renderPlans();

  } catch (e) {
    console.warn('Using demo data');
    updateUserCounts({ totalUsers: 1247 });
    plansData = DEMO.plans;
    renderFeatures();
    renderPlans();
  }
}

/* The markup keeps its inline handlers, so the functions they call must be
   global. Module scope is not global by default. */
Object.assign(window, {
  goto, toggleFaq, closeGateModal, showGateModal, handlePlanGatedCTA,
  setPlan, scrollToPlan,
});

init();
