// js/controllers/product-controller.js
// Public product page. Resolves ?store=<slug>&id=<productId>, renders the
// product, gallery, seller card and related products, injects pixels from the
// store settings and handles the WhatsApp order flow.
import {
  getStore, getProduct, getCategories, getRelated,
  trackProductView, trackOrderTap,
} from '../services/product-service.js';

/* ════════════════════════════════════════════════════════════
   CONFIG
════════════════════════════════════════════════════════════ */
const STORE_FILE   = 'store.html';
const PRODUCT_FILE = 'product.html';

/* ════════════════════════════════════════════════════════════
   RUNTIME STATE
════════════════════════════════════════════════════════════ */
let PRODUCT    = null;   // current product object
let SETTINGS   = {};     // store settings (from GET /api/stores/:slug)
let CATS       = [];     // categories array
let STORE_SLUG = '';     // resolved from URL
let PRODUCT_ID = '';     // resolved from URL
let qty        = 1;

let currentSlide = 0;
let slideTimer   = null;

/* ════════════════════════════════════════════════════════════
   INIT
════════════════════════════════════════════════════════════ */
async function init() {
  const params = new URLSearchParams(window.location.search);
  STORE_SLUG   = params.get('store') || '';
  PRODUCT_ID   = params.get('id')    || '';

  if (!STORE_SLUG || !PRODUCT_ID) {
    renderError('Missing store or product in URL', '🔗');
    return;
  }

  // Kick off all requests in parallel
  const [storeData, productData, catsData] = await Promise.all([
    getStore(STORE_SLUG),
    getProduct(STORE_SLUG, PRODUCT_ID),
    getCategories(STORE_SLUG),
  ]);

  if (!storeData) {
    renderError('Store not found or not live', '🏪');
    return;
  }
  if (!productData) {
    renderError('Product not found', '📦');
    return;
  }

  SETTINGS = storeData;
  PRODUCT  = productData;
  // Categories: backend wraps in array with leading "All" item, strip if present
  CATS = Array.isArray(catsData)
    ? catsData.filter(c => c.id !== 'all')
    : [];

  // Fire analytics & pixels (non-blocking)
  trackProductView(PRODUCT_ID, STORE_SLUG);
  firePixels();

  // Render page
  updateMeta();
  updateTopbar();
  renderGallery();
  renderProductInfo();
  renderSellerCard();
  renderWAGroup();

  // Load related products separately (no need to block main render)
  loadRelated();
}

/* ════════════════════════════════════════════════════════════
   ERROR STATE
════════════════════════════════════════════════════════════ */
function renderError(msg, icon = '❌') {
  document.querySelector('.product-layout').innerHTML = `
    <div class="error-state" style="grid-column:1/-1">
      <div class="ei">${icon}</div>
      <div class="et">${msg}</div>
      <div class="es">The page you're looking for could not be loaded. It may have been removed or the link may be incorrect.</div>
      <button class="btn-back" onclick="goBack()">← Go Back to Store</button>
    </div>`;
  document.querySelector('.store-footer').style.display = 'none';
}

/* ════════════════════════════════════════════════════════════
   META TAGS
════════════════════════════════════════════════════════════ */
function updateMeta() {
  const p      = PRODUCT;
  const name   = SETTINGS.storeName || 'Store';
  const img    = Array.isArray(p.images) && p.images[0] ? p.images[0] : '';
  const rawDesc = (p.desc || '').split('\n')[0].trim();
  const price   = '₦' + (p.price || 0).toLocaleString();
  const title   = `${p.name} — ${price} | ${name}`;
  const desc    = rawDesc || `Order ${p.name} from ${name} on WhatsApp.`;

  document.title = title;
  setMeta('metaDesc', 'content', desc);
  setMeta('ogTitle',  'content', title);
  setMeta('ogDesc',   'content', desc);
  setMeta('ogImage',  'content', img);
  setMeta('ogUrl',    'content', window.location.href);
  setMeta('twTitle',  'content', title);
  setMeta('twDesc',   'content', desc);
  setMeta('twImage',  'content', img);
}

function setMeta(id, attr, val) {
  const el = document.getElementById(id);
  if (el && val) el.setAttribute(attr, val);
}

/* ════════════════════════════════════════════════════════════
   PIXEL FIRING  (Meta, TikTok, GA4)
   — only fires if pixel IDs present and plan allows
════════════════════════════════════════════════════════════ */
const PLAN_RANK = { free: 0, pro: 1, business: 2 };
function planAtLeast(required) {
  return (PLAN_RANK[SETTINGS.plan] || 0) >= (PLAN_RANK[required] || 0);
}

