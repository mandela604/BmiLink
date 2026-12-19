// controllers/authController.js
// Thin HTTP layer: read the request, call a service, shape the response.
const asyncHandler = require('../utils/asyncHandler');
const authService = require('../services/authService');
const oauthService = require('../services/oauthService');

function googleRedirectUri(req) {
  return process.env.GOOGLE_REDIRECT_URI
    || `${req.protocol}://${req.get('host')}/auth-user.html`;
}

exports.register = asyncHandler(async (req, res) => {
  const { user, store } = await authService.registerUser(req.body);
  authService.setAuthCookie(res, authService.signToken(user.id));
  res.status(201).json({ success: true, user: user.toSafeJSON(), store });
});

exports.login = asyncHandler(async (req, res) => {
  const { email, password } = req.body;
  const user = await authService.loginUser(email, password);
  authService.setAuthCookie(res, authService.signToken(user.id));
  res.json({ success: true, user: user.toSafeJSON() });
});

exports.logout = (req, res) => {
  authService.clearAuthCookie(res);
  res.json({ success: true });
};

exports.forgotPassword = asyncHandler(async (req, res) => {
  await authService.requestPasswordReset(req.body.email);
  res.json({ success: true, message: 'If that email exists, a reset link was sent' });
});

exports.resetPassword = asyncHandler(async (req, res) => {
  await authService.resetPassword(req.body.token, req.body.newPassword);
  res.json({ success: true });
});

exports.me = asyncHandler(async (req, res) => {
  res.json(req.user.toSafeJSON());
});

exports.refresh = asyncHandler(async (req, res) => {
  const user = await authService.refreshSession(req.cookies?.token);
  authService.setAuthCookie(res, authService.signToken(user.id));
  res.json({ success: true, user: user.toSafeJSON() });
});

// GET /api/auth/google/url?next=/seller-dashboard.html
exports.googleUrl = asyncHandler(async (req, res) => {
  if (!oauthService.googleConfigured()) {
    return res.status(501).json({ error: 'google_not_configured' });
  }
  const { authUrl, state } = oauthService.buildGoogleAuthUrl({
    redirectUri: googleRedirectUri(req),
    next: req.query.next || null,
  });
  res.json({ authUrl, state });
});

// POST /api/auth/team-login  { wa, password, storeId? }
exports.teamLogin = asyncHandler(async (req, res) => {
  const { member, owner, token } = await authService.teamLogin(req.body);
  authService.setAuthCookie(res, token);
  res.json({
    success: true,
    teamRole: member.role,
    member: { id: member.id, name: member.name, role: member.role, storeId: member.storeId },
    owner: { name: owner.name, plan: owner.plan },
  });
});

// POST /api/auth/google/callback  { code, state } or { idToken }
exports.googleCallback = asyncHandler(async (req, res) => {
  const { code, state, idToken } = req.body;

  let info;
  if (idToken) {
    info = await oauthService.verifyGoogleIdToken(idToken);
  } else {
    if (!code) {
      const err = new Error('code or idToken is required');
      err.status = 400;
      throw err;
    }
    const tokens = await oauthService.exchangeGoogleCode({ code, redirectUri: googleRedirectUri(req) });
    info = tokens.id_token
      ? await oauthService.verifyGoogleIdToken(tokens.id_token)
      : await oauthService.googleUserinfo(tokens.access_token);
  }

  const { user, created } = await authService.findOrCreateGoogleUser(info);
  authService.setAuthCookie(res, authService.signToken(user.id));

  const next = oauthService.decodeState(state).next || null;
  res.json({ success: true, created, user: user.toSafeJSON(), next });
});
