// js/controllers/admin-controller.js
// Platform admin console: login screen, overview/revenue dashboards, users,
// verification, stores, plans, subscriptions, coupons, promo banners,
// announcements, support, analytics, settings and audit logs. Every network
// call lives in ../services/admin-service.js.
import {
  adminAuth, adminDashboard, adminUsers, adminStores, adminPlans,
  adminSubscriptions, adminCoupons, adminPromo, adminAnnouncements,
  adminTickets, adminVerifications, adminAnalytics, adminSettings,
  adminLogs, setErrorHandler,
} from '../services/admin-service.js';

/* Failed API calls resolve to null and are reported here: a 401 sends the
   operator back to the login screen, anything else becomes a toast. */
setErrorHandler(err => {
  if (err.status === 401) { showLoginPage(); return; }
  toast(err.message || 'Server error', '❌');
});

/* ════ CONSTANTS ════ */
const PLAN_PRICES  = { free: 0, pro: 5000, business: 12000 };
const PLAN_COLORS  = { free: 'var(--t2)', pro: 'var(--g)', business: 'var(--yellow)' };
const PLAN_BADGE   = { free: 'bm', pro: 'bg', business: 'by' };
const ROLE_BADGE   = { seller: 'bm', moderator: 'bb', editor: 'bp', admin: 'bg', super_admin: 'br' };
const STATUS_BADGE = { active: 'bg', suspended: 'by', banned: 'br' };

/* ════ STATE ════ */
let userPg = 1, storePg = 1, verifPg = 1, ticketPg = 1, subPg = 1, logPg = 1, couponPg = 1;
let verifFilter = 'pending', ticketFilter = 'open', subFilter = 'all', couponFilter = 'all';
let editingUserId = null, editingStoreId = null, planChangeUid = null, suspendingUid = null;
let activeTicketId = null, reviewingVerifId = null, editingCouponId = null;

