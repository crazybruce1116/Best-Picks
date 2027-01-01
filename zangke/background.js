// 藏 · 后台 Service Worker（module）
// 负责：数据读写、自动标签、截图裁剪、加解密会话、自动锁定、导入导出、同步守护页管理
import {
  APP, DEFAULT_GROUP_ID, ALL_GROUPS, STORAGE_KEYS, SESSION_KEY, DEFAULT_SETTINGS,
  THUMB, TAG_THUMB, AUTO_LOCK_MIN_MINUTES, AUTO_LOCK_MAX_MINUTES,
  MAX_MANUAL_TAGS, MAX_AUTO_TAGS, MAX_TAG_LENGTH, MAX_TAG_CATEGORY_LENGTH, MIN_PASSWORD_LENGTH,
  KDF_DEFAULTS
} from './lib/constants.js';
import * as db from './lib/db.js';
import { suggestTags, knownTagForHost } from './lib/tags.js';
import {
  normalizeUrl, hostnameOf, rootDomain, uid, blobToDataURL, clampText, cleanTags, isHttpUrl, sleep, hashHue, tagKey,
  bytesToB64, b64ToBytes, groupParentId, groupDescendantIds, compareManualItems,
  flattenGroupTree, bookmarkFolderTree
} from './lib/util.js';
import * as zc from './lib/crypto.js';

let settingsCache = null;
let unlockFailures = 0;

// 无痕实例（manifest "incognito": "split"）：Chrome 会为无痕窗口单独启动一份后台与页面，
// IndexedDB 也是独立的内存存储；但实测 chrome.storage.local 与 chrome.storage.session
// 在普通与无痕进程之间都是共享的，直接写会把无痕会话的主密码配置、会话密钥等串到普通窗口。
// 因此无痕实例把“设置 + 会话密钥”改存到独立的 IndexedDB 库 zangke-incognito：
// 与普通窗口完全隔离，且随无痕窗口关闭自动清除、不落盘。
const IS_INCOGNITO = !!(chrome.extension && chrome.extension.inIncognitoContext);

function createIdbKv(dbName, storeName) {
  let dbPromise = null;
  const openDb = () => {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve, reject) => {
      let req;
      try { req = indexedDB.open(dbName, 1); } catch (e) { reject(e); return; }
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(storeName)) db.createObjectStore(storeName);
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error || new Error('IndexedDB 打开失败'));
    }).catch((e) => { dbPromise = null; throw e; });
    return dbPromise;
  };
  const run = async (mode, fn) => {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      let t;
      try { t = db.transaction(storeName, mode); } catch (e) { reject(e); return; }
      const store = t.objectStore(storeName);
      let req = null;
      try { req = fn(store); } catch (e) { reject(e); return; }
      t.oncomplete = () => resolve(req ? req.result : undefined);
      t.onerror = () => reject(t.error || new Error('IndexedDB 事务失败'));
      t.onabort = () => reject(t.error || new Error('IndexedDB 事务中止'));
    });
  };
  // 与 chrome.storage.StorageArea 的 get/set/remove 子集保持同形
  return {
    async get(key) {
      const v = await run('readonly', (st) => st.get(key));
      return v === undefined ? {} : { [key]: v };
    },
    async set(obj) {
      await run('readwrite', (st) => {
        for (const k of Object.keys(obj)) st.put(obj[k], k);
        return null;
      });
    },
    async remove(key) { await run('readwrite', (st) => st.delete(key)); }
  };
}

const settingsArea = IS_INCOGNITO ? createIdbKv('zangke-incognito', 'kv') : chrome.storage.local;
const sessionArea = IS_INCOGNITO ? settingsArea : chrome.storage.session;

function isAllowedIncognitoAccess() {
  return new Promise((resolve) => {
    try {
      chrome.extension.isAllowedIncognitoAccess((allowed) => resolve(!!allowed));
    } catch (e) {
      resolve(false);
    }
  });
}

const session = {
  key: null,
  expiresAt: 0,
  lastTouch: 0,
  timer: null
};

const ready = init().catch((e) => {
  console.error('[上上签] init failed', e);
});

// ---------------------------------------------------------------------------
// 初始化
// ---------------------------------------------------------------------------
async function init() {
  await getSettings();
  await ensureDefaultGroup();
  await restoreSession();
  await migrateGroupEncryption();
  try {
    await chrome.alarms.create('zk-lock-check', { periodInMinutes: 1 });
  } catch (e) {
    console.warn('[上上签] alarm create failed', e);
  }
}

chrome.runtime.onInstalled.addListener((details) => {
  if (details && details.reason === 'install') {
    try { chrome.runtime.openOptionsPage(); } catch {}
  }
});

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm && alarm.name === 'zk-lock-check') {
    ready.then(() => checkExpiry()).catch(() => {});
  }
});

// ---------------------------------------------------------------------------
// 设置
// ---------------------------------------------------------------------------
async function getSettings() {
  if (settingsCache) return settingsCache;
  let saved = {};
  try {
    const raw = await settingsArea.get(STORAGE_KEYS.settings);
    saved = (raw && raw[STORAGE_KEYS.settings]) || {};
  } catch (e) {
    console.warn('[上上签] read settings failed', e);
  }
  const merged = {
    ...DEFAULT_SETTINGS,
    ...saved,
    externalDir: { ...DEFAULT_SETTINGS.externalDir, ...(saved.externalDir || {}) }
  };
  if (!merged.createdAt) {
    merged.createdAt = Date.now();
    try { await settingsArea.set({ [STORAGE_KEYS.settings]: merged }); } catch {}
  }
  settingsCache = merged;
  return merged;
}

async function saveSettings(patch) {
  const current = await getSettings();
  settingsCache = { ...current, ...patch };
  await settingsArea.set({ [STORAGE_KEYS.settings]: settingsCache });
  return settingsCache;
}

function publicSettings(s) {
  return {
    viewMode: s.viewMode,
    sideWidth: s.sideWidth,
    autoLockMinutes: s.autoLockMinutes,
    currentGroupId: s.currentGroupId,
    collectGroupId: s.collectGroupId,
    externalDir: { ...s.externalDir },
    pendingSync: !!s.pendingSync,
    lastSyncAt: s.lastSyncAt || 0,
    rev: s.rev || 0,
    recovery: s.recovery
      ? { has: true, contact: maskContact(s.recovery.contact || ''), updatedAt: s.recovery.updatedAt || 0 }
      : { has: false, contact: '', updatedAt: 0 },
    tip: s.tip ? { at: s.tip.at || 0, tierId: s.tip.tierId || '', tier: s.tip.tier || '', emoji: s.tip.emoji || '', proof: s.tip.proof || '', channel: s.tip.channel || '' } : null
  };
}

// ---------------------------------------------------------------------------
// 加密会话与自动锁定
// ---------------------------------------------------------------------------
async function persistSession() {
  try {
    if (!session.key) {
      await sessionArea.remove(SESSION_KEY);
      return;
    }
    const keyB64 = await zc.exportKeyB64(session.key);
    await sessionArea.set({
      [SESSION_KEY]: { keyB64, expiresAt: session.expiresAt, lastTouch: session.lastTouch }
    });
  } catch (e) {
    console.warn('[上上签] persist session failed', e);
  }
}

async function restoreSession() {
  try {
    const raw = await sessionArea.get(SESSION_KEY);
    const s = raw && raw[SESSION_KEY];
    if (s && s.keyB64 && s.expiresAt > Date.now()) {
      session.key = await zc.importKeyB64(s.keyB64);
      session.expiresAt = s.expiresAt;
      session.lastTouch = s.lastTouch || Date.now();
      scheduleLockTimer();
      return;
    }
    if (s) await sessionArea.remove(SESSION_KEY);
  } catch (e) {
    console.warn('[上上签] restore session failed', e);
  }
  session.key = null;
  session.expiresAt = 0;
  session.lastTouch = 0;
}

function scheduleLockTimer() {
  if (session.timer) clearTimeout(session.timer);
  session.timer = null;
  if (!session.key) return;
  const delay = Math.max(0, session.expiresAt - Date.now());
  session.timer = setTimeout(() => {
    lockNow('timeout').catch(() => {});
  }, Math.min(delay + 30, 2147483000));
}

function getPublicSession(settings) {
  const unlocked = !!session.key && session.expiresAt > Date.now();
  return {
    hasMaster: !!settings.master,
    unlocked,
    expiresAt: unlocked ? session.expiresAt : 0,
    lastTouch: unlocked ? session.lastTouch : 0,
    autoLockMinutes: settings.autoLockMinutes
  };
}

async function checkExpiry() {
  if (session.key && Date.now() >= session.expiresAt) {
    await lockNow('timeout');
    return true;
  }
  return false;
}

async function lockNow(reason = 'manual') {
  const hadKey = !!session.key;
  if (session.timer) {
    clearTimeout(session.timer);
    session.timer = null;
  }
  session.key = null;
  session.expiresAt = 0;
  session.lastTouch = 0;
  try { await sessionArea.remove(SESSION_KEY); } catch {}
  if (hadKey) await broadcastLock(reason);
  return { ok: true, session: getPublicSession(await getSettings()) };
}

async function broadcastLock(reason) {
  try {
    const tabs = await chrome.tabs.query({});
    await Promise.all(tabs.map((t) =>
      chrome.tabs.sendMessage(t.id, { type: 'ZANGKE_LOCKED', reason }).catch(() => {})
    ));
  } catch {}
  try {
    await chrome.runtime.sendMessage({ type: 'ZANGKE_LOCKED', reason });
  } catch {}
}

async function touchSession() {
  if (!session.key) return 0;
  const now = Date.now();
  if (now >= session.expiresAt) {
    await lockNow('timeout');
    return 0;
  }
  const settings = await getSettings();
  session.lastTouch = now;
  session.expiresAt = now + settings.autoLockMinutes * 60000;
  await persistSession();
  scheduleLockTimer();
  return session.expiresAt;
}

async function unlockWithPassword(password) {
  const settings = await getSettings();
  if (!settings.master) return { ok: false, error: '尚未设置主密码' };
  const key = await zc.unlockMaster(password, settings.master);
  if (!key) {
    unlockFailures++;
    await sleep(250 + Math.min(unlockFailures, 6) * 150);
    return { ok: false, error: '密码不正确' };
  }
  unlockFailures = 0;
  const now = Date.now();
  session.key = key;
  session.lastTouch = now;
  session.expiresAt = now + settings.autoLockMinutes * 60000;
  await persistSession();
  scheduleLockTimer();
  return { ok: true };
}

// ---------------------------------------------------------------------------
// 分组
// ---------------------------------------------------------------------------
async function ensureDefaultGroup() {
  const groups = await db.getAllGroups();
  if (!groups.some((g) => g.id === DEFAULT_GROUP_ID)) {
    const roots = groups.filter((g) => !groupParentId(g));
    const minOrder = roots.reduce((m, g) => Math.min(m, g.order || 0), Infinity);
    const order = Number.isFinite(minOrder) ? Math.min(0, minOrder - 1) : 0;
    await db.putGroup({ id: DEFAULT_GROUP_ID, name: '默认分组', parentId: null, order, createdAt: Date.now(), encrypted: false });
  }
}

function sortGroups(groups) {
  return [...groups].sort((a, b) =>
    (a.order || 0) - (b.order || 0) || (a.createdAt || 0) - (b.createdAt || 0)
  );
}

// ---------------------------------------------------------------------------
// 分组层级（0.15.0）
// group.parentId 指向上级分组，null / 缺省 = 顶层；order 为同级排序键。
// 规则：
// - 默认分组（id === 'default'）必须是顶层分组，且始终是排在最前的普通（非加密）分组；
// - 加密分组的下级只能是加密分组（加密属性沿子树生效，见 setGroupEncryption）；
// - 同级排序只在同一 parentId 内比较，order 可重复地分配给不同父级。
// ---------------------------------------------------------------------------
function normalizeGroup(g) {
  return { ...g, parentId: groupParentId(g) };
}

/**
 * 规范顶层分组顺序与默认身份：
 * - 顶层第一个分组必须是普通分组；若第一个是加密分组，把最靠前的普通分组提到最前；
 * - 'default' 身份交给调整后最靠前的普通分组（通过 id 互换，返回 oldId→newId / newId→oldId 映射）。
 * 会就地修改 roots 数组元素（返回重排/重编号后的新对象）。
 */
function normalizeRootIdentity(roots, now) {
  const renames = new Map();
  if (!roots.length) return renames;
  // 顶层首位必须是普通分组
  if (roots[0].encrypted) {
    const plainIdx = roots.findIndex((g) => !g.encrypted);
    if (plainIdx > 0) {
      const [plain] = roots.splice(plainIdx, 1);
      roots.unshift(plain);
    }
  }
  const owner = !roots[0].encrypted ? roots[0] : null;
  if (owner && owner.id !== DEFAULT_GROUP_ID) {
    const defIdx = roots.findIndex((g) => g.id === DEFAULT_GROUP_ID);
    if (defIdx >= 0) {
      const oldOwnerId = owner.id;
      const oldDef = roots[defIdx];
      roots[0] = { ...owner, id: DEFAULT_GROUP_ID };
      roots[defIdx] = { ...oldDef, id: oldOwnerId };
      renames.set(oldOwnerId, DEFAULT_GROUP_ID);
      renames.set(DEFAULT_GROUP_ID, oldOwnerId);
    }
  }
  for (let i = 0; i < roots.length; i++) {
    roots[i] = { ...roots[i], parentId: null, order: i + 1, updatedAt: now };
  }
  return renames;
}

/**
 * 把分组 id 变更映射同步到下级分组的 parentId、条目 groupId 与设置；
 * 返回最终应写入的全部分组数组（根分组 + 未受影响的其它分组）。
 */
async function finalizeGroupRenames(groups, rootsFinal, renames, now) {
  const rootIds = new Set(rootsFinal.map((g) => g.id));
  const nested = groups
    .filter((g) => g.parentId && !rootIds.has(g.id))
    .map((g) => {
      const np = renames.get(g.parentId);
      return np ? { ...g, parentId: np, updatedAt: now } : g;
    });
  if (renames.size) {
    const items = await db.getAllItems();
    const moved = [];
    for (const it of items) {
      const ng = renames.get(it.groupId);
      if (ng) moved.push({ ...it, groupId: ng });
    }
    if (moved.length) await db.putItems(moved);
    const s = await getSettings();
    const patch = {};
    if (renames.has(s.currentGroupId)) patch.currentGroupId = renames.get(s.currentGroupId);
    if (renames.has(s.collectGroupId)) patch.collectGroupId = renames.get(s.collectGroupId);
    if (Object.keys(patch).length) await saveSettings(patch);
  }
  return [...rootsFinal, ...nested];
}

// 自定义标签按创建顺序排列（同名按名称稳定排序）
function sortTags(tags) {
  return [...tags].sort((a, b) =>
    (a.createdAt || 0) - (b.createdAt || 0) || String(a.name || '').localeCompare(String(b.name || ''))
  );
}

function sortTagCategories(cats) {
  return [...cats].sort((a, b) =>
    (a.createdAt || 0) - (b.createdAt || 0) || String(a.name || '').localeCompare(String(b.name || ''))
  );
}

