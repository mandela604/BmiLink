// services/oauthService.js
// Hand-rolled Google OAuth 2.0: authorization-code flow plus ID-token
// verification. Zero extra dependencies - plain fetch. The client secret
// never leaves this server.
//
// Configure it in Google Cloud Console:
//   APIs & Services -> OAuth consent screen
//   APIs & Services -> Credentials -> Create credentials -> OAuth client ID
//     Application type: Web application
//     Authorized JavaScript origin:  http://localhost:5000 (and your prod origin)
//     Authorized redirect URI:       http://localhost:5000/auth-user.html
// Then set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET (and optionally
// GOOGLE_REDIRECT_URI when the login page is not on the API origin).

const httpError = require('../utils/httpError');

function googleConfigured() {
  return !!(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);
}

function clientId() {
  return process.env.GOOGLE_CLIENT_ID || '';
}

function clientSecret() {
  return process.env.GOOGLE_CLIENT_SECRET || '';
}

// Every client ID Google may put in an ID token's audience: the web client
// plus optional Android/iOS clients of the same project.
function googleAudiences() {
  return [
    clientId(),
    process.env.GOOGLE_ANDROID_CLIENT_ID,
    process.env.GOOGLE_IOS_CLIENT_ID,
  ].filter(Boolean);
}

// The state parameter carries the page to return to after the round trip.
// It is opaque to Google and echoed back untouched.
function encodeState(data) {
  return Buffer.from(JSON.stringify(data || {})).toString('base64url');
}

function decodeState(state) {
  try {
    const data = JSON.parse(Buffer.from(String(state || ''), 'base64url').toString('utf8'));
    return data && typeof data === 'object' ? data : {};
  } catch {
    return {};
  }
}

function buildGoogleAuthUrl({ redirectUri, next }) {
  if (!clientId()) throw httpError(501, 'google_not_configured');
  const state = encodeState({ n: require('crypto').randomBytes(8).toString('hex'), next: next || null });
  const params = new URLSearchParams({
    client_id: clientId(),
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: 'openid email profile',
    include_granted_scopes: 'true',
    prompt: 'select_account',
    state,
  });
  return { authUrl: 'https://accounts.google.com/o/oauth2/v2/auth?' + params.toString(), state };
}

// Swap the one-time code for tokens. The redirect URI must be byte-identical
// to the one used to start the flow.
async function exchangeGoogleCode({ code, redirectUri }) {
  if (!clientId() || !clientSecret()) throw httpError(501, 'google_not_configured');
  const body = new URLSearchParams({
    code: String(code),
    client_id: clientId(),
    client_secret: clientSecret(),
    redirect_uri: redirectUri,
    grant_type: 'authorization_code',
  });
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
  });
  if (!res.ok) throw httpError(502, 'google_exchange_failed');
  const tokens = await res.json();
  if (!tokens.id_token && !tokens.access_token) throw httpError(502, 'google_exchange_failed');
  return tokens;
}

// Verify a Google ID token. tokeninfo checks the signature against Google's
// keys server-side; audience, expiry and issuer are checked here.
async function verifyGoogleIdToken(idToken) {
  const res = await fetch('https://oauth2.googleapis.com/tokeninfo?id_token=' + encodeURIComponent(String(idToken)));
  if (!res.ok) throw httpError(401, 'bad_google_token');
  const info = await res.json();
  const audiences = googleAudiences();
  if (audiences.length && !audiences.includes(info.aud)) throw httpError(401, 'bad_google_audience');
  if (info.exp && Number(info.exp) * 1000 < Date.now()) throw httpError(401, 'google_token_expired');
  if (info.iss !== 'https://accounts.google.com' && info.iss !== 'accounts.google.com') {
    throw httpError(401, 'bad_google_issuer');
  }
  return info; // { sub, email, email_verified, name, picture, ... }
}

// Fallback when the token response has no id_token: the access token still
// describes the same user through Google's userinfo endpoint.
async function googleUserinfo(accessToken) {
  const res = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
    headers: { Authorization: 'Bearer ' + accessToken },
  });
  if (!res.ok) throw httpError(502, 'google_userinfo_failed');
  return res.json();
}

module.exports = {
  googleConfigured,
  encodeState,
  decodeState,
  buildGoogleAuthUrl,
  exchangeGoogleCode,
  verifyGoogleIdToken,
  googleUserinfo,
};