/* ════ HELPERS ════ */
function fmtNum(n) {
  if (n >= 1e6) return (n / 1e6).toFixed(1).replace(/\.0$/, '') + 'm';
  if (n >= 1e3) return Math.round(n / 1e3) + 'k';
  return (n || 0).toLocaleString();
}
function initials(name) {
  return (name || '?').split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase();
}
function badge(cls, txt) { return `<span class="badge ${cls}">${txt}</span>`; }
function fmtDate(d) {
  if (!d) return '—';
  return new Date(d).toLocaleDateString('en-NG', { day: 'numeric', month: 'short', year: 'numeric' });
}
function fmtDateTime(d) {
  if (!d) return '—';
  return new Date(d).toLocaleString('en-NG', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

/* ════ SIDEBAR BADGE UPDATER ════ */
async function updateSideBadges() {
  const data = await adminDashboard.summary();
  if (!data?.success) return;
  const s = data.summary;
  document.getElementById('mrrBadge').textContent     = '₦' + fmtNum(s.mrr || 0);
  document.getElementById('userBadge').textContent    = s.totalUsers || 0;
  document.getElementById('verifBadge').textContent   = s.pendingVerifications || 0;
  document.getElementById('ticketBadge').textContent  = s.openTickets || 0;
  document.getElementById('liveStoresSB').textContent = s.liveStores || 0;
}

/* ════ NAV ════ */
function toggleSB() {
  const sb = document.getElementById('SB'), bd = document.getElementById('SBBd'), hb = document.getElementById('HB');
  const o = sb.classList.toggle('open');
  bd.classList.toggle('show', o);
  hb.classList.toggle('open', o);
}
function closeSB() {
  document.getElementById('SB').classList.remove('open');
  document.getElementById('SBBd').classList.remove('show');
  document.getElementById('HB').classList.remove('open');
}

function showPage(id, el) {
  document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
  const pg = document.getElementById('page-' + id);
  if (pg) pg.classList.add('active');
  document.querySelectorAll('.sb-item').forEach(n => n.classList.remove('active'));
  document.querySelectorAll(`[data-p="${id}"]`).forEach(n => n.classList.add('active'));
  closeSB();
  const renders = {
    overview: renderOverview, revenue: renderRevenue, users: renderUsersPage,
    verification: renderVerification, stores: renderStoresPage, plans: renderPlansEditor,
    subscriptions: renderSubscriptions, coupons: renderCoupons, promo: renderPromoPage,
    announcements: renderAnnouncements, support: renderSupport, analytics: renderAnalytics,
    settings: renderSettings, logs: renderLogs
  };
  if (renders[id]) renders[id]();
}

function doGlobalSearch() {
  const q = document.getElementById('globalSearch').value.toLowerCase();
  if (q.length > 1) {
    document.getElementById('userSearchBox').value = q;
    userPg = 1;
    showPage('users');
  }
}

/* ════ PAGINATION HELPER ════ */
function buildPagination(containerId, currentPage, totalItems, perPage, onPageChange) {
  const totalPages = Math.ceil(totalItems / perPage);
  if (totalPages <= 1) { document.getElementById(containerId).innerHTML = ''; return; }
  const start = (currentPage - 1) * perPage + 1;
  const end = Math.min(currentPage * perPage, totalItems);
  let pages = [];
  if (totalPages <= 7) {
    for (let i = 1; i <= totalPages; i++) pages.push(i);
  } else {
    pages.push(1);
    if (currentPage > 3) pages.push('…');
    for (let i = Math.max(2, currentPage - 1); i <= Math.min(totalPages - 1, currentPage + 1); i++) pages.push(i);
    if (currentPage < totalPages - 2) pages.push('…');
    pages.push(totalPages);
  }
  const btns = pages.map(p => p === '…'
    ? `<span style="padding:0 4px;color:var(--t3);line-height:30px">…</span>`
    : `<button class="pgn-btn ${p === currentPage ? 'active' : ''}" onclick="(${onPageChange})(${p})">${p}</button>`
  ).join('');
  document.getElementById(containerId).innerHTML = `
    <span class="pgn-info">Showing ${start}–${end} of ${totalItems}</span>
    <div class="pgn-btns">
      <button class="pgn-btn" onclick="(${onPageChange})(${currentPage - 1})" ${currentPage === 1 ? 'disabled' : ''}>‹</button>
      ${btns}
      <button class="pgn-btn" onclick="(${onPageChange})(${currentPage + 1})" ${currentPage === totalPages ? 'disabled' : ''}>›</button>
    </div>`;
}

/* ════ BAR CHART ════ */
function buildBarChart(data, color, labels) {
  if (!data || !data.length) return '<div style="color:var(--t3);font-size:11px">No data</div>';
  const mx = Math.max(...data) || 1;
  return data.map((v, i) => `
    <div class="bc-col">
      <div class="bc-bar" style="height:${Math.round(v / mx * 100)}%;background:${color};opacity:${i === data.length - 1 ? 1 : .4}" title="${v}"></div>
      ${labels ? `<div class="bc-lbl">${labels[i] || ''}</div>` : ''}
    </div>`).join('');
}

/* ════ OVERVIEW ════ */
async function renderOverview() {
  const container = document.getElementById('page-overview');
  container.innerHTML = `<div style="padding:40px;text-align:center;color:var(--t2)">Loading…</div>`;
  const data = await adminDashboard.summary();
  if (!data?.success) { container.innerHTML = `<div style="padding:40px;text-align:center;color:var(--red)">Failed to load dashboard</div>`; return; }
  const s = data.summary;
  const mrr = s.mrr || 0;

  container.innerHTML = `
    <div class="ph">
      <div><div class="ph-title">Platform Overview</div><div class="ph-sub">${new Date().toLocaleDateString('en-NG', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</div></div>
      <div class="ph-acts">
        <button class="btn btn-ghost btn-sm" onclick="showPage('announcements')">📣 Announce</button>
        <button class="btn btn-g btn-sm" onclick="openAddUserModal()">+ Add User</button>
      </div>
    </div>
    <div class="sg">
      <div class="sc" style="--c:var(--g)"><div class="sib" style="background:var(--gdim)">💰</div><div class="sv">₦${fmtNum(mrr)}</div><div class="sl">Current MRR</div></div>
      <div class="sc" style="--c:var(--blue)"><div class="sib" style="background:var(--bdim)">👥</div><div class="sv">${s.totalUsers || 0}</div><div class="sl">Total Users</div></div>
      <div class="sc" style="--c:var(--purple)"><div class="sib" style="background:var(--pdim)">🏪</div><div class="sv">${s.liveStores || 0}</div><div class="sl">Live Stores</div></div>
      <div class="sc" style="--c:var(--yellow)"><div class="sib" style="background:var(--ydim)">✅</div><div class="sv">${s.pendingVerifications || 0}</div><div class="sl">Pending Verif</div></div>
    </div>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:14px">
      <div class="card">
        <div class="ch"><div class="ct">Latest Signups</div></div>
        <div class="cb" id="latestSignupsCard">
          ${(data.users || []).map(u => `
            <div style="display:flex;align-items:center;gap:9px;padding:7px 0;border-bottom:1px solid var(--bd)">
              <div style="width:28px;height:28px;border-radius:50%;background:${PLAN_COLORS[u.plan] || 'var(--t2)'}22;color:${PLAN_COLORS[u.plan] || 'var(--t2)'};font-size:10px;font-weight:700;display:flex;align-items:center;justify-content:center;flex-shrink:0">${initials(u.name)}</div>
              <div style="flex:1"><div style="font-size:12px;font-weight:700">${u.name}</div><div style="font-size:10px;color:var(--t2)">${u.city || ''}</div></div>
              ${badge(PLAN_BADGE[u.plan] || 'bm', u.plan)}
            </div>`).join('') || '<div style="color:var(--t3);font-size:12px">No users yet</div>'}
        </div>
      </div>
      <div class="card">
        <div class="ch"><div class="ct">Open Tickets</div><div class="cs">Needs attention</div></div>
        <div class="cb">
          ${(data.tickets || []).filter(t => t.status !== 'resolved').slice(0, 5).map(t => `
            <div style="padding:7px 0;border-bottom:1px solid var(--bd)">
              <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:2px">
                <div style="font-size:12px;font-weight:700">${t.subject || 'No subject'}</div>
                ${badge(t.status === 'escalated' ? 'br' : 'by', t.status)}
              </div>
              <div style="font-size:10px;color:var(--t2)">${t.userName || ''} · ${t.category || ''}</div>
            </div>`).join('') || '<div style="color:var(--t3);font-size:12px">No open tickets</div>'}
        </div>
      </div>
    </div>
    ${s.pendingVerifications > 0 ? `
      <div class="info y"><span>⚠️</span><div class="info-txt">
        <strong>${s.pendingVerifications} verification request${s.pendingVerifications !== 1 ? 's' : ''}</strong> waiting for review.
        <button class="btn btn-yellow btn-sm" style="margin-left:8px" onclick="showPage('verification')">Review Now →</button>
      </div></div>` : ''}`;
}

/* ════ REVENUE ════ */
async function renderRevenue() {
  document.getElementById('page-revenue').innerHTML = `<div style="padding:40px;text-align:center;color:var(--t2)">Loading…</div>`;
  const [dashboard, analytics] = await Promise.all([
    adminDashboard.summary(),
    adminAnalytics.overview()
  ]);
  const s = dashboard?.summary || {};
  const mrr = s.mrr || 0;
  const arr = mrr * 12;
const paidCount = (analytics?.summary?.activePro || 0) + (analytics?.summary?.activeBusiness || 0);
  const arpu = paidCount > 0 ? Math.round(mrr / paidCount) : 0;
  const monthlyData = (analytics?.monthlySignups || []).map(m => (m.activePro || 0) * 5000 + (m.activeBusiness || 0) * 12000);
  const monthLabels = (analytics?.monthlySignups || []).map(m => m._id?.slice(5) || '');
  const couponsData = await adminCoupons.list({ limit: 100 });
  const coupons = couponsData?.data || [];
  const totalDiscount = coupons.reduce((s, c) => s + (c.used || 0) * (c.type === 'fixed' ? c.value : c.type === 'percent' ? Math.round(5000 * c.value / 100) : 0), 0);

  document.getElementById('page-revenue').innerHTML = `
    <div class="ph">
      <div><div class="ph-title">Revenue</div><div class="ph-sub">Subscription income, MRR, churn</div></div>
      <button class="btn btn-ghost btn-sm" onclick="exportRevenue()">⬇ Export</button>
    </div>
    <div class="sg">
      <div class="sc" style="--c:var(--g)"><div class="sib" style="background:var(--gdim)">💰</div><div class="sv">₦${fmtNum(mrr)}</div><div class="sl">MRR</div></div>
      <div class="sc" style="--c:var(--blue)"><div class="sib" style="background:var(--bdim)">📅</div><div class="sv">₦${fmtNum(arr)}</div><div class="sl">ARR (projected)</div></div>
      <div class="sc" style="--c:var(--red)"><div class="sib" style="background:var(--rdim)">📉</div><div class="sv">${analytics?.summary?.growthRate || 0}%</div><div class="sl">MRR Growth</div></div>
      <div class="sc" style="--c:var(--purple)"><div class="sib" style="background:var(--pdim)">👤</div><div class="sv">₦${fmtNum(arpu)}</div><div class="sl">ARPU</div></div>
    </div>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:14px;margin-bottom:14px">
      <div class="card">
        <div class="ch"><div class="ct">MRR Trend</div><div class="cs">Monthly</div></div>
        <div class="cb"><div class="bar-chart">${buildBarChart(monthlyData, 'var(--g)', monthLabels)}</div></div>
      </div>
      <div class="card">
        <div class="ch"><div class="ct">Coupon Impact</div></div>
        <div class="cb">
          <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:12px">
            <div class="coupon-stat"><div class="coupon-stat-val" style="color:var(--g)">${coupons.filter(c => c.computedStatus === 'active').length}</div><div class="coupon-stat-lbl">Active Coupons</div></div>
            <div class="coupon-stat"><div class="coupon-stat-val" style="color:var(--blue)">${coupons.reduce((s, c) => s + (c.used || 0), 0)}</div><div class="coupon-stat-lbl">Total Redemptions</div></div>
            <div class="coupon-stat"><div class="coupon-stat-val" style="color:var(--yellow)">₦${fmtNum(totalDiscount)}</div><div class="coupon-stat-lbl">Discount Given</div></div>
          </div>
        </div>
      </div>
    </div>`;
}

/* ════ USERS PAGE ════ */
async function renderUsersPage() {
  document.getElementById('usersThead').innerHTML = `<tr><th>User</th><th>Email</th><th>Plan</th><th>Role</th><th>Status</th><th>Joined</th><th>Actions</th></tr>`;
  await renderUsersTable();
}

async function renderUsersTable() {
  document.getElementById('usersBody').innerHTML = `<tr><td colspan="7" style="text-align:center;padding:24px;color:var(--t2)">Loading…</td></tr>`;
  const q    = (document.getElementById('userSearchBox')?.value || '').toLowerCase();
  const plan = document.getElementById('userPlanFilter')?.value || 'all';
  const limit = parseInt(document.getElementById('userLimitSel')?.value || 20);

  const data = await adminUsers.list({ page: userPg, limit, search: q, plan: plan === 'all' ? '' : plan });
  if (!data?.success) { document.getElementById('usersBody').innerHTML = `<tr><td colspan="7" style="text-align:center;padding:24px;color:var(--red)">Failed to load users</td></tr>`; return; }

  document.getElementById('userPageSub').textContent = `${data.total} users`;
  document.getElementById('usersBody').innerHTML = (data.users || []).map(u => `
    <tr>
      <td><div class="td-main">${u.name}</div><div class="td-sub">${u.waNumber || u.wa || ''} · ${u.city || ''}</div></td>
      <td class="mono">${u.email || '—'}</td>
      <td>${badge(PLAN_BADGE[u.plan] || 'bm', u.plan)}</td>
      <td>${badge(ROLE_BADGE[u.role] || 'bm', u.role || 'seller')}</td>
      <td>${badge(STATUS_BADGE[u.status] || 'bm', u.status)}</td>
      <td style="font-size:11px;color:var(--t2);white-space:nowrap">${fmtDate(u.createdAt)}</td>
      <td><div class="tbl-acts">
        <button class="ia" onclick="openEditUser('${u.id}')" title="Edit">✏️</button>
        <button class="ia" onclick="openChangePlan('${u.id}')" title="Change plan">💎</button>
        <button class="ia warn" onclick="openSuspend('${u.id}')" title="${u.status === 'active' ? 'Suspend' : 'Unsuspend'}">⛔</button>
        <button class="ia" onclick="msgUser('${u.id}','${(u.waNumber || u.wa || '').replace(/\D/g, '')}','${u.name.replace(/'/g, '\\\'')}')" title="WhatsApp">💬</button>
      </div></td>
    </tr>`).join('') || `<tr><td colspan="7" style="text-align:center;padding:24px;color:var(--t3)">No users found</td></tr>`;

  buildPagination('userPgn', userPg, data.total, limit, `function(p){userPg=p;renderUsersTable();}`);
}

/* ════ USER MODALS ════ */
function openAddUserModal() {
  editingUserId = null;
  document.getElementById('modalUserTitle').textContent = 'Add User';
  document.getElementById('uPasswordGroup').style.display = '';
  ['uName', 'uEmail', 'uWA', 'uCity', 'uNotes', 'uPassword'].forEach(id => {
    const el = document.getElementById(id); if (el) el.value = '';
  });
  document.getElementById('uPlan').value   = 'free';
  document.getElementById('uRole').value   = 'seller';
  document.getElementById('uStatus').value = 'active';
  document.getElementById('uPlanExpiry').value = '';
  openModal('modalUser');
}

async function openEditUser(id) {
  editingUserId = id;
  document.getElementById('modalUserTitle').textContent = 'Edit User';
  document.getElementById('uPasswordGroup').style.display = 'none';
  document.getElementById('uName').value  = '';
  document.getElementById('uEmail').value = '';
  openModal('modalUser');

  const data = await adminUsers.get(id);
  if (!data?.success) { toast('Failed to load user', '❌'); closeModal('modalUser'); return; }
  const u = data.data;
  document.getElementById('uName').value        = u.name || '';
  document.getElementById('uEmail').value       = u.email || '';
  document.getElementById('uWA').value          = u.waNumber || u.wa || '';
  document.getElementById('uCity').value        = u.city || '';
  document.getElementById('uPlan').value        = u.plan || 'free';
  document.getElementById('uRole').value        = u.role || 'seller';
  document.getElementById('uStatus').value      = u.status || 'active';
  document.getElementById('uPlanExpiry').value  = u.planExpiresAt ? new Date(u.planExpiresAt).toISOString().split('T')[0] : '';
  document.getElementById('uNotes').value       = u.notes || '';
}

async function saveUser() {
  const name     = document.getElementById('uName').value.trim();
  const email    = document.getElementById('uEmail').value.trim();
  const password = document.getElementById('uPassword')?.value?.trim();
  if (!name) { toast('Name required', '⚠️'); return; }
  if (!editingUserId && !password) { toast('Password required', '⚠️'); return; }
  if (!editingUserId && password.length < 8) { toast('Password must be 8+ characters', '⚠️'); return; }

  const obj = {
    name, email,
    wa:          document.getElementById('uWA').value.trim(),
    plan:        document.getElementById('uPlan').value,
    role:        document.getElementById('uRole').value,
    status:      document.getElementById('uStatus').value,
    city:        document.getElementById('uCity').value.trim(),
    planExpiry:  document.getElementById('uPlanExpiry').value || null,
    notes:       document.getElementById('uNotes').value.trim(),
  };

  let res;
  if (!editingUserId) {
    res = await adminUsers.create({ ...obj, password });
    if (res?.success) { toast('User added', '✅'); }
  } else {
    res = await adminUsers.update(editingUserId, obj);
    if (res?.success) { toast('User updated', '✅'); }
  }
  if (!res?.success) return;
  closeModal('modalUser');
  renderUsersTable();
  updateSideBadges();
}

function togglePwEye(inputId, btn) {
  const el = document.getElementById(inputId);
  el.type = el.type === 'password' ? 'text' : 'password';
  btn.textContent = el.type === 'password' ? '👁' : '🙈';
}

async function openChangePlan(id) {
  planChangeUid = id;
  const data = await adminUsers.get(id);
  if (!data?.success) { toast('Failed to load user', '❌'); return; }
  const u = data.data;
  document.getElementById('planChangeUserName').textContent = `${u.name} (current: ${u.plan})`;
  document.getElementById('newPlanSel').value   = u.plan;
  document.getElementById('planChangeReason').value = '';
  document.getElementById('newPlanExpiry').value    = '';
  openModal('modalPlan');
}

async function confirmPlanChange() {
  const newPlan = document.getElementById('newPlanSel').value;
  const reason  = document.getElementById('planChangeReason').value.trim();
  const expiry  = document.getElementById('newPlanExpiry').value;

  const res = await adminUsers.changePlan(planChangeUid, { plan: newPlan, planExpiry: expiry || null });
  if (!res?.success) return;

  closeModal('modalPlan');
  renderUsersTable();
  updateSideBadges();
  toast(`Plan changed to ${newPlan}`, '💎');

  if (document.getElementById('planChangeNotify').checked) {
    const userRes = await adminUsers.get(planChangeUid);
    const wa = (userRes?.data?.waNumber || userRes?.data?.wa || '').replace(/\D/g, '');
    if (wa) {
      const msg = `Hi ${userRes.data.name}! Your StoreLink plan has been updated to ${newPlan}. — StoreLink Team`;
      window.open('https://wa.me/' + wa + '?text=' + encodeURIComponent(msg), '_blank');
    }
  }
}

async function openSuspend(id) {
  suspendingUid = id;
  const data = await adminUsers.get(id);
  if (!data?.success) { toast('Failed to load user', '❌'); return; }
  const u = data.data;
  document.getElementById('suspendTitle').textContent = u.status === 'active' ? 'Suspend User' : 'Reactivate User';
  document.getElementById('suspendNote').value = '';
  openModal('modalSuspend');
}

async function confirmSuspend() {
  const res = await adminUsers.suspend(suspendingUid, { reason: document.getElementById('suspendNote').value || '' });
  if (!res?.success) return;
  closeModal('modalSuspend');
  renderUsersTable();
  updateSideBadges();
  toast('User status updated', '✅');
}

function msgUser(id, wa, name) {
  if (wa) window.open(`https://wa.me/${wa}?text=${encodeURIComponent('Hi ' + name + '! This is StoreLink Support 👋')}`, '_blank');
  else toast('No WhatsApp number on record', '⚠️');
}

/* ════ VERIFICATION ════ */
function setVerifFilter(f, btn) {
  verifFilter = f; verifPg = 1;
  document.querySelectorAll('#page-verification .seg-btn').forEach(b => b.classList.remove('active'));
  btn.classList.add('active');
  renderVerification();
}

async function renderVerification() {
  const limit = parseInt(document.getElementById('verifLimitSel')?.value || 10);
  const el = document.getElementById('verifList');
  el.innerHTML = '<div style="padding:24px;text-align:center;color:var(--t2)">Loading…</div>';

  const data = await adminVerifications.list({ status: verifFilter, page: verifPg, limit });
  if (!data?.success) { el.innerHTML = `<div class="empty"><div class="empty-ic">❌</div><div class="empty-tt">Failed to load</div></div>`; return; }

  const list = data.data || [];
  if (!list.length) {
    el.innerHTML = `<div class="empty"><div class="empty-ic">📬</div><div class="empty-tt">No ${verifFilter} requests</div></div>`;
    document.getElementById('verifPgn').innerHTML = '';
    return;
  }

  el.innerHTML = list.map(v => {
    const checks = [
      { label: 'WhatsApp provided',       ok: !!v.wa },
      { label: '3+ active products',      ok: (v.products || 0) >= 3 },
      { label: 'Store description filled', ok: !!v.desc && v.desc.length > 10 },
      { label: '30+ store visits',        ok: (v.visits || 0) >= 30 },
    ];
    const passed = checks.filter(c => c.ok).length;
    return `
      <div class="verif-item v-${v.status}">
        <div style="display:flex;align-items:flex-start;gap:10px;margin-bottom:10px">
          <div style="font-size:28px;flex-shrink:0">${v.storeEmoji || '🏪'}</div>
          <div style="flex:1">
            <div style="font-size:14px;font-weight:700">${v.storeName}</div>
            <div style="font-size:11px;color:var(--t2)">${v.ownerName} · ${v.ownerEmail || ''}</div>
            <div style="font-size:10px;color:var(--t3);margin-top:2px">Submitted: ${fmtDate(v.createdAt)}</div>
          </div>
          ${badge(v.status === 'pending' ? 'by' : v.status === 'approved' ? 'bg' : 'br', v.status === 'approved' ? '✓ Verified' : v.status === 'rejected' ? '✕ Rejected' : '⏳ Pending')}
        </div>
        ${v.desc ? `<div style="font-size:11px;color:var(--t2);font-style:italic;margin-bottom:8px">"${v.desc}"</div>` : ''}
        <div style="margin-bottom:8px">${checks.map(c => `<div class="ck-row"><div class="ck-ic" style="background:${c.ok ? 'var(--gdim)' : 'var(--rdim)'};color:${c.ok ? 'var(--g)' : 'var(--red)'}">${c.ok ? '✓' : '✕'}</div>${c.label}</div>`).join('')}</div>
        <div style="font-size:11px;color:var(--t2)">✅ ${passed}/4 met · Products: ${v.products || 0} · Visits: ${v.visits || 0}</div>
        ${v.status === 'rejected' && v.reason ? `<div style="font-size:11px;color:var(--red);background:var(--rdim);border-radius:6px;padding:6px 9px;margin-top:8px">Rejected: ${v.reason}</div>` : ''}
        ${v.status === 'pending' ? `
          <div style="display:flex;gap:6px;margin-top:10px;flex-wrap:wrap">
            <button class="btn btn-red btn-sm" onclick="openVerifDetail('${v.id}')">✕ Reject</button>
            <button class="btn btn-ghost btn-sm" onclick="openVerifDetail('${v.id}')">👁 Review</button>
            <button class="btn btn-g btn-sm" onclick="quickApproveVerif('${v.id}')" ${passed < 3 ? 'disabled style="opacity:.5" title="Requirements not met"' : ''}>✓ Approve</button>
          </div>` :
          v.status === 'approved' ?
          `<div style="margin-top:10px"><button class="btn btn-red btn-sm" onclick="revokeVerif('${v.id}')">Revoke Badge</button></div>` :
          `<div style="margin-top:10px"><button class="btn btn-ghost btn-sm" onclick="openVerifDetail('${v.id}')">View Details</button></div>`}
      </div>`;
  }).join('');

  buildPagination('verifPgn', verifPg, data.total, limit, `function(p){verifPg=p;renderVerification();}`);
}

function openVerifDetail(id) {
  reviewingVerifId = id;
  // Find in already-rendered data; if not available, fetch
  document.getElementById('verifModalBody').innerHTML = `
    <div style="padding:20px;text-align:center;color:var(--t2)">Loading…</div>`;
  openModal('modalVerif');
  // Fetch fresh detail
 adminVerifications.get(id).then(data => {
    const v = data?.data;
    if (!v) { document.getElementById('verifModalBody').innerHTML = '<div style="color:var(--red)">Not found</div>'; return; }
    document.getElementById('verifModalBody').innerHTML = `
      <div style="font-size:14px;font-weight:700;margin-bottom:6px">${v.storeEmoji || '🏪'} ${v.storeName}</div>
      <div style="font-size:11px;color:var(--t2);margin-bottom:12px">${v.ownerName} · ${v.ownerEmail || ''} · WA: ${v.wa || '—'}</div>
      <div style="font-size:12px;margin-bottom:10px">Products: <strong>${v.products || 0}</strong> · Visits: <strong>${v.visits || 0}</strong></div>
      ${v.desc ? `<div class="fg"><label class="fl">Store Description</label><div style="background:var(--s2);border-radius:8px;padding:10px;font-size:12px;color:var(--t2)">${v.desc}</div></div>` : ''}
      <div class="fg"><label class="fl">Rejection Reason (if rejecting)</label><textarea class="ft" id="verifReason" rows="2" placeholder="Explain why this store doesn't qualify…"></textarea></div>`;
  });
}

async function approveVerif() {
  const res = await adminVerifications.review(reviewingVerifId, { status: 'approved' });
  if (!res?.success) return;
  closeModal('modalVerif');
  renderVerification();
  updateSideBadges();
  toast('Store verified ✓', '✅');
}

async function rejectVerif() {
  const reason = (document.getElementById('verifReason')?.value || '').trim() || 'Did not meet requirements';
  const res = await adminVerifications.review(reviewingVerifId, { status: 'rejected', reason });
  if (!res?.success) return;
  closeModal('modalVerif');
  renderVerification();
  updateSideBadges();
  toast('Verification rejected', '⛔');
}

async function quickApproveVerif(id) {
  reviewingVerifId = id;
  const res = await adminVerifications.review(id, { status: 'approved' });
  if (!res?.success) return;
  renderVerification();
  updateSideBadges();
  toast('Store verified ✓', '✅');
}

async function revokeVerif(id) {
  if (!confirm('Revoke verified badge?')) return;
  const res = await adminVerifications.revoke(id);
  if (!res?.success) return;
  renderVerification();
  updateSideBadges();
  toast('Badge revoked', '⛔');
}

/* ════ STORES ════ */
async function renderStoresPage() {
  document.getElementById('storesThead').innerHTML = `<tr><th>Store</th><th>Owner</th><th>Plan</th><th>Products</th><th>Visits</th><th>Status</th><th>Actions</th></tr>`;
  await renderStoresTable();
}

async function renderStoresTable() {
  document.getElementById('storesBody').innerHTML = `<tr><td colspan="7" style="text-align:center;padding:24px;color:var(--t2)">Loading…</td></tr>`;
  const q     = (document.getElementById('storeSearchBox')?.value || '').toLowerCase();
  const st    = document.getElementById('storeStatusFilter')?.value || 'all';
  const limit = parseInt(document.getElementById('storeLimitSel')?.value || 20);

  const data = await adminStores.list({ page: storePg, limit, search: q, status: st === 'all' ? '' : st });
  if (!data?.success) { document.getElementById('storesBody').innerHTML = `<tr><td colspan="7" style="text-align:center;color:var(--red)">Failed to load</td></tr>`; return; }

  document.getElementById('storePageSub').textContent = `${data.total} stores`;
  document.getElementById('storesBody').innerHTML = (data.stores || []).map(s => `
    <tr>
      <td><div style="display:flex;align-items:center;gap:8px">
        <div style="font-size:22px">${s.emoji || '🏪'}</div>
        <div><div class="td-main">${s.name} ${s.verified ? badge('bt', '✓') : ''}</div><div class="td-sub">${s.city || ''} · ${s.type || ''}</div></div>
      </div></td>
      <td style="font-size:12px">${s.ownerName || '—'}</td>
      <td>${badge(PLAN_BADGE[s.plan] || 'bm', s.plan || 'free')}</td>
      <td style="font-weight:700">${s.products || 0}</td>
      <td style="font-weight:700;color:var(--g)">${fmtNum(s.visits || 0)}</td>
      <td>${badge(s.status === 'live' ? 'bg' : 'by', s.status || 'live')}</td>
      <td><div class="tbl-acts">
        <button class="ia" onclick="openStoreEdit('${s.id}')" title="Edit">✏️</button>
        <button class="ia" onclick="toggleStoreStatus('${s.id}')" title="${s.status === 'live' ? 'Suspend' : 'Activate'}">${s.status === 'live' ? '⛔' : '✅'}</button>
      </div></td>
    </tr>`).join('') || `<tr><td colspan="7" style="text-align:center;padding:24px;color:var(--t3)">No stores found</td></tr>`;

  buildPagination('storePgn', storePg, data.total, limit, `function(p){storePg=p;renderStoresTable();}`);
}

async function openStoreEdit(id) {
  editingStoreId = id;
  openModal('modalStore');
  document.getElementById('modalStoreTitle').textContent = 'Loading…';

  const data = await adminStores.get(id);
  const s = data?.data;
  if (!s) { toast('Store not found', '❌'); closeModal('modalStore'); return; }

  document.getElementById('modalStoreTitle').textContent = 'Edit Store — ' + s.name;
  document.getElementById('stName').value        = s.name || '';
  document.getElementById('stEmoji').value       = s.emoji || '🏪';
  document.getElementById('stType').value        = s.type || 'ecommerce';
  document.getElementById('stCity').value        = s.city || '';
  document.getElementById('stWA').value          = s.waNumber || '';
  document.getElementById('stHeroTitle').value   = s.heroTitle || '';
  document.getElementById('stHeroSub').value     = s.heroSub || '';
  document.getElementById('stLive').checked      = s.isLive !== false;
  document.getElementById('stPrices').checked    = s.prefPrices !== false;
  document.getElementById('stCart').checked      = s.prefCart !== false;
  document.getElementById('stPlanOverride').value = s.planOverride || '';
  document.getElementById('stVerified').value    = s.verified ? 'true' : 'false';
}

async function saveStoreEdit() {
  const obj = {
    name:         document.getElementById('stName').value.trim(),
    emoji:        document.getElementById('stEmoji').value.trim() || '🏪',
    type:         document.getElementById('stType').value,
    city:         document.getElementById('stCity').value.trim(),
    waNumber:     document.getElementById('stWA').value.trim(),
    heroTitle:    document.getElementById('stHeroTitle').value.trim(),
    heroSub:      document.getElementById('stHeroSub').value.trim(),
    isLive:       document.getElementById('stLive').checked,
    prefPrices:   document.getElementById('stPrices').checked,
    prefCart:     document.getElementById('stCart').checked,
    planOverride: document.getElementById('stPlanOverride').value,
    verified:     document.getElementById('stVerified').value === 'true',
    status:       document.getElementById('stLive').checked ? 'live' : 'suspended',
  };
  const res = await adminStores.update(editingStoreId, obj);
  if (!res?.success) return;
  closeModal('modalStore');
  renderStoresTable();
  toast('Store updated', '💾');
}

async function toggleStoreStatus(id) {
  const res = await adminStores.toggleStatus(id);
  if (!res?.success) return;
  renderStoresTable();
  toast('Store status updated', '✅');
}

/* ════ PLANS ════ */
async function renderPlansEditor() {
  document.getElementById('plansEditor').innerHTML = '<div style="padding:24px;text-align:center;color:var(--t2)">Loading…</div>';
  const data = await adminPlans.list();
  if (!data?.success || !data.data?.length) {
    document.getElementById('plansEditor').innerHTML = '<div style="color:var(--red)">Failed to load plans</div>';
    return;
  }
  const plans = data.data;
  document.getElementById('plansEditor').innerHTML = plans.map(p => `
    <div class="plan-editor-card" style="border-left:3px solid ${p.color || '#555'}">
      <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:14px">
        <div style="font-family:var(--fh);font-size:16px;font-weight:800;color:${p.color || '#555'}">${p.name} Plan</div>
        ${badge(PLAN_BADGE[p.id] || 'bm', '₦' + fmtNum(p.price || 0) + '/mo')}
      </div>
      <div class="fr">
        <div class="fg"><label class="fl">Monthly Price (₦)</label><input class="fi" id="pp_${p.id}" value="${p.price || 0}" type="number" min="0"/></div>
        <div class="fg"><label class="fl">Description</label><input class="fi" id="pd_${p.id}" value="${p.desc || ''}"/></div>
      </div>
      <div class="fr3">
        <div class="fg"><label class="fl">Max Stores</label><input class="fi" id="pls_${p.id}" value="${p.limits?.stores || 1}" type="number"/></div>
        <div class="fg"><label class="fl">Max Products</label><input class="fi" id="plp_${p.id}" value="${p.limits?.products || 10}" type="number"/></div>
        <div class="fg"><label class="fl">Max Categories</label><input class="fi" id="plc_${p.id}" value="${p.limits?.categories || 1}" type="number"/></div>
      </div>
      <div class="fg"><label class="fl">Features (one per line)</label><textarea class="ft" id="pf_${p.id}" style="min-height:90px">${(p.feats || []).join('\n')}</textarea></div>
      <div class="fg"><label class="fl">Locked features (shown with ✕)</label><textarea class="ft" id="pn_${p.id}" style="min-height:60px">${(p.no || []).join('\n')}</textarea></div>
    </div>`).join('');

  // Store plan ids for save
  document.getElementById('plansEditor').dataset.ids = plans.map(p => p.id).join(',');
}

async function saveAllPlans() {
  const ids = document.getElementById('plansEditor').dataset.ids?.split(',') || [];
  const plans = ids.map(id => ({
    id,
    price:    parseInt(document.getElementById(`pp_${id}`)?.value) || 0,
    desc:     document.getElementById(`pd_${id}`)?.value || '',
    limits: {
      stores:     parseInt(document.getElementById(`pls_${id}`)?.value) || 1,
      products:   parseInt(document.getElementById(`plp_${id}`)?.value) || 10,
      categories: parseInt(document.getElementById(`plc_${id}`)?.value) || 1,
    },
    feats: (document.getElementById(`pf_${id}`)?.value || '').split('\n').map(f => f.trim()).filter(Boolean),
    no:    (document.getElementById(`pn_${id}`)?.value || '').split('\n').map(f => f.trim()).filter(Boolean),
  }));
  const res = await adminPlans.saveAll(plans);
  if (res?.success) toast('Plans saved!', '💎');
}

/* ════ SUBSCRIPTIONS ════ */
async function renderSubscriptions() {
  const limit = parseInt(document.getElementById('subLimitSel')?.value || 20);
  document.getElementById('subsBody').innerHTML = `<tr><td colspan="7" style="text-align:center;padding:24px;color:var(--t2)">Loading…</td></tr>`;

  const data = await adminSubscriptions.list({ page: subPg, limit, status: subFilter === 'all' ? '' : subFilter });
  if (!data?.success) { document.getElementById('subsBody').innerHTML = `<tr><td colspan="7" style="text-align:center;color:var(--red)">Failed to load</td></tr>`; return; }

  const subs = data.data || [];
  const totalMRR = subs.reduce((s, u) => s + (PLAN_PRICES[u.plan] || 0), 0);

  document.getElementById('subKpis').innerHTML = `
    <div class="sc" style="--c:var(--g)"><div class="sib" style="background:var(--gdim)">💰</div><div class="sv">₦${fmtNum(totalMRR)}</div><div class="sl">Monthly Revenue</div></div>
    <div class="sc" style="--c:var(--blue)"><div class="sib" style="background:var(--bdim)">🔄</div><div class="sv">${data.total}</div><div class="sl">Paid Subscriptions</div></div>
    <div class="sc" style="--c:var(--red)"><div class="sib" style="background:var(--rdim)">⚠️</div><div class="sv">${subs.filter(u => u.status === 'suspended').length}</div><div class="sl">Suspended</div></div>
    <div class="sc" style="--c:var(--yellow)"><div class="sib" style="background:var(--ydim)">🔢</div><div class="sv">${subs.filter(u => u.plan === 'pro').length}</div><div class="sl">Pro Plan</div></div>`;

  document.getElementById('subsThead').innerHTML = `<tr><th>User</th><th>Plan</th><th>Amount</th><th>Expiry</th><th>Status</th><th>Actions</th></tr>`;
  document.getElementById('subsBody').innerHTML = subs.map(s => `
    <tr>
      <td><div class="td-main">${s.name}</div><div class="td-sub">${s.email || ''}</div></td>
      <td>${badge(PLAN_BADGE[s.plan] || 'bm', s.plan)}</td>
      <td style="font-family:var(--fm);font-size:12px;font-weight:700;color:var(--g)">₦${fmtNum(PLAN_PRICES[s.plan] || 0)}</td>
      <td style="font-size:11px;color:var(--t2)">${s.planExpiresAt ? fmtDate(s.planExpiresAt) : 'Auto-renew'}</td>
      <td>${badge(s.status === 'active' ? 'bg' : 'br', s.status)}</td>
      <td><div class="tbl-acts">
        <button class="ia" onclick="openChangePlan('${s.id}')" title="Change plan">💎</button>
      </div></td>
    </tr>`).join('') || `<tr><td colspan="6" style="text-align:center;padding:24px;color:var(--t3)">No subscriptions</td></tr>`;

  buildPagination('subPgn', subPg, data.total, limit, `function(p){subPg=p;renderSubscriptions();}`);
}

function setSubFilter(f, btn) {
  subFilter = f; subPg = 1;
  document.querySelectorAll('#page-subscriptions .seg-btn').forEach(b => b.classList.remove('active'));
  btn.classList.add('active');
  renderSubscriptions();
}

async function exportSubscriptions() {
  const data = await adminSubscriptions.list({ page: 1, limit: 10000 });
  const rows = [['Name', 'Email', 'Plan', 'Amount', 'Status', 'Expiry'],
    ...(data?.data || []).map(u => [u.name, u.email, u.plan, PLAN_PRICES[u.plan] || 0, u.status, fmtDate(u.planExpiresAt)])];
  downloadCSV(rows, 'subscriptions.csv');
  toast('Exported', '⬇');
}

/* ════ COUPONS ════ */
function setCouponFilter(f, btn) {
  couponFilter = f; couponPg = 1;
  document.querySelectorAll('#page-coupons .seg-btn').forEach(b => b.classList.remove('active'));
  btn.classList.add('active');
  renderCoupons();
}

async function renderCoupons() {
  const limit = 10;
  document.getElementById('couponList').innerHTML = '<div style="padding:24px;text-align:center;color:var(--t2)">Loading…</div>';

  const data = await adminCoupons.list({ page: couponPg, limit, status: couponFilter === 'all' ? '' : couponFilter });
  if (!data?.success) { document.getElementById('couponList').innerHTML = '<div style="color:var(--red)">Failed to load</div>'; return; }

  const coupons = data.data || [];
  const totalUsed = coupons.reduce((s, c) => s + (c.used || 0), 0);
  const totalDiscount = coupons.reduce((s, c) => s + (c.used || 0) * (c.type === 'fixed' ? c.value : c.type === 'percent' ? Math.round(5000 * c.value / 100) : 0), 0);
  const active = coupons.filter(c => c.computedStatus === 'active').length;

  document.getElementById('couponKpis').innerHTML = `
    <div class="sc" style="--c:var(--g)"><div class="sib" style="background:var(--gdim)">🏷️</div><div class="sv">${active}</div><div class="sl">Active Coupons</div></div>
    <div class="sc" style="--c:var(--blue)"><div class="sib" style="background:var(--bdim)">🔢</div><div class="sv">${totalUsed}</div><div class="sl">Total Redemptions</div></div>
    <div class="sc" style="--c:var(--red)"><div class="sib" style="background:var(--rdim)">💸</div><div class="sv">₦${fmtNum(totalDiscount)}</div><div class="sl">Discount Given</div></div>
    <div class="sc" style="--c:var(--purple)"><div class="sib" style="background:var(--pdim)">📊</div><div class="sv">${data.total}</div><div class="sl">Total Coupons</div></div>`;

  document.getElementById('couponList').innerHTML = coupons.length ? coupons.map(c => {
    const isActive = c.computedStatus === 'active';
    const usePct = c.maxUses ? Math.min(100, Math.round((c.used || 0) / c.maxUses * 100)) : null;
    const typeLabel = { percent: '% off', fixed: '₦ off', months: 'free mo' };
    return `
      <div class="coupon-card" style="--c:${isActive ? 'var(--g)' : 'var(--t3)'}">
        <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:10px;margin-bottom:10px">
          <div>
            <div style="display:flex;align-items:center;gap:8px;margin-bottom:5px">
              <div class="coupon-code">${c.code}</div>
              ${badge(isActive ? 'bg' : 'bm', isActive ? 'Active' : 'Expired')}
              ${badge(c.type === 'percent' ? 'bg' : c.type === 'fixed' ? 'bb' : 'bp', c.value + (typeLabel[c.type] || ''))}
            </div>
            <div style="font-size:11px;color:var(--t2)">${c.desc || '—'}</div>
            <div style="font-size:10px;color:var(--t3);margin-top:3px">Plan: ${c.plan} · Eligible: ${c.eligible} · Per user: ${c.perUser}</div>
            <div style="font-size:10px;color:var(--t3);margin-top:2px">Start: ${c.start ? fmtDate(c.start) : '—'} · Expiry: ${c.expiry ? fmtDate(c.expiry) : 'No expiry'}</div>
          </div>
          <div style="display:flex;gap:5px;flex-shrink:0">
            <button class="ia" onclick="openEditCoupon('${c.id}')" title="Edit">✏️</button>
            <button class="ia warn" onclick="toggleCoupon('${c.id}')" title="${c.active ? 'Disable' : 'Enable'}">${c.active ? '⏸' : '▶'}</button>
            <button class="ia del" onclick="deleteCoupon('${c.id}')" title="Delete">🗑️</button>
          </div>
        </div>
        <div style="display:flex;align-items:center;gap:10px">
          <div style="flex:1"><div class="prog-bg"><div class="prog-fill" style="width:${usePct !== null ? usePct : 100}%;background:${isActive ? 'var(--g)' : 'var(--t3)'}"></div></div></div>
          <div style="font-size:11px;font-weight:700;white-space:nowrap">${c.used || 0}${c.maxUses ? ' / ' + c.maxUses : ' uses'}</div>
        </div>
      </div>`;
  }).join('') : `<div class="empty"><div class="empty-ic">🏷️</div><div class="empty-tt">No ${couponFilter} coupons</div></div>`;

  buildPagination('couponPgn', couponPg, data.total, limit, `function(p){couponPg=p;renderCoupons();}`);

  // Top used — sort from current page data
  const top = [...coupons].sort((a, b) => (b.used || 0) - (a.used || 0)).slice(0, 4);
  document.getElementById('couponTop').innerHTML = top.map((c, i) => `
    <div style="display:flex;align-items:center;gap:10px;padding:8px 0;border-bottom:1px solid var(--bd)">
      <div style="font-family:var(--fh);font-size:13px;font-weight:800;color:var(--t3);width:16px">${i + 1}</div>
      <div style="font-family:var(--fm);font-size:12px;font-weight:700;color:var(--g)">${c.code}</div>
      <div style="flex:1;font-size:11px;color:var(--t2)">${c.desc || ''}</div>
      <div style="font-size:12px;font-weight:700">${c.used || 0} uses</div>
    </div>`).join('');
}

function openCouponModal() {
  editingCouponId = null;
  document.getElementById('couponModalTitle').textContent = 'Create Coupon';
  ['cpCode', 'cpValue', 'cpMaxUses', 'cpDesc'].forEach(id => { const el = document.getElementById(id); if (el) el.value = ''; });
  document.getElementById('cpType').value     = 'percent';
  document.getElementById('cpPlan').value     = 'all';
  document.getElementById('cpEligible').value = 'all';
  document.getElementById('cpPerUser').value  = '1';
  document.getElementById('cpActive').checked = true;
  document.getElementById('cpFirstTime').checked = false;
  document.getElementById('cpStart').value  = new Date().toISOString().split('T')[0];
  document.getElementById('cpExpiry').value = '';
  openModal('modalCoupon');
}

async function openEditCoupon(id) {
  editingCouponId = id;
  document.getElementById('couponModalTitle').textContent = 'Edit Coupon';
  openModal('modalCoupon');

  const data = await adminCoupons.get(id);
  const c = data?.data;
  if (!c) { toast('Coupon not found', '❌'); closeModal('modalCoupon'); return; }

  document.getElementById('cpCode').value     = c.code;
  document.getElementById('cpType').value     = c.type;
  document.getElementById('cpValue').value    = c.value;
  document.getElementById('cpPlan').value     = c.plan;
  document.getElementById('cpEligible').value = c.eligible;
  document.getElementById('cpMaxUses').value  = c.maxUses || '';
  document.getElementById('cpPerUser').value  = c.perUser || '1';
  document.getElementById('cpStart').value    = c.start ? new Date(c.start).toISOString().split('T')[0] : '';
  document.getElementById('cpExpiry').value   = c.expiry ? new Date(c.expiry).toISOString().split('T')[0] : '';
  document.getElementById('cpDesc').value     = c.desc || '';
  document.getElementById('cpActive').checked = c.active;
  document.getElementById('cpFirstTime').checked = c.firstTime || false;
}

async function saveCoupon() {
  const code  = document.getElementById('cpCode').value.trim().toUpperCase();
  const value = parseFloat(document.getElementById('cpValue').value);
  if (!code)          { toast('Enter a coupon code', '⚠️'); return; }
  if (!value || value <= 0) { toast('Enter a valid discount value', '⚠️'); return; }

  const obj = {
    code, type: document.getElementById('cpType').value, value,
    plan:      document.getElementById('cpPlan').value,
    eligible:  document.getElementById('cpEligible').value,
    maxUses:   parseInt(document.getElementById('cpMaxUses').value) || null,
    perUser:   document.getElementById('cpPerUser').value,
    start:     document.getElementById('cpStart').value || null,
    expiry:    document.getElementById('cpExpiry').value || null,
    desc:      document.getElementById('cpDesc').value.trim(),
    active:    document.getElementById('cpActive').checked,
    firstTime: document.getElementById('cpFirstTime').checked,
  };

  let res;
  if (editingCouponId) {
    res = await adminCoupons.update(editingCouponId, obj);
    if (res?.success) toast('Coupon updated', '✅');
  } else {
    res = await adminCoupons.create(obj);
    if (res?.success) toast('Coupon created: ' + code, '🏷️');
  }
  if (!res?.success) return;
  closeModal('modalCoupon');
  renderCoupons();
}

async function toggleCoupon(id) {
  const res = await adminCoupons.toggle(id);
  if (!res?.success) return;
  renderCoupons();
  toast('Coupon toggled', res.data?.active ? '✅' : '⏸');
}

async function deleteCoupon(id) {
  if (!confirm('Delete this coupon?')) return;
  const res = await adminCoupons.remove(id);
  if (!res?.success) return;
  renderCoupons();
  toast('Coupon deleted', '🗑️');
}

function generateCouponCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 8; i++) code += chars[Math.floor(Math.random() * chars.length)];
  document.getElementById('cpCode').value = code;
}

