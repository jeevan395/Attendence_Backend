const crypto = require('crypto');

const SECRET = process.env.TOKEN_SECRET || process.env.DB_PASSWORD || '';
const MAX_AGE_SEC = 24 * 60 * 60;
if (!SECRET) console.error('WARNING: TOKEN_SECRET is not set');

function sign(data) {
  return crypto.createHmac('sha256', SECRET).update(data).digest('base64url');
}

function makeToken(payload) {
  const body = Buffer.from(JSON.stringify({
    ...payload,
    exp: Math.floor(Date.now() / 1000) + MAX_AGE_SEC
  })).toString('base64url');
  return body + '.' + sign(body);
}

function readToken(token) {
  if (!token || !SECRET) return null;
  const [body, sig] = String(token).split('.');
  if (!body || !sig) return null;
  const a = Buffer.from(sig);
  const b = Buffer.from(sign(body));
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const p = JSON.parse(Buffer.from(body, 'base64url').toString());
    if (!p.exp || p.exp < Date.now() / 1000) return null;
    return p;
  } catch (e) {
    return null;
  }
}

function getCookie(req, name) {
  const raw = req.headers.cookie || '';
  for (const part of raw.split(';')) {
    const i = part.indexOf('=');
    if (i > -1 && part.slice(0, i).trim() === name) {
      try { return decodeURIComponent(part.slice(i + 1).trim()); } catch (e) { return null; }
    }
  }
  return null;
}

function getAuth(req) {
  return readToken(getCookie(req, 'sid'));
}

function setLoginCookie(res, payload) {
  const token = encodeURIComponent(makeToken(payload));
  res.setHeader('Set-Cookie',
    `sid=${token}; Path=/; Max-Age=${MAX_AGE_SEC}; HttpOnly; Secure; SameSite=Lax`);
}

/* ---------- Admin login (separate cookie "asid") ---------- */
function getAdmin(req) {
  const p = readToken(getCookie(req, 'asid'));
  return p && p.admin === true ? p : null;
}

function setAdminCookie(res, payload) {
  const token = encodeURIComponent(makeToken({ ...payload, admin: true }));
  res.append('Set-Cookie',
    `asid=${token}; Path=/; Max-Age=${MAX_AGE_SEC}; HttpOnly; Secure; SameSite=Lax`);
}

function requireAdmin(req, res, next) {
  if (!getAdmin(req)) {
    return res.status(401).json({ error: 'Admin login required' });
  }
  next();
}

module.exports = { getAuth, setLoginCookie, getAdmin, setAdminCookie, requireAdmin };
