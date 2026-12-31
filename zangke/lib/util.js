// 上上签 · 通用工具（纯函数，Service Worker / 页面 / Node 测试均可用）

export function uid() {
  if (globalThis.crypto && typeof globalThis.crypto.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }
  const b = new Uint8Array(16);
  globalThis.crypto.getRandomValues(b);
  return Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
}

export function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function clampText(value, max = 300) {
  if (value == null) return '';
  return String(value).replace(/\s+/g, ' ').trim().slice(0, max);
}

export function isHttpUrl(raw) {
  try {
    const u = new URL(raw);
    return u.protocol === 'http:' || u.protocol === 'https:';
  } catch {
    return false;
  }
}

const TRACKING_PARAMS = new Set([
  'fbclid', 'gclid', 'dclid', 'msclkid', 'mc_cid', 'mc_eid', 'igshid',
  'spm', 'spm_id_from', 'vd_source', 'share_source', 'share_medium',
  'share_plat', 'share_tag', 'share_session_id', 'bbid', 'si', 'feature',
  'ts', 'ref_src', 'ref_url'
]);

/**
 * 规范化 URL，用于去重：
 * - 协议/主机小写，去掉默认端口与末尾的根路径斜杠
 * - 去掉常见跟踪参数（utm_* 等）
 * - 保留 path / 查询参数顺序 / hash（SPA 路由可能依赖 hash）
 */
export function normalizeUrl(raw) {
  if (!raw) return '';
  let u;
  try {
    u = new URL(String(raw).trim());
  } catch {
    return String(raw).trim();
  }
  u.protocol = u.protocol.toLowerCase();
  u.hostname = u.hostname.toLowerCase();
  if ((u.protocol === 'http:' && u.port === '80') || (u.protocol === 'https:' && u.port === '443')) {
    u.port = '';
  }
  const keep = [];
  for (const [k, v] of u.searchParams.entries()) {
    const key = k.toLowerCase();
    if (key.startsWith('utm_') || TRACKING_PARAMS.has(key)) continue;
    keep.push([k, v]);
  }
  u.search = '';
  for (const [k, v] of keep) u.searchParams.append(k, v);
  // 根路径与末尾斜杠统一：/video/1/ 与 /video/1 视为同一地址
  if (u.pathname.length > 1) u.pathname = u.pathname.replace(/\/+$/, '');
  else u.pathname = '/';
  let out = u.toString();
  if (u.pathname === '/' && !u.search && !u.hash) out = out.replace(/\/$/, '');
  return out;
}

export function hostnameOf(raw) {
  try {
    return new URL(raw).hostname.toLowerCase();
  } catch {
    return '';
  }
}

const MULTI_SUFFIXES = new Set([
  'com.cn', 'net.cn', 'org.cn', 'gov.cn', 'edu.cn', 'com.hk', 'com.tw',
  'com.mo', 'co.uk', 'co.jp', 'com.au', 'com.sg', 'co.kr', 'com.br',
  'co.in', 'com.tr', 'com.mx', 'co.nz'
]);

/** 粗略取主域名（eTLD+1），不依赖公共后缀列表，够用即可 */
export function rootDomain(hostname) {
  const host = String(hostname || '').toLowerCase().replace(/\.$/, '');
  if (!host) return '';
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host) || host.includes(':')) return host;
  const parts = host.split('.');
  if (parts.length <= 2) return host;
  const last2 = parts.slice(-2).join('.');
  const last3 = parts.slice(-3).join('.');
  if (MULTI_SUFFIXES.has(last2) && parts.length >= 3) return last3;
  return last2;
}

export function domainInitial(domain) {
  const d = String(domain || '').replace(/^www\./i, '').trim();
  const ch = Array.from(d).find((c) => /[a-z0-9\u4e00-\u9fa5]/i.test(c));
  return (ch || '签').toUpperCase();
}

export function hashHue(str) {
  let h = 0;
  for (let i = 0; i < String(str).length; i++) {
    h = (h * 31 + String(str).charCodeAt(i)) >>> 0;
  }
  return h % 360;
}

