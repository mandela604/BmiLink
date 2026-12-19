// js/controllers/store-controller.js
// Public storefront page (pages/store.html): slug resolution, store loading,
// theme accent + plan gating, promo banner, product grid/filters/pagination,
// product modal + slider, cart (localStorage), WhatsApp ordering and
// analytics tracking. All API calls go through storefront-service.
import {
  getStore,
  getStoreProducts,
  getStoreCategories,
  getPublicPromoBanners,
  trackStoreView,
  trackOrderTap,
  trackCartSession,
} from '../services/storefront-service.js';

/* ── CONFIG ── */
const PER_PAGE = 10;

/* ── STATE ── */
let STORE_ID      = null;
let STORE_SLUG    = null;
let STORE_CFG     = {};
let PRODUCTS      = [];
let CATEGORIES    = [];
let activeFilter  = 'all';
let currentPage   = 1;
let cart          = {};
let currentProduct = null;
let currentSlide  = 0;
let slideTimer    = null;
let modalQty      = 1;

/* ── PLAN HELPERS ── */
const PLAN_RANK = { free: 0, pro: 1, business: 2 };
function planAtLeast(p) {
  return (PLAN_RANK[STORE_CFG.plan] || 0) >= (PLAN_RANK[p] || 0);
}

/* ── SLUG DISCOVERY ── */
function resolveSlug() {
  if (window.STORE_SLUG) return window.STORE_SLUG;
  const qp = new URLSearchParams(window.location.search).get('store');
  if (qp) return qp;
  const parts = window.location.hostname.split('.');
  if (parts.length >= 3) return parts[0];
  return null;
}

/* ── ACTIVITY TRACKING ── */
async function track(type, productId = null) {
  if (!STORE_SLUG) return;
  try {
    if (type === 'order_tap') {
      await trackOrderTap({ storeSlug: STORE_SLUG, productId, actionType: 'single_product' });
    } else if (type === 'cart') {
      await trackCartSession({
        storeSlug: STORE_SLUG,
        action: 'cart_used',
        ...(productId ? { productId } : {}),
      });
    } else if (productId) {
      await trackStoreView({ storeSlug: STORE_SLUG, productId });
    } else {
      await trackStoreView({ storeSlug: STORE_SLUG, productId: 'store_visit' });
    }
  } catch (e) {
    // Tracking must never break the storefront.
    console.warn('[store] tracking failed:', type, e);
  }
}

/* ── INIT ── */
async function init() {
  STORE_SLUG = resolveSlug();
  if (!STORE_SLUG) { showFatalError('Store not found.'); return; }

  try {
    const storeData = await getStore(STORE_SLUG);
    STORE_ID  = storeData.id;
    STORE_CFG = storeData;

    const [prodData, catData] = await Promise.all([
      getStoreProducts(STORE_SLUG, { limit: 50 }),
      getStoreCategories(STORE_SLUG),
    ]);

    PRODUCTS   = prodData.data || [];
    loadCartFromStorage();
    CATEGORIES = catData.data || [{ id: 'all', name: 'All', emoji: '✨' }];

    applyStoreSettings();
    applyPlanGating();
    applyPromo();
    await loadAdminBanner();
    renderFilterBar();
    renderProducts();
    renderCart();
    handleHashOnLoad();
    track('visit');
  } catch (err) {
    console.error('[BMTLink]', err);
    showFatalError('Could not load store. Please try again.');
  } finally {
    const ov = document.getElementById('loadingOverlay');
    if (ov) ov.style.display = 'none';
  }
}

function showFatalError(msg) {
  const ov = document.getElementById('loadingOverlay');
  if (ov) ov.style.display = 'none';
  const grid = document.getElementById('prodGrid');
  if (grid) grid.innerHTML = '<div class="empty-state" style="grid-column:1/-1"><div class="empty-ic">⚠️</div><div class="empty-title">Something went wrong</div><div class="empty-sub">' + msg + '</div></div>';
}

