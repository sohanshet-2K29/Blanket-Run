// Local-mode authentication: password hashing (scrypt) and HS256 JSON Web Tokens, with no extra dependencies.
// On AWS this whole file is replaced by Amazon Cognito + aws-jwt-verify (see aws-handler.js).
import { scryptSync, randomBytes, timingSafeEqual, createHmac } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const TOKEN_TTL_SECONDS = 12 * 3600;
const dataDir = path.join(path.dirname(fileURLToPath(import.meta.url)), '../data');

export function hashPassword(password) {
  const salt = randomBytes(16);
  return `scrypt$${salt.toString('hex')}$${scryptSync(password, salt, 32).toString('hex')}`;
}
export function verifyPassword(password, stored = '') {
  const [scheme, saltHex, hashHex] = stored.split('$');
  if (scheme !== 'scrypt' || !saltHex || !hashHex) return false;
  const expected = Buffer.from(hashHex, 'hex'), actual = scryptSync(String(password), Buffer.from(saltHex, 'hex'), 32);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

let secret;
function jwtSecret() {
  if (secret) return secret;
  if (process.env.JWT_SECRET) return (secret = process.env.JWT_SECRET);
  const file = path.join(dataDir, '.jwt-secret');
  fs.mkdirSync(dataDir, { recursive: true });
  if (!fs.existsSync(file)) fs.writeFileSync(file, randomBytes(32).toString('hex'), { mode: 0o600 });
  return (secret = fs.readFileSync(file, 'utf8'));
}
const b64 = (x) => Buffer.from(x).toString('base64url');
const sign = (data) => createHmac('sha256', jwtSecret()).update(data).digest('base64url');

export function signToken(user) {
  const now = Math.floor(Date.now() / 1000);
  const head = b64(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const body = b64(JSON.stringify({ sub: user.userId, role: user.role, iat: now, exp: now + TOKEN_TTL_SECONDS }));
  return `${head}.${body}.${sign(`${head}.${body}`)}`;
}
/** Returns the token payload, or null if the signature is wrong, the token is malformed or expired. */
export function verifyToken(token = '') {
  const [head, body, sig] = token.split('.');
  if (!head || !body || !sig) return null;
  const good = Buffer.from(sign(`${head}.${body}`)), given = Buffer.from(sig);
  if (good.length !== given.length || !timingSafeEqual(good, given)) return null;
  try {
    const payload = JSON.parse(Buffer.from(body, 'base64url').toString());
    return payload.exp > Math.floor(Date.now() / 1000) ? payload : null;
  } catch { return null; }
}

// Tiny in-memory brake against password guessing: 5 failures per email per 15 minutes.
const failures = new Map();
export const loginBlocked = (email) => (failures.get(email) || []).filter((t) => Date.now() - t < 15 * 60 * 1000).length >= 5;
export const recordFailure = (email) => failures.set(email, [...(failures.get(email) || []).filter((t) => Date.now() - t < 15 * 60 * 1000), Date.now()]);
export const clearFailures = (email) => failures.delete(email);