export function bytesToB64(bytes) {
  const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let bin = '';
  const chunk = 0x8000;
  for (let i = 0; i < u8.length; i += chunk) {
    bin += String.fromCharCode.apply(null, u8.subarray(i, i + chunk));
  }
  return btoa(bin);
}

export function b64ToBytes(b64) {
  const bin = atob(String(b64 || ''));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export async function blobToDataURL(blob) {
  const buf = new Uint8Array(await blob.arrayBuffer());
  const type = blob.type || 'application/octet-stream';
  return `data:${type};base64,${bytesToB64(buf)}`;
}

export function dataURLToBytes(dataUrl) {
  const s = String(dataUrl || '');
  const idx = s.indexOf(',');
  if (idx < 0) return new Uint8Array(0);
  return b64ToBytes(s.slice(idx + 1));
}

export function dataURLMime(dataUrl) {
  const m = /^data:([^;,]+)/.exec(String(dataUrl || ''));
  return m ? m[1] : 'application/octet-stream';
}

export function bytesToDataURL(bytes, mime = 'image/webp') {
  return `data:${mime};base64,${bytesToB64(bytes)}`;
}

export function formatBytes(n) {
  const v = Number(n) || 0;
  if (v < 1024) return `${v} B`;
  if (v < 1024 * 1024) return `${(v / 1024).toFixed(1)} KB`;
  if (v < 1024 * 1024 * 1024) return `${(v / 1024 / 1024).toFixed(1)} MB`;
  return `${(v / 1024 / 1024 / 1024).toFixed(2)} GB`;
}

export function relativeTime(ts, now = Date.now()) {
  if (!ts) return '';
  const diff = Math.max(0, now - ts);
  const min = Math.floor(diff / 60000);
  if (min < 1) return '刚刚';
  if (min < 60) return `${min} 分钟前`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr} 小时前`;
  const day = Math.floor(hr / 24);
  if (day === 1) return '昨天';
  if (day < 30) return `${day} 天前`;
  const d = new Date(ts);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  const nowY = new Date(now).getFullYear();
  return y === nowY ? `${m}-${dd}` : `${y}-${m}-${dd}`;
}

export function formatClock(ts) {
  if (!ts) return '—';
  const d = new Date(ts);
  const p = (x) => String(x).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

/** 清理用户/自动标签：去空白、去重（忽略大小写）、限制数量与长度 */
export function cleanTags(tags, max = 6, maxLen = 24) {
  const out = [];
  const seen = new Set();
  for (const raw of Array.isArray(tags) ? tags : []) {
    const t = String(raw == null ? '' : raw).replace(/[\s,，;；]+/g, ' ').trim().replace(/^#+/, '');
    if (!t) continue;
    const clipped = Array.from(t).slice(0, maxLen).join('');
    const key = clipped.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clipped);
    if (out.length >= max) break;
  }
  return out;
}

export function splitTagInput(str) {
  return String(str || '')
    .split(/[,，;；\n]+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

/** 标签/分类名的唯一性键：去首尾空白 + 小写（查重与使用计数都用它） */
export function tagKey(name) {
  return String(name == null ? '' : name).trim().toLowerCase();
}

/** 从文本中提取第一个 http(s) 图片地址（「粘贴图片地址」输入用，容忍前后文字与包装符号） */
export function extractImageUrl(text) {
  const m = String(text || '').match(/https?:\/\/[^\s<>"']+/i);
  if (!m) return '';
  let u = m[0];
  u = u.replace(/[.,;:!?。，；：！？]+$/, ''); // 去掉句读尾巴
  if (!u.includes('(') && u.endsWith(')')) u = u.slice(0, -1); // markdown/wiki 包装的右括号
  if (!u.includes('[') && u.endsWith(']')) u = u.slice(0, -1);
  return u;
}

export function isoNow() {
  return new Date().toISOString();
}