/* ── APPLY STORE SETTINGS ── */
/* ── Apply the seller's storefront theme ── */
function applyTheme() {
  const accent = (STORE_CFG.theme && STORE_CFG.theme.accent) || '';
  if (!/^#[0-9a-fA-F]{6}$/.test(accent)) return;
  const root = document.documentElement.style;
  root.setProperty('--accent', accent);
  root.setProperty('--accent-dark', shadeHex(accent, -0.2));
  root.setProperty('--accent-dim', hexToRgba(accent, 0.12));
}

function shadeHex(hex, factor) {
  const n = parseInt(hex.slice(1), 16);
  const ch = (shift) => {
    const v = (n >> shift) & 255;
    return Math.max(0, Math.min(255, Math.round(v * (1 + factor))));
  };
  return '#' + [16, 8, 0].map((s) => ch(s).toString(16).padStart(2, '0')).join('');
}

function hexToRgba(hex, alpha) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${alpha})`;
}

function applyStoreSettings() {
  applyTheme();
  document.getElementById('verifiedBadge').style.display = STORE_CFG.verified ? '' : 'none';
  const s     = STORE_CFG.settings || {};
  const name  = s.storeName  || STORE_CFG.name  || 'Our Store';
  const emoji = s.storeEmoji || STORE_CFG.emoji  || '🛍️';

  let fullName = s.storeName || STORE_CFG.name || 'Our Store';
  let truncated = fullName.length > 10 ? fullName.slice(0, 10) + '...' : fullName;
  document.getElementById('storeName').textContent = truncated;
  document.getElementById('storeLogoIcon').textContent    = emoji;
  document.getElementById('footerName').textContent       = emoji + ' ' + name;
  document.getElementById('footerDesc').textContent       = s.heroSub || STORE_CFG.description || '';

  const tagline = s.heroTitle || name;
  const parts   = tagline.split('·');
  const heroEl  = document.getElementById('heroTitle');
  if (parts.length >= 2) {
    heroEl.innerHTML = parts[0].trim() + '<br><span>' + parts[1].trim() + '</span>';
  } else {
    heroEl.textContent = tagline;
  }

  document.getElementById('heroDesc').textContent     = s.heroSub || '';
  document.getElementById('heroProdCount').textContent = PRODUCTS.filter(p => p.status === 'active').length;
  document.title = name + ' — BMTLink';

  // OG meta
  document.querySelector('meta[property="og:title"]').setAttribute('content', name);
  document.querySelector('meta[property="og:description"]').setAttribute('content', s.heroSub || '');
  document.querySelector('meta[name="description"]').setAttribute('content', s.heroSub || '');

  STORE_CFG._waNumber = s.waNumber || STORE_CFG.waNumber || '';
}

/* ── PLAN GATING ── */
function applyPlanGating() {
  // Promo banner hidden by default in HTML — shown only if pro+ and enabled
  const s       = STORE_CFG.settings || {};
  const waGroup = s.waGroup;

  // WA Group CTA
  const waGroupCta = document.getElementById('waGroupCta');
  if (waGroup && waGroup.link && waGroup.visible !== false) {
    waGroupCta.style.display = '';
    if (waGroup.title) document.getElementById('waGroupTitle').textContent = waGroup.title;
    if (waGroup.sub)   document.getElementById('waGroupSub').textContent   = waGroup.sub;
    document.getElementById('waGroupCount').textContent = 'Join ' + (waGroup.count || '100+') + ' members already in the group';
  }
}

/* ── PROMO BANNER ── */
function applyPromo() {
  if (!planAtLeast('pro')) return;
  const promo = (STORE_CFG.settings || {}).promo;
  if (!promo || promo.visible === false) return;

  const set = (id, val) => { const el = document.getElementById(id); if (el && val !== undefined) el.textContent = val; };
  set('promoIcon',  promo.ic);
  set('promoLabel', promo.label);
  set('promoTitle', promo.title);
  set('promoSub',   promo.sub);
  set('promoCta',   promo.cta);

  const banner = document.getElementById('promoBanner');
  banner.classList.remove('hidden-banner');
  if (promo.filterOnClick) banner.onclick = () => setFilter(promo.filterOnClick);
}

/* ── HASH ROUTING ── */
function handleHashOnLoad() {
  const hash = window.location.hash;
  if (!hash.startsWith('#product-')) return;
  const id      = hash.replace('#product-', '');
  const filtered = getFiltered();
  const idx     = filtered.findIndex(p => String(p.id) === id);
  if (idx > -1) { currentPage = Math.floor(idx / PER_PAGE) + 1; renderProducts(); }
  setTimeout(() => openModal(id), 150);
}

function setHash(id)  { history.replaceState(null, '', '#product-' + id); }
function clearHash()  { history.replaceState(null, '', window.location.pathname + window.location.search); }

/* ── FILTER BAR ── */
function renderFilterBar() {
  document.getElementById('filterBar').innerHTML = CATEGORIES.map(c =>
    '<button class="fchip ' + (activeFilter === c.id ? 'active' : '') + '" onclick="setFilter(' + (typeof c.id === 'number' ? c.id : ("'" + c.id + "'")) + ')">' + (c.emoji || '') + ' ' + c.name + '</button>'
  ).join('');
}

function setFilter(id) {
  activeFilter = id; currentPage = 1;
  renderFilterBar(); renderProducts();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function getFiltered() {
  let list = PRODUCTS.filter(p => p.status !== 'hidden');
  if (activeFilter !== 'all') list = list.filter(p => String(p.catId) === String(activeFilter));
  const q = (document.getElementById('searchInput').value || '').trim().toLowerCase();
  if (q) list = list.filter(p => p.name.toLowerCase().includes(q));
  return list;
}

/* ── PRODUCT GRID ── */
function renderProducts() {
  const all        = getFiltered();
  const total      = all.length;
  const totalPages = Math.max(1, Math.ceil(total / PER_PAGE));
  if (currentPage > totalPages) currentPage = totalPages;

  const pageItems = all.slice((currentPage - 1) * PER_PAGE, currentPage * PER_PAGE);
  document.getElementById('prodCount').textContent = total + ' item' + (total !== 1 ? 's' : '') + ' · page ' + currentPage + ' of ' + totalPages;

  const grid = document.getElementById('prodGrid');

  if (!pageItems.length) {
    grid.innerHTML = '<div class="empty-state" style="grid-column:1/-1"><div class="empty-ic">🔍</div><div class="empty-title">Nothing found</div><div class="empty-sub">Try a different search or category</div></div>';
    document.getElementById('pagination').innerHTML = '';
    return;
  }

  grid.innerHTML = pageItems.map(p => {
    const img      = (p.images && p.images[0]) ? p.images[0] : '';
    const hasDisc  = p.originalPrice && p.originalPrice > p.price;
    const discount = hasDisc ? Math.round((1 - p.price / p.originalPrice) * 100) : 0;
    const soldOut  = p.status === 'soldout';
    const em       = p.emoji || '📦';

    let badges = '';
    if (soldOut)  badges += '<span class="prod-badge-item bdg-soldout">Sold Out</span>';
    else {
      if (hasDisc) badges += '<span class="prod-badge-item bdg-sale">-' + discount + '%</span>';
      if (p.isNew) badges += '<span class="prod-badge-item bdg-new">New</span>';
      if (p.isHot) badges += '<span class="prod-badge-item bdg-hot">🔥 Hot</span>';
    }

    return '<div class="prod-card" onclick="openModal(\'' + p.id + '\')">'
      + '<div class="prod-img-wrap">'
      + (img ? '<img src="' + img + '" alt="' + escHtml(p.name) + '" loading="lazy" onerror="this.parentNode.innerHTML=\'<div class=prod-img-placeholder>' + em + '</div>\'">'
             : '<div class="prod-img-placeholder">' + em + '</div>')
      + (p.images && p.images.length > 1 ? '<div class="prod-img-count">🖼 ' + p.images.length + '</div>' : '')
      + (badges ? '<div class="prod-badge">' + badges + '</div>' : '')
      + (soldOut ? '<div class="soldout-overlay"><div class="soldout-tag">Sold Out</div></div>' : '')
      + '</div>'
      + '<div class="prod-info">'
      + '<div class="prod-name">' + escHtml(p.name) + '</div>'
      + '<div class="prod-price-row">'
      + '<span class="prod-price' + (hasDisc ? ' has-discount' : '') + '">₦' + fmt(p.price) + '</span>'
      + (hasDisc ? '<span class="prod-old-price">₦' + fmt(p.originalPrice) + '</span>' : '')
      + (hasDisc ? '<span class="prod-discount-tag">-' + discount + '%</span>' : '')
      + '</div></div>'
      + (!soldOut ? '<button class="prod-cart-quick" onclick="quickAddCart(event,\'' + p.id + '\')" title="Add to cart">+</button>' : '')
      + '</div>';
  }).join('');

  renderPagination(totalPages);
}

function renderPagination(totalPages) {
  const pg = document.getElementById('pagination');
  if (totalPages <= 1) { pg.innerHTML = ''; return; }

  let s = Math.max(1, currentPage - 2);
  let e = Math.min(totalPages, s + 4);
  if (e - s < 4) s = Math.max(1, e - 4);

  let html = '<button class="page-btn pg-arrow' + (currentPage === 1 ? ' disabled' : '') + '" onclick="goPage(' + (currentPage - 1) + ')">&#8592;</button>';
  if (s > 1) html += '<button class="page-btn" onclick="goPage(1)">1</button>' + (s > 2 ? '<span class="page-info">…</span>' : '');
  for (let i = s; i <= e; i++) html += '<button class="page-btn' + (i === currentPage ? ' active' : '') + '" onclick="goPage(' + i + ')">' + i + '</button>';
  if (e < totalPages) html += (e < totalPages - 1 ? '<span class="page-info">…</span>' : '') + '<button class="page-btn" onclick="goPage(' + totalPages + ')">' + totalPages + '</button>';
  html += '<button class="page-btn pg-arrow' + (currentPage === totalPages ? ' disabled' : '') + '" onclick="goPage(' + (currentPage + 1) + ')">&#8594;</button>';

  pg.innerHTML = html;
}

function goPage(n) {
  currentPage = n; renderProducts();
  const sh = document.querySelector('.sec-head');
  if (sh) window.scrollTo({ top: sh.offsetTop - 70, behavior: 'smooth' });
}

/* ── MODAL ── */
function openModal(id) {
  const p = PRODUCTS.find(x => String(x.id) === String(id));
  if (!p) return;

  currentProduct = p; currentSlide = 0; modalQty = 1;
  document.getElementById('qtyVal').textContent = 1;
  setHash(id);
  track('view', p.id);

  const hasDisc  = p.originalPrice && p.originalPrice > p.price;
  const discount = hasDisc ? Math.round((1 - p.price / p.originalPrice) * 100) : 0;

  let badges = '';
  if (p.status === 'soldout') badges = '<span class="prod-badge-item bdg-soldout">Sold Out</span>';
  else {
    if (hasDisc) badges += '<span class="prod-badge-item bdg-sale">SALE −' + discount + '%</span>';
    if (p.isNew) badges += '<span class="prod-badge-item bdg-new">New Arrival</span>';
    if (p.isHot) badges += '<span class="prod-badge-item bdg-hot">🔥 Bestseller</span>';
  }
  document.getElementById('modalBadges').innerHTML  = badges;
  document.getElementById('modalName').textContent  = p.name;

  let priceHTML = '<span class="modal-price">₦' + fmt(p.price) + '</span>';
  if (hasDisc) priceHTML += '<span class="modal-old-price">₦' + fmt(p.originalPrice) + '</span><span class="modal-save">Save ₦' + fmt(p.originalPrice - p.price) + '</span>';
  document.getElementById('modalPriceRow').innerHTML = priceHTML;

  let stockHTML = '';
  if (p.status === 'soldout')              stockHTML = '<div class="stock-note"><span class="stock-dot out"></span>Out of stock — enquire for restock date</div>';
  else if (p.stock != null && p.stock <= 3) stockHTML = '<div class="stock-note"><span class="stock-dot low"></span>Only ' + p.stock + ' left in stock</div>';
  else                                      stockHTML = '<div class="stock-note"><span class="stock-dot in"></span>In stock · ready to ship</div>';
  document.getElementById('modalStockNote').innerHTML = stockHTML;

  document.getElementById('modalPromoBox').innerHTML = p.promo
    ? '<div class="modal-promo-box"><span style="font-size:16px">🎁</span><div class="modal-promo-text"><strong>Promo:</strong> ' + escHtml(p.promo) + '</div></div>'
    : '';
  document.getElementById('modalDesc').textContent = p.desc || '';

  const vfpBtn = document.getElementById('viewFullPageBtn');
  vfpBtn.style.display = 'flex';
  vfpBtn.href = 'product.html?store=' + STORE_SLUG + '&id=' + p.id;
  document.getElementById('vfpBadge').textContent = '';

  /* Plan-gated variant (kept for reference):
  if (planAtLeast('pro')) {
    vfpBtn.style.display = 'flex';
    vfpBtn.href = 'product.html?store=' + STORE_SLUG + '&id=' + p.id;
    document.getElementById('vfpBadge').textContent = STORE_CFG.plan === 'business' ? 'Business' : 'Pro';
  } else {
    vfpBtn.style.display = 'none';
  }
  */

  const cartBtn  = document.getElementById('cartActionBtn');
  const orderBtn = document.getElementById('orderActionBtn');
  if (p.status === 'soldout') { cartBtn.style.display = 'none'; orderBtn.innerHTML = '💬 Enquire on WhatsApp'; }
  else                        { cartBtn.style.display = '';     orderBtn.innerHTML = '💬 Order on WhatsApp'; }

  buildSlider(p.images || [], p.emoji || '📦');
  document.getElementById('modalOverlay').classList.add('open');
  document.body.classList.add('modal-open');
  startAutoSlide();
}

function closeModal() {
  document.getElementById('modalOverlay').classList.remove('open');
  document.body.classList.remove('modal-open');
  stopAutoSlide(); currentProduct = null; clearHash();
}

function handleOverlayClick(e) {
  if (e.target === document.getElementById('modalOverlay') || e.target === document.querySelector('.modal-backdrop')) closeModal();
}

function copyProductLink() {
  if (!currentProduct) return;
  const url = window.location.origin + window.location.pathname + '#product-' + currentProduct.id;
  navigator.clipboard.writeText(url)
    .then(() => showToast('Product link copied! 🔗', '🔗'))
    .catch(() => showToast('Link: ' + url, '🔗'));
}

function openFullPage(e) {
  e.preventDefault();
  if (!currentProduct) return;
  window.open('product.html?store=' + STORE_SLUG + '&id=' + currentProduct.id, '_blank');
}

/* ── SLIDER ── */
function buildSlider(images, emoji) {
  const imgs = images.filter(Boolean);
  if (!imgs.length) imgs.push('');

  document.getElementById('sliderTrack').innerHTML = imgs.map((img, i) =>
    '<div class="slide">' + (img
      ? '<img src="' + img + '" alt="Product image ' + (i+1) + '" onerror="this.parentNode.innerHTML=\'<div class=slide-placeholder>' + emoji + '</div>\'">'
      : '<div class="slide-placeholder">' + emoji + '</div>')
    + '</div>'
  ).join('');

  document.getElementById('sliderDots').innerHTML = imgs.length > 1
    ? imgs.map((_, i) => '<div class="sdot' + (i === 0 ? ' active' : '') + '" onclick="goSlide(' + i + ')"></div>').join('')
    : '';

  document.getElementById('thumbStrip').innerHTML = imgs.length > 1
    ? imgs.map((img, i) =>
        '<div class="thumb' + (i === 0 ? ' active' : '') + '" onclick="goSlide(' + i + ')">'
        + (img ? '<img src="' + img + '" onerror="this.style.display=\'none\'">' : '<div class="thumb-placeholder">' + emoji + '</div>')
        + '</div>'
      ).join('')
    : '';

  document.getElementById('thumbStrip').style.display = imgs.length > 1 ? 'flex' : 'none';
  document.getElementById('sliderPrev').classList.toggle('hidden', imgs.length <= 1);
  document.getElementById('sliderNext').classList.toggle('hidden', imgs.length <= 1);
  updateSlider();
}

function goSlide(i)  { currentSlide = Math.max(0, Math.min(i, (currentProduct && currentProduct.images ? currentProduct.images.length - 1 : 0))); updateSlider(); resetAutoSlide(); }
function slideBy(dir){ const n = Math.max(1, currentProduct && currentProduct.images ? currentProduct.images.length : 1); currentSlide = (currentSlide + dir + n) % n; updateSlider(); resetAutoSlide(); }

function updateSlider() {
  const track = document.getElementById('sliderTrack');
  if (track) track.style.transform = 'translateX(-' + (currentSlide * 100) + '%)';
  document.querySelectorAll('.sdot').forEach((d, i)  => d.classList.toggle('active', i === currentSlide));
  document.querySelectorAll('.thumb').forEach((t, i) => {
    t.classList.toggle('active', i === currentSlide);
    if (i === currentSlide) t.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' });
  });
}

function startAutoSlide() {
  stopAutoSlide();
  const n = currentProduct && currentProduct.images ? currentProduct.images.length : 0;
  if (n <= 1) return;
  slideTimer = setInterval(() => { currentSlide = (currentSlide + 1) % n; updateSlider(); }, 3500);
}
function stopAutoSlide()  { if (slideTimer) { clearInterval(slideTimer); slideTimer = null; } }
function resetAutoSlide() { stopAutoSlide(); startAutoSlide(); }

function changeQty(dir) {
  modalQty = Math.max(1, modalQty + dir);
  document.getElementById('qtyVal').textContent = modalQty;
}

/* ── ORDERS / CART ── */
function orderFromModal() {
  if (!currentProduct) return;
  const p = currentProduct;
  const link = window.location.origin + '/product.html?store=' + STORE_SLUG + '&id=' + p.id;
  openWA('Hello! I\'d like to order:\n\n📦 *' + p.name + '* × ' + modalQty + '\n💰 Total: ₦' + fmt(p.price * modalQty) + '\n🔗 ' + link + '\n\nPlease confirm availability and delivery. Thank you! 🙏');
  track('order_tap', p.id);
}

function addToCartFromModal() {
  if (!currentProduct || currentProduct.status === 'soldout') return;
  cart[currentProduct.id] = (cart[currentProduct.id] || 0) + modalQty;
  renderCart(); showToast('Added to cart ×' + modalQty, '🛒');

  track('cart', currentProduct.id); closeModal();
}

function quickAddCart(e, id) {
  e.stopPropagation();
  const p = PRODUCTS.find(x => String(x.id) === String(id));
  if (!p || p.status === 'soldout') return;
  cart[id] = (cart[id] || 0) + 1;
  renderCart(); showToast(p.name + ' added!', '🛒');
  track('cart', id);
}

function renderCart() {
  persistCart();
  const entries   = Object.entries(cart).filter(([, q]) => q > 0);
  const itemCount = entries.reduce((s, [, q]) => s + q, 0);
  const total     = entries.reduce((s, [id, q]) => { const p = PRODUCTS.find(x => String(x.id) === String(id)); return s + (p ? p.price * q : 0); }, 0);

  const badge = document.getElementById('cartCountBadge');
  badge.textContent = itemCount; badge.classList.toggle('show', itemCount > 0);
  document.getElementById('cartFab').classList.toggle('visible', itemCount > 0);
  document.getElementById('cartFabCount').textContent = itemCount;
  document.getElementById('cartTotalVal').textContent = '₦' + fmt(total);

  const el = document.getElementById('cartItemsList');
  if (!entries.length) { el.innerHTML = '<div class="cart-empty-msg">Your cart is empty 🛒</div>'; return; }

  el.innerHTML = entries.map(([id, qty]) => {
    const p = PRODUCTS.find(x => String(x.id) === String(id));
    if (!p) return '';
    const img = p.images && p.images[0];
    return '<div class="cart-item">'
      + '<div class="ci-img">' + (img ? '<img src="' + img + '" onerror="this.parentNode.textContent=\'' + (p.emoji || '📦') + '\'">' : (p.emoji || '📦')) + '</div>'
      + '<div class="ci-info"><div class="ci-name">' + escHtml(p.name) + '</div><div class="ci-price">₦' + fmt(p.price * qty) + ' · ₦' + fmt(p.price) + ' each</div></div>'
      + '<div class="ci-qty"><button class="ci-q-btn" onclick="updateCart(\'' + id + '\',-1)">−</button><span class="ci-q-val">' + qty + '</span><button class="ci-q-btn" onclick="updateCart(\'' + id + '\',1)">+</button></div>'
      + '<button class="ci-remove" onclick="removeFromCart(\'' + id + '\')">🗑</button>'
      + '</div>';
  }).join('');
}

function updateCart(id, dir)  { cart[id] = (cart[id] || 0) + dir; if (cart[id] <= 0) delete cart[id]; renderCart(); persistCart(); }
function removeFromCart(id)   { delete cart[id]; renderCart(); persistCart(); }
function openCartDrawer()     { document.getElementById('cartDrawer').classList.add('open'); }
function closeCartDrawer()    { document.getElementById('cartDrawer').classList.remove('open'); }

function orderCartOnWA() {
  const entries = Object.entries(cart).filter(([, q]) => q > 0);
  if (!entries.length) { showToast('Your cart is empty', '⚠️'); return; }
  let msg = 'Hello! I\'d like to order:\n\n'; let total = 0;
  entries.forEach(([id, qty]) => {
    const p = PRODUCTS.find(x => String(x.id) === String(id));
    if (p) { const link = window.location.origin + '/product.html?store=' + STORE_SLUG + '&id=' + id; msg += '📦 *' + p.name + '* × ' + qty + ' — ₦' + fmt(p.price * qty) + '\n🔗 ' + link + '\n'; total += p.price * qty; }
  });
  msg += '\n💰 *Total: ₦' + fmt(total) + '*\n\nPlease confirm delivery details. Thank you! 🙏';
  track('cart');
  openWA(msg);
}

/* ── WHATSAPP ── */
function normaliseWA(num) {
  const digits = (num || '').replace(/\D/g, '');
  if (digits.startsWith('0') && digits.length === 11) return '234' + digits.slice(1);
  return digits;
}

function openWA(msg) {
  const wa = normaliseWA(STORE_CFG._waNumber);
  if (!wa) { showToast('WhatsApp number not configured', '⚠️'); return; }
  window.open('https://wa.me/' + wa + '?text=' + encodeURIComponent(msg), '_blank', 'noopener,noreferrer');
}
function contactWA() { openWA('Hi! I found your store and I\'d like to enquire about your products. 👋'); }
function joinWAGroup() {
  const link = (STORE_CFG.settings || {}).waGroup && (STORE_CFG.settings || {}).waGroup.link;
  if (!link) { showToast('WhatsApp group link not set yet', 'ℹ️'); return; }
  window.open(link, '_blank', 'noopener,noreferrer');
}

/* ── TOAST ── */
function showToast(msg, icon) {
  icon = icon || '✅';
  const el = document.getElementById('toastEl');
  document.getElementById('toastMsg').textContent = msg;
  document.getElementById('toastIc').textContent  = icon;
  el.classList.add('show'); clearTimeout(el._t);
  el._t = setTimeout(() => el.classList.remove('show'), 2600);
}

function persistCart() {
  if (STORE_ID) localStorage.setItem('cart_' + STORE_ID, JSON.stringify(cart));
}

function loadCartFromStorage() {
  try {
    const saved = localStorage.getItem('cart_' + STORE_ID);
    if (saved) cart = JSON.parse(saved);
  } catch(e) {}
}

/* ── UTILS ── */
function fmt(n)     { return Number(n || 0).toLocaleString(); }
function escHtml(s) { return String(s || '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;'); }

async function loadAdminBanner() {
  try {
    const data = await getPublicPromoBanners();
    const banner = (data.data || []).find(b =>
      b.status === 'active' &&
      (b.target === 'all' || b.target === 'free') &&
      (b.location === 'store_page' || b.location === 'both')
    );
    if (!banner) return;
    document.getElementById('promoIcon').textContent  = banner.ic || '🔥';
    document.getElementById('promoLabel').textContent = banner.label || '';
    document.getElementById('promoTitle').textContent = banner.title || '';
    document.getElementById('promoSub').textContent   = banner.sub || '';
    document.getElementById('promoCta').textContent   = banner.cta || 'Shop now';
    document.getElementById('promoBanner').classList.remove('hidden-banner');
  } catch(e) {}
}

/* ── KEYBOARD + TOUCH ── */
document.addEventListener('keydown', e => {
  if (!currentProduct) return;
  if (e.key === 'ArrowLeft')  slideBy(-1);
  if (e.key === 'ArrowRight') slideBy(1);
  if (e.key === 'Escape')     closeModal();
});

let touchStart = 0;
const sliderWrap = document.getElementById('sliderWrap');
sliderWrap.addEventListener('touchstart', e => { touchStart = e.touches[0].clientX; }, { passive: true });
sliderWrap.addEventListener('touchend',   e => { const d = touchStart - e.changedTouches[0].clientX; if (Math.abs(d) > 40) slideBy(d > 0 ? 1 : -1); }, { passive: true });

document.getElementById('searchInput').addEventListener('input', () => { currentPage = 1; renderProducts(); });

/* The markup keeps its inline handlers, so the functions they call must be
   global. Rendered HTML (filter chips, product cards, pagination, cart rows,
   slider dots/thumbs) also uses inline onclick handlers. */
Object.assign(window, {
  // Handlers in the static markup
  openCartDrawer, closeCartDrawer, contactWA, joinWAGroup, handleOverlayClick,
  copyProductLink, closeModal, slideBy, changeQty, openFullPage,
  addToCartFromModal, orderFromModal, orderCartOnWA,
  // Handlers referenced from rendered HTML
  setFilter, openModal, quickAddCart, goPage, updateCart, removeFromCart, goSlide,
});

init();
