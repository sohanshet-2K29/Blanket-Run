// Local demo API: no AWS account needed. Same router as the Lambda handler.
// Auth endpoints: POST /auth/register, POST /auth/login (returns a signed JWT). Every other route needs `Authorization: Bearer <jwt>`.
import http from 'node:http';
import { readDb, writeDb } from './src/local-store.js';
import { route } from './src/router.js';
import { publicStats, httpError, registerUser, sanitizeUser } from './src/domain.js';
import { hashPassword, verifyPassword, signToken, verifyToken, loginBlocked, recordFailure, clearFailures } from './src/auth.js';

const PORT = Number(process.env.PORT || 4000);
// Any localhost port is allowed by default, so it still works if Vite picks 5174 because 5173 is busy.
const allowOrigin = (o = '') => process.env.ALLOWED_ORIGIN || (/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(o) ? o : 'http://localhost:5173');
const send = (res, status, data) => {
  res.writeHead(status, {
    'Content-Type': 'application/json', 'Access-Control-Allow-Origin': allowOrigin(res.reqOrigin), Vary: 'Origin',
    'Access-Control-Allow-Headers': 'Content-Type,Authorization', 'Access-Control-Allow-Methods': 'GET,POST,PATCH,OPTIONS'
  });
  res.end(JSON.stringify(data));
};
const readBody = (req) => new Promise((resolve, reject) => {
  let raw = '';
  req.on('data', (c) => { raw += c; if (raw.length > 3_000_000) { reject(httpError(413, 'Request too large.')); req.destroy(); } });
  req.on('end', () => { try { resolve(raw ? JSON.parse(raw) : {}); } catch { reject(httpError(400, 'Invalid JSON body.')); } });
});

const server = http.createServer(async (req, res) => {
  res.reqOrigin = req.headers.origin;
  if (req.method === 'OPTIONS') return send(res, 204, {});
  try {
    const path = new URL(req.url, 'http://localhost').pathname.replace(/^\/api/, '');
    const db = readDb();
    if (path === '/health') return send(res, 200, { ok: true, mode: 'local-demo' });
    if (path === '/public/stats') return send(res, 200, { stats: publicStats(db) });

    if (path === '/auth/register' && req.method === 'POST') {
      const b = await readBody(req);
      if (typeof b.password !== 'string' || b.password.length < 8) throw httpError(400, 'Password must be at least 8 characters.');
      const user = registerUser(db, b);
      user.passwordHash = hashPassword(b.password);
      writeDb(db);
      return send(res, 201, { token: signToken(user), user: sanitizeUser(user) });
    }
    if (path === '/auth/login' && req.method === 'POST') {
      const b = await readBody(req);
      const email = String(b.email || '').trim().toLowerCase();
      if (loginBlocked(email)) throw httpError(429, 'Too many failed attempts. Try again in 15 minutes.');
      const u = db.users.find((x) => x.email.toLowerCase() === email);
      if (!u || u.active === false || !verifyPassword(b.password, u.passwordHash)) { recordFailure(email); throw httpError(401, 'Invalid email or password.'); }
      clearFailures(email);
      return send(res, 200, { token: signToken(u), user: sanitizeUser(u) });
    }

    const payload = verifyToken((req.headers.authorization || '').replace(/^Bearer\s+/i, ''));
    const user = payload && db.users.find((x) => x.userId === payload.sub && x.active !== false);
    if (!user) throw httpError(401, 'Your session has expired. Please sign in again.');
    const body = ['POST', 'PATCH'].includes(req.method) ? await readBody(req) : {};
    const out = route(db, user, req.method, path, body);
    if (out.mutated) writeDb(db);
    return send(res, out.status, out.body);
  } catch (e) {
    return send(res, e.statusCode || 500, { message: e.statusCode ? e.message : 'Unexpected server error.' });
  }
});
server.listen(PORT, '127.0.0.1', () => console.log(`Blanket Run local API at http://127.0.0.1:${PORT}/api (local demo mode)`));