function updateCpPlaceholder() {
  const type = document.getElementById('cpType').value;
  const el   = document.getElementById('cpValue');
  el.placeholder = type === 'percent' ? 'e.g. 30 (= 30%)' : type === 'fixed' ? 'e.g. 2500 (= ₦2,500)' : 'e.g. 1 (= 1 free month)';
}

/* ════ PROMO BANNERS ════ */
function handleBannerTargetChange() {
  const v = document.getElementById('pBannerTarget').value;
  document.getElementById('specificUserField').style.display  = v === 'specific_user'  ? '' : 'none';
  document.getElementById('specificStoreField').style.display = v === 'specific_store' ? '' : 'none';
}

async function renderPromoPage() {
  livePromoPreview();
  await renderActiveBanners();
}

function livePromoPreview() {
  const ic    = document.getElementById('pBannerIc')?.value    || '🔥';
  const label = document.getElementById('pBannerLabel')?.value || 'Limited Offer';
  const title = document.getElementById('pBannerTitle')?.value || 'Your promo title';
  const sub   = document.getElementById('pBannerSub')?.value   || 'Subtitle here';
  const cta   = document.getElementById('pBannerCta')?.value   || 'Shop now';
  const map   = { ppIc: ic, ppLabel: label, ppTitle: title, ppSub: sub, ppCta: cta };
  Object.entries(map).forEach(([id, v]) => { const el = document.getElementById(id); if (el) el.textContent = v; });
}