// ---------------------------------------------------------------------------
// 缩略图（16:9）与页面截图
// ---------------------------------------------------------------------------
async function makePlaceholderThumb(domain, title) {
  try {
    const W = THUMB.width;
    const H = THUMB.height;
    const canvas = new OffscreenCanvas(W, H);
    const ctx = canvas.getContext('2d');
    const g = ctx.createLinearGradient(0, 0, W, H);
    // 0.11.0 占位图配色：深祖母绿底 + 香槟金高光（与暖白 / 祖母绿 / 香槟金主题一致）
    g.addColorStop(0, '#1F5A49');
    g.addColorStop(0.55, '#184A3C');
    g.addColorStop(1, '#0E2C22');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);

    // 香槟金细线装饰
    ctx.strokeStyle = 'rgba(201, 168, 108, 0.42)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(34, H - 62);
    ctx.lineTo(W - 34, H - 62);
    ctx.stroke();

    ctx.globalAlpha = 0.12;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(W * 0.82, H * 0.16, 112, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(W * 0.16, H * 0.98, 92, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;

    ctx.fillStyle = 'rgba(248, 246, 240, 0.96)';
    ctx.textBaseline = 'middle';
    ctx.font = '700 92px -apple-system, "PingFang SC", "Helvetica Neue", Arial, sans-serif';
    const letter = (Array.from(String(domain || '签').replace(/^www\./i, ''))[0] || '签').toUpperCase();
    ctx.fillText(letter, 34, H / 2 - 4);

    ctx.font = '500 18px -apple-system, "PingFang SC", "Helvetica Neue", Arial, sans-serif';
    ctx.fillStyle = 'rgba(201, 168, 108, 0.92)';
    ctx.fillText(String(domain || title || '签').slice(0, 34), 36, H - 36);

    const blob = await canvas.convertToBlob({ type: 'image/webp', quality: 0.8 });
    return await blobToDataURL(blob);
  } catch (e) {
    console.warn('[上上签] placeholder thumb failed', e);
    return null;
  }
}

async function captureShot(windowId, rect, viewport) {
  let wid = windowId;
  if (wid == null) {
    const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
    wid = tab && tab.windowId;
  }
  if (wid == null) throw new Error('找不到当前窗口');
  const dataUrl = await chrome.tabs.captureVisibleTab(wid, { format: 'jpeg', quality: 90 });
  const blob = await (await fetch(dataUrl)).blob();
  const bitmap = await createImageBitmap(blob);
  const sw = bitmap.width;
  const sh = bitmap.height;
  const ratio = THUMB.width / THUMB.height;

  // 可选：只裁页面上的封面元素区域（视口 CSS 坐标 → 截图设备像素）
  let region = null;
  if (rect && viewport && viewport.w > 0 && viewport.h > 0 && rect.w >= 40 && rect.h >= 30) {
    const kx = sw / viewport.w;
    const ky = sh / viewport.h;
    const x = Math.max(0, Math.round(rect.x * kx));
    const y = Math.max(0, Math.round(rect.y * ky));
    const w = Math.min(sw - x, Math.round(rect.w * kx));
    const h = Math.min(sh - y, Math.round(rect.h * ky));
    if (x >= 0 && y >= 0 && w >= 60 && h >= 40) region = { x, y, w, h };
  }

  let sx, sy, cw, ch;
  if (region) {
    if (region.w / region.h > ratio) {
      ch = region.h;
      cw = Math.round(region.h * ratio);
    } else {
      cw = region.w;
      ch = Math.round(region.w / ratio);
    }
    sx = region.x + Math.round((region.w - cw) / 2);
    sy = region.y + Math.round((region.h - ch) / 2);
  } else {
    cw = sw;
    ch = Math.round(sw / ratio);
    if (ch > sh) {
      ch = sh;
      cw = Math.round(sh * ratio);
    }
    sx = Math.round((sw - cw) / 2);
    sy = 0; // 从顶部开始裁，保留页面标题区
  }
  const canvas = new OffscreenCanvas(THUMB.width, THUMB.height);
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bitmap, sx, sy, cw, ch, 0, 0, THUMB.width, THUMB.height);
  if (typeof bitmap.close === 'function') bitmap.close();
  const out = await canvas.convertToBlob({ type: 'image/webp', quality: THUMB.quality });
  return await blobToDataURL(out);
}

// 把任意位图裁成 16:9、缩放到指定尺寸的 WebP data URL（封面图与截图共用；标签缩略图传 TAG_THUMB）
async function bitmapToThumb(bitmap, size = THUMB) {
  const ratio = size.width / size.height;
  let cw = bitmap.width;
  let ch = Math.round(cw / ratio);
  if (ch > bitmap.height) {
    ch = bitmap.height;
    cw = Math.round(ch * ratio);
  }
  const sx = Math.round((bitmap.width - cw) / 2);
  const sy = Math.round((bitmap.height - ch) * 0.4); // 略偏上，避免裁掉封面标题区
  const canvas = new OffscreenCanvas(size.width, size.height);
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bitmap, sx, sy, cw, ch, 0, 0, size.width, size.height);
  const out = await canvas.convertToBlob({ type: 'image/webp', quality: size.quality });
  return await blobToDataURL(out);
}

// 图标类来源（站点 logo / favicon / 方形徽标）：接近正方且尺寸不大。
// 这类图直接按 16:9 裁切会被放大到占满整个图框，需要单独处理。
function isIconBitmap(bmp) {
  const w = bmp && bmp.width ? bmp.width : 0;
  const h = bmp && bmp.height ? bmp.height : 0;
  if (!w || !h) return false;
  const long = Math.max(w, h);
  const short = Math.min(w, h);
  if (long > 512) return false;
  return short / long >= 0.72;
}

// 图标类封面：底图用图标放大模糊铺满，图标本体居中、最高占图框高度 80%
async function iconToThumb(bitmap, size = THUMB) {
  const W = size.width;
  const H = size.height;
  const canvas = new OffscreenCanvas(W, H);
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  // 底：放大到铺满 16:9 再模糊，底色与图标色调一致（模糊半径随画布尺寸缩放）
  const blurPx = Math.max(8, Math.round(28 * (W / THUMB.width)));
  try { ctx.filter = `blur(${blurPx}px) saturate(1.05)`; } catch (e) { /* 老环境忽略 */ }
  const ratio = W / H;
  let cw = bitmap.width;
  let ch = cw / ratio;
  if (ch < bitmap.height) { ch = bitmap.height; cw = ch * ratio; }
  ctx.drawImage(bitmap, (W - cw) / 2, (H - ch) / 2, cw, ch);
  ctx.filter = 'none';
  ctx.fillStyle = 'rgba(5, 8, 22, 0.42)';
  ctx.fillRect(0, 0, W, H);
  // 图标居中，等比缩放到不超过「宽 86% × 高 80%」的框内（方形图标即占满 80% 高）
  const maxW = Math.round(W * 0.86);
  const maxH = Math.round(H * 0.8);
  const k = Math.min(maxW / bitmap.width, maxH / bitmap.height);
  const iw = Math.max(1, Math.round(bitmap.width * k));
  const ih = Math.max(1, Math.round(bitmap.height * k));
  ctx.drawImage(bitmap, Math.round((W - iw) / 2), Math.round((H - ih) / 2), iw, ih);
  const out = await canvas.convertToBlob({ type: 'image/webp', quality: size.quality });
  return await blobToDataURL(out);
}

// 0.14.5：联网抓取开关——扩展默认只有 activeTab（无 host_permissions），后台跨域 fetch 会被 CORS 拦截并在
//   扩展错误页留下报错。改为可选权限：用户在设置页「导入导出 → 联网补全」主动授权 http/https 后才联网抓取；
//   未授权时直接跳过抓取（用占位缩略图 / 原书签标题），不再产生跨域报错。
async function canFetchRemote() {
  try {
    const ok = await chrome.permissions.contains({ origins: ['http://*/*', 'https://*/*'] });
    return !!ok;
  } catch (e) { return false; }
}