function firePixels() {
  const s       = SETTINGS;
  const p       = PRODUCT;
  const active  = [];

  // Meta Pixel — Pro+
  if (s.metaPixelId && planAtLeast('pro')) {
    active.push('Meta Pixel');
    const sc = document.createElement('script');
    sc.textContent = `!function(f,b,e,v,n,t,s){if(f.fbq)return;n=f.fbq=function(){n.callMethod?
n.callMethod.apply(n,arguments):n.queue.push(arguments)};if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;
n.version='2.0';n.queue=[];t=b.createElement(e);t.async=!0;t.src=v;s=b.getElementsByTagName(e)[0];
s.parentNode.insertBefore(t,s)}(window,document,'script','https://connect.facebook.net/en_US/fbevents.js');
fbq('init','${esc(s.metaPixelId)}');
fbq('track','ViewContent',{content_name:'${esc(p.name)}',content_ids:['${esc(String(p.id))}'],content_type:'product',value:${p.price||0},currency:'NGN'});`;
    document.head.appendChild(sc);
  }

  // TikTok Pixel — Business only
  if (s.tiktokPixelId && planAtLeast('business')) {
    active.push('TikTok Pixel');
    const sc = document.createElement('script');
    sc.textContent = `!function(w,d,t){w.TiktokAnalyticsObject=t;var ttq=w[t]=w[t]||[];ttq.methods=['page','track','identify','instances','debug','on','off','once','ready','alias','group','enableCookie','disableCookie'],ttq.setAndDefer=function(t,e){t[e]=function(){t.push([e].concat(Array.prototype.slice.call(arguments,0)))}};for(var i=0;i<ttq.methods.length;i++)ttq.setAndDefer(ttq,ttq.methods[i]);ttq.instance=function(t){for(var e=ttq._i[t]||[],n=0;n<ttq.methods.length;n++)ttq.setAndDefer(e,ttq.methods[n]);return e},ttq.load=function(e,n){var i='https://analytics.tiktok.com/i18n/pixel/events.js';ttq._i=ttq._i||{},ttq._i[e]=[],ttq._i[e]._u=i,ttq._t=ttq._t||{},ttq._t[e]=+new Date,ttq._o=ttq._o||{},ttq._o[e]=n||{};var o=document.createElement('script');o.type='text/javascript';o.async=!0;o.src=i+'?sdkid='+e+'&lib='+t;var a=document.getElementsByTagName('script')[0];a.parentNode.insertBefore(o,a)};ttq.load('${esc(s.tiktokPixelId)}');ttq.page();ttq.track('ViewContent',{content_id:'${esc(String(p.id))}',content_name:'${esc(p.name)}',value:${p.price||0},currency:'NGN'});}(window,document,'ttq');`;
    document.head.appendChild(sc);
  }

  // Google Analytics 4 — Business only
  if (s.gaId && planAtLeast('business')) {
    active.push('GA4');
    const sc1 = document.createElement('script');
    sc1.async = true;
    sc1.src   = `https://www.googletagmanager.com/gtag/js?id=${esc(s.gaId)}`;
    document.head.appendChild(sc1);
    const sc2 = document.createElement('script');
    sc2.textContent = `window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag('js',new Date());gtag('config','${esc(s.gaId)}');gtag('event','view_item',{items:[{item_id:'${esc(String(p.id))}',item_name:'${esc(p.name)}',price:${p.price||0},currency:'NGN'}]});`;
    document.head.appendChild(sc2);
  }

  if (active.length) {
    document.getElementById('pixelNotice').style.display  = 'flex';
    document.getElementById('pixelNoticeText').textContent = active.join(', ') + ' active';
  }
}

/* ════════════════════════════════════════════════════════════
   TOPBAR / FOOTER
════════════════════════════════════════════════════════════ */
function updateTopbar() {
  const s    = SETTINGS;
  const name = s.storeName  || 'Store';
  const em   = s.storeEmoji || '🛍️';
  const slug = STORE_SLUG;

  document.getElementById('topAvi').textContent       = em;
  document.getElementById('topStoreName').textContent = name;
  document.getElementById('storeLink').href           = `${STORE_FILE}?store=${slug}`;
  document.getElementById('footerName').textContent   = `${em} ${name}`;
  document.getElementById('footerDesc').textContent   = s.description || s.tagline || '';
}