async function pushPromoBanner() {
  const title = document.getElementById('pBannerTitle').value.trim();
  if (!title) { toast('Enter a banner title', '⚠️'); return; }
  const banner = {
    ic:          document.getElementById('pBannerIc').value.trim() || '🔥',
    label:       document.getElementById('pBannerLabel').value.trim(),
    title,
    sub:         document.getElementById('pBannerSub').value.trim(),
    cta:         document.getElementById('pBannerCta').value.trim() || 'Shop now',
    target:      document.getElementById('pBannerTarget').value,
    location:    document.getElementById('pBannerLocation').value,
    duration:    document.getElementById('pBannerDuration').value,
    dismissable: document.getElementById('pBannerDismissable').checked,
  };
  const res = await adminPromo.create(banner);
  if (!res?.success) return;
  await renderActiveBanners();
  toast('Banner pushed', '🎯');
}

async function renderActiveBanners() {
  const el = document.getElementById('activeBannersList');
  if (!el) return;
  const data = await adminPromo.list();
  const active = (data?.data || []).filter(b => b.status === 'active');
  const cnt = document.getElementById('activeBannersCount');
  if (cnt) cnt.textContent = active.length + ' active';
  if (!active.length) { el.innerHTML = '<div class="empty"><div class="empty-ic">🎯</div><div class="empty-tt">No active banners</div></div>'; return; }
  el.innerHTML = active.map(b => `
    <div style="background:var(--s2);border:1px solid var(--bd);border-radius:8px;padding:11px;margin-bottom:8px">
      <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:8px">
        <div style="display:flex;align-items:center;gap:8px;flex:1">
          <span style="font-size:18px">${b.ic || '🔥'}</span>
          <div>
            <div style="font-size:12px;font-weight:700">${b.title}</div>
            <div style="font-size:10px;color:var(--t2);margin-top:2px">Target: ${b.target} · ${b.location} · ${b.duration}</div>
          </div>
        </div>
        <button class="ia del" onclick="removeBanner('${b.id}')">🗑️</button>
      </div>
    </div>`).join('');
}