// 后台直接下载封面图并转成缩略图（需联网补全已授权，否则直接跳过）
async function fetchCoverThumb(url, timeoutMs = 4500) {
  const u = String(url || '').trim();
  if (!u) return null;
  if (!/^https?:\/\//i.test(u) && !/^data:image\//i.test(u)) return null;
  // 0.14.5：远程图片需联网补全授权；data URL 为本地数据，无需授权
  if (/^https?:\/\//i.test(u) && !(await canFetchRemote())) return null;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    let blob;
    if (/^data:image\//i.test(u)) {
      blob = await (await fetch(u)).blob();
    } else {
      const res = await fetch(u, { credentials: 'omit', referrerPolicy: 'no-referrer', signal: ctrl.signal });
      if (!res || !res.ok) return null;
      blob = await res.blob();
    }
    if (!blob || blob.size < 256 || blob.size > 20 * 1024 * 1024) return null;
    const type = String(blob.type || '').toLowerCase();
    if (type.includes('svg') || type.includes('html') || type.includes('text/')) return null;
    const bmp = await createImageBitmap(blob);
    try {
      if (!bmp || bmp.width < 48 || bmp.height < 48) return null;
      if (isIconBitmap(bmp)) return { thumb: await iconToThumb(bmp), icon: true };
      return { thumb: await bitmapToThumb(bmp), icon: false };
    } finally {
      if (typeof bmp.close === 'function') bmp.close();
    }
  } catch (e) {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

// 兼容旧接口：提取页面信息（实际逻辑在 lib/extract.js，注入后调用全局函数）
function extractPageInfoInPage() {
  return typeof globalThis.__zangkeExtractPageInfo === 'function' ? globalThis.__zangkeExtractPageInfo() : null;
}

// ---------------------------------------------------------------------------
// 点击扩展图标：注入 / 开关抽屉
// ---------------------------------------------------------------------------
chrome.action.onClicked.addListener((tab) => {
  handleActionClick(tab).catch((e) => console.error('[上上签] action click failed', e));
});

function classifyTabFailure(t, err) {
  const url = String((t && t.url) || '').trim();
  const status = (t && t.status) || 'complete';
  if (!url || /^about:blank$/i.test(url)) return 'blank';
  if (/^chrome:\/\/(newtab|new-tab-page)(\/|$)/i.test(url)) return 'newtab';
  if (/^(chrome|chrome-extension|edge|devtools|view-source|about):/i.test(url)
    || /^https?:\/\/(chrome\.google\.com\/webstore|chromewebstore\.google\.com)/i.test(url)
    || /\.pdf(\?|#|$)/i.test(url)) return 'restricted';
  if (status === 'loading') return 'loading';
  const msg = String((err && err.message) || '');
  if (/chrome:\/\/ URL|not allowed to access|Cannot access contents/i.test(msg)) return 'restricted';
  return 'other';
}

async function waitForTabComplete(tabId, timeout = 4000) {
  const until = Date.now() + timeout;
  while (Date.now() < until) {
    try {
      const cur = await chrome.tabs.get(tabId);
      if (cur.status === 'complete') return cur;
    } catch (e) { return null; }
    await sleep(160);
  }
  try { return await chrome.tabs.get(tabId); } catch (e) { return null; }
}

async function handleActionClick(tab) {
  await ready;
  let t = tab;
  if (!t || !t.id) {
    const list = await chrome.tabs.query({ active: true, currentWindow: true });
    t = list[0];
  }
  if (!t || !t.id) return;
  const tabId = t.id;

  // 页面仍在加载时先等待（Google、慢网、SPA 首屏等都能正常收藏）
  if (t.status === 'loading') {
    t = (await waitForTabComplete(tabId, 4500)) || t;
  }

  let pong = null;
  try {
    pong = await chrome.tabs.sendMessage(tabId, { type: 'ZANGKE_PING' });
  } catch {}

  if (pong && pong.alive) {
    if (pong.open) {
      try { await chrome.tabs.sendMessage(tabId, { type: 'ZANGKE_TOGGLE' }); } catch {}
      return;
    }
  } else {
    let injected = false;
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        await chrome.scripting.executeScript({ target: { tabId }, files: ['lib/extract.js', 'content.js'] });
        injected = true;
        break;
      } catch (e) {
        if (attempt === 2) {
          await openFallbackWindow(classifyTabFailure(t, e), tabId);
          return;
        }
        await sleep(260);
        try { t = await chrome.tabs.get(tabId); } catch (err) { break; }
      }
    }
    if (!injected) { await openFallbackWindow(classifyTabFailure(t), tabId); return; }
  }

  // 抽屉尚未打开：先取页面信息与干净截图，再通知 content script 打开
  let pageInfo = null;
  try {
    await chrome.scripting.executeScript({ target: { tabId }, files: ['lib/extract.js'] });
    const res = await chrome.scripting.executeScript({ target: { tabId }, func: extractPageInfoInPage });
    pageInfo = res && res[0] ? res[0].result : null;
  } catch {}
  if (!pageInfo || !pageInfo.url) {
    pageInfo = { url: t.url || '', title: t.title || '', description: '', siteName: '', covers: [], cover: '', coverRect: null, viewport: null };
  }

  let shot = null;
  try {
    shot = await captureShot(t.windowId);
  } catch (e) {
    shot = null;
  }

  const msg = { type: 'ZANGKE_TOGGLE', pageInfo, shot, incognito: IS_INCOGNITO };
  try {
    await chrome.tabs.sendMessage(tabId, msg);
  } catch (e) {
    await sleep(80);
    try {
      await chrome.tabs.sendMessage(tabId, msg);
    } catch {
      await openFallbackWindow(classifyTabFailure(t, e), tabId);
    }
  }
}

async function fallbackGeometry() {
  const width = 440;
  try {
    const [win, displays] = await Promise.all([chrome.windows.getCurrent(), chrome.system.display.getInfo()]);
    const b = win.bounds || {};
    const d = displays.find((x) => x.bounds
      && b.left >= x.bounds.left - 2 && b.left < x.bounds.left + x.bounds.width
      && b.top >= x.bounds.top - 2 && b.top < x.bounds.top + x.bounds.height)
      || displays[0];
    if (d && d.bounds) {
      return {
        type: 'popup',
        left: d.bounds.left + d.bounds.width - width,
        top: d.bounds.top,
        width,
        height: d.bounds.height
      };
    }
  } catch (e) { /* 退回默认尺寸，由 fallback.js 自行贴右 */ }
  return { type: 'popup', width, height: 640 };
}

async function openFallbackWindow(reason = 'other', tabId = 0) {
  try {
    const geom = await fallbackGeometry();
    const url = chrome.runtime.getURL('fallback.html') + '?reason=' + encodeURIComponent(reason) + '&tabId=' + encodeURIComponent(String(tabId));
    await chrome.windows.create({ ...geom, url, focused: true });
  } catch (e) {
    console.error('[上上签] open fallback failed', e);
  }
}

// ---------------------------------------------------------------------------
// 数据视图 / 状态
// ---------------------------------------------------------------------------
function lockedView(item) {
  return {
    id: item.id,
    groupId: item.groupId,
    secret: true,
    locked: true,
    title: '加密内容',
    url: '',
    description: '',
    tags: [],
    thumb: null,
    createdAt: item.createdAt,
    updatedAt: item.updatedAt,
    order: typeof item.order === 'number' ? item.order : null
  };
}

async function toViewItem(item) {
  if (!item.secret) return { ...item };
  if (session.key) {
    try {
      const p = await zc.decryptJSON(item.cipher, session.key);
      return {
        id: item.id,
        groupId: item.groupId,
        secret: true,
        locked: false,
        createdAt: item.createdAt,
        updatedAt: item.updatedAt,
        url: p.url || '',
        title: p.title || '',
        description: p.description || '',
        tags: Array.isArray(p.tags) ? p.tags : [],
        thumb: p.thumb || null,
        order: typeof item.order === 'number' ? item.order : null
      };
    } catch (e) {
      // 解密失败（密钥不匹配/密文损坏）时按锁定占位返回
    }
  }
  return lockedView(item);
}

function computeStats(rawItems, rawGroups, settings, rawTags) {
  let secret = 0;
  let localBytes = 0;
  for (const i of rawItems) {
    if (i.secret) {
      secret++;
      localBytes += ((i.cipher && i.cipher.ct) || '').length * 0.75 + 200;
    } else {
      localBytes += ((i.thumb || '').length || 0) * 0.75 + (i.title || '').length + (i.url || '').length + 200;
    }
  }
  for (const t of rawTags || []) {
    localBytes += ((t.thumb || '').length || 0) * 0.75; // 标签缩略图也计入本地占用
  }
  return {
    total: rawItems.length,
    secret,
    groups: rawGroups.length,
    tags: (rawTags || []).length,
    localBytes: Math.round(localBytes),
    pendingSync: !!settings.pendingSync,
    lastSyncAt: settings.lastSyncAt || 0,
    rev: settings.rev || 0
  };
}

async function buildState() {
  await checkExpiry();
  const [rawItems, rawGroups, rawTags, settings] = await Promise.all([
    db.getAllItems(),
    db.getAllGroups(),
    db.getAllTags(),
    getSettings()
  ]);
  const items = await Promise.all(rawItems.map(toViewItem));
  items.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  return {
    ok: true,
    app: APP,
    incognito: IS_INCOGNITO,
    items,
    groups: sortGroups(rawGroups),
    tags: sortTags(rawTags),
    settings: publicSettings(settings),
    session: getPublicSession(settings),
    stats: computeStats(rawItems, rawGroups, settings, rawTags)
  };
}

async function afterDataChange({ bumpRev = true } = {}) {
  const s = await getSettings();
  const patch = {};
  if (bumpRev) patch.rev = (s.rev || 0) + 1;
  patch.pendingSync = !!s.externalDir.enabled;
  await saveSettings(patch);
  await notifyDataChanged();
}

async function notifyDataChanged() {
  try {
    await chrome.runtime.sendMessage({ type: 'ZANGKE_DATA_CHANGED' });
  } catch {}
  // 0.15.0：同时通知各标签页里的抽屉脚本，管理界面与插件界面的分组/收藏改动即时同步
  try {
    const tabs = await chrome.tabs.query({});
    await Promise.all(tabs.map((t) =>
      chrome.tabs.sendMessage(t.id, { type: 'ZANGKE_DATA_CHANGED' }).catch(() => {})
    ));
  } catch {}
}

// ---------------------------------------------------------------------------
// 分组级加密：加密属性属于文件夹，文件夹内所有页面自动加密/解密
// ---------------------------------------------------------------------------
const SECRET_GROUP_NAME = '私密';

async function makeCipher(plain) {
  return zc.encryptJSON(plain, session.key);
}

async function decryptRecord(item) {
  try {
    return await zc.decryptJSON(item.cipher, session.key);
  } catch (e) {
    return null;
  }
}

function plainRecord(plain, groupId, id = uid(), createdAt = Date.now()) {
  const url = String(plain.url || '');
  return {
    id,
    groupId,
    secret: false,
    url,
    normUrl: normalizeUrl(url),
    title: clampText(plain.title, 300) || hostnameOf(url) || url,
    description: clampText(plain.description, 500),
    tags: cleanTags(plain.tags || [], MAX_MANUAL_TAGS, 24),
    thumb: typeof plain.thumb === 'string' && plain.thumb.startsWith('data:image/') ? plain.thumb : null,
    createdAt,
    updatedAt: createdAt
  };
}

async function findOrCreateEncryptedGroup(groups, preferredName = SECRET_GROUP_NAME) {
  let g = groups.find((x) => x.encrypted);
  if (g) return { group: g, created: false };
  const name = preferredName || SECRET_GROUP_NAME;
  let n = name;
  let i = 2;
  while (groups.some((x) => x.name.toLowerCase() === n.toLowerCase())) n = `${name} ${i++}`;
  g = { id: uid(), name: n, order: groups.reduce((m, x) => Math.max(m, x.order || 0), 0) + 1, createdAt: Date.now(), encrypted: true };
  await db.putGroup(g);
  return { group: g, created: true };
}

// 旧版「单页加密」数据迁移：把不在加密分组里的加密条目归入「私密」加密分组
async function migrateGroupEncryption() {
  const [groups, items] = await Promise.all([db.getAllGroups(), db.getAllItems()]);
  const encryptedIds = new Set(groups.filter((g) => g.encrypted).map((g) => g.id));
  const orphans = items.filter((i) => i.secret && !encryptedIds.has(i.groupId));
  if (orphans.length && session.key) {
    const { group } = await findOrCreateEncryptedGroup(groups);
    for (const it of orphans) {
      await db.putItem({ ...it, groupId: group.id });
    }
  }
  // 加密分组里若混入普通条目（例如导入），在已解锁时补加密
  if (encryptedIds.size && session.key) {
    for (const it of items) {
      if (it.secret || !encryptedIds.has(it.groupId)) continue;
      const cipher = await makeCipher({
        url: it.url || '', title: it.title || '', description: it.description || '',
        tags: it.tags || [], thumb: it.thumb || null
      });
      await db.putItem({ id: it.id, groupId: it.groupId, secret: true, cipher, createdAt: it.createdAt, updatedAt: it.updatedAt });
    }
  }
}

// ---------------------------------------------------------------------------
// 收藏条目
// ---------------------------------------------------------------------------
async function addItem(payload = {}) {
  await checkExpiry();
  const settings = await getSettings();
  const url = String(payload.url || '').trim();
  if (!isHttpUrl(url)) return { ok: false, error: '仅支持收藏 http / https 网页' };
  const title = clampText(payload.title, 300) || hostnameOf(url) || url;
  const description = clampText(payload.description, 500);
  const siteName = clampText(payload.siteName, 60);
  const thumbIn = typeof payload.thumb === 'string' && payload.thumb.startsWith('data:image/') ? payload.thumb : null;
  const host = hostnameOf(url);
  let groups = await db.getAllGroups();
  let target = groups.find((g) => g.id === payload.groupId) || groups.find((g) => g.id === DEFAULT_GROUP_ID);
  // 加密只由分组决定：点击「加密收藏」时若当前分组未加密，自动落到加密分组
  if (payload.secret && target && !target.encrypted) {
    if (!session.key) return { ok: false, code: 'LOCKED', error: '加密内容已锁定，请先解锁' };
    const found = await findOrCreateEncryptedGroup(groups);
    target = found.group;
    groups = await db.getAllGroups();
  }
  const groupId = target ? target.id : DEFAULT_GROUP_ID;
  const secret = !!(target && target.encrypted);
  const now = Date.now();
  const normUrl = normalizeUrl(url);
  const all = await db.getAllItems();

  if (secret) {
    if (!session.key) return { ok: false, code: 'LOCKED', error: '加密内容已锁定，请先解锁' };
    // 同一加密分组内按 URL 去重（更新而非重复收藏）
    let existing = null;
    for (const i of all) {
      if (!i.secret || i.groupId !== groupId) continue;
      const p = await decryptRecord(i);
      if (p && (normalizeUrl(p.url || '') === normUrl || p.url === url)) { existing = { item: i, plain: p }; break; }
    }
    const tags = suggestTags({ url, title, description, siteName });
    const plain = {
      url,
      title,
      description,
      tags,
      thumb: thumbIn || (existing && existing.plain.thumb) || await makePlaceholderThumb(host, title)
    };
    const cipher = await makeCipher(plain);
    const item = existing
      ? { ...existing.item, cipher, updatedAt: now }
      : { id: uid(), groupId, secret: true, cipher, createdAt: now, updatedAt: now };
    await db.putItem(item);
    await afterDataChange();
    return { ok: true, updated: !!existing, item: await toViewItem(item), state: await buildState() };
  }

  const existing = all.find((i) => !i.secret && i.groupId === groupId && (i.normUrl === normUrl || normalizeUrl(i.url) === normUrl))
    || all.find((i) => !i.secret && (i.normUrl === normUrl || normalizeUrl(i.url) === normUrl));
  if (existing) {
    const updated = {
      ...existing,
      url,
      normUrl,
      title,
      description,
      thumb: thumbIn || existing.thumb || await makePlaceholderThumb(host, title),
      groupId,
      updatedAt: now
    };
    await db.putItem(updated);
    await afterDataChange();
    return { ok: true, updated: true, item: await toViewItem(updated), state: await buildState() };
  }

  const tags = suggestTags({ url, title, description, siteName });
  const item = {
    id: uid(),
    groupId,
    secret: false,
    url,
    normUrl,
    title,
    description,
    tags,
    thumb: thumbIn || await makePlaceholderThumb(host, title),
    createdAt: now,
    updatedAt: now
  };
  await db.putItem(item);
  await afterDataChange();
  return { ok: true, updated: false, item: await toViewItem(item), state: await buildState() };
}

async function updateItem({ id, patch = {} }) {
  await checkExpiry();
  const item = await db.getItem(id);
  if (!item) return { ok: false, error: '收藏不存在' };
  const groups = await db.getAllGroups();
  const groupId = patch.groupId && groups.some((g) => g.id === patch.groupId) ? patch.groupId : item.groupId;
  const targetEnc = !!(groups.find((g) => g.id === groupId) || {}).encrypted;
  const now = Date.now();

  // 读取当前明文（加密条目需先解密）
  let plain = null;
  if (item.secret) {
    if (!session.key) return { ok: false, code: 'LOCKED', error: '请先解锁' };
    plain = await decryptRecord(item);
    if (!plain) return { ok: false, error: '解密失败' };
  } else {
    plain = {
      url: item.url || '',
      title: item.title || '',
      description: item.description || '',
      tags: item.tags || [],
      thumb: item.thumb || null
    };
  }
  if (typeof patch.title === 'string') plain.title = clampText(patch.title, 300) || plain.title;
  if (typeof patch.description === 'string') plain.description = clampText(patch.description, 500);
  if (Array.isArray(patch.tags)) plain.tags = cleanTags(patch.tags, MAX_MANUAL_TAGS, 24);

  if (targetEnc) {
    const updated = { ...item, groupId, secret: true, cipher: await makeCipher(plain), updatedAt: now };
    if (groupId !== item.groupId) delete updated.order;
    await db.putItem(updated);
    await afterDataChange();
    return { ok: true, item: await toViewItem(updated), state: await buildState() };
  }
  const rec = plainRecord(plain, groupId, item.id, item.createdAt);
  // 0.15.1：编辑时保留手动排序；移动到其它分组后不再带原 order（在新分组显示在最上方）
  const updated = { ...rec, updatedAt: now, ...(groupId === item.groupId && typeof item.order === 'number' ? { order: item.order } : {}) };
  await db.putItem(updated);
  await afterDataChange();
  return { ok: true, item: await toViewItem(updated), state: await buildState() };
}

async function setGroupEncryption({ id, encrypted }) {
  await checkExpiry();
  const groups = (await db.getAllGroups()).map(normalizeGroup);
  const g = groups.find((x) => x.id === id);
  if (!g) return { ok: false, error: '分组不存在' };
  const want = !!encrypted;
  // 0.15.0：加密属性沿子树生效——加密分组时连同全部下级分组一起加密；取消加密时整棵子树一起解密。
  const descIds = groupDescendantIds(groups, id);
  const subtree = groups.filter((x) => x.id === id || descIds.has(x.id));
  if (subtree.every((x) => !!x.encrypted === want)) return { ok: true, state: await buildState() };
  if (!session.key) return { ok: false, code: 'LOCKED', error: '请先解锁后再更改分组加密状态' };
  const ids = new Set(subtree.map((x) => x.id));
  const items = (await db.getAllItems()).filter((i) => ids.has(i.groupId));
  for (const it of items) {
    if (want && !it.secret) {
      const cipher = await makeCipher({
        url: it.url || '', title: it.title || '', description: it.description || '',
        tags: it.tags || [], thumb: it.thumb || null
      });
      await db.putItem({ id: it.id, groupId: it.groupId, secret: true, cipher, createdAt: it.createdAt, updatedAt: it.updatedAt, ...(typeof it.order === 'number' ? { order: it.order } : {}) });
    } else if (!want && it.secret) {
      const plain = await decryptRecord(it);
      if (!plain) return { ok: false, error: '部分加密内容解密失败，已中止' };
      const rec = plainRecord(plain, it.groupId, it.id, it.createdAt);
      await db.putItem({ ...rec, updatedAt: it.updatedAt, ...(typeof it.order === 'number' ? { order: it.order } : {}) });
    }
  }
  const now = Date.now();
  await db.putGroups(subtree.map((x) => ({ ...x, encrypted: want, updatedAt: now })));
  await afterDataChange();
  return { ok: true, state: await buildState() };
}

async function deleteItem(id) {
  await checkExpiry();
  const item = await db.getItem(id);
  if (!item) return { ok: false, error: '收藏不存在' };
  await db.deleteItem(id);
  await afterDataChange();
  return { ok: true, deleted: [item], state: await buildState() };
}

// ---------------------------------------------------------------------------
// 分组 CRUD
// ---------------------------------------------------------------------------
async function addGroup(name, encrypted = false, parentId = null) {
  const n = clampText(name, 20);
  if (!n) return { ok: false, error: '请输入分组名称' };
  const groups = (await db.getAllGroups()).map(normalizeGroup);
  let parent = null;
  if (parentId) {
    parent = groups.find((g) => g.id === parentId) || null;
    if (!parent) return { ok: false, error: '上级分组不存在' };
  }
  // 加密分组的下级分组必须是加密分组：自动继承上级的加密属性
  const wantEnc = !!(encrypted || (parent && parent.encrypted));
  if (wantEnc && !(await getSettings()).master) return { ok: false, code: 'NO_MASTER', error: '请先设置主密码再创建加密分组' };
  if (groups.some((g) => g.name.toLowerCase() === n.toLowerCase())) return { ok: false, error: '已存在同名分组' };
  const pid = parent ? parent.id : null;
  const order = groups
    .filter((g) => (g.parentId || null) === pid)
    .reduce((m, g) => Math.max(m, g.order || 0), 0) + 1;
  const group = { id: uid(), name: n, parentId: pid, order, createdAt: Date.now(), encrypted: wantEnc };
  await db.putGroup(group);
  await afterDataChange();
  return { ok: true, group, state: await buildState() };
}

async function reorderGroups(orderedIds) {
  if (!Array.isArray(orderedIds) || !orderedIds.length) return { ok: false, error: '排序参数无效' };
  const groups = (await db.getAllGroups()).map(normalizeGroup);
  const map = new Map(groups.map((g) => [g.id, g]));
  // 0.15.0：只对顶层分组排序；下级分组的移动 / 排序走 ZANGKE_MOVE_GROUP
  const roots = sortGroups(groups.filter((g) => !g.parentId));
  const seen = new Set();
  const ordered = [];
  for (const id of orderedIds) {
    const g = map.get(id);
    if (!g || seen.has(id) || g.parentId) continue;
    seen.add(id);
    ordered.push(g);
  }
  // 传入的 id 全部无效时拒绝（避免误把全部分组重置为默认顺序）
  if (!ordered.length) return { ok: false, error: '排序参数无效' };
  // 把未拖到的顶层分组按原 order 接在后面
  const rest = roots.filter((g) => !seen.has(g.id));
  const now = Date.now();
  const finalRoots = [...ordered, ...rest];
  // 默认分组的身份（id === 'default'）始终属于最靠前的普通顶层分组；如发生 id 互换，同步条目 / 设置 / 下级分组
  const renames = normalizeRootIdentity(finalRoots, now);
  const final = await finalizeGroupRenames(groups, finalRoots, renames, now);
  await db.putGroups(final);
  await afterDataChange();
  return { ok: true, state: await buildState() };
}

// 0.15.0：分组移动到新上级 / 指定同级位置（拖入成下级、同级排序、移出到顶层都走这里）
// msg: { id, parentId?: string|null, beforeId?: string, afterId?: string }
async function moveGroup(msg = {}) {
  const id = typeof msg.id === 'string' ? msg.id : '';
  const groups = (await db.getAllGroups()).map(normalizeGroup);
  const g = groups.find((x) => x.id === id);
  if (!g) return { ok: false, error: '分组不存在' };
  const wantParent = typeof msg.parentId === 'string' && msg.parentId ? msg.parentId : null;
  if (wantParent) {
    const parent = groups.find((x) => x.id === wantParent);
    if (!parent) return { ok: false, error: '目标上级分组不存在' };
    if (wantParent === id) return { ok: false, error: '不能把分组设为它自己的下级' };
    if (groupDescendantIds(groups, id).has(wantParent)) return { ok: false, error: '不能把分组移动到它自己的下级分组里' };
    if (id === DEFAULT_GROUP_ID) return { ok: false, error: '默认分组不能设为下级分组' };
    if (parent.encrypted && !g.encrypted) {
      return { ok: false, code: 'ENC_PARENT', error: `「${parent.name}」是加密分组，只能放入同样加密的分组` };
    }
  }
  const desc = groupDescendantIds(groups, id);
  const pickAnchor = (aid) => {
    if (typeof aid !== 'string' || !aid || aid === id || desc.has(aid)) return null;
    const a = groups.find((x) => x.id === aid);
    if (!a || (a.parentId || null) !== wantParent) return null;
    return a;
  };
  const before = pickAnchor(msg.beforeId);
  const after = pickAnchor(msg.afterId);
  const siblings = sortGroups(groups.filter((x) => x.id !== id && (x.parentId || null) === wantParent));
  let idx = siblings.length;
  if (before) {
    const bi = siblings.findIndex((x) => x.id === before.id);
    if (bi >= 0) idx = bi;
  } else if (after) {
    const ai = siblings.findIndex((x) => x.id === after.id);
    if (ai >= 0) idx = ai + 1;
  }
  const now = Date.now();
  siblings.splice(idx, 0, { ...g, parentId: wantParent, updatedAt: now });
  if (!wantParent) {
    // 顶层：整理完整的顶层顺序，套用默认身份规则（可能触发 id 互换）
    const roots = siblings.map((x) => ({ ...x }));
    const renames = normalizeRootIdentity(roots, now);
    const final = await finalizeGroupRenames(groups, roots, renames, now);
    await db.putGroups(final);
  } else {
    // 下级：仅在同级内重排 order，其余分组保持不变
    const updatedSibs = siblings.map((x, i) => ({ ...x, parentId: wantParent, order: i + 1 }));
    const others = groups
      .filter((x) => x.id !== id && (x.parentId || null) !== wantParent)
      .map((x) => ({ ...x, parentId: x.parentId || null }));
    await db.putGroups([...others, ...updatedSibs]);
  }
  await afterDataChange();
  return { ok: true, state: await buildState() };
}

async function renameGroup(id, name) {
  const n = clampText(name, 20);
  if (!n) return { ok: false, error: '请输入分组名称' };
  const groups = await db.getAllGroups();
  const g = groups.find((x) => x.id === id);
  if (!g) return { ok: false, error: '分组不存在' };
  if (groups.some((x) => x.id !== id && x.name.toLowerCase() === n.toLowerCase())) return { ok: false, error: '已存在同名分组' };
  const updated = { ...g, name: n, updatedAt: Date.now() }; // 保留 id：默认分组的 id 不能被改名改动
  await db.putGroup(updated);
  await afterDataChange();
  return { ok: true, group: updated, state: await buildState() };
}

async function deleteGroup(id) {
  const groups = (await db.getAllGroups()).map(normalizeGroup);
  const g = groups.find((x) => x.id === id);
  if (!g) return { ok: false, error: '分组不存在' };
  // 删除默认分组时，需要把“默认”身份交给另一个普通分组；没有任何其他分组则不允许删除
  const sorted = sortGroups(groups);
  const others = sorted.filter((x) => x.id !== id);
  const descIds = groupDescendantIds(groups, id);
  let nextDefaultId = null;
  if (id === DEFAULT_GROUP_ID) {
    const plainRoots = others.filter((x) => !x.encrypted && !x.parentId);
    const plainAny = others.filter((x) => !x.encrypted);
    const plain = plainRoots[0] || plainAny[0] || null;
    if (!plain) {
      return { ok: false, error: others.length ? '请先取消其他分组的加密，再删除默认分组' : '至少需要保留一个分组' };
    }
    if (others.some((x) => x.encrypted)) {
      // 密文的会话密钥随组 id 保存；默认分组的 id 要转交给备用分组，旧加密分组的密钥无法再对应
      if (session.key) await lockNow('default-group-deleted');
      return { ok: false, code: 'LOCKED', error: '删除默认分组后，「' + plain.name + '」将成为新的默认分组；因为加密分组按分组 id 保存会话密钥，已有的加密分组需要重新解锁，才能完成删除。' };
    }
    nextDefaultId = plain.id;
  }
  // 0.14.1 修复：目标分组统一是固定的 'default'。删除默认分组时，备用分组（nextDefaultId）
  // 会改名为 'default'，它的条目由下面的 extraMove 搬到 'default'；被删默认分组自己的条目
  // 也必须搬到 'default'（此前误传 nextDefaultId，导致这些条目停留在被删除的 id 上变成孤儿）。
  const targetId = DEFAULT_GROUP_ID;
  // 加密分组删除前先把组内密文解密成普通条目，再移动到目标分组（避免加密条目落入普通分组）
  if (g.encrypted) {
    if (!session.key) return { ok: false, code: 'LOCKED', error: '请先解锁后再删除加密分组' };
    for (const it of (await db.getAllItems()).filter((i) => i.groupId === id && i.secret)) {
      const plain = await decryptRecord(it);
      if (!plain) return { ok: false, error: '部分加密内容解密失败，已中止删除' };
      const rec = plainRecord(plain, targetId, it.id, it.createdAt);
      await db.putItem({ ...rec, updatedAt: it.updatedAt });
    }
  }
  // 默认分组被删时，备用分组的内部 id 会换成固定的 'default'，先把它的内容一起搬过去
  const extraMove = nextDefaultId
    ? (await db.getAllItems()).filter((i) => i.groupId === nextDefaultId).map((i) => ({ ...i, groupId: DEFAULT_GROUP_ID }))
    : [];
  if (extraMove.length) await db.putItems(extraMove);
  await db.deleteGroupAndMoveItems(id, targetId);
  const now = Date.now();
  // 0.15.0：被删分组的直接下级分组提升到它的上级（删的是顶层分组则提升到顶层），排到新同级末尾；
  // 不会随父分组一起删除，各自的收藏仍留在原分组中。
  const newParent = id === DEFAULT_GROUP_ID ? null : (g.parentId || null);
  const siblingBase = groups
    .filter((x) => x.id !== id && !descIds.has(x.id) && (x.parentId || null) === newParent)
    .reduce((m, x) => Math.max(m, x.order || 0), 0);
  const promoted = sortGroups(groups.filter((x) => x.parentId === id && x.id !== nextDefaultId))
    .map((child, i) => ({ ...child, parentId: newParent, order: siblingBase + i + 1, updatedAt: now }));
  if (promoted.length) await db.putGroups(promoted);
  let newDefaultGroup = null;
  if (nextDefaultId) {
    const fb = groups.find((x) => x.id === nextDefaultId);
    if (fb) {
      // 新默认分组必须是顶层第一个普通分组：parentId = null，order 小于其余顶层分组
      const remainingRoots = groups.filter((x) => x.id !== id && x.id !== nextDefaultId && !descIds.has(x.id) && (!x.parentId || x.parentId === id));
      const minOrder = remainingRoots.reduce((m, x) => Math.min(m, x.order || 0), Infinity);
      const order = Number.isFinite(minOrder) ? minOrder - 1 : 0;
      newDefaultGroup = { ...fb, id: DEFAULT_GROUP_ID, parentId: null, order, updatedAt: now };
      await db.putGroup(newDefaultGroup);
      await db.deleteGroup(nextDefaultId);
    }
  }
  const s = await getSettings();
  const patch = {};
  if (s.currentGroupId === id || s.currentGroupId === nextDefaultId) patch.currentGroupId = ALL_GROUPS;
  if (s.collectGroupId === id || s.collectGroupId === nextDefaultId) patch.collectGroupId = DEFAULT_GROUP_ID;
  if (Object.keys(patch).length) await saveSettings(patch);
  await afterDataChange();
  return { ok: true, state: await buildState() };
}

// ---------------------------------------------------------------------------
// 自定义标签（0.12.0）
// 标签实体存 tags store；条目（items）仍按「名字字符串」引用标签，
// 与自动标签、手动输入标签、导出导入完全兼容。
// 改名 / 删除会同步到所有用到该名字的条目：
// - 明文条目直接更新；
// - 加密条目已解锁时解密→改→重加密；锁定时跳过并在响应 warnings 中说明。
// ---------------------------------------------------------------------------

// 标签缩略图三来源统一处理：本地上传（dataUrl）/ 链接 / 粘贴的图片地址（url）。
// 一律裁切成 TAG_THUMB 小尺寸 16:9 WebP（单张约几 KB），控制磁盘占用。
async function processTagThumb({ dataUrl = '', url = '', timeoutMs = 6000 }) {
  const src = String(dataUrl || '').trim() || String(url || '').trim();
  if (!src) return { ok: false, error: '请选择图片或输入图片链接' };
  const isData = /^data:image\//i.test(src);
  if (!isData && !/^https?:\/\//i.test(src)) {
    return { ok: false, error: '请输入 http(s):// 开头的图片链接，或上传本地图片' };
  }
  // 0.14.5：远程图片链接需联网补全授权（否则后台跨域 fetch 会被 CORS 拦截）
  if (!isData && !(await canFetchRemote())) {
    return { ok: false, error: '远程图片链接需要先在设置页「导入导出 → 联网补全」授权，或改用本地上传图片' };
  }
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    let blob;
    if (isData) {
      blob = await (await fetch(src)).blob();
    } else {
      const res = await fetch(src, { credentials: 'omit', referrerPolicy: 'no-referrer', signal: ctrl.signal });
      if (!res || !res.ok) return { ok: false, error: '图片链接无法访问，请检查地址或改用本地上传' };
      blob = await res.blob();
    }
    if (!blob || blob.size < 256) return { ok: false, error: '图片内容太小，请换一张图片' };
    if (blob.size > 20 * 1024 * 1024) return { ok: false, error: '图片过大（超过 20MB），请换小一点图片' };
    const type = String(blob.type || '').toLowerCase();
    if (type.includes('svg') || type.includes('html') || type.includes('text/')) {
      return { ok: false, error: '该地址不是位图图片（不支持 SVG/网页等），请使用 JPG/PNG/WebP' };
    }
    const bmp = await createImageBitmap(blob);
    try {
      if (!bmp || bmp.width < 48 || bmp.height < 48) {
        return { ok: false, error: '图片尺寸太小（至少 48×48），请换大一点的图片' };
      }
      // 图标类（站点 logo / 方形徽标）走模糊底图 + 居中图标，普通图走 16:9 中心裁切
      const thumb = isIconBitmap(bmp) ? await iconToThumb(bmp, TAG_THUMB) : await bitmapToThumb(bmp, TAG_THUMB);
      return { ok: true, thumb };
    } finally {
      if (typeof bmp.close === 'function') bmp.close();
    }
  } catch (e) {
    // 跨源 fetch 失败（站点未返回 CORS 头）较常见，给出明确指引
    return { ok: false, error: '无法获取该图片（站点可能禁止跨域访问），请改用本地上传' };
  } finally {
    clearTimeout(timer);
  }
}

// 全量改名：把所有条目 tags 里的旧名字（大小写不敏感）替换为新名字。
// 返回 { ok, updated, secretLocked }；解锁状态下解密失败会中止（避免半新半旧）。
async function renameTagInItems(oldName, newName) {
  const lower = tagKey(oldName);
  const items = await db.getAllItems();
  const writes = [];
  let updated = 0;
  let secretLocked = false;
  const now = Date.now();
  for (const it of items) {
    if (it.secret) {
      if (!session.key) { secretLocked = true; continue; }
      const plain = await decryptRecord(it);
      if (!plain) return { ok: false, error: '部分加密内容解密失败，已中止改名' };
      if (!Array.isArray(plain.tags) || !plain.tags.some((t) => tagKey(t) === lower)) continue;
      plain.tags = plain.tags.map((t) => (tagKey(t) === lower ? newName : t));
      const cipher = await makeCipher(plain);
      writes.push({ ...it, cipher, updatedAt: now });
      updated++;
    } else {
      if (!Array.isArray(it.tags) || !it.tags.some((t) => tagKey(t) === lower)) continue;
      writes.push({ ...it, tags: it.tags.map((t) => (tagKey(t) === lower ? newName : t)), updatedAt: now });
      updated++;
    }
  }
  if (writes.length) await db.putItems(writes);
  return { ok: true, updated, secretLocked };
}

// 新建 / 更新标签（名字大小写不敏感唯一；分类必须存在或留空）。
// 改名时同步替换所有条目里的旧名字。
async function upsertTag(input = {}) {
  await checkExpiry();
  const name = clampText(input.name, MAX_TAG_LENGTH);
  if (!name) return { ok: false, error: '请输入标签名称' };
  const tags = await db.getAllTags();
  if (tags.some((t) => tagKey(t.name) === tagKey(name) && t.id !== input.id)) {
    return { ok: false, error: '已存在同名标签' };
  }
  let categoryId = typeof input.categoryId === 'string' && input.categoryId ? input.categoryId : null;
  if (categoryId) {
    const cats = await db.getAllTagCategories();
    if (!cats.some((c) => c.id === categoryId)) categoryId = null;
  }
  const now = Date.now();
  const warnings = [];
  let tag;
  if (input.id) {
    const existing = tags.find((t) => t.id === input.id);
    if (!existing) return { ok: false, error: '标签不存在' };
    tag = { ...existing, name, categoryId, updatedAt: now };
    if (existing.name !== name) {
      const r = await renameTagInItems(existing.name, name);
      if (!r.ok) return r;
      if (r.secretLocked) warnings.push('加密条目因处于锁定状态未检查，若其中有使用该标签的，其上的标签名保持不变');
    }
  } else {
    tag = { id: uid(), name, categoryId, thumb: null, createdAt: now, updatedAt: now };
  }
  await db.putTag(tag);
  await afterDataChange();
  return { ok: true, tag, warnings, state: await buildState() };
}

// 删除标签实体，并把该名字从所有条目的 tags 中剥离（加密条目同上处理）
async function deleteTag(id) {
  await checkExpiry();
  const tags = await db.getAllTags();
  const tag = tags.find((t) => t.id === id);
  if (!tag) return { ok: false, error: '标签不存在' };
  const lower = tagKey(tag.name);
  const items = await db.getAllItems();
  const writes = [];
  let plainStripped = 0;
  let secretStripped = 0;
  let secretLocked = false;
  const now = Date.now();
  for (const it of items) {
    if (it.secret) {
      if (!session.key) { secretLocked = true; continue; }
      const plain = await decryptRecord(it);
      if (!plain) return { ok: false, error: '部分加密内容解密失败，已中止删除' };
      if (!Array.isArray(plain.tags) || !plain.tags.some((t) => tagKey(t) === lower)) continue;
      plain.tags = plain.tags.filter((t) => tagKey(t) !== lower);
      const cipher = await makeCipher(plain);
      writes.push({ ...it, cipher, updatedAt: now });
      secretStripped++;
    } else {
      if (!Array.isArray(it.tags) || !it.tags.some((t) => tagKey(t) === lower)) continue;
      writes.push({ ...it, tags: it.tags.filter((t) => tagKey(t) !== lower), updatedAt: now });
      plainStripped++;
    }
  }
  if (writes.length) await db.putItems(writes);
  await db.deleteTag(id);
  await afterDataChange();
  const warnings = [];
  if (secretLocked) warnings.push('加密条目因处于锁定状态未检查，若其中有使用该标签的，其上的标签名会保留');
  return { ok: true, removed: tag, plainStripped, secretStripped, warnings, state: await buildState() };
}

// 设置标签缩略图（本地上传 dataUrl 或 链接/粘贴地址 url）
async function setTagThumb(msg = {}) {
  await checkExpiry();
  const tag = await db.getTag(msg.id);
  if (!tag) return { ok: false, error: '标签不存在' };
  const r = await processTagThumb({ dataUrl: msg.dataUrl || '', url: msg.url || '' });
  if (!r.ok) return r;
  const updated = { ...tag, thumb: r.thumb, updatedAt: Date.now() };
  await db.putTag(updated);
  await afterDataChange();
  return { ok: true, tag: updated, state: await buildState() };
}

// 清除标签缩略图
async function clearTagThumb(id) {
  await checkExpiry();
  const tag = await db.getTag(id);
  if (!tag) return { ok: false, error: '标签不存在' };
  const updated = { ...tag, thumb: null, updatedAt: Date.now() };
  await db.putTag(updated);
  await afterDataChange();
  return { ok: true, tag: updated, state: await buildState() };
}

// 新建 / 更新标签分类（名字大小写不敏感唯一）
async function upsertTagCategory(input = {}) {
  await checkExpiry();
  const name = clampText(input.name, MAX_TAG_CATEGORY_LENGTH);
  if (!name) return { ok: false, error: '请输入分类名称' };
  const cats = await db.getAllTagCategories();
  if (cats.some((c) => tagKey(c.name) === tagKey(name) && c.id !== input.id)) {
    return { ok: false, error: '已存在同名分类' };
  }
  const now = Date.now();
  let category;
  if (input.id) {
    const existing = cats.find((c) => c.id === input.id);
    if (!existing) return { ok: false, error: '分类不存在' };
    category = { ...existing, name, updatedAt: now };
  } else {
    category = { id: uid(), name, createdAt: now, updatedAt: now };
  }
  await db.putTagCategory(category);
  await afterDataChange();
  return { ok: true, category, state: await buildState() };
}

// 删除分类：其下标签变为「未分类」（标签实体与条目引用不受影响）
async function deleteTagCategory(id) {
  await checkExpiry();
  const cats = await db.getAllTagCategories();
  const category = cats.find((c) => c.id === id);
  if (!category) return { ok: false, error: '分类不存在' };
  const tags = await db.getAllTags();
  const affected = tags.filter((t) => t.categoryId === id);
  const now = Date.now();
  if (affected.length) {
    await db.putTags(affected.map((t) => ({ ...t, categoryId: null, updatedAt: now })));
  }
  await db.deleteTagCategory(id);
  await afterDataChange();
  return { ok: true, removed: category, moved: affected.length, state: await buildState() };
}

// ---------------------------------------------------------------------------
// 设置更新
// ---------------------------------------------------------------------------
async function updateSettings(patch = {}) {
  const s = await getSettings();
  const next = {};
  if (patch.viewMode === 'card' || patch.viewMode === 'list') next.viewMode = patch.viewMode;
  if (patch.sideWidth != null) {
    const w = Math.round(Number(patch.sideWidth));
    if (Number.isFinite(w)) next.sideWidth = Math.max(100, Math.min(320, w));
  }
  if (patch.autoLockMinutes != null) {
    const m = Math.round(Number(patch.autoLockMinutes));
    if (Number.isFinite(m) && m >= AUTO_LOCK_MIN_MINUTES && m <= AUTO_LOCK_MAX_MINUTES) next.autoLockMinutes = m;
  }
  if (typeof patch.currentGroupId === 'string') next.currentGroupId = patch.currentGroupId;
  if (typeof patch.collectGroupId === 'string') next.collectGroupId = patch.collectGroupId;
  const saved = await saveSettings(next);
  if (next.autoLockMinutes && session.key) {
    const base = session.lastTouch || Date.now();
    session.expiresAt = base + saved.autoLockMinutes * 60000;
    if (Date.now() >= session.expiresAt) {
      await lockNow('timeout');
    } else {
      await persistSession();
      scheduleLockTimer();
    }
  }
  return { ok: true, settings: publicSettings(saved), session: getPublicSession(saved), state: await buildState() };
}

async function setExternalDir(patch = {}) {
  const s = await getSettings();
  const nextDir = { ...s.externalDir };
  if (typeof patch.enabled === 'boolean') nextDir.enabled = patch.enabled;
  if (typeof patch.autoSync === 'boolean') nextDir.autoSync = patch.autoSync;
  if (typeof patch.name === 'string') nextDir.name = clampText(patch.name, 80);
  const next = { externalDir: nextDir };
  if (!nextDir.enabled) next.pendingSync = false;
  else if (patch.enabled === true || patch.autoSync === true) next.pendingSync = true;
  const saved = await saveSettings(next);
  await notifyDataChanged();
  return { ok: true, settings: publicSettings(saved), state: await buildState() };
}

// ---------------------------------------------------------------------------
// 主密码：设置 / 解锁 / 修改
// ---------------------------------------------------------------------------
async function setupMaster(password) {
  const s = await getSettings();
  if (s.master) return { ok: false, error: '主密码已设置，如需更改请使用“修改主密码”' };
  if (String(password || '').length < MIN_PASSWORD_LENGTH) {
    return { ok: false, error: `密码至少需要 ${MIN_PASSWORD_LENGTH} 位` };
  }
  const { key, master } = await zc.createMaster(password);
  await saveSettings({ master });
  const now = Date.now();
  session.key = key;
  session.lastTouch = now;
  session.expiresAt = now + s.autoLockMinutes * 60000;
  await persistSession();
  scheduleLockTimer();
  await afterDataChange();
  const latest = await getSettings();
  return { ok: true, session: getPublicSession(latest), state: await buildState() };
}

async function changePassword(oldPassword, newPassword, recoveryCode) {
  const s = await getSettings();
  if (!s.master) return { ok: false, error: '尚未设置主密码' };
  if (String(newPassword || '').length < MIN_PASSWORD_LENGTH) {
    return { ok: false, error: `新密码至少需要 ${MIN_PASSWORD_LENGTH} 位` };
  }
  const oldKey = await zc.unlockMaster(oldPassword, s.master);
  if (!oldKey) {
    await sleep(400);
    return { ok: false, error: '当前密码不正确' };
  }
  const { key: newKey, master: newMaster } = await zc.createMaster(newPassword);
  newMaster.createdAt = s.master.createdAt || Date.now();

  const all = await db.getAllItems();
  const updates = [];
  for (const item of all) {
    if (!item.secret) continue;
    let payload;
    try {
      payload = await zc.decryptJSON(item.cipher, oldKey);
    } catch {
      return { ok: false, error: '存在无法解密的加密条目，已中止修改（原密码保持不变）' };
    }
    const cipher = await zc.encryptJSON(payload, newKey);
    updates.push({ ...item, cipher });
  }
  await db.putItems(updates);

  // 0.13.1：恢复码跟随主密码——提供了正确恢复码则用其重新包裹新主密钥（保持有效），
  // 否则旧恢复码失效（包裹的是旧密钥，对新数据无效），主动作废以免给出虚假安全感。
  const patch = { master: newMaster };
  let recoveryInvalidated = false;
  if (s.recovery) {
    const norm = normalizeRecoveryCode(recoveryCode || '');
    let rewrapped = false;
    if (norm.length === 25) {
      try {
        const rkey = await zc.deriveKey(norm, b64ToBytes(s.recovery.salt), s.recovery.iterations);
        const rec = await zc.decryptJSON(s.recovery.cipher, rkey);
        if (rec && rec.zk === 'zangke-recovery') {
          const cipher = await zc.encryptJSON({ zk: 'zangke-recovery', v: 1, key: await zc.exportKeyB64(newKey) }, rkey);
          patch.recovery = { ...s.recovery, cipher, updatedAt: Date.now() };
          rewrapped = true;
        }
      } catch { /* 恢复码不匹配时走作废分支 */ }
    }
    if (!rewrapped) {
      patch.recovery = null;
      recoveryInvalidated = true;
    }
  }
  await saveSettings(patch);
  const now = Date.now();
  session.key = newKey;
  session.lastTouch = now;
  session.expiresAt = now + s.autoLockMinutes * 60000;
  await persistSession();
  scheduleLockTimer();
  await afterDataChange();
  return { ok: true, recoveryInvalidated, state: await buildState() };
}

// ---------------------------------------------------------------------------
// 找回密码（0.13.1）：恢复码 = 离线凭据
// 创建时用恢复码派生的密钥把当前主密钥 AES-256-GCM 包裹后仅以密文存本地；
// 恢复码本身不存明文，忘记主密码时凭恢复码解出主密钥并重置密码。
// 不引入用户注册系统：短信/邮箱验证码需后端服务，与本地优先架构冲突。
// ---------------------------------------------------------------------------
const RECOVERY_ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'; // Crockford Base32，32 字符，排除易混的 I L O U
const RECOVERY_CODE_LENGTH = 25;

/** 生成 25 位恢复码（125 位随机熵），5 位一组用连字符分隔展示 */
function makeRecoveryCode() {
  const bytes = zc.randomBytes(16);
  let out = '';
  let value = 0;
  let bits = 0;
  for (const b of bytes) {
    value = (value << 8) | b;
    bits += 8;
    while (bits >= 5 && out.length < RECOVERY_CODE_LENGTH) {
      out += RECOVERY_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  return out.slice(0, RECOVERY_CODE_LENGTH).match(/.{1,5}/g).join('-');
}

/** 归一化用户输入的恢复码：去分隔符、大写、易混字符映射（I/L→1 O→0 U→V） */
function normalizeRecoveryCode(input) {
  return String(input || '').toUpperCase()
    .replace(/[^0-9A-Z]/g, '')
    .replace(/[IL]/g, '1')
    .replace(/O/g, '0')
    .replace(/U/g, 'V');
}

function isRecoveryContact(v) {
  if (/^\S+@\S+\.\S+$/.test(v)) return true;
  return /^1[3-9]\d{9}$/.test(v);
}

function maskContact(v) {
  if (!v) return '';
  if (v.includes('@')) {
    const at = v.indexOf('@');
    return `${v.slice(0, Math.min(2, at))}***${v.slice(at)}`;
  }
  return `${v.slice(0, 3)}****${v.slice(-2)}`;
}

/** 创建/更新恢复码：需已设置主密码且处于解锁状态（能拿到当前主密钥） */
async function createRecoveryCode(contact) {
  const s = await getSettings();
  if (!s.master) return { ok: false, error: '请先设置主密码' };
  if (!session.key || session.expiresAt <= Date.now()) {
    return { ok: false, error: '请先解锁主密码，再创建恢复码' };
  }
  const contactClean = String(contact || '').trim();
  if (contactClean && !isRecoveryContact(contactClean)) {
    return { ok: false, error: '绑定邮箱或手机号格式不正确（邮箱如 me@example.com，手机为 11 位号码）' };
  }
  const code = makeRecoveryCode();
  const salt = zc.randomBytes(16);
  const iterations = KDF_DEFAULTS.iterations;
  // 派生统一用归一化形式（无分隔符），与重置/改密重包裹路径一致
  const rkey = await zc.deriveKey(normalizeRecoveryCode(code), salt, iterations);
  const cipher = await zc.encryptJSON({ zk: 'zangke-recovery', v: 1, key: await zc.exportKeyB64(session.key) }, rkey);
  const now = Date.now();
  await saveSettings({
    recovery: {
      salt: bytesToB64(salt),
      iterations,
      cipher,
      contact: contactClean,
      createdAt: (s.recovery && s.recovery.createdAt) || now,
      updatedAt: now
    }
  });
  return { ok: true, code };
}

/** 忘记主密码：凭恢复码解出主密钥，校验后用新密码重置并重新加密全部加密条目 */
async function resetWithRecoveryCode(code, newPassword) {
  const s = await getSettings();
  if (!s.master || !s.recovery) return { ok: false, error: '尚未创建恢复码' };
  if (String(newPassword || '').length < MIN_PASSWORD_LENGTH) {
    return { ok: false, error: `新密码至少需要 ${MIN_PASSWORD_LENGTH} 位` };
  }
  const norm = normalizeRecoveryCode(code);
  if (norm.length !== RECOVERY_CODE_LENGTH) {
    return { ok: false, error: `恢复码格式不正确（${RECOVERY_CODE_LENGTH} 位字符，连字符可有可无）` };
  }
  const rkey = await zc.deriveKey(norm, b64ToBytes(s.recovery.salt), Number(s.recovery.iterations) || KDF_DEFAULTS.iterations);
  let rec;
  try {
    rec = await zc.decryptJSON(s.recovery.cipher, rkey);
  } catch {
    rec = null;
  }
  if (!rec || rec.zk !== 'zangke-recovery' || !rec.key) {
    await sleep(400);
    return { ok: false, error: '恢复码不正确' };
  }
  const oldKey = await zc.importKeyB64(rec.key);
  if (!(await zc.verifyKey(oldKey, s.master.verifier))) {
    return { ok: false, error: '恢复码对应的是旧主密码，已失效；请用当前密码在「修改主密码」中重置' };
  }
  const { key: newKey, master: newMaster } = await zc.createMaster(newPassword);
  newMaster.createdAt = s.master.createdAt || Date.now();
  const all = await db.getAllItems();
  const updates = [];
  for (const item of all) {
    if (!item.secret) continue;
    let payload;
    try {
      payload = await zc.decryptJSON(item.cipher, oldKey);
    } catch {
      return { ok: false, error: '存在无法解密的加密条目，已中止重置（主密码保持不变）' };
    }
    updates.push({ ...item, cipher: await zc.encryptJSON(payload, newKey) });
  }
  await db.putItems(updates);
  // 用同一恢复码重新包裹新主密钥，恢复码继续保持有效
  const cipher = await zc.encryptJSON({ zk: 'zangke-recovery', v: 1, key: await zc.exportKeyB64(newKey) }, rkey);
  await saveSettings({ master: newMaster, recovery: { ...s.recovery, cipher, updatedAt: Date.now() } });
  const now = Date.now();
  session.key = newKey;
  session.lastTouch = now;
  session.expiresAt = now + s.autoLockMinutes * 60000;
  await persistSession();
  scheduleLockTimer();
  await afterDataChange();
  return { ok: true, state: await buildState() };
}

// ---------------------------------------------------------------------------
// 导出 / 导入
// ---------------------------------------------------------------------------
async function exportData() {
  const [items, groups, tags, tagCategories, s] = await Promise.all([
    db.getAllItems(), db.getAllGroups(), db.getAllTags(), db.getAllTagCategories(), getSettings()
  ]);
  const data = {
    schema: APP.schema,
    app: APP.name,
    version: APP.version,
    exportedAt: new Date().toISOString(),
    rev: s.rev || 0,
    master: s.master || null,
    groups: sortGroups(groups).map((g) => ({ id: g.id, name: g.name, parentId: groupParentId(g), order: g.order || 0, createdAt: g.createdAt || 0, encrypted: !!g.encrypted })),
    tagCategories: sortTagCategories(tagCategories).map((c) => ({ id: c.id, name: c.name, createdAt: c.createdAt || 0 })),
    tags: sortTags(tags).map((t) => ({ id: t.id, name: t.name, categoryId: t.categoryId || null, thumb: t.thumb || null, createdAt: t.createdAt || 0, updatedAt: t.updatedAt || 0 })),
    items: items.map((i) => {
      // 0.15.1：手动排序 order 随导出 / 同步保留
      const ord = typeof i.order === 'number' && Number.isFinite(i.order) ? { order: i.order } : {};
      return i.secret
        ? { id: i.id, groupId: i.groupId, secret: true, cipher: i.cipher, createdAt: i.createdAt, updatedAt: i.updatedAt, ...ord }
        : {
            id: i.id, groupId: i.groupId, secret: false, url: i.url, title: i.title,
            description: i.description || '', tags: i.tags || [], thumb: i.thumb || null,
            createdAt: i.createdAt, updatedAt: i.updatedAt, ...ord
          };
    })
  };
  return { ok: true, data };
}

function sameMaster(a, b) {
  if (!a || !b) return false;
  return a.salt === b.salt &&
    Number(a.iterations) === Number(b.iterations) &&
    !!a.verifier && !!b.verifier &&
    a.verifier.iv === b.verifier.iv &&
    a.verifier.ct === b.verifier.ct;
}

async function importData(data, source = 'file') {
  if (!data || typeof data !== 'object' || data.schema !== 1 || !Array.isArray(data.items)) {
    return { ok: false, error: '文件格式不正确（需要上上签 schema 1 数据）' };
  }
  const s = await getSettings();
  const incomingMaster = data.master && typeof data.master === 'object' && data.master.salt && data.master.verifier
    ? data.master : null;
  let masterAdopted = false;
  let masterMismatch = false;
  let secretsAllowed = false;
  const hasIncomingSecrets = data.items.some((i) => i && i.secret);

  if (incomingMaster) {
    if (!s.master) {
      await saveSettings({ master: incomingMaster });
      masterAdopted = true;
      secretsAllowed = true;
    } else if (sameMaster(s.master, incomingMaster)) {
      secretsAllowed = true;
    } else {
      masterMismatch = true;
    }
  } else if (!hasIncomingSecrets) {
    secretsAllowed = true;
  }

  const localGroups = await db.getAllGroups();
  const groupIds = new Set(localGroups.map((g) => g.id));
  const localItems = await db.getAllItems();
  const byId = new Map(localItems.map((i) => [i.id, i]));
  const normalByUrl = new Map();
  for (const i of localItems) {
    if (!i.secret) normalByUrl.set(i.normUrl || normalizeUrl(i.url), i);
  }

  let added = 0;
  let updated = 0;
  let skipped = 0;
  let secretsSkipped = 0;
  let maxOrder = localGroups.reduce((m, g) => Math.max(m, g.order || 0), 0);

  const groupWrites = [];
  const encryptedGroupIds = new Set(localGroups.filter((g) => g.encrypted).map((g) => g.id));
  const incomingGroups = (Array.isArray(data.groups) ? data.groups : []).filter((g) => g && typeof g.id === 'string' && g.id);
  const incomingGroupIds = new Set(incomingGroups.map((g) => g.id));
  const pendingGroups = [];
  for (const g of incomingGroups) {
    if (groupIds.has(g.id)) continue;
    const name = clampText(g.name, 20) || '未命名分组';
    // 0.15.0：保留分组层级；上级须存在于本地或本次导入的分组中，默认分组必须留在顶层
    let pid = groupParentId(g);
    if (g.id === DEFAULT_GROUP_ID) pid = null;
    else if (pid && pid !== g.id && !groupIds.has(pid) && !incomingGroupIds.has(pid)) pid = null;
    pendingGroups.push({ id: g.id, name, parentId: pid, order: ++maxOrder, createdAt: Number(g.createdAt) || Date.now(), encrypted: !!g.encrypted });
    groupIds.add(g.id);
    if (g.encrypted) encryptedGroupIds.add(g.id);
  }
  // 防止导入数据中的父子关系成环：沿父链上行若回到自己则断开为顶层
  const pendingParent = new Map(pendingGroups.map((g) => [g.id, g.parentId]));
  for (const g of pendingGroups) {
    let cur = g.parentId;
    const seen = new Set([g.id]);
    while (cur) {
      if (seen.has(cur)) { g.parentId = null; break; }
      seen.add(cur);
      cur = pendingParent.get(cur) || null;
    }
  }
  // 加密分组的下级只能是加密分组：不满足时把该分组放回顶层
  const encryptedIds = new Set([
    ...localGroups.filter((g) => g.encrypted).map((g) => g.id),
    ...pendingGroups.filter((g) => g.encrypted).map((g) => g.id)
  ]);
  for (const g of pendingGroups) {
    if (g.parentId && encryptedIds.has(g.parentId) && !g.encrypted) g.parentId = null;
  }
  groupWrites.push(...pendingGroups);

  // 标签分类：按名字合并（本地同名保留本地；本地同 id 跳过导入项），并建立「导入分类 id → 本地分类 id」映射
  const localTagCats = await db.getAllTagCategories();
  const catById = new Map(localTagCats.map((c) => [c.id, c]));
  const catByName = new Map(localTagCats.map((c) => [tagKey(c.name), c]));
  const catWrites = [];
  const incomingCatIdMap = new Map();
  for (const c of Array.isArray(data.tagCategories) ? data.tagCategories : []) {
    if (!c || typeof c.id !== 'string' || !c.id || typeof c.name !== 'string') continue;
    const name = clampText(c.name, MAX_TAG_CATEGORY_LENGTH) || '未分类';
    const key = tagKey(name);
    if (catById.has(c.id)) { incomingCatIdMap.set(c.id, c.id); continue; }
    if (catByName.has(key)) { incomingCatIdMap.set(c.id, catByName.get(key).id); continue; }
    const cat = { id: c.id, name, createdAt: Number(c.createdAt) || Date.now(), updatedAt: Date.now() };
    catWrites.push(cat);
    catById.set(cat.id, cat);
    catByName.set(key, cat);
    incomingCatIdMap.set(c.id, cat.id);
  }

  // 自定义标签：按名字（大小写不敏感）合并；同名保留 updatedAt 较新者，缩略图/分类互补
  const localTags = await db.getAllTags();
  const tagByName = new Map(localTags.map((t) => [tagKey(t.name), t]));
  const localTagIds = new Set(localTags.map((t) => t.id));
  const tagWrites = [];
  for (const t of Array.isArray(data.tags) ? data.tags : []) {
    if (!t || typeof t.name !== 'string') continue;
    const name = clampText(t.name, MAX_TAG_LENGTH);
    if (!name) continue;
    const key = tagKey(name);
    const updatedAt = Number(t.updatedAt) || Number(t.createdAt) || Date.now();
    const createdAt = Number(t.createdAt) || updatedAt || Date.now();
    const thumb = typeof t.thumb === 'string' && t.thumb.startsWith('data:image/') ? t.thumb : null;
    let categoryId = null;
    if (typeof t.categoryId === 'string' && t.categoryId) {
      categoryId = catById.has(t.categoryId) ? t.categoryId : (incomingCatIdMap.get(t.categoryId) || null);
    }
    const existing = tagByName.get(key);
    if (existing) {
      if (updatedAt > (existing.updatedAt || 0)) {
        const merged = {
          ...existing,
          categoryId: categoryId || existing.categoryId || null,
          thumb: thumb || existing.thumb || null,
          updatedAt
        };
        tagWrites.push(merged);
        tagByName.set(key, merged);
      }
      continue;
    }
    // 本地无同名标签：按新标签导入（id 与本地其他标签冲突时重新生成）
    let id = typeof t.id === 'string' && t.id ? t.id : uid();
    if (localTagIds.has(id)) id = uid();
    const tag = { id, name, categoryId, thumb, createdAt, updatedAt };
    tagWrites.push(tag);
    tagByName.set(key, tag);
    localTagIds.add(id);
  }

  const itemWrites = [];
  const seenImported = new Set();
  for (const raw of data.items) {
    if (!raw || typeof raw.id !== 'string' || !raw.id) { skipped++; continue; }
    if (seenImported.has(raw.id)) continue;
    seenImported.add(raw.id);

    const updatedAt = Number(raw.updatedAt) || Number(raw.createdAt) || 0;
    const createdAt = Number(raw.createdAt) || updatedAt || Date.now();
    const rawOrder = typeof raw.order === 'number' && Number.isFinite(raw.order) ? { order: raw.order } : {};
    let groupId = typeof raw.groupId === 'string' && raw.groupId ? raw.groupId : DEFAULT_GROUP_ID;
    if (!groupIds.has(groupId)) groupId = DEFAULT_GROUP_ID;
    // 加密条目必须归属加密分组；非加密分组里的密文统一归入「私密」加密分组
    if (raw.secret && !encryptedGroupIds.has(groupId)) {
      if (!secretsAllowed || !session.key) { secretsSkipped++; skipped++; continue; }
      const found = await findOrCreateEncryptedGroup([...localGroups, ...groupWrites]);
      groupId = found.group.id;
      groupIds.add(groupId);
      encryptedGroupIds.add(groupId);
      if (found.created) groupWrites.push(found.group);
    }

    if (raw.secret) {
      if (!raw.cipher || typeof raw.cipher !== 'object' || typeof raw.cipher.ct !== 'string') { skipped++; continue; }
      if (!secretsAllowed) { secretsSkipped++; skipped++; continue; }
      const existing = byId.get(raw.id);
      if (existing) {
        if (!existing.secret) { skipped++; continue; }
        if (updatedAt > (existing.updatedAt || 0)) {
          const merged = { ...existing, groupId, cipher: raw.cipher, updatedAt, ...rawOrder };
          itemWrites.push(merged);
          byId.set(merged.id, merged);
          updated++;
        } else skipped++;
      } else {
        const item = { id: raw.id, groupId, secret: true, cipher: raw.cipher, createdAt, updatedAt: updatedAt || createdAt, ...rawOrder };
        itemWrites.push(item);
        byId.set(item.id, item);
        added++;
      }
      continue;
    }

    const url = String(raw.url || '').trim();
    if (!isHttpUrl(url)) { skipped++; continue; }
    const norm = normalizeUrl(url);
    const title = clampText(raw.title, 300) || hostnameOf(url) || url;
    const description = clampText(raw.description, 500);
    const tags = cleanTags(raw.tags, 8, 24);
    const thumb = typeof raw.thumb === 'string' && raw.thumb.startsWith('data:image/') ? raw.thumb : null;

    // 明文条目落入加密分组时，立刻转成密文，不写明文到库中
    if (encryptedGroupIds.has(groupId)) {
      if (!secretsAllowed || !session.key) { secretsSkipped++; skipped++; continue; }
      const cipher = await makeCipher({ url, title, description, tags, thumb });
      const item = { id: raw.id, groupId, secret: true, cipher, createdAt, updatedAt: updatedAt || createdAt, ...rawOrder };
      itemWrites.push(item);
      byId.set(item.id, item);
      added++;
      continue;
    }

    const byIdHit = byId.get(raw.id);
    const byUrlHit = normalByUrl.get(norm);
    const target = byIdHit && !byIdHit.secret ? byIdHit : byUrlHit;

    if (target) {
      if (updatedAt > (target.updatedAt || 0)) {
        const merged = {
          ...target, url, normUrl: norm, title, description,
          tags: tags.length ? tags : (target.tags || []),
          thumb: thumb || target.thumb || null,
          groupId, updatedAt, ...rawOrder
        };
        itemWrites.push(merged);
        byId.set(merged.id, merged);
        normalByUrl.set(norm, merged);
        updated++;
      } else skipped++;
    } else {
      const item = {
        id: raw.id, groupId, secret: false, url, normUrl: norm, title, description,
        tags, thumb, createdAt, updatedAt: updatedAt || createdAt, ...rawOrder
      };
      itemWrites.push(item);
      byId.set(item.id, item);
      normalByUrl.set(norm, item);
      added++;
    }
  }

  if (groupWrites.length) {
    for (const g of groupWrites) await db.putGroup(g);
  }
  if (catWrites.length) await db.putTagCategories(catWrites);
  if (tagWrites.length) await db.putTags(tagWrites);
  if (itemWrites.length) await db.putItems(itemWrites);

  const changed = added > 0 || updated > 0 || groupWrites.length > 0 || catWrites.length > 0 || tagWrites.length > 0 || masterAdopted;
  if (changed) {
    const cur = await getSettings();
    const pending = cur.externalDir.enabled ? (source === 'nas' ? !!cur.pendingSync : true) : false;
    await saveSettings({ rev: (cur.rev || 0) + 1, pendingSync: pending });
    await notifyDataChanged();
  }

  const warnings = [];
  if (masterMismatch) warnings.push('共享数据使用了不同的主密码，加密条目已跳过，未混入本地保险箱');
  if (secretsSkipped) warnings.push(`已跳过 ${secretsSkipped} 条无法用本地主密码解密的加密条目`);
  if (!incomingMaster && hasIncomingSecrets && !s.master) warnings.push('共享数据未包含主密码配置，加密条目已跳过');
  return {
    ok: true, added, updated, skipped, secretsSkipped, masterAdopted, masterMismatch,
    changed, warnings, state: await buildState()
  };
}

// ---------------------------------------------------------------------------
// 浏览器书签双向同步（chrome.bookmarks）
// 导出：分组 → 「上上签」文件夹（挂在“其他收藏夹”下），只写标题 + 网址，不写缩略图；
//       加密条目不导出。合并模式按网址去重，替换模式先整体删除旧「上上签」文件夹。
// 导入：书签文件夹层级 → 分组结构；导入后后台异步补全页面标题、缩略图与标签。
// ---------------------------------------------------------------------------
const BM_ROOT_NAME = '上上签';
const BM_ENRICH_MAX = 500; // 单次导入最多补全的条数（超出的只建条目不补全）
const BM_ENRICH_TIMEOUT = 6000;
const BM_HTML_MAX = 600 * 1024;

// 「其他收藏夹」的文件夹 id（Chrome 里是 '2'，个别版本/语言环境可能不同，从树里找）
async function bmOtherFolderId() {
  try {
    const tree = await chrome.bookmarks.getTree();
    const kids = (tree[0] && tree[0].children) || [];
    const other = kids.find((n) => n.id === '2')
      || kids.find((n) => /其他收藏夹|Other bookmarks/i.test(n.title || ''));
    if (other) return other.id;
  } catch (e) { /* ignore */ }
  return '2';
}

// 在“其他收藏夹”下找到（或创建）「藏」根文件夹
async function bmEnsureRoot() {
  const otherId = await bmOtherFolderId();
  const kids = await chrome.bookmarks.getChildren(otherId);
  let root = kids.find((n) => n.title === BM_ROOT_NAME && !n.url);
  if (!root) root = await chrome.bookmarks.create({ title: BM_ROOT_NAME, parentId: otherId });
  return root;
}

// 导出收藏到浏览器书签。mode: 'merge' | 'replace'
async function exportToBookmarks({ mode = 'merge' } = {}) {
  const [items, groups] = await Promise.all([db.getAllItems(), db.getAllGroups()]);
  const plain = items.filter((i) => !i.secret && isHttpUrl(i.url || ''));
  const secretSkipped = items.filter((i) => i.secret).length;

  if (mode === 'replace') {
    const otherId = await bmOtherFolderId();
    const olds = (await chrome.bookmarks.getChildren(otherId))
      .filter((n) => n.title === BM_ROOT_NAME && !n.url);
    for (const o of olds) {
      try { await chrome.bookmarks.removeTree(o.id); } catch (e) { /* ignore */ }
    }
  }
  const root = await bmEnsureRoot();

  // 0.15.5：分组 → 嵌套子文件夹（保留分组层级：子分组的文件夹建在父分组文件夹下；默认分组的收藏直接放根下）
  const folderByGroup = new Map();
  for (const { group: g } of flattenGroupTree(groups.map(normalizeGroup))) {
    if (g.id === DEFAULT_GROUP_ID) continue;
    const parentFolderId = (g.parentId && folderByGroup.get(g.parentId)) || root.id;
    const kids = await chrome.bookmarks.getChildren(parentFolderId);
    let f = kids.find((n) => n.title === g.name && !n.url);
    if (!f) f = await chrome.bookmarks.create({ title: g.name, parentId: parentFolderId });
    folderByGroup.set(g.id, f.id);
  }

  // 合并模式：全书签树按规范化网址去重
  const existing = new Set();
  if (mode !== 'replace') {
    const tree = await chrome.bookmarks.getTree();
    const walk = (nodes) => {
      for (const n of nodes) {
        if (n.url) existing.add(normalizeUrl(n.url));
        if (n.children) walk(n.children);
      }
    };
    walk(tree);
  }

  let added = 0;
  let skipped = 0;
  for (const it of plain) {
    const url = it.url;
    if (mode !== 'replace' && existing.has(normalizeUrl(url))) { skipped++; continue; }
    const parentId = folderByGroup.get(it.groupId) || root.id;
    try {
      await chrome.bookmarks.create({ title: it.title || url, url, parentId });
      added++;
    } catch (e) {
      skipped++;
    }
  }
  return {
    ok: true, mode, added, skipped, secretSkipped,
    total: plain.length, rootId: root.id
  };
}

// 导入前预览：浏览器书签数量 + 插件是否已有数据（决定是否需要选择替换/合并）
async function importFromBookmarksPreview() {
  const tree = await chrome.bookmarks.getTree();
  let count = 0;
  const walk = (nodes) => {
    for (const n of nodes) {
      if (n.url && isHttpUrl(n.url)) count++;
      if (n.children) walk(n.children);
    }
  };
  walk(tree);
  const [items, groups] = await Promise.all([db.getAllItems(), db.getAllGroups()]);
  return {
    ok: true,
    bookmarkCount: count,
    hasData: items.length > 0 || groups.length > 1,
    itemCount: items.length,
    groupCount: groups.length
  };
}

// 统计文件夹树里的书签数量（含所有子文件夹）
function bmCountItems(node) {
  let n = (node.items || []).length;
  for (const c of node.children || []) n += bmCountItems(c);
  return n;
}

// 从浏览器书签导入。mode: 'merge' | 'replace'
// 0.15.5：按书签文件夹树逐层重建分组（保留父子层级 parentId），不再把多层文件夹压成「A / B / C」一个分组名。
async function importFromBookmarks({ mode = 'merge' } = {}) {
  // 书签文件夹树：{ items, children: [{ name, items, children }] }；「上上签」同步根文件夹视为透明层
  const folderTree = bookmarkFolderTree(await chrome.bookmarks.getTree(), BM_ROOT_NAME);
  const totalBookmarks = bmCountItems(folderTree);
  if (!totalBookmarks) return { ok: false, error: '浏览器书签里没有可导入的网页' };

  let groups = await db.getAllGroups();
  if (mode === 'replace') {
    // 替换：清空全部收藏与分组（保留默认分组；兼容默认分组已被删除并重新创建的情况）
    for (const it of await db.getAllItems()) await db.deleteItem(it.id);
    for (const g of groups) {
      if (g.id !== DEFAULT_GROUP_ID) await db.deleteGroup(g.id);
    }
    if (!groups.some((g) => g.id === DEFAULT_GROUP_ID)) {
      await db.putGroup({ id: DEFAULT_GROUP_ID, name: '默认分组', order: 0, createdAt: Date.now(), encrypted: false });
    }
    groups = await db.getAllGroups();
    // 除默认分组外已全部删除：设置里的收藏/查看目标若指向被删分组就成了孤儿引用，
    // 必须同步重置（与 deleteGroup 的处理一致），否则后续收藏会落到不存在的分组
    const sRep = await getSettings();
    const patchRep = {};
    if (sRep.collectGroupId !== DEFAULT_GROUP_ID) patchRep.collectGroupId = DEFAULT_GROUP_ID;
    if (sRep.currentGroupId !== DEFAULT_GROUP_ID && sRep.currentGroupId !== ALL_GROUPS) patchRep.currentGroupId = ALL_GROUPS;
    if (Object.keys(patchRep).length) await saveSettings(patchRep);
  }

  // 分组按「上级 id + 分组名（大小写不敏感）」复用已有分组；缺失的按书签文件夹层级新建（带 parentId）
  const groupKey = (parentId, name) => `${parentId || ''}\u0000${String(name).toLowerCase()}`;
  const groupByKey = new Map();
  for (const g of groups) groupByKey.set(groupKey(groupParentId(g), g.name), g);
  const ensureGroup = async (name, parentId = null) => {
    const n = clampText(name, 20) || '未命名分组';
    const key = groupKey(parentId, n);
    const hit = groupByKey.get(key);
    if (hit) return hit;
    const order = (await db.getAllGroups()).reduce((m, g) => Math.max(m, g.order || 0), 0) + 1;
    const g = { id: uid(), name: n, parentId: parentId || null, order, createdAt: Date.now(), encrypted: false };
    await db.putGroup(g);
    groupByKey.set(key, g);
    return g;
  };

  // 合并模式：已收藏的网址跳过
  const existing = new Set();
  if (mode !== 'replace') {
    for (const it of await db.getAllItems()) {
      if (!it.secret) existing.add(it.normUrl || normalizeUrl(it.url));
    }
  }

  let added = 0;
  let skipped = 0;
  const enrichIds = [];
  const beforeGroups = (await db.getAllGroups()).length;
  const now = Date.now();
  const defaultGroup = groups.find((g) => g.id === DEFAULT_GROUP_ID) || (await ensureGroup('默认分组', null));
  const importItems = async (list, group) => {
    for (const bm of list) {
      const norm = normalizeUrl(bm.url);
      if (mode !== 'replace' && existing.has(norm)) { skipped++; continue; }
      const item = {
        id: uid(),
        groupId: group.id,
        secret: false,
        url: bm.url,
        normUrl: norm,
        title: clampText(bm.title, 300) || hostnameOf(bm.url) || bm.url,
        description: '',
        tags: [],
        thumb: null,
        createdAt: now,
        updatedAt: now
      };
      await db.putItem(item);
      existing.add(norm);
      added++;
      if (enrichIds.length < BM_ENRICH_MAX) enrichIds.push(item.id);
    }
  };
  // 逐层遍历文件夹树：每个文件夹 → 一个分组（parentId 指向父分组），书签归入对应分组，再递归子文件夹
  const walkFolders = async (node, parentId) => {
    for (const child of node.children || []) {
      const g = await ensureGroup(child.name, parentId);
      await importItems(child.items || [], g);
      await walkFolders(child, g.id);
    }
  };
  await importItems(folderTree.items || [], defaultGroup);
  await walkFolders(folderTree, null);

  const afterGroups = (await db.getAllGroups()).length;
  const groupsCreated = Math.max(0, afterGroups - beforeGroups);

  await afterDataChange();
  // 后台异步补全标题 / 缩略图 / 标签（不阻塞导入返回）
  if (enrichIds.length) enrichImportedItems(enrichIds).catch((e) => console.warn('[上上签] bookmark enrich failed', e));
  return {
    ok: true, mode, added, skipped, groupsCreated,
    enrichTotal: enrichIds.length,
    enrichCapped: totalBookmarks - skipped > BM_ENRICH_MAX,
    state: await buildState()
  };
}

// --- 导入后的自动补全：抓页面 <title>/og:title、og:image 缩略图与自动标签 ---
let bmEnrichRunning = false;

function decodeHtmlEntities(s) {
  return String(s || '')
    .replace(/&amp;/gi, '&').replace(/&lt;/gi, '<').replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"').replace(/&#39;|&apos;/gi, "'")
    .replace(/&nbsp;/gi, ' ')
    .replace(/&#(\d+);/g, (_, d) => { try { return String.fromCodePoint(Number(d)); } catch { return ''; } })
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => { try { return String.fromCodePoint(parseInt(h, 16)); } catch { return ''; } });
}

// 从 HTML 头部取 meta 内容（property/name 与 content 属性顺序不限）
function getMeta(html, names) {
  for (const name of names) {
    const esc = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const m1 = html.match(new RegExp(`<meta[^>]+(?:property|name)\\s*=\\s*["']${esc}["'][^>]+content\\s*=\\s*["']([^"']*)["']`, 'i'));
    if (m1 && m1[1]) return decodeHtmlEntities(m1[1]).trim();
    const m2 = html.match(new RegExp(`<meta[^>]+content\\s*=\\s*["']([^"']*)["'][^>]+(?:property|name)\\s*=\\s*["']${esc}["']`, 'i'));
    if (m2 && m2[1]) return decodeHtmlEntities(m2[1]).trim();
  }
  return '';
}

function getHtmlTitle(html) {
  const m = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  return m ? decodeHtmlEntities(m[1]).replace(/\s+/g, ' ').trim() : '';
}

async function readHtmlLimited(res, maxBytes) {
  if (!res || !res.body) return '';
  const reader = res.body.getReader();
  const chunks = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      size += value.length;
      if (size >= maxBytes) break;
    }
  } catch (e) { /* 读取中断按已收部分处理 */ }
  try { reader.cancel(); } catch (e) { /* ignore */ }
  const buf = new Uint8Array(size);
  let off = 0;
  for (const c of chunks) { buf.set(c, off); off += c.length; }
  return new TextDecoder('utf-8', { fatal: false }).decode(buf);
}

// 单条补全：页面标题（<title> / og:title）→ og:image 缩略图 → 自动标签
async function enrichImportedItem(item) {
  let title = item.title || '';
  let description = '';
  let siteName = '';
  let coverUrl = '';
  // 0.14.5：未授权联网补全时不发任何网络请求（避免后台跨域 fetch 触发 CORS 报错），
  //   标题沿用书签 / 链接文字，标签按网址与标题生成，缩略图用占位图。
  const canFetch = await canFetchRemote();
  if (canFetch) {
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), BM_ENRICH_TIMEOUT);
      let html = '';
      try {
        const res = await fetch(item.url, { credentials: 'omit', referrerPolicy: 'no-referrer', signal: ctrl.signal });
        if (res && res.ok) {
          const ct = String(res.headers.get('content-type') || '');
          if (/html|xml/i.test(ct) || !ct) html = await readHtmlLimited(res, BM_HTML_MAX);
        }
      } finally {
        clearTimeout(timer);
      }
      if (html) {
        const ogTitle = getMeta(html, ['og:title']);
        const page_title = getHtmlTitle(html);
        // 页面标题优先；抓不到时保留书签标题
        title = clampText(ogTitle || page_title, 300) || title;
        description = clampText(getMeta(html, ['og:description', 'description', 'twitter:description']), 500);
        siteName = clampText(getMeta(html, ['og:site_name']), 60);
        const cover = getMeta(html, ['og:image', 'og:image:secure_url', 'og:image:url', 'twitter:image', 'image']);
        const linkImg = html.match(/<link[^>]+rel\s*=\s*["']image_src["'][^>]+href\s*=\s*["']([^"']+)["']/i);
        const raw = cover || (linkImg ? linkImg[1] : '');
        if (raw) {
          try { coverUrl = new URL(raw, item.url).href; } catch (e) { coverUrl = ''; }
        }
      }
    } catch (e) { /* 抓取失败：保留书签标题，标签仍按网址生成 */ }
  }

  const tags = suggestTags({ url: item.url, title, description, siteName });
  let thumb = null;
  if (coverUrl) {
    const r = await fetchCoverThumb(coverUrl, 5000);
    if (r && r.thumb) thumb = r.thumb;
  }
  if (!thumb) thumb = await makePlaceholderThumb(hostnameOf(item.url), title);
  return {
    ...item,
    title: clampText(title, 300) || item.title,
    description,
    tags: cleanTags(tags, MAX_AUTO_TAGS, 24),
    thumb,
    updatedAt: Date.now()
  };
}

async function enrichImportedItems(ids, source = 'bookmarks') {
  if (bmEnrichRunning) return { ok: false, error: '已有补全任务在运行' };
  bmEnrichRunning = true;
  const total = ids.length;
  let done = 0;
  try {
    for (const id of ids) {
      const item = await db.getItem(id);
      if (!item || item.secret) { done++; continue; }
      try {
        const enriched = await enrichImportedItem(item);
        // 0.14.1 修复：补全过程包含网络抓取（耗时数秒），期间用户可能已拖动分组 / 移动或删除分组。
        // 不能把抓取前读到的旧快照整条写回（会把 groupId 等字段写回旧值，产生指向已删除分组的孤儿条目），
        // 必须重新读取当前记录，只合并补全得到的标题 / 描述 / 标签 / 缩略图。
        const fresh = await db.getItem(id);
        if (fresh && !fresh.secret) {
          await db.putItem({
            ...fresh,
            title: enriched.title || fresh.title,
            description: enriched.description || fresh.description,
            tags: Array.isArray(enriched.tags) ? enriched.tags : fresh.tags,
            thumb: enriched.thumb || fresh.thumb,
            updatedAt: Date.now()
          });
        }
      } catch (e) {
        console.warn('[上上签] enrich item failed', id, e);
      }
      done++;
      try {
        await chrome.runtime.sendMessage({ type: 'ZANGKE_BOOKMARK_ENRICH', done, total, source });
      } catch (e) { /* 没有监听者时忽略 */ }
      await afterDataChange();
    }
  } finally {
    bmEnrichRunning = false;
  }
  return { ok: true, done, total };
}

// ---------------------------------------------------------------------------
// 批量导入链接：粘贴文本 / txt / csv / rtf，按网站地址自动归类
// ---------------------------------------------------------------------------
const LINK_URL_RE = /https?:\/\/[^\s<>"'()]+/gi;

// 按花括号配对移除 RTF 辅助组（{\*\...}、{\fonttbl...}、{\colortbl...}、{\info...}）
function removeRtfGroups(s, startRe) {
  let out = String(s || '');
  for (;;) {
    const start = out.search(startRe);
    if (start < 0) break;
    let depth = 0;
    let end = -1;
    for (let i = start; i < out.length; i++) {
      const ch = out[i];
      if (ch === '{') depth++;
      else if (ch === '}') { depth--; if (depth === 0) { end = i; break; } }
    }
    if (end < 0) break;
    // 用空格占位移除，避免相邻控制字与正文粘连（如 \ansiRTF 被误吞）
    out = out.slice(0, start) + ' ' + out.slice(end + 1);
  }
  return out;
}

// RTF → 纯文本：去掉控制字与花括号，\par 还原为换行，\'xx 与 \uN 尽力还原
function stripRtf(src) {
  let s = String(src || '');
  s = removeRtfGroups(s, /\{\\\*/g);
  s = removeRtfGroups(s, /\{\\fonttbl/g);
  s = removeRtfGroups(s, /\{\\colortbl/g);
  s = removeRtfGroups(s, /\{\\info/g);
  s = s.replace(/\\par[d]?/gi, '\n');
  s = s.replace(/\\u(-?\d+)\??/g, (_, n) => {
    try { return String.fromCodePoint(((Number(n) % 65536) + 65536) % 65536); } catch (e) { return ''; }
  });
  s = s.replace(/\\'([0-9a-fA-F]{2})/g, (_, h) => {
    try { return String.fromCharCode(parseInt(h, 16)); } catch (e) { return ''; }
  });
  s = s.replace(/\\[a-zA-Z]+-?\d* ?/g, ' ');
  s = s.replace(/[{}]/g, '');
  return s;
}

// 一行 CSV：按逗号切分（支持引号包裹与 "" 转义）
function splitCsvLine(line) {
  const out = [];
  let cur = '';
  let q = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (q) {
      if (ch === '"') {
        if (line[i + 1] === '"') { cur += '"'; i++; } else q = false;
      } else cur += ch;
    } else if (ch === '"') q = true;
    else if (ch === ',') { out.push(cur); cur = ''; }
    else cur += ch;
  }
  out.push(cur);
  return out;
}

// 把粘贴文本 / 文件内容解析成 { url, title } 列表（行内多网址、CSV、RTF 都支持）
function parseLinkEntries(text) {
  const src = String(text || '');
  if (!src.trim()) return [];
  const body = /^\\rtf/i.test(src.trim()) || src.indexOf('\\rtf') >= 0 ? stripRtf(src) : src;
  const out = [];
  const seen = new Set();
  const push = (url, title) => {
    const u = String(url || '').replace(/[.,;:，。；：、)]+$/, '');
    if (!isHttpUrl(u)) return;
    const norm = normalizeUrl(u);
    if (seen.has(norm)) return;
    seen.add(norm);
    out.push({ url: u, title: clampText(title, 300) });
  };
  for (const line of body.split(/\r\n|\r|\n/)) {
    const t = line.trim();
    if (!t) continue;
    // 优先按字段解析（CSV / 制表符分隔）：第一个网址字段当 URL，第一个非网址字段当标题
    const fields = splitCsvLine(t).map((f) => f.trim()).filter(Boolean);
    let url = '';
    let title = '';
    for (const f of fields) {
      if (!url && /^https?:\/\//i.test(f)) { url = f; continue; }
      if (!title && !/^https?:\/\//i.test(f) && !/^[\d\-/: ]+$/.test(f)) title = f;
    }
    if (url) { push(url, title); continue; }
    // 整行找网址：多个网址各导入一条；单个网址时行内其余文字当标题
    const urls = t.match(LINK_URL_RE) || [];
    if (!urls.length) continue;
    if (urls.length > 1) {
      for (const u of urls) push(u, '');
      continue;
    }
    const rest = t.replace(urls[0], '').replace(/^[\s\-–—|·:：]+|[\s\-–—|·:：]+$/g, '').trim();
    push(urls[0], rest);
  }
  return out;
}

// 网站地址 → 自动分组名：已知站点用固定名称（GitHub / bilibili…），其余用主域名
function siteGroupLabel(url) {
  const host = hostnameOf(url);
  return knownTagForHost(host) || rootDomain(host) || '其他';
}

// 批量导入链接：支持按网站自动归类、导入到指定分组或新建分组；已收藏的网址跳过，导入后自动补全
async function importLinks({ text = '', mode = 'auto', targetGroupId = '', newGroupName = '' } = {}) {
  const entries = parseLinkEntries(text);
  if (!entries.length) return { ok: false, error: '没有解析到有效网址（支持直接粘贴、txt / csv / rtf）' };

  const groups = await db.getAllGroups();
  const groupByName = new Map();
  for (const g of groups) groupByName.set(g.name.toLowerCase(), g);

  const existing = new Set();
  for (const it of await db.getAllItems()) {
    if (!it.secret) existing.add(it.normUrl || normalizeUrl(it.url));
  }

  let targetGroup = null;
  let targetGroupName = '';
  let groupsCreated = 0;
  const now = Date.now();

  if (mode === 'group') {
    targetGroup = groups.find((g) => g.id === targetGroupId && !g.encrypted);
    if (!targetGroup) return { ok: false, error: '目标分组不存在或为加密分组' };
    targetGroupName = targetGroup.name;
  } else if (mode === 'new') {
    const n = clampText(newGroupName, 20);
    if (!n) return { ok: false, error: '请输入新建分组名称' };
    if (groupByName.has(n.toLowerCase())) {
      targetGroup = groupByName.get(n.toLowerCase());
      if (targetGroup.encrypted) return { ok: false, error: '已存在同名的加密分组，请换一名称' };
      targetGroupName = targetGroup.name;
    } else {
      const order = groups.reduce((m, g) => Math.max(m, g.order || 0), 0) + 1;
      targetGroup = { id: uid(), name: n, order, createdAt: now, encrypted: false };
      await db.putGroup(targetGroup);
      groupByName.set(n.toLowerCase(), targetGroup);
      groupsCreated++;
      targetGroupName = targetGroup.name;
    }
  }

  let added = 0;
  let skipped = 0;
  const enrichIds = [];
  for (const e of entries) {
    const norm = normalizeUrl(e.url);
    if (existing.has(norm)) { skipped++; continue; }

    let g = targetGroup;
    if (!g) {
      // 自动归类模式
      const label = siteGroupLabel(e.url);
      g = groupByName.get(label.toLowerCase());
      if (!g) {
        const order = (await db.getAllGroups()).reduce((m, x) => Math.max(m, x.order || 0), 0) + 1;
        g = { id: uid(), name: clampText(label, 20) || '其他', order, createdAt: now, encrypted: false };
        await db.putGroup(g);
        groupByName.set(g.name.toLowerCase(), g);
        groupsCreated++;
      }
    }

    const item = {
      id: uid(),
      groupId: g.id,
      secret: false,
      url: e.url,
      normUrl: norm,
      title: e.title || hostnameOf(e.url) || e.url,
      description: '',
      tags: [],
      thumb: null,
      createdAt: now,
      updatedAt: now
    };
    await db.putItem(item);
    existing.add(norm);
    added++;
    if (enrichIds.length < BM_ENRICH_MAX) enrichIds.push(item.id);
  }

  await afterDataChange();
  if (enrichIds.length) enrichImportedItems(enrichIds, 'links').catch((e) => console.warn('[上上签] link enrich failed', e));
  return {
    ok: true, added, skipped, groupsCreated,
    targetGroupName: mode === 'auto' ? '' : targetGroupName,
    enrichTotal: enrichIds.length,
    enrichCapped: entries.length - skipped > BM_ENRICH_MAX,
    state: await buildState()
  };
}

// ---------------------------------------------------------------------------
// 管理状态 / 同步守护页
// ---------------------------------------------------------------------------
async function findSyncContext() {
  try {
    const contexts = await chrome.runtime.getContexts({ contextTypes: ['TAB'] });
    const base = chrome.runtime.getURL('options.html');
    return contexts.find((c) => c.documentUrl && c.documentUrl.startsWith(base) && /[?&]sync=1/.test(c.documentUrl)) || null;
  } catch {
    return null;
  }
}

async function getSyncTabInfo() {
  const c = await findSyncContext();
  return { open: !!c, tabId: c ? c.tabId : null };
}

async function ensureSyncTab() {
  const c = await findSyncContext();
  if (c) return { ok: true, open: true, created: false, tabId: c.tabId };
  const tab = await chrome.tabs.create({
    url: chrome.runtime.getURL('options.html?sync=1'),
    pinned: true,
    active: false
  });
  return { ok: true, open: true, created: true, tabId: tab.id };
}

async function closeSyncTab() {
  const c = await findSyncContext();
  if (!c) return { ok: true, closed: false };
  try { await chrome.tabs.remove(c.tabId); } catch {}
  return { ok: true, closed: true };
}

async function adminState() {
  await checkExpiry();
  const [items, groups, tags, tagCategories, settings, syncTab, incognitoAllowed] = await Promise.all([
    db.getAllItems(),
    db.getAllGroups(),
    db.getAllTags(),
    db.getAllTagCategories(),
    getSettings(),
    getSyncTabInfo(),
    isAllowedIncognitoAccess()
  ]);
  const counts = new Map();
  for (const i of items) counts.set(i.groupId, (counts.get(i.groupId) || 0) + 1);
  const groupsOut = sortGroups(groups).map((g) => ({ ...g, count: counts.get(g.id) || 0 }));
  // 标签使用计数：按标签名（大小写不敏感）聚合。
  // 加密条目需解密才能读到 tags，锁定时跳过（计数偏保守，删除/改名时后台会再次校验并提示）。
  const tagCounts = new Map();
  for (const i of items) {
    let itemTags = [];
    if (i.secret) {
      if (!session.key) continue;
      const p = await decryptRecord(i);
      itemTags = (p && Array.isArray(p.tags)) ? p.tags : [];
    } else {
      itemTags = Array.isArray(i.tags) ? i.tags : [];
    }
    for (const t of itemTags) {
      const k = tagKey(t);
      if (k) tagCounts.set(k, (tagCounts.get(k) || 0) + 1);
    }
  }
  const tagsOut = sortTags(tags).map((t) => ({ ...t, count: tagCounts.get(tagKey(t.name)) || 0 }));
  const catsOut = sortTagCategories(tagCategories).map((c) => ({ ...c, count: tagsOut.filter((t) => t.categoryId === c.id).length }));
  return {
    ok: true,
    incognito: IS_INCOGNITO,
    incognitoAllowed: IS_INCOGNITO || incognitoAllowed,
    stats: computeStats(items, groups, settings, tags),
    groups: groupsOut,
    tags: tagsOut,
    tagCategories: catsOut,
    settings: publicSettings(settings),
    masterInfo: settings.master
      ? { createdAt: settings.master.createdAt || 0, updatedAt: settings.master.updatedAt || 0, iterations: settings.master.iterations || 0 }
      : null,
    session: getPublicSession(settings),
    syncTab
  };
}

// 0.14.1：设置页「分组」单条编辑——按分组返回条目（不含缩略图，减小消息体积）
async function adminGroupItems(groupId) {
  await checkExpiry();
  const gid = String(groupId || '');
  const items = (await db.getAllItems()).filter((i) => i.groupId === gid);
  items.sort(compareManualItems);
  const out = [];
  for (const it of items) {
    const v = await toViewItem(it);
    out.push({
      id: v.id,
      groupId: v.groupId,
      secret: !!v.secret,
      locked: !!v.locked,
      url: v.locked ? '' : (v.url || ''),
      title: v.locked ? '' : (v.title || ''),
      description: v.locked ? '' : (v.description || ''),
      tags: v.locked ? [] : (Array.isArray(v.tags) ? v.tags : []),
      createdAt: v.createdAt || 0,
      updatedAt: v.updatedAt || 0,
      order: typeof v.order === 'number' ? v.order : null
    });
  }
  return { ok: true, items: out };
}

// 0.15.1：条目在分组内拖拽排序——按 orderedIds 重新写入 order（0..n-1），未列出的条目按当前顺序接在后面
async function reorderItems({ groupId, orderedIds } = {}) {
  await checkExpiry();
  const gid = String(groupId || '');
  const all = await db.getAllItems();
  const inGroup = all.filter((i) => i.groupId === gid);
  if (!inGroup.length) return { ok: false, error: '分组暂无收藏' };
  const ids = Array.isArray(orderedIds) ? orderedIds.map(String) : [];
  const map = new Map(inGroup.map((i) => [i.id, i]));
  const seq = [];
  const seen = new Set();
  for (const id of ids) {
    if (map.has(id) && !seen.has(id)) { seen.add(id); seq.push(map.get(id)); }
  }
  for (const it of inGroup.slice().sort(compareManualItems)) {
    if (!seen.has(it.id)) seq.push(it);
  }
  const now = Date.now();
  const writes = seq.map((it, i) => ({ ...it, order: i, updatedAt: now }));
  await db.putItems(writes);
  await afterDataChange();
  return { ok: true, order: seq.map((it) => it.id), state: await buildState() };
}

// 0.15.3：批量移动收藏到另一个分组（圈选后拖到分组行）
// 跨加密边界时自动转换明文 / 密文；移入的条目不带原 order（在新分组显示在最上方）；加密分组需先解锁
async function moveItems({ ids = [], groupId } = {}) {
  await checkExpiry();
  const gid = String(groupId || '');
  const groups = (await db.getAllGroups()).map(normalizeGroup);
  const target = groups.find((g) => g.id === gid);
  if (!target) return { ok: false, error: '目标分组不存在' };
  const uniq = new Set((Array.isArray(ids) ? ids : []).map((x) => String(x || '')).filter(Boolean));
  if (!uniq.size) return { ok: false, error: '请选择要移动的收藏' };
  const items = (await db.getAllItems()).filter((i) => uniq.has(i.id));
  if (!items.length) return { ok: false, error: '收藏不存在' };
  const now = Date.now();
  const writes = [];
  for (const it of items) {
    if (it.groupId === gid) continue;
    if (target.encrypted) {
      if (!session.key) return { ok: false, code: 'LOCKED', error: '请先解锁后再移动到加密分组' };
      if (it.secret) {
        writes.push({ id: it.id, groupId: gid, secret: true, cipher: it.cipher, createdAt: it.createdAt, updatedAt: now });
      } else {
        const cipher = await makeCipher({
          url: it.url || '', title: it.title || '', description: it.description || '',
          tags: it.tags || [], thumb: it.thumb || null
        });
        writes.push({ id: it.id, groupId: gid, secret: true, cipher, createdAt: it.createdAt, updatedAt: now });
      }
    } else if (it.secret) {
      if (!session.key) return { ok: false, code: 'LOCKED', error: '请先解锁后再移动加密收藏' };
      const plain = await decryptRecord(it);
      if (!plain) return { ok: false, error: '部分加密内容解密失败，已中止移动' };
      const rec = plainRecord(plain, gid, it.id, it.createdAt);
      writes.push({ ...rec, updatedAt: now });
    } else {
      const rec = plainRecord(it, gid, it.id, it.createdAt);
      writes.push({ ...rec, updatedAt: now });
    }
  }
  if (!writes.length) return { ok: true, moved: 0, state: await buildState() };
  await db.putItems(writes);
  await afterDataChange();
  return { ok: true, moved: writes.length, state: await buildState() };
}

// 0.15.1：批量删除（横拖 / 双击 / 圈选删除共用），返回被删记录的完整快照供「撤销」恢复
async function deleteItems(ids = []) {
  await checkExpiry();
  const uniq = Array.from(new Set((Array.isArray(ids) ? ids : []).map((x) => String(x || '')).filter(Boolean)));
  const deleted = [];
  for (const id of uniq) {
    const item = await db.getItem(id);
    if (!item) continue;
    deleted.push(item);
    await db.deleteItem(id);
  }
  if (!deleted.length) return { ok: false, error: '收藏不存在' };
  await afterDataChange();
  return { ok: true, deleted, state: await buildState() };
}

// 0.15.1：撤销删除——把 deleteItem / deleteItems 返回的快照写回
async function restoreItems(items = []) {
  await checkExpiry();
  if (!Array.isArray(items) || !items.length) return { ok: false, error: '没有可恢复的收藏' };
  const groups = (await db.getAllGroups()).map(normalizeGroup);
  const groupById = new Map(groups.map((g) => [g.id, g]));
  let count = 0;
  for (const raw of items) {
    if (!raw || typeof raw !== 'object' || typeof raw.id !== 'string' || !raw.id) continue;
    const rawGroup = groupById.get(raw.groupId);
    const target = rawGroup && (!rawGroup.encrypted || raw.secret) ? rawGroup : groupById.get(DEFAULT_GROUP_ID);
    const groupId = target ? target.id : DEFAULT_GROUP_ID;
    const createdAt = typeof raw.createdAt === 'number' && raw.createdAt ? raw.createdAt : Date.now();
    const updatedAt = typeof raw.updatedAt === 'number' && raw.updatedAt ? raw.updatedAt : createdAt;
    const orderPart = typeof raw.order === 'number' && Number.isFinite(raw.order) ? { order: raw.order } : {};
    if (raw.secret) {
      if (!raw.cipher) continue;
      await db.putItem({ id: raw.id, groupId, secret: true, cipher: raw.cipher, createdAt, updatedAt, ...orderPart });
    } else {
      const url = String(raw.url || '');
      await db.putItem({
        ...plainRecord(raw, groupId, raw.id, createdAt),
        updatedAt,
        ...orderPart
      });
    }
    count++;
  }
  if (!count) return { ok: false, error: '没有可恢复的收藏' };
  await afterDataChange();
  return { ok: true, count, state: await buildState() };
}

// ---------------------------------------------------------------------------
// 消息路由
// ---------------------------------------------------------------------------
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg || typeof msg.type !== 'string' || !msg.type.startsWith('ZANGKE_')) return false;
  handleMessage(msg, sender)
    .then((res) => {
      try { sendResponse(res); } catch {}
    })
    .catch((e) => {
      console.error('[上上签] message failed', msg.type, e);
      try { sendResponse({ ok: false, error: e && e.message ? e.message : String(e) }); } catch {}
    });
  return true;
});

async function handleMessage(msg, sender) {
  await ready;
  switch (msg.type) {
    case 'ZANGKE_GET_STATE':
      return buildState();

    case 'ZANGKE_RETRY_TAB': {
      try {
        const tab = await chrome.tabs.get(Number(msg.tabId));
        await handleActionClick(tab);
      } catch (e) { /* ignore */ }
      return { ok: true };
    }

    case 'ZANGKE_FALLBACK_TAB': {
      try {
        const tab = await chrome.tabs.get(Number(msg.tabId));
        const groups = sortGroups(await db.getAllGroups());
        return { ok: true, tab: { url: tab.url || '', title: tab.title || '', status: tab.status || 'complete' }, groups };
      } catch (e) {
        return { ok: false };
      }
    }

    case 'ZANGKE_ADD':
      return addItem(msg.payload || {});

    case 'ZANGKE_UPDATE_ITEM':
      return updateItem({ id: msg.id, patch: msg.patch || {} });

    case 'ZANGKE_DELETE_ITEM':
      return deleteItem(msg.id);

    case 'ZANGKE_REORDER_ITEMS':
      return reorderItems({ groupId: msg.groupId, orderedIds: msg.orderedIds });

    case 'ZANGKE_DELETE_ITEMS':
      return deleteItems(msg.ids);

    case 'ZANGKE_RESTORE_ITEMS':
      return restoreItems(msg.items);

    case 'ZANGKE_MOVE_ITEMS':
      return moveItems({ ids: msg.ids, groupId: msg.groupId });

    case 'ZANGKE_ADD_GROUP':
      return addGroup(msg.name, !!msg.encrypted, msg.parentId || null);

    case 'ZANGKE_SET_GROUP_ENCRYPTION':
      return setGroupEncryption({ id: msg.id, encrypted: !!msg.encrypted });

    case 'ZANGKE_RENAME_GROUP':
      return renameGroup(msg.id, msg.name);

    case 'ZANGKE_REORDER_GROUPS':
      return reorderGroups(msg.orderedIds);

    case 'ZANGKE_MOVE_GROUP':
      return moveGroup({ id: msg.id, parentId: msg.parentId || null, beforeId: msg.beforeId || null, afterId: msg.afterId || null });

    case 'ZANGKE_DELETE_GROUP':
      return deleteGroup(msg.id);

    case 'ZANGKE_TAG_UPSERT':
      // 兼容两种消息形态：{ tag: {...} } 嵌套 或 { name, categoryId, id } 扁平（设置页用后者）
      return upsertTag(msg.tag || { id: msg.id, name: msg.name, categoryId: msg.categoryId });

    case 'ZANGKE_TAG_DELETE':
      return deleteTag(msg.id);

    case 'ZANGKE_TAG_THUMB':
      return setTagThumb(msg);

    case 'ZANGKE_TAG_THUMB_CLEAR':
      return clearTagThumb(msg.id);

    case 'ZANGKE_TAG_CATEGORY_UPSERT':
      // 兼容两种消息形态：{ category: {...} } 嵌套 或 { name, id } 扁平（设置页用后者）
      return upsertTagCategory(msg.category || { id: msg.id, name: msg.name });

    case 'ZANGKE_TAG_CATEGORY_DELETE':
      return deleteTagCategory(msg.id);

    case 'ZANGKE_UPDATE_SETTINGS':
      return updateSettings(msg.patch || {});

    case 'ZANGKE_SET_TIP': {
      // 打赏确认（本地记录支持者身份，无服务端校验——用户自主声明）
      // 0.13.6：按三档金额记录等级（tierId + 等级名 + emoji 徽标）
      // 0.13.7：proof 为交易号后几位自证凭证（仅本地存储，供开发者对账）
      const tierId = String(msg.tierId || '').slice(0, 24);
      const tier = String(msg.tier || '').slice(0, 24);
      const emoji = String(msg.emoji || '').slice(0, 8);
      const proof = String(msg.proof || '').slice(0, 16);
      // 0.13.8：只保留支付宝收款，channel 固定 alipay（字段保留以兼容旧数据）
      const channel = 'alipay';
      await saveSettings({ tip: { at: Date.now(), tierId, tier, emoji, proof, channel } });
      return { ok: true, settings: publicSettings(await getSettings()) };
    }

    case 'ZANGKE_SET_EXTERNAL_DIR':
      return setExternalDir(msg.patch || {});

    case 'ZANGKE_SETUP_MASTER': {
      const r = await setupMaster(msg.password);
      return r;
    }

    case 'ZANGKE_UNLOCK': {
      const r = await unlockWithPassword(msg.password);
      if (!r.ok) return r;
      return { ok: true, session: getPublicSession(await getSettings()), state: await buildState() };
    }

    case 'ZANGKE_LOCK': {
      await lockNow('manual');
      return { ok: true, session: getPublicSession(await getSettings()), state: await buildState() };
    }

    case 'ZANGKE_CHANGE_PASSWORD':
      return changePassword(msg.oldPassword, msg.newPassword, msg.recoveryCode);

    case 'ZANGKE_RECOVERY_CREATE':
      return createRecoveryCode(msg.contact);

    case 'ZANGKE_RECOVERY_RESET':
      return resetWithRecoveryCode(msg.code, msg.newPassword);

    case 'ZANGKE_TOUCH': {
      const expiresAt = await touchSession();
      return { ok: true, expiresAt };
    }

    case 'ZANGKE_CAPTURE': {
      try {
        const shot = await captureShot(sender && sender.tab ? sender.tab.windowId : undefined, msg.rect || null, msg.viewport || null);
        return { ok: true, shot };
      } catch (e) {
        return { ok: false, shot: null, error: e && e.message ? e.message : '截图失败' };
      }
    }

    case 'ZANGKE_FETCH_COVER': {
      const r = await fetchCoverThumb(msg.url, Number(msg.timeout) > 0 ? Math.min(8000, Number(msg.timeout)) : 4500);
      return r && r.thumb ? { ok: true, thumb: r.thumb, icon: !!r.icon } : { ok: false, thumb: null };
    }

    case 'ZANGKE_SUGGEST_TAGS': {
      const tags = suggestTags({
        url: msg.url || '',
        title: msg.title || '',
        description: msg.description || '',
        siteName: msg.siteName || ''
      });
      return { ok: true, tags };
    }

    case 'ZANGKE_OPEN_OPTIONS': {
      try { await chrome.runtime.openOptionsPage(); } catch (e) { return { ok: false, error: e.message }; }
      return { ok: true };
    }

    case 'ZANGKE_OPEN_URL': {
      const url = String(msg.url || '');
      if (!isHttpUrl(url)) return { ok: false, error: '无效的网址' };
      try { await chrome.tabs.create({ url, active: true }); } catch (e) { return { ok: false, error: e.message }; }
      return { ok: true };
    }

    case 'ZANGKE_ADMIN_STATE':
      return adminState();

    case 'ZANGKE_ADMIN_GROUP_ITEMS':
      // 0.14.1：设置页「分组」展开后按分组读取收藏条目（不含缩略图，减小消息体积）
      return adminGroupItems(msg.groupId);

    case 'ZANGKE_EXPORT':
      return exportData();

    case 'ZANGKE_IMPORT':
      return importData(msg.data, msg.source || 'file');

    case 'ZANGKE_BOOKMARK_EXPORT':
      return exportToBookmarks({ mode: msg.mode === 'replace' ? 'replace' : 'merge' });

    case 'ZANGKE_BOOKMARK_IMPORT_PREVIEW':
      return importFromBookmarksPreview();

    case 'ZANGKE_BOOKMARK_IMPORT':
      return importFromBookmarks({ mode: msg.mode === 'replace' ? 'replace' : 'merge' });

    case 'ZANGKE_LINK_IMPORT':
      return importLinks({
        text: msg.text || '',
        mode: msg.mode === 'group' || msg.mode === 'new' ? msg.mode : 'auto',
        targetGroupId: msg.targetGroupId || '',
        newGroupName: msg.newGroupName || ''
      });

    case 'ZANGKE_MARK_SYNCED': {
      const s = await getSettings();
      if (msg.rev != null && Number(msg.rev) === (s.rev || 0)) {
        const saved = await saveSettings({ pendingSync: false, lastSyncAt: Number(msg.at) || Date.now() });
        return { ok: true, pendingSync: false, settings: publicSettings(saved) };
      }
      return { ok: true, pendingSync: !!s.pendingSync, settings: publicSettings(s) };
    }

    case 'ZANGKE_ENSURE_SYNC_TAB':
      return ensureSyncTab();

    case 'ZANGKE_CLOSE_SYNC_TAB':
      return closeSyncTab();

    case 'ZANGKE_SYNC_TAB_INFO':
      return { ok: true, ...(await getSyncTabInfo()) };

    default:
      return { ok: false, error: `未知消息：${msg.type}` };
  }
}