/* ════════════════════════════════════════════════════════════
   GALLERY
════════════════════════════════════════════════════════════ */
function renderGallery() {
  const p    = PRODUCT;
  const imgs = Array.isArray(p.images) ? p.images.filter(Boolean) : [];
  if (!imgs.length) imgs.push('');  // ensure at least one slide (emoji placeholder)

  // Slides
  document.getElementById('sliderTrack').innerHTML = imgs.map((img, i) => `
    <div class="slide">${img
      ? `<img src="${esc(img)}" alt="${esc(p.name)} image ${i + 1}" loading="${i === 0 ? 'eager' : 'lazy'}" onerror="this.parentNode.innerHTML='<div class=slide-placeholder>${p.emoji || '📦'}</div>'">`
      : `<div class="slide-placeholder">${p.emoji || '📦'}</div>`}
    </div>`).join('');

  // Dots
  document.getElementById('sliderDots').innerHTML = imgs.length > 1
    ? imgs.map((_, i) => `<div class="sdot ${i === 0 ? 'active' : ''}" onclick="goSlide(${i})"></div>`).join('')
    : '';

  // Thumbnails
  const ts = document.getElementById('thumbStrip');
  if (imgs.length > 1) {
    ts.style.display = 'flex';
    ts.innerHTML = imgs.map((img, i) => `
      <div class="thumb ${i === 0 ? 'active' : ''}" onclick="goSlide(${i})">
        ${img
          ? `<img src="${esc(img)}" loading="lazy" onerror="this.style.display='none'">`
          : `<div class="thumb-placeholder">${p.emoji || '📦'}</div>`}
      </div>`).join('');
  } else {
    ts.style.display = 'none';
  }

  // Arrow visibility
  document.getElementById('sliderPrev').classList.toggle('hidden', imgs.length <= 1);
  document.getElementById('sliderNext').classList.toggle('hidden', imgs.length <= 1);

  // Counter
  const ctr = document.getElementById('imgCounter');
  if (imgs.length > 1) { ctr.style.display = 'flex'; ctr.textContent = `1 / ${imgs.length}`; }

  // Gallery badges
  const soldOut  = p.status === 'soldout';
  const hasDisc  = p.originalPrice && p.originalPrice > p.price;
  const discount = hasDisc ? Math.round((1 - p.price / p.originalPrice) * 100) : 0;
  let gb = '';
  if (soldOut)    gb += `<div class="gbdg gbdg-out">Sold Out</div>`;
  else {
    if (hasDisc)  gb += `<div class="gbdg gbdg-sale">−${discount}%</div>`;
    if (p.isNew)  gb += `<div class="gbdg gbdg-new">New</div>`;
    if (p.isHot)  gb += `<div class="gbdg gbdg-hot">🔥 Hot</div>`;
  }
  document.getElementById('galleryBadges').innerHTML = gb;

  // Sold-out overlay on main slider
  if (soldOut) {
    const ms = document.querySelector('.main-slider');
    const ov = document.createElement('div');
    ov.className = 'soldout-overlay';
    ov.innerHTML = '<div class="soldout-chip">Out of Stock</div>';
    ms.appendChild(ov);
  }

  updateSlider();
  startAutoSlide();
}

function goSlide(i) {
  const n = Math.max(1, (PRODUCT?.images || []).filter(Boolean).length);
  currentSlide = Math.max(0, Math.min(i, n - 1));
  updateSlider();
  resetAutoSlide();
}
function slideBy(dir) {
  const n = Math.max(1, (PRODUCT?.images || []).filter(Boolean).length);
  currentSlide = (currentSlide + dir + n) % n;
  updateSlider();
  resetAutoSlide();
}
function updateSlider() {
  document.getElementById('sliderTrack').style.transform = `translateX(-${currentSlide * 100}%)`;
  document.querySelectorAll('.sdot').forEach((d, i)  => d.classList.toggle('active', i === currentSlide));
  document.querySelectorAll('.thumb').forEach((t, i) => t.classList.toggle('active', i === currentSlide));
  const imgs = (PRODUCT?.images || []).filter(Boolean);
  const ctr  = document.getElementById('imgCounter');
  if (imgs.length > 1) ctr.textContent = `${currentSlide + 1} / ${imgs.length}`;
}
function startAutoSlide() {
  stopAutoSlide();
  const n = Math.max(1, (PRODUCT?.images || []).filter(Boolean).length);
  if (n <= 1) return;
  slideTimer = setInterval(() => { currentSlide = (currentSlide + 1) % n; updateSlider(); }, 3800);
}
function stopAutoSlide()  { if (slideTimer) { clearInterval(slideTimer); slideTimer = null; } }
function resetAutoSlide() { stopAutoSlide(); startAutoSlide(); }