async function removeBanner(id) {
  const res = await adminPromo.remove(id);
  if (!res?.success) return;
  await renderActiveBanners();
  toast('Banner removed', '🗑️');
}

/* ════ ANNOUNCEMENTS ════ */
async function renderAnnouncements() {
  document.getElementById('annHistory').innerHTML = '<div style="padding:24px;text-align:center;color:var(--t2)">Loading…</div>';
  const data = await adminAnnouncements.list();
  const TYPE_IC = { info: 'ℹ️', feature: '🚀', maintenance: '🔧', promo: '🎁', urgent: '🚨' };
  const list = data?.data || [];
  document.getElementById('annHistory').innerHTML = list.length
    ? list.map(a => `
    <div style="padding:12px 0;border-bottom:1px solid var(--bd)">
      <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:8px;margin-bottom:4px">
        <div style="font-size:13px;font-weight:700">${TYPE_IC[a.type] || '📢'} ${a.title}</div>
        ${badge(a.type === 'urgent' ? 'br' : 'bg', a.type)}
      </div>
      <div style="font-size:10px;color:var(--t2)">${fmtDate(a.createdAt)} · Target: ${a.target} · ${fmtNum(a.reach || 0)} reached</div>
      <div style="font-size:11px;color:var(--t3);margin-top:4px">${a.msg || ''}</div>
      <div style="margin-top:6px"><button class="btn btn-red btn-sm" onclick="deleteAnnouncement('${a.id}')">🗑 Delete</button></div>
    </div>`).join('')
    : '<div class="empty"><div class="empty-ic">📣</div><div class="empty-tt">No announcements yet</div></div>';
}

