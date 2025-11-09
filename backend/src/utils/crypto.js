// Simple password hashing for room passwords (not user auth)
// In dev we keep it simple; can swap to argon2/bcrypt later.
import crypto from 'crypto';

const SALT_LEN = 16;
const ITER = 100_000;
const KEYLEN = 32;
const DIGEST = 'sha256';

export function hashPassword(plain) {
  const salt = crypto.randomBytes(SALT_LEN);
  const key = crypto.pbkdf2Sync(plain, salt, ITER, KEYLEN, DIGEST);
  return `${ITER}:${salt.toString('hex')}:${key.toString('hex')}`;
}

export function verifyPassword(hash, plain) {
  const [iterStr, saltHex, keyHex] = hash.split(':');
  const iter = Number(iterStr);
  const salt = Buffer.from(saltHex, 'hex');
  const key = Buffer.from(keyHex, 'hex');
  const derived = crypto.pbkdf2Sync(plain, salt, iter, key.length, DIGEST);
  return crypto.timingSafeEqual(key, derived);
}