/* ════════════════════════════════════════════════════════════
   PRODUCT INFO
════════════════════════════════════════════════════════════ */
function renderProductInfo() {
  const p        = PRODUCT;
  const hasDisc  = p.originalPrice && p.originalPrice > p.price;
  const discount = hasDisc ? Math.round((1 - p.price / p.originalPrice) * 100) : 0;
  const soldOut  = p.status === 'soldout';

  // Breadcrumb
  const cat = CATS.find(c => String(c.id) === String(p.catId));
  document.getElementById('bcCat').textContent  = cat ? `${cat.emoji || ''} ${cat.name}`.trim() : 'Products';
  document.getElementById('bcProd').textContent = p.name;

  // Badges
  let pb = '';
  if (soldOut)    pb += `<div class="pbdg pbdg-out">Sold Out</div>`;
  else {
    if (hasDisc)  pb += `<div class="pbdg pbdg-sale">SALE −${discount}%</div>`;
    if (p.isNew)  pb += `<div class="pbdg pbdg-new">New Arrival</div>`;
    if (p.isHot)  pb += `<div class="pbdg pbdg-hot">🔥 Bestseller</div>`;
  }
  document.getElementById('prodBadges').innerHTML = pb;
  document.getElementById('prodName').textContent = p.name;

  // Price
  let ph = `<div class="prod-price">₦${(p.price || 0).toLocaleString()}</div>`;
  if (hasDisc) {
    ph += `<div class="prod-old-price">₦${p.originalPrice.toLocaleString()}</div>`;
    ph += `<div class="prod-save">Save ₦${(p.originalPrice - p.price).toLocaleString()}</div>`;
  }
  document.getElementById('priceBlock').innerHTML = ph;

  // Stock note
  let sn = '';
  if (soldOut) {
    sn = `<div class="sdot2 out"></div>Out of stock — tap below to enquire on WhatsApp`;
  } else if (p.stock && p.stock > 0 && p.stock <= 3) {
    sn = `<div class="sdot2 low"></div>Only ${p.stock} left in stock`;
  } else {
    sn = `<div class="sdot2 in"></div>In stock · ready to ship`;
  }
  document.getElementById('stockNote').innerHTML = sn;

  // Delivery badge (uses store city)
  const city = SETTINGS.city || 'Lagos';
  document.getElementById('deliveryBadge').innerHTML =
    `<div class="trust-icon">🚀</div><div class="trust-title">Fast delivery</div><div class="trust-sub">Same-day ${esc(city)}</div>`;

  // Promo box
  if (p.promo) {
    document.getElementById('promoBox').style.display = 'flex';
    document.getElementById('promoText').innerHTML = `<strong>Promo:</strong> ${esc(p.promo)}`;
  }

  // Description — split newlines into paragraphs
  const lines = (p.desc || '').split('\n').map(l => l.trim()).filter(Boolean);
  document.getElementById('prodDesc').innerHTML = lines.length
    ? lines.map(l => `<p>${esc(l)}</p>`).join('')
    : '<p style="color:var(--muted)">No description available.</p>';

  // Specs — from product.specs array (set in dashboard)
  const specs = Array.isArray(p.specs) ? p.specs.filter(s => s.k && s.v) : [];
  if (specs.length) {
    document.getElementById('specsSection').style.display = '';
    document.getElementById('specsTable').innerHTML = specs.map(s =>
      `<tr><td>${esc(s.k)}</td><td>${esc(s.v)}</td></tr>`
    ).join('');
  }

  // Action buttons
  const cartBtn  = document.getElementById('cartBtn');
  const orderBtn = document.getElementById('orderBtn');
  if (soldOut) {
    cartBtn.style.display    = 'none';
    orderBtn.textContent     = '💬 Enquire on WhatsApp';
  }
}

/* ════════════════════════════════════════════════════════════
   SELLER CARD
════════════════════════════════════════════════════════════ */
function renderSellerCard() {
  const s    = SETTINGS;
  const plan = s.plan || 'free';
  document.getElementById('sellerAvi').textContent       = s.storeEmoji || '🛍️';
  document.getElementById('sellerName').textContent      = s.storeName  || 'Store';
  document.getElementById('sellerSub').textContent       = [s.city, s.tagline].filter(Boolean).join(' · ') || '';
  document.getElementById('sellerPlanBadge').style.display = 'none';
if (s.verified) document.querySelector('.seller-meta .seller-badge:first-child').style.display = '';
else document.querySelector('.seller-meta .seller-badge:first-child').style.display = 'none';
}