async function deleteAnnouncement(id) {
  if (!confirm('Delete this announcement?')) return;
  const res = await adminAnnouncements.remove(id);
  if (!res?.success) return;
  renderAnnouncements();
  toast('Announcement deleted', '🗑️');
}

async function sendAnnouncement() {
  const title = document.getElementById('annTitle').value.trim();
  const msg   = document.getElementById('annMsg').value.trim();
  if (!title || !msg) { toast('Fill in title and message', '⚠️'); return; }
  const res = await adminAnnouncements.create({
    title, msg,
    type:       document.getElementById('annType').value,
    target:     document.getElementById('annTarget').value,
    sendWA:     document.getElementById('annWA').checked,
    showBanner: document.getElementById('annBanner').checked,
  });
  if (!res?.success) return;
  renderAnnouncements();
  toast('Sent to ' + fmtNum(res.data?.reach || 0) + ' users', '📣');
  document.getElementById('annTitle').value = '';
  document.getElementById('annMsg').value   = '';
}

/* ════ SUPPORT ════ */
function setTicketFilter(f, btn) {
  ticketFilter = f; ticketPg = 1;
  document.querySelectorAll('#page-support .seg-btn').forEach(b => b.classList.remove('active'));
  btn.classList.add('active');
  renderTicketList();
}

async function renderSupport() {
  const [openData, escData, resData] = await Promise.all([
    adminTickets.list({ page: 1, limit: 1, status: 'open' }),
    adminTickets.list({ page: 1, limit: 1, status: 'escalated' }),
    adminTickets.list({ page: 1, limit: 1, status: 'resolved' }),
  ]);
  const open = openData?.total || 0;
  const esc  = escData?.total  || 0;
  const res  = resData?.total  || 0;
  document.getElementById('supportSub').textContent = `${open} open · ${esc} escalated · ${res} resolved`;
  document.getElementById('tkOpen').textContent = open;
  document.getElementById('tkEsc').textContent  = esc;
  document.getElementById('tkRes').textContent  = res;
  renderTicketList();
}

