// 上上签 · 高级加密：PBKDF2-SHA256 + AES-256-GCM（WebCrypto，纯函数）
import { KDF_DEFAULTS, MIN_PASSWORD_LENGTH } from './constants.js';
import { bytesToB64, b64ToBytes } from './util.js';

function subtle() {
  const s = globalThis.crypto && globalThis.crypto.subtle;
  if (!s) throw new Error('当前环境不支持 WebCrypto');
  return s;
}

export function randomBytes(n) {
  const b = new Uint8Array(n);
  globalThis.crypto.getRandomValues(b);
  return b;
}

/** 由主密码派生 256 位 AES-GCM 密钥（extractable 以便在会话内保存原始密钥） */
export async function deriveKey(password, saltBytes, iterations = KDF_DEFAULTS.iterations) {
  const baseKey = await subtle().importKey(
    'raw',
    new TextEncoder().encode(String(password)),
    'PBKDF2',
    false,
    ['deriveKey']
  );
  return subtle().deriveKey(
    { name: 'PBKDF2', salt: saltBytes, iterations, hash: KDF_DEFAULTS.hash },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    true,
    ['encrypt', 'decrypt']
  );
}

/** 加密任意可 JSON 序列化对象，返回 { v, alg, iv, ct } */
export async function encryptJSON(obj, key) {
  const iv = randomBytes(KDF_DEFAULTS.ivBytes);
  const plain = new TextEncoder().encode(JSON.stringify(obj));
  const ct = await subtle().encrypt({ name: 'AES-GCM', iv, tagLength: 128 }, key, plain);
  return {
    v: 1,
    alg: 'AES-GCM',
    iv: bytesToB64(iv),
    ct: bytesToB64(new Uint8Array(ct))
  };
}

export async function decryptJSON(payload, key) {
  if (!payload || typeof payload.ct !== 'string' || typeof payload.iv !== 'string') {
    throw new Error('密文格式无效');
  }
  const iv = b64ToBytes(payload.iv);
  const ct = b64ToBytes(payload.ct);
  const plain = await subtle().decrypt({ name: 'AES-GCM', iv, tagLength: 128 }, key, ct);
  return JSON.parse(new TextDecoder().decode(plain));
}

export async function makeVerifier(key) {
  return encryptJSON({ zk: 'zangke-verifier', v: 1, t: Date.now() }, key);
}

export async function verifyKey(key, verifier) {
  try {
    const p = await decryptJSON(verifier, key);
    return !!(p && p.zk === 'zangke-verifier');
  } catch {
    return false;
  }
}

/** 创建新的主密钥配置（设置主密码） */
export async function createMaster(password) {
  const salt = randomBytes(KDF_DEFAULTS.saltBytes);
  const iterations = KDF_DEFAULTS.iterations;
  const key = await deriveKey(password, salt, iterations);
  const verifier = await makeVerifier(key);
  const now = Date.now();
  return {
    key,
    master: {
      salt: bytesToB64(salt),
      iterations,
      verifier,
      createdAt: now,
      updatedAt: now
    }
  };
}

/** 用主密码解锁，成功返回 CryptoKey，失败返回 null */
export async function unlockMaster(password, master) {
  if (!master || !master.salt || !master.verifier) return null;
  const salt = b64ToBytes(master.salt);
  const iterations = Number(master.iterations) || KDF_DEFAULTS.iterations;
  const key = await deriveKey(password, salt, iterations);
  const ok = await verifyKey(key, master.verifier);
  return ok ? key : null;
}

export async function exportKeyB64(key) {
  const raw = await subtle().exportKey('raw', key);
  return bytesToB64(new Uint8Array(raw));
}

export async function importKeyB64(b64) {
  const raw = b64ToBytes(b64);
  return subtle().importKey('raw', raw, { name: 'AES-GCM' }, true, ['encrypt', 'decrypt']);
}

/** 粗略的密码强度评估，用于 UI 提示 */
export function passwordStrength(pw) {
  const s = String(pw || '');
  const checks = {
    length: s.length >= MIN_PASSWORD_LENGTH,
    long: s.length >= 12,
    lower: /[a-z]/.test(s),
    upper: /[A-Z]/.test(s),
    digit: /\d/.test(s),
    symbol: /[^A-Za-z0-9]/.test(s)
  };
  let score = 0;
  if (checks.length) score++;
  if (checks.long) score++;
  if ((checks.lower && checks.upper) || (checks.lower && checks.digit) || (checks.upper && checks.digit)) score++;
  if ((checks.symbol ? 1 : 0) + [checks.lower, checks.upper, checks.digit].filter(Boolean).length >= 3) score++;
  score = Math.min(4, score);
  const labels = ['太短', '较弱', '一般', '较强', '很强'];
  return { score, label: labels[score], checks };
}
