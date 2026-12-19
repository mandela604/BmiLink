// services/authService.js
// Business logic for accounts: registration, login, sessions, password reset
// and Google sign-in. Controllers stay thin; routes only wire endpoints.
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const { v4: uuidv4 } = require('uuid');
const User = require('../models/User');
const Store = require('../models/Store');
const Settings = require('../models/Settings');
const TeamMember = require('../models/TeamMember');
const { sendEmail, passwordResetEmail } = require('./emailService');
const referralService = require('./referralService');
const httpError = require('../utils/httpError');

const OAUTH_PASSWORD_MARKER = 'oauth$google';
const TOKEN_MAX_AGE = 30 * 24 * 60 * 60 * 1000; // 30 days

function signToken(userId, { purpose, expiresIn = '30d' } = {}) {
  const payload = { id: userId };
  if (purpose) payload.purpose = purpose;
  return jwt.sign(payload, process.env.JWT_SECRET, { expiresIn });
}

function cookieOptions() {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'strict',
    maxAge: TOKEN_MAX_AGE,
  };
}

function setAuthCookie(res, token) {
  res.cookie('token', token, cookieOptions());
}

function clearAuthCookie(res) {
  res.clearCookie('token');
}

// Create a store (+ its settings document) for a new account, with a unique slug.
async function createStoreForUser({ userId, storeName, storeEmoji, storeType, waNumber, city }) {
  const base = String(storeName || 'my-store')
    .toLowerCase()
    .replace(/\s+/g, '-')
    .replace(/[^a-z0-9-]/g, '')
    .slice(0, 40) || 'my-store';

  let slug = base;
  for (let i = 1; await Store.exists({ slug }); i++) slug = `${base}-${i}`;

  const store = await Store.create({
    id: uuidv4(),
    ownerId: userId,
    name: storeName,
    emoji: storeEmoji || '🛍️',
    slug,
    type: storeType || 'ecommerce',
    waNumber,
    status: 'live',
  });

  await Settings.create({
    id: uuidv4(),
    storeId: store.id,
    storeName,
    storeEmoji: storeEmoji || '🛍️',
    city,
    waNumber,
  });

  return store;
}

async function registerUser({ name, email, password, waNumber, city, storeName, storeEmoji, storeType, referralCode }) {
  if (!name || !email || !password || !storeName) {
    throw httpError(400, 'Name, email, password and store name are required');
  }
  if (password.length < 8) {
    throw httpError(400, 'Password must be at least 8 characters');
  }
  if (await User.findOne({ email })) {
    throw httpError(400, 'Email already registered');
  }

  const isFirstUser = (await User.countDocuments()) === 0;
  const user = await User.create({
    id: uuidv4(),
    name,
    email,
    password,
    waNumber,
    city,
    role: isFirstUser ? 'admin' : 'seller',
    // Never trust a client-supplied plan on signup
    plan: isFirstUser ? 'business' : 'free',
  });

  const store = await createStoreForUser({ userId: user.id, storeName, storeEmoji, storeType, waNumber, city });

  if (referralCode) {
    try {
      await referralService.redeemCode(user, referralCode);
    } catch (err) {
      // Never block signup because a referral code is invalid
      console.warn('[register] referral not applied:', err.message);
    }
  }

  return { user, store };
}

async function loginUser(email, password) {
  if (!email || !password) throw httpError(400, 'Email and password are required');

  const user = await User.findOne({ email });
  // OAuth accounts carry a marker instead of a real password hash
  if (!user || !user.password || user.password.startsWith(OAUTH_PASSWORD_MARKER)) {
    throw httpError(401, 'Invalid credentials');
  }

  const isMatch = await bcrypt.compare(password, user.password);
  if (!isMatch) throw httpError(401, 'Invalid credentials');
  if (user.status !== 'active') throw httpError(401, 'Account suspended');

  return user;
}

async function refreshSession(token) {
  if (!token) throw httpError(401, 'No token');
  let decoded;
  try {
    decoded = jwt.verify(token, process.env.JWT_SECRET);
  } catch {
    throw httpError(401, 'Token expired - please log in again');
  }
  const user = await User.findOne({ id: decoded.id, status: 'active' });
  if (!user) throw httpError(401, 'User not found');
  return user;
}