async function renderTicketList() {
  const limit  = parseInt(document.getElementById('ticketLimitSel')?.value || 10);
  const el     = document.getElementById('ticketList');
  el.innerHTML = '<div style="padding:24px;text-align:center;color:var(--t2)">Loading…</div>';

  const data = await adminTickets.list({ page: ticketPg, limit, status: ticketFilter === 'all' ? '' : ticketFilter });
  if (!data?.success) { el.innerHTML = '<div class="empty"><div class="empty-ic">❌</div><div class="empty-tt">Failed to load</div></div>'; return; }

  const list = data.data || [];
  if (!list.length) {
    el.innerHTML = '<div class="empty"><div class="empty-ic">📭</div><div class="empty-tt">No tickets</div></div>';
    document.getElementById('ticketPgn').innerHTML = '';
    return;
  }

  el.innerHTML = list.map(t => `
    <div class="ticket-item t-${t.status}" onclick="openTicket('${t.id}')">
      <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:8px;margin-bottom:6px">
        <div>
          <div style="font-size:13px;font-weight:700">${t.subject || 'No subject'}</div>
          <div style="font-size:10px;color:var(--t2);margin-top:2px">#${t.id} · ${t.userName || ''} · ${t.category || ''} · ${fmtDateTime(t.createdAt)}</div>
        </div>
        <div style="display:flex;flex-direction:column;gap:4px;align-items:flex-end">
          ${badge(t.status === 'escalated' ? 'br' : t.status === 'open' ? 'by' : 'bg', t.status)}
          ${badge(t.priority === 'urgent' ? 'br' : t.priority === 'high' ? 'by' : 'bm', t.priority || 'normal')}
        </div>
      </div>
      <div style="font-size:11px;color:var(--t2);display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden">${t.body || ''}</div>
    </div>`).join('');

  buildPagination('ticketPgn', ticketPg, data.total, limit, `function(p){ticketPg=p;renderTicketList();}`);
}

// Cache for open ticket
let _openTicketData = null;

async function openTicket(id) {
  activeTicketId = id;
  _openTicketData = null;
  openModal('modalTicket');
  document.getElementById('ticketDetailBody').innerHTML = '<div style="padding:20px;text-align:center;color:var(--t2)">Loading…</div>';
  document.getElementById('ticketModalTitle').textContent = 'Loading…';

  // find the ticket
const data = await adminTickets.get(id);
  const t = data?.data;
  if (!t) { document.getElementById('ticketDetailBody').innerHTML = '<div style="color:var(--red)">Ticket not found</div>'; return; }
  _openTicketData = t;

  document.getElementById('ticketModalTitle').textContent = `Ticket #${t.id}: ${t.subject || ''}`;
  document.getElementById('ticketDetailBody').innerHTML = `
    <div style="display:flex;gap:10px;align-items:flex-start;margin-bottom:10px">
      <div style="width:30px;height:30px;border-radius:50%;background:var(--bdim);color:var(--blue);font-size:11px;font-weight:700;display:flex;align-items:center;justify-content:center;flex-shrink:0">${initials(t.userName || '?')}</div>
      <div><div style="font-size:13px;font-weight:700">${t.userName || ''}</div><div style="font-size:10px;color:var(--t2)">${t.userEmail || ''} · ${t.category || ''} · ${fmtDateTime(t.createdAt)}</div></div>
      ${badge(t.status === 'escalated' ? 'br' : t.status === 'open' ? 'by' : 'bg', t.status)}
    </div>
    <div style="font-size:13px;color:var(--tx);line-height:1.65;background:var(--s3);border-radius:8px;padding:10px">${t.body || ''}</div>
    ${t.reply ? `<div style="font-size:12px;background:var(--gdim);border-radius:8px;padding:10px;margin-top:8px;color:var(--g)"><strong>Last reply:</strong> ${t.reply}</div>` : ''}`;

  document.getElementById('ticketReply').value        = '';
  document.getElementById('ticketStatusSel').value    = t.status;
  document.getElementById('ticketPriority').value     = t.priority || 'normal';
}

async function replyTicket() {
  const reply  = document.getElementById('ticketReply').value.trim();
  const status = document.getElementById('ticketStatusSel').value;
  const priority = document.getElementById('ticketPriority').value;
  if (!reply) { toast('Write a reply first', '⚠️'); return; }

  const res = await adminTickets.update(activeTicketId, { status, priority, reply });
  if (!res?.success) return;
  closeModal('modalTicket');
  renderSupport();
  updateSideBadges();

  // Open WhatsApp if we have the user's WA
  const t = _openTicketData;
  if (t?.userId) {
    const userRes = await adminUsers.get(t.userId);
    const wa = (userRes?.data?.waNumber || userRes?.data?.wa || '').replace(/\D/g, '');
    if (wa) {
      const msg = `Hi ${userRes.data.name}!\n\n${reply}\n\n— StoreLink Support`;
      window.open('https://wa.me/' + wa + '?text=' + encodeURIComponent(msg), '_blank');
    }
  }
  toast('Reply sent · ' + status, '💬');
}

async function escalateTicket() {
  const res = await adminTickets.update(activeTicketId, { status: 'escalated', priority: 'urgent' });
  if (!res?.success) return;
  closeModal('modalTicket');
  renderSupport();
  updateSideBadges();
  toast('Ticket escalated 🚨', '🚨');
}

/* ════ ANALYTICS ════ */
async function renderAnalytics() {
  document.getElementById('page-analytics').innerHTML = `<div style="padding:40px;text-align:center;color:var(--t2)">Loading…</div>`;
  const data = await adminAnalytics.overview();
  if (!data?.success) {
    document.getElementById('page-analytics').innerHTML = `<div style="padding:40px;text-align:center;color:var(--red)">Failed to load analytics</div>`;
    return;
  }
  const a = data.summary || {};
  const signupData = (data.signupData || []).map(d => d.count || 0);
  const topStores  = data.topStores || [];
  const heatColors = ['var(--s3)', 'rgba(0,226,122,.15)', 'rgba(0,226,122,.3)', 'rgba(0,226,122,.5)', 'rgba(0,226,122,.7)', 'var(--g)'];

  document.getElementById('page-analytics').innerHTML = `
    <div class="ph"><div><div class="ph-title">Platform Analytics</div><div class="ph-sub">Aggregate performance across all stores</div></div></div>
    <div class="sg">
      <div class="sc" style="--c:var(--blue)"><div class="sib" style="background:var(--bdim)">👁️</div><div class="sv">${fmtNum(a.totalVisits || 0)}</div><div class="sl">Total Store Visits</div></div>
      <div class="sc" style="--c:var(--g)"><div class="sib" style="background:var(--gdim)">🏪</div><div class="sv">${fmtNum(a.liveStores || 0)}</div><div class="sl">Live Stores</div></div>
      <div class="sc" style="--c:var(--yellow)"><div class="sib" style="background:var(--ydim)">📈</div><div class="sv">${a.growthRate || 0}%</div><div class="sl">MRR Growth</div></div>
      <div class="sc" style="--c:var(--purple)"><div class="sib" style="background:var(--pdim)">✅</div><div class="sv">${fmtNum(a.verifiedStores || 0)}</div><div class="sl">Verified Stores</div></div>
    </div>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:14px;margin-bottom:14px">
      <div class="card">
        <div class="ch"><div class="ct">Daily Signups</div><div class="cs">Last 30 days</div></div>
        <div class="cb"><div class="bar-chart">${buildBarChart(signupData, 'var(--blue)', null)}</div></div>
      </div>
      <div class="card">
        <div class="ch"><div class="ct">Top Stores by Visits</div></div>
        <div class="cb">
          ${topStores.slice(0, 5).map((s, i) => `
            <div style="display:flex;align-items:center;gap:8px;padding:7px 0;border-bottom:1px solid var(--bd)">
              <div style="font-family:var(--fh);font-size:12px;font-weight:700;color:var(--t2);width:14px">${i + 1}</div>
              <div style="font-size:18px">${s.emoji || '🏪'}</div>
              <div style="flex:1"><div style="font-size:12px;font-weight:700">${s.name}</div></div>
              <div style="font-size:12px;font-weight:700;color:var(--g)">${fmtNum(s.visits || 0)}</div>
            </div>`).join('') || '<div style="color:var(--t3);font-size:12px">No store data yet</div>'}
        </div>
      </div>
    </div>
    <div class="card">
      <div class="ch"><div class="ct">Activity Heatmap</div><div class="cs">Last 4 weeks (sample)</div></div>
      <div class="cb">
        <div class="heatmap">${(() => {
          const map = {};
          (data.heatmapData || []).forEach(d => { map[d._id] = d.count; });
          const maxVal = Math.max(1, ...Object.values(map));
          return Array.from({ length: 28 }, (_, i) => {
            const date = new Date(Date.now() - (27 - i) * 24 * 60 * 60 * 1000);
            const key  = date.toISOString().split('T')[0];
            const val  = map[key] || 0;
            const tier = Math.min(5, Math.ceil((val / maxVal) * 5));
            return `<div class="hm-cell" style="background:${heatColors[tier]}" title="${key}: ${val} signups"></div>`;
          }).join('');
        })()}</div>
        <div style="display:flex;gap:8px;margin-top:8px;align-items:center;font-size:10px;color:var(--t2)">
          <span>Less</span>${heatColors.map(c => `<div style="width:12px;height:12px;border-radius:2px;background:${c}"></div>`).join('')}<span>More</span>
        </div>
      </div>
    </div>`;
}

/* ════ SETTINGS ════ */
async function renderSettings() {
  // Load platform settings
  const settingsRes = await adminSettings.get();
  if (settingsRes?.success && settingsRes.data) {
    const s = settingsRes.data;
    if (document.getElementById('platName'))      document.getElementById('platName').value      = s.platformName || '';
    if (document.getElementById('platSupportWA')) document.getElementById('platSupportWA').value = s.supportWA || '';
    if (document.getElementById('platEmail'))     document.getElementById('platEmail').value     = s.supportEmail || '';
  }

  // Load feature flags
  const flags = settingsRes?.data?.featureFlags || [];
  document.getElementById('featureFlagsUI').innerHTML = flags.map(f => `
    <div class="flag-row">
      <div class="flag-ic" style="background:${f.enabled ? 'var(--gdim)' : 'var(--s3)'}">⚡</div>
      <div class="flag-info"><div class="flag-name">${f.label || f.id}</div><div class="flag-desc">${f.desc || ''}</div></div>
      <label class="tog">
        <input type="checkbox" id="flag_${f.id}" ${f.enabled ? 'checked' : ''} onchange="toggleFlag('${f.id}')"/>
        <div class="tog-tr"><div class="tog-th"></div></div>
      </label>
    </div>`).join('') || '<div style="color:var(--t3);font-size:12px;padding:12px">No feature flags configured</div>';
}