/* ════════════════════════════════════════════════════════════
   WHATSAPP GROUP CTA
════════════════════════════════════════════════════════════ */
function renderWAGroup() {
  const s    = SETTINGS;
  // Backend returns waGroupLink from Settings model
  const link = s.waGroupLink || s.waGroup?.link || '';
  if (!link || !link.startsWith('https://chat.whatsapp.com/')) return;
  const sec = document.getElementById('waGroupSection');
  sec.style.display = '';
  if (s.waGroup?.title)  document.getElementById('waGTitle').textContent = s.waGroup.title;
  if (s.waGroup?.sub)    document.getElementById('waGSub').textContent   = s.waGroup.sub;
  if (s.waGroupCount || s.waGroup?.count) {
    document.getElementById('waGCount').textContent = s.waGroupCount || s.waGroup.count;
  }
}

/* ════════════════════════════════════════════════════════════
   RELATED PRODUCTS
════════════════════════════════════════════════════════════ */
async function loadRelated() {
  const data = await getRelated(STORE_SLUG, PRODUCT_ID);
  const list = Array.isArray(data) ? data.filter(r => r.id !== PRODUCT_ID && r.status !== 'hidden') : [];
  if (!list.length) return;

  document.getElementById('relatedSection').style.display = '';
  document.getElementById('relatedGrid').innerHTML = list.slice(0, 4).map(r => {
    const img  = Array.isArray(r.images) && r.images[0] ? r.images[0] : '';
    const hasD = r.originalPrice && r.originalPrice > r.price;
    return `<div class="rel-card" onclick="openProduct('${esc(String(r.id))}')">
      <div class="rel-img">
        ${img
          ? `<img src="${esc(img)}" alt="${esc(r.name)}" loading="lazy" onerror="this.style.display='none'">`
          : `<div class="rel-emoji">${r.emoji || '📦'}</div>`}
        ${r.status === 'soldout'
          ? '<div class="soldout-overlay"><div class="soldout-chip" style="font-size:10px;padding:4px 10px">Sold Out</div></div>'
          : ''}
      </div>
      <div class="rel-info">
        <div class="rel-name">${esc(r.name)}</div>
        <div class="rel-price">
          ${hasD ? `<span style="font-size:11px;color:var(--muted);text-decoration:line-through;margin-right:4px">₦${r.originalPrice.toLocaleString()}</span>` : ''}
          ₦${(r.price || 0).toLocaleString()}
        </div>
      </div>
    </div>`;
  }).join('');
}

/* ════════════════════════════════════════════════════════════
   QUANTITY
════════════════════════════════════════════════════════════ */
function changeQty(dir) {
  qty = Math.max(1, qty + dir);
  document.getElementById('qtyVal').textContent = qty;
}

/* ════════════════════════════════════════════════════════════
   ORDER / CART / SHARE
════════════════════════════════════════════════════════════ */
function orderNow() {
  if (!PRODUCT) return;
  const p   = PRODUCT;
  const s   = SETTINGS;
  // Use custom order message from settings if set, else default
const link = window.location.href;
let msg = (s.orderMsg || "Hello! I'd like to order:\n\n📦 *[Product Name]* × [Qty]\n💰 Total: ₦[Price]\n🔗 [Link]\n\nPlease confirm availability and delivery. Thank you! 🙏")
    .replace('[Product Name]', p.name)
    .replace('[Qty]', qty)
    .replace('[Price]', (p.price * qty).toLocaleString())
    .replace('[Link]', link);

  // Fire analytics (non-blocking)
  trackOrderTap(PRODUCT_ID, STORE_SLUG);
  firePurchaseIntent(p, qty);
  openWA(msg);
}

function addToCart() {
  if (!PRODUCT || PRODUCT.status === 'soldout') return;
  // Cart is client-side only (WA-redirect model — no server cart needed)
  try {
    const cart = JSON.parse(sessionStorage.getItem('sl_cart') || '{}');
    cart[PRODUCT.id] = (cart[PRODUCT.id] || 0) + qty;
    sessionStorage.setItem('sl_cart', JSON.stringify(cart));
  } catch (e) {}
  showToast(`Added to cart ×${qty}`, '🛒');
}