async function requestPasswordReset(email) {
  if (!email) throw httpError(400, 'Email is required');

  const user = await User.findOne({ email });
  // Always behave the same to prevent email enumeration
  if (!user) return;

  const resetToken = signToken(user.id, { purpose: 'password_reset', expiresIn: '1h' });
  const resetLink = `${process.env.FRONTEND_URL || ''}/reset-password?token=${resetToken}`;
  const mail = passwordResetEmail({ name: user.name, resetLink });

  await sendEmail({ to: { email: user.email, name: user.name }, ...mail });
}

async function resetPassword(token, newPassword) {
  if (!newPassword || newPassword.length < 8) {
    throw httpError(400, 'Password must be at least 8 characters');
  }

  let decoded;
  try {
    decoded = jwt.verify(token, process.env.JWT_SECRET);
  } catch {
    throw httpError(400, 'Invalid or expired token');
  }
  if (decoded.purpose !== 'password_reset') throw httpError(400, 'Invalid or expired token');

  const user = await User.findOne({ id: decoded.id });
  if (!user) throw httpError(400, 'Invalid or expired token');

  user.password = newPassword; // hashed by the User model pre-save hook
  await user.save();
}

// Find the account already linked to this Google identity (or the same
// email), otherwise create one with a starter store.
// Team members log in with their WhatsApp number + the password the store
// owner gave them. The signed token carries kind:'team' so the middleware
// can enforce their role.
async function teamLogin({ wa, password, storeId }) {
  if (!wa || !password) throw httpError(400, 'WhatsApp number and password are required');
  const cleanWa = String(wa).replace(/[\s+\-]/g, '');

  const candidates = await TeamMember.find(storeId ? { storeId } : {});
  const matched = candidates.filter((m) => String(m.wa).replace(/[\s+\-]/g, '') === cleanWa);
  if (!matched.length) throw httpError(401, 'Invalid credentials');
  if (matched.length > 1 && !storeId) {
    throw httpError(400, 'This number belongs to multiple stores - provide storeId');
  }

  const member = matched[0];
  const ok = await bcrypt.compare(password, member.passHash);
  if (!ok) throw httpError(401, 'Invalid credentials');

  const owner = await User.findOne({ id: member.ownerId });
  if (!owner || owner.status !== 'active') throw httpError(401, 'Store owner inactive');

  const token = jwt.sign({ id: member.id, kind: 'team' }, process.env.JWT_SECRET, { expiresIn: '30d' });
  return { member, owner, token };
}

async function findOrCreateGoogleUser(info) {  const sub = String(info.sub || '');
  if (!sub) throw httpError(422, 'google_no_identity');

  const email = String(info.email || '').trim().toLowerCase();
  let user = await User.findOne({ googleSub: sub });
  if (!user && email) user = await User.findOne({ email });

  if (user) {
    let changed = false;
    if (!user.googleSub) { user.googleSub = sub; changed = true; }
    if (!user.avatar && info.picture) { user.avatar = String(info.picture).slice(0, 500); changed = true; }
    if (changed) await user.save();
    return { user, created: false };
  }

  if (!email) throw httpError(422, 'google_no_email');

  const isFirstUser = (await User.countDocuments()) === 0;
  const displayName = String(info.name || email.split('@')[0] || 'Seller').slice(0, 100);

  user = await User.create({
    id: uuidv4(),
    name: displayName,
    email,
    password: OAUTH_PASSWORD_MARKER,
    googleSub: sub,
    avatar: info.picture ? String(info.picture).slice(0, 500) : '',
    role: isFirstUser ? 'admin' : 'seller',
    plan: isFirstUser ? 'business' : 'free',
  });

  const store = await createStoreForUser({
    userId: user.id,
    storeName: `${displayName.split(' ')[0]}'s Store`,
    storeEmoji: '🛍️',
    storeType: 'ecommerce',
  });

  return { user, created: true, store };
}

module.exports = {
  OAUTH_PASSWORD_MARKER,
  signToken,
  setAuthCookie,
  clearAuthCookie,
  registerUser,
  loginUser,
  refreshSession,
  requestPasswordReset,
  resetPassword,
  teamLogin,
  findOrCreateGoogleUser,
};