async function toggleFlag(id) {
  const el = document.getElementById('flag_' + id);
  const res = await adminSettings.toggleFeatureFlag(id, el.checked);
  if (!res?.success) { el.checked = !el.checked; return; } // revert on fail
  toast(`Flag ${el.checked ? 'enabled' : 'disabled'}`, el.checked ? '✅' : '⛔');
}

async function savePlatformSettings() {
  const res = await adminSettings.save({
    platformName: document.getElementById('platName')?.value || '',
    supportWA:    document.getElementById('platSupportWA')?.value || '',
    supportEmail: document.getElementById('platEmail')?.value || '',
  });
  if (res?.success) toast('Settings saved', '💾');
}

/* ════ AUDIT LOGS ════ */
async function renderLogs() {
  const limit = parseInt(document.getElementById('logLimitSel')?.value || 25);
  document.getElementById('logsBody').innerHTML = `<tr><td colspan="5" style="text-align:center;padding:24px;color:var(--t2)">Loading…</td></tr>`;

  const data = await adminLogs.list({ page: logPg, limit });
  if (!data?.success) { document.getElementById('logsBody').innerHTML = `<tr><td colspan="5" style="text-align:center;color:var(--red)">Failed to load</td></tr>`; return; }

  document.getElementById('logsThead').innerHTML = `<tr><th>Time</th><th>Admin</th><th>Action</th><th>Target</th><th>Details</th></tr>`;
  document.getElementById('logsBody').innerHTML = (data.data || []).map(l => `
    <tr>
      <td class="mono" style="white-space:nowrap">${fmtDateTime(l.createdAt || l.time)}</td>
      <td style="font-size:12px;font-weight:700">${l.adminName || l.admin || 'Admin'}</td>
      <td>${badge('bm', l.action)}</td>
      <td style="font-size:12px;font-weight:700">${l.target || ''}</td>
      <td style="font-size:11px;color:var(--t2)">${l.detail || l.details || ''}</td>
    </tr>`).join('') || `<tr><td colspan="5" style="text-align:center;padding:24px;color:var(--t3)">No logs</td></tr>`;

  buildPagination('logPgn', logPg, data.total, limit, `function(p){logPg=p;renderLogs();}`);
}

async function exportLogs() {
  const data = await adminLogs.list({ page: 1, limit: 10000 });
  downloadCSV(
    [['Time', 'Admin', 'Action', 'Target', 'Details'],
     ...(data?.data || []).map(l => [fmtDateTime(l.createdAt || l.time), l.adminName || l.admin || '', l.action, l.target || '', l.detail || l.details || ''])],
    'audit-logs.csv'
  );
  toast('Logs exported', '⬇');
}

async function exportRevenue() {
  const data = await adminSubscriptions.list({ page: 1, limit: 10000 });
  downloadCSV(
    [['Name', 'Email', 'Plan', 'Amount', 'Status', 'Expiry'],
     ...(data?.data || []).map(u => [u.name, u.email, u.plan, PLAN_PRICES[u.plan] || 0, u.status, fmtDate(u.planExpiry)])],
    'revenue.csv'
  );
  toast('Revenue exported', '⬇');
}

/* ════ MODAL + UTILS ════ */
function openModal(id)  { document.getElementById(id).classList.add('open'); }
function closeModal(id) { document.getElementById(id).classList.remove('open'); }

function downloadCSV(rows, filename) {
  const csv = rows.map(r => r.map(v => `"${String(v || '').replace(/"/g, '""')}"`).join(',')).join('\n');
  const a = document.createElement('a');
  a.href = 'data:text/csv;charset=utf-8,' + encodeURIComponent(csv);
  a.download = filename;
  a.click();
}

function toast(msg, icon = '✅') {
  const el = document.getElementById('toastEl');
  document.getElementById('toastMsg').textContent = msg;
  document.getElementById('toastIc').textContent  = icon;
  el.classList.add('show');
  clearTimeout(el._t);
  el._t = setTimeout(() => el.classList.remove('show'), 2800);
}

/* ════ AUTH ════ */
function showLoginPage() {
  document.querySelector('.tb').style.display  = 'none';
  document.getElementById('SB').style.display  = 'none';
  document.querySelector('.main').innerHTML = `
    <div style="min-height:100vh;display:flex;align-items:center;justify-content:center">
      <div style="background:var(--s1);border:1px solid var(--bd);border-radius:16px;padding:32px;width:100%;max-width:360px">
        <div style="font-family:var(--fh);font-size:22px;font-weight:800;color:var(--g);margin-bottom:4px">StoreLink</div>
        <div style="font-size:12px;color:var(--t2);margin-bottom:24px">Admin Panel — sign in to continue</div>
        <div class="fg"><label class="fl">Email</label><input class="fi" id="loginEmail" type="email" placeholder="admin@storelink.ng"/></div>
        <div class="fg"><label class="fl">Password</label>
          <div class="pw-wrap">
            <input class="fi" id="loginPassword" type="password" placeholder="Password"/>
            <button class="pw-eye" type="button" onclick="togglePwEye('loginPassword',this)">👁</button>
          </div>
        </div>
        <div id="loginErr" style="font-size:11px;color:var(--red);margin-bottom:10px;display:none"></div>
        <button class="btn btn-g btn-lg" style="width:100%;justify-content:center" onclick="doAdminLogin()">Sign In</button>
      </div>
    </div>`;
}

async function doAdminLogin() {
  const email    = document.getElementById('loginEmail').value.trim();
  const password = document.getElementById('loginPassword').value;
  const errEl    = document.getElementById('loginErr');
  errEl.style.display = 'none';
  if (!email || !password) { errEl.textContent = 'Enter email and password'; errEl.style.display = 'block'; return; }
  try {
    const data = await adminAuth.login(email, password);
    if (!data?.success) { errEl.textContent = 'Invalid credentials'; errEl.style.display = 'block'; return; }
    location.reload();
  } catch (e) {
    errEl.textContent = e.status ? e.message : 'Network error — try again';
    errEl.style.display = 'block';
  }
}

async function doAdminLogout() {
  try { await adminAuth.logout(); } catch (e) { /* session may already be gone */ }
  location.reload();
}

/* ════ INIT ════ */
async function init() {
  try {
    await adminAuth.me();
  } catch (e) {
    showLoginPage();
    return;
  }

  // Restore UI elements in case they were hidden
  const tb = document.querySelector('.tb');
  const sb = document.getElementById('SB');
  if (tb) tb.style.display = '';
  if (sb) sb.style.display = '';

  await updateSideBadges();
  renderOverview();
}

/* ════ GLOBAL EXPOSURE ════
   Inline onclick/oninput/onchange handlers in the markup (and in the HTML
   built by the renderers) run in global scope, so every function they name
   must live on window. */
Object.assign(window, {
  toggleSB, closeSB, showPage, doGlobalSearch,
  togglePwEye, openModal, closeModal,
  renderOverview, renderRevenue,
  renderUsersPage, renderUsersTable, openAddUserModal, openEditUser, saveUser,
  openChangePlan, confirmPlanChange, openSuspend, confirmSuspend, msgUser,
  setVerifFilter, renderVerification, openVerifDetail, approveVerif, rejectVerif,
  quickApproveVerif, revokeVerif,
  renderStoresPage, renderStoresTable, openStoreEdit, saveStoreEdit, toggleStoreStatus,
  renderPlansEditor, saveAllPlans,
  renderSubscriptions, setSubFilter, exportSubscriptions,
  setCouponFilter, renderCoupons, openCouponModal, openEditCoupon, saveCoupon,
  toggleCoupon, deleteCoupon, generateCouponCode, updateCpPlaceholder,
  handleBannerTargetChange, renderPromoPage, livePromoPreview, pushPromoBanner,
  renderActiveBanners, removeBanner,
  renderAnnouncements, deleteAnnouncement, sendAnnouncement,
  setTicketFilter, renderSupport, renderTicketList, openTicket, replyTicket, escalateTicket,
  renderAnalytics, renderSettings, toggleFlag, savePlatformSettings,
  renderLogs, exportLogs, exportRevenue,
  doAdminLogin, doAdminLogout, showLoginPage, toast, downloadCSV,
  updateSideBadges, buildPagination, buildBarChart,
});

/* Page counters are assigned from inline handlers too (oninput="userPg=1;…"),
   so map those globals onto the module-level state. */
Object.defineProperties(window, {
  userPg:   { get: () => userPg,   set: v => { userPg = v; },   configurable: true },
  storePg:  { get: () => storePg,  set: v => { storePg = v; },  configurable: true },
  verifPg:  { get: () => verifPg,  set: v => { verifPg = v; },  configurable: true },
  ticketPg: { get: () => ticketPg, set: v => { ticketPg = v; }, configurable: true },
  subPg:    { get: () => subPg,    set: v => { subPg = v; },    configurable: true },
  logPg:    { get: () => logPg,    set: v => { logPg = v; },    configurable: true },
  couponPg: { get: () => couponPg, set: v => { couponPg = v; }, configurable: true },
});

// Promo preview live inputs
['pBannerIc', 'pBannerLabel', 'pBannerTitle', 'pBannerSub', 'pBannerCta'].forEach(id => {
  const el = document.getElementById(id);
  if (el) el.addEventListener('input', livePromoPreview);
});

init();