function firePurchaseIntent(p, q) {
  try {
    if (window.fbq) fbq('track', 'InitiateCheckout', { content_ids: [String(p.id)], content_name: p.name, value: (p.price || 0) * q, currency: 'NGN', num_items: q });
    if (window.ttq) ttq.track('PlaceAnOrder', { content_id: String(p.id), content_name: p.name, value: (p.price || 0) * q, currency: 'NGN' });
    if (window.gtag) gtag('event', 'add_to_cart', { items: [{ item_id: String(p.id), item_name: p.name, price: p.price || 0, quantity: q, currency: 'NGN' }] });
  } catch (e) {}
}

/* ════════════════════════════════════════════════════════════
   NAVIGATION HELPERS
════════════════════════════════════════════════════════════ */
function normaliseWA(num) {
  const digits = (num || '').replace(/\D/g, '');
  if (digits.startsWith('0') && digits.length === 11) return '234' + digits.slice(1);
  return digits;
}

function openWA(msg) {
  const wa = normaliseWA(SETTINGS.waNumber);
  if (!wa) { showToast('WhatsApp number not set', '⚠️'); return; }
  window.open(`https://wa.me/${wa}?text=${encodeURIComponent(msg)}`, '_blank', 'noopener');
}
function contactWA()    { openWA(`Hi! I found your store and I'd like to enquire. 👋`); }
function shareWA() {
  const p   = PRODUCT;
  const url = window.location.href;
  const msg = p
    ? `Check out *${p.name}* at ₦${(p.price || 0).toLocaleString()}! 🔥\n\n${url}`
    : `Check this out: ${url}`;
  openWA(msg);
}
function copyLink() {
  navigator.clipboard.writeText(window.location.href)
    .then(()  => showToast('Product link copied!', '🔗'))
    .catch(() => showToast('Copy: ' + window.location.href, '🔗'));
}
function joinGroup() {
  const link = SETTINGS.waGroupLink || SETTINGS.waGroup?.link || '';
  if (!link) { showToast('Group link not available', 'ℹ️'); return; }
  window.open(link, '_blank', 'noopener');
}
function goBack() {
  if (document.referrer && document.referrer.includes(window.location.hostname)) {
    history.back();
  } else {
    window.location.href = `${STORE_FILE}?store=${STORE_SLUG}`;
  }
}
function goToStore()       { window.location.href = `${STORE_FILE}?store=${STORE_SLUG}`; }
function openProduct(id)   { window.location.href = `${PRODUCT_FILE}?store=${STORE_SLUG}&id=${id}`; }

/* ════════════════════════════════════════════════════════════
   UTILITY
════════════════════════════════════════════════════════════ */
function esc(s) {
  return String(s || '')
    .replace(/&/g,  '&amp;')
    .replace(/</g,  '&lt;')
    .replace(/>/g,  '&gt;')
    .replace(/"/g,  '&quot;')
    .replace(/'/g,  '&#39;');
}

function showToast(msg, icon = '✅') {
  const el = document.getElementById('toastEl');
  document.getElementById('toastMsg').textContent = msg;
  document.getElementById('toastIc').textContent  = icon;
  el.classList.add('show');
  clearTimeout(el._t);
  el._t = setTimeout(() => el.classList.remove('show'), 2600);
}

/* ════════════════════════════════════════════════════════════
   KEYBOARD + TOUCH SWIPE
════════════════════════════════════════════════════════════ */
document.addEventListener('keydown', e => {
  if (e.key === 'ArrowLeft')  slideBy(-1);
  if (e.key === 'ArrowRight') slideBy(1);
});

let touchStartX = 0;
const sliderEl  = document.querySelector('.main-slider');
sliderEl.addEventListener('touchstart', e => {
  touchStartX = e.touches[0].clientX;
}, { passive: true });
sliderEl.addEventListener('touchend', e => {
  const diff = touchStartX - e.changedTouches[0].clientX;
  if (Math.abs(diff) > 40) slideBy(diff > 0 ? 1 : -1);
}, { passive: true });

/* The markup keeps its inline handlers (copied unchanged from
   public/product.html), so the functions they call must be global. */
Object.assign(window, {
  goBack, orderNow, slideBy, goSlide, copyLink, shareWA,
  changeQty, addToCart, goToStore, contactWA, joinGroup, openProduct,
});

/* ════════════════════════════════════════════════════════════
   BOOT
════════════════════════════════════════════════════════════ */
init();
