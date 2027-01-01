// 上上签 · 设置页 / 同步守护（ES module）
import { passwordStrength } from './lib/crypto.js';
import { formatBytes, formatClock, bytesToB64, dataURLToBytes, extractImageUrl, flattenGroupTree, buildGroupForest, groupDescendantIds, groupOptionLabel } from './lib/util.js';

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
const SYNC_MODE = new URLSearchParams(location.search).get('sync') === '1';
// 无痕实例（manifest "incognito": "split"）：独立进程、独立内存存储
const IS_INCOGNITO = !!(chrome.extension && chrome.extension.inIncognitoContext);

const state = {
  admin: null,
  adminSig: '',
  handle: null,
  permission: 'missing', // granted | prompt | denied | missing
  syncing: false,
  lastSeenStamp: null,
  syncLog: [],
  autoSyncDebounce: null,
  autoSyncTimer: null,
  autoFailAt: 0,
  // 0.14.1：分组页「展开查看 / 单条编辑」状态
  expandedGroups: new Set(),
  groupItems: new Map(), // groupId -> 条目数组（不含缩略图）
  groupItemsLoading: new Set(),
  // 0.15.1：圈选选中的条目 id 集合（批量删除用）
  selectedItemIds: new Set()
};

// ---------------------------------------------------------------------------
// 基础工具
// ---------------------------------------------------------------------------
function el(tag, cls, text) {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text != null) node.textContent = text;
  return node;
}

function esc(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

// 0.14.4：设置页线性小图标（14px，颜色继承按钮）与统一图标按钮
const ICONS = {
  pencil: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17 3a2.83 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5z"/><path d="m15 5 4 4"/></svg>',
  trash: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/><path d="M10 11v6M14 11v6"/></svg>',
  arrowUp: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 19V5"/><path d="m5 12 7-7 7 7"/></svg>',
  arrowDown: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 5v14"/><path d="m19 12-7 7-7-7"/></svg>',
  lock: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>',
  unlock: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 9.9-1"/></svg>',
  plus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>',
  cornerUpLeft: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 14L4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 6 6v5"/></svg>'
};

function iconBtn(name, title, cls = '', onClick = null) {
  const b = el('button', 'icon-btn' + (cls ? ' ' + cls : ''));
  b.type = 'button';
  b.title = title;
  b.setAttribute('aria-label', title);
  b.innerHTML = ICONS[name] || '';
  if (onClick) b.addEventListener('click', onClick);
  return b;
}

function kvRow(k, v, cls = '') {
  return `<div class="kv"><span class="kv-k">${esc(k)}</span><span class="kv-v ${cls}">${esc(v)}</span></div>`;
}

function send(msg) {
  return new Promise((resolve, reject) => {
    try {
      chrome.runtime.sendMessage(msg, (res) => {
        const err = chrome.runtime.lastError;
        if (err) { reject(new Error(err.message || '扩展后台不可用')); return; }
        resolve(res);
      });
    } catch (e) { reject(e); }
  });
}

function toast(text, type = 'info', opts = {}) {
  const root = $('#toastRoot');
  if (!root) return null;
  const t = el('div', 'toast' + (type === 'error' ? ' is-error' : type === 'ok' ? ' is-ok' : ''));
  t.appendChild(el('span', 'toast-text', text));
  let timer = null;
  const dismiss = () => {
    if (timer) clearTimeout(timer);
    t.style.opacity = '0';
    t.style.transform = 'translateY(6px)';
    t.style.transition = 'all .25s';
    setTimeout(() => t.remove(), 280);
  };
  // 0.15.1：可带操作按钮（删除后的「撤销」）
  if (opts.actionLabel && typeof opts.onAction === 'function') {
    const btn = el('button', 'toast-action', opts.actionLabel);
    btn.type = 'button';
    btn.addEventListener('click', () => {
      const fn = opts.onAction;
      dismiss();
      try { fn(); } catch (e) { /* ignore */ }
    });
    t.appendChild(btn);
  }
  root.appendChild(t);
  timer = setTimeout(dismiss, Number(opts.duration) > 0 ? Number(opts.duration) : 3000);
  return t;
}

function log(line) {
  const d = new Date();
  const p = (x) => String(x).padStart(2, '0');
  const stamped = `[${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}] ${line}`;
  state.syncLog.push(stamped);
  if (state.syncLog.length > 50) state.syncLog.shift();
  const text = state.syncLog.join('\n');
  for (const id of ['#syncLog', '#syncModeLog']) {
    const n = $(id);
    if (n) { n.textContent = text; n.scrollTop = n.scrollHeight; }
  }
}

function showDialog({ title, desc = '', input = null, confirmText = '确定', cancelText = '取消', danger = false }) {
  return new Promise((resolve) => {
    const root = $('#dialogRoot');
    const inputType = input && input.type === 'password' ? 'password' : 'text';
    root.innerHTML = `<div class="dialog-layer"><div class="dialog" role="dialog" aria-modal="true">
      <h3>${esc(title)}</h3>${desc ? `<p>${esc(desc)}</p>` : ''}
      ${input ? `<input class="input" id="dlgInput" type="${inputType}" maxlength="${Number(input.maxLength) || 80}" placeholder="${esc(input.placeholder || '')}" value="${esc(input.value || '')}" autocomplete="off">` : ''}
      <div class="error" id="dlgError"></div>
      <div class="dialog-actions"><button class="btn btn-ghost" id="dlgCancel" type="button">${esc(cancelText)}</button><button class="btn ${danger ? 'btn-danger' : 'btn-primary'}" id="dlgOk" type="button">${esc(confirmText)}</button></div>
    </div></div>`;
    const layer = root.querySelector('.dialog-layer');
    const inputEl = root.querySelector('#dlgInput');
    const finish = (val) => {
      document.removeEventListener('keydown', onKey, true);
      root.innerHTML = '';
      resolve(val);
    };
    const onKey = (e) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); finish(null); }
    };
    document.addEventListener('keydown', onKey, true);
    root.querySelector('#dlgCancel').addEventListener('click', () => finish(null));
    layer.addEventListener('mousedown', (e) => { if (e.target === layer) finish(null); });
    const ok = () => {
      if (input) {
        const v = inputEl.value.trim();
        if (!v) {
          const err = root.querySelector('#dlgError');
          err.textContent = '请输入内容';
          err.classList.add('is-show');
          inputEl.focus();
          return;
        }
        finish(v);
      } else finish(true);
    };
    root.querySelector('#dlgOk').addEventListener('click', ok);
    if (input) inputEl.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); ok(); } });
    setTimeout(() => {
      try {
        (inputEl || root.querySelector('#dlgOk')).focus();
        if (inputEl) inputEl.select();
      } catch (e) { /* ignore */ }
    }, 30);
  });
}

// 多按钮选择弹窗：choices = [{ value, label, desc, danger }]，取消/关闭返回 null
function showChoiceDialog({ title, desc = '', choices = [] }) {
  return new Promise((resolve) => {
    const root = $('#dialogRoot');
    const btns = choices.map((c, i) => `<button class="btn ${c.danger ? 'btn-danger' : i === 0 ? 'btn-primary' : 'btn-ghost'}" data-choice="${esc(c.value)}" type="button">${esc(c.label)}</button>`).join('');
    root.innerHTML = `<div class="dialog-layer"><div class="dialog" role="dialog" aria-modal="true">
      <h3>${esc(title)}</h3>${desc ? `<p>${esc(desc)}</p>` : ''}
      <div class="dialog-actions">${btns}<button class="btn btn-ghost" data-choice="__cancel__" type="button">取消</button></div>
    </div></div>`;
    const layer = root.querySelector('.dialog-layer');
    const finish = (val) => {
      document.removeEventListener('keydown', onKey, true);
      root.innerHTML = '';
      resolve(val);
    };
    const onKey = (e) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); finish(null); }
    };
    document.addEventListener('keydown', onKey, true);
    root.querySelectorAll('[data-choice]').forEach((b) => {
      b.addEventListener('click', () => {
        const v = b.dataset.choice;
        finish(v === '__cancel__' ? null : v);
      });
    });
    layer.addEventListener('mousedown', (e) => { if (e.target === layer) finish(null); });
    setTimeout(() => { try { root.querySelector('[data-choice]').focus(); } catch (e) { /* ignore */ } }, 30);
  });
}

// ---------------------------------------------------------------------------
// 外部目录句柄存储（扩展 origin 的 IndexedDB，可结构化克隆 FileSystemDirectoryHandle）
// ---------------------------------------------------------------------------
const FS_DB = 'zangke-fs';
const FS_STORE = 'handles';
const FS_KEY = 'externalDir';
let fsDbPromise = null;

function openFsDb() {
  if (fsDbPromise) return fsDbPromise;
  fsDbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(FS_DB, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(FS_STORE)) db.createObjectStore(FS_STORE);
    };
    req.onsuccess = () => {
      const db = req.result;
      db.onversionchange = () => db.close();
      resolve(db);
    };
    req.onerror = () => reject(req.error || new Error('无法打开句柄存储'));
  });
  return fsDbPromise;
}

function fsTx(mode, fn) {
  return openFsDb().then((db) => new Promise((resolve, reject) => {
    const tx = db.transaction(FS_STORE, mode);
    const store = tx.objectStore(FS_STORE);
    let result;
    const req = fn(store);
    if (req) req.onsuccess = () => { result = req.result; };
    tx.oncomplete = () => resolve(result);
    tx.onerror = () => reject(tx.error || new Error('句柄存储事务失败'));
    tx.onabort = () => reject(tx.error || new Error('句柄存储事务中止'));
  }));
}

async function fsGet() { return fsTx('readonly', (s) => s.get(FS_KEY)); }
async function fsPut(handle) { return fsTx('readwrite', (s) => s.put(handle, FS_KEY)); }
async function fsDelete() { return fsTx('readwrite', (s) => s.delete(FS_KEY)); }

async function initHandle() {
  try { state.handle = (await fsGet()) || null; } catch (e) { state.handle = null; }
  await refreshPermission();
}

async function refreshPermission() {
  if (!state.handle) { state.permission = 'missing'; return; }
  try {
    state.permission = await state.handle.queryPermission({ mode: 'readwrite' });
  } catch (e) {
    state.permission = 'prompt';
  }
}

// ---------------------------------------------------------------------------
// 目录读写
// ---------------------------------------------------------------------------
async function writeText(dir, name, text) {
  const fh = await dir.getFileHandle(name, { create: true });
  const w = await fh.createWritable();
  await w.write(text);
  await w.close();
}

async function writeBytes(dir, name, bytes) {
  const fh = await dir.getFileHandle(name, { create: true });
  const w = await fh.createWritable();
  await w.write(bytes);
  await w.close();
}

async function readManifest(handle) {
  let fh;
  try {
    fh = await handle.getFileHandle('zangke.json');
  } catch (e) {
    if (e && (e.name === 'NotFoundError' || e.name === 'TypeMismatchError')) return null;
    throw e;
  }
  const file = await fh.getFile();
  const text = await file.text();
  let data;
  try {
    data = JSON.parse(text);
  } catch (e) {
    throw new Error('zangke.json 不是有效的 JSON，已跳过本次读取');
  }
  if (!data || data.schema !== 1 || !Array.isArray(data.items)) return null;
  return data;
}

async function hydrateManifest(handle, manifest) {
  const items = [];
  for (const it of manifest.items) {
    if (!it || typeof it !== 'object') continue;
    if (it.secret) {
      items.push({ id: it.id, groupId: it.groupId, secret: true, cipher: it.cipher, createdAt: it.createdAt, updatedAt: it.updatedAt });
      continue;
    }
    let thumb = typeof it.thumb === 'string' && it.thumb.startsWith('data:image/') ? it.thumb : null;
    if (!thumb && typeof it.thumbFile === 'string' && /^thumbs\/[A-Za-z0-9._-]+\.webp$/.test(it.thumbFile)) {
      try {
        const fh = await handle.getFileHandle(it.thumbFile);
        const file = await fh.getFile();
        const buf = new Uint8Array(await file.arrayBuffer());
        const mime = file.type || 'image/webp';
        thumb = `data:${mime};base64,${bytesToB64(buf)}`;
      } catch (e) { thumb = null; }
    }
    items.push({
      id: it.id, groupId: it.groupId, secret: false, url: it.url, title: it.title,
      description: it.description || '', tags: Array.isArray(it.tags) ? it.tags : [], thumb,
      createdAt: it.createdAt, updatedAt: it.updatedAt
    });
  }
  return {
    schema: manifest.schema || 1,
    app: manifest.app || '上上签',
    version: manifest.version || '',
    exportedAt: manifest.exportedAt,
    rev: manifest.rev,
    master: manifest.master || null,
    groups: Array.isArray(manifest.groups) ? manifest.groups : [],
    items
  };
}

function thumbFileName(id) {
  return `${String(id).replace(/[^A-Za-z0-9._-]/g, '_')}.webp`;
}

async function writeManifest(handle, exp) {
  const thumbsDir = await handle.getDirectoryHandle('thumbs', { create: true });
  const keep = new Set();
  const items = [];
  for (const it of exp.items) {
    if (it.secret) { items.push(it); continue; }
    let thumbFile = null;
    if (typeof it.thumb === 'string' && it.thumb.startsWith('data:image/')) {
      const name = thumbFileName(it.id);
      await writeBytes(thumbsDir, name, dataURLToBytes(it.thumb));
      keep.add(name);
      thumbFile = `thumbs/${name}`;
    }
    const rest = { ...it };
    delete rest.thumb;
    items.push({ ...rest, thumbFile });
  }
  const manifest = {
    schema: exp.schema,
    app: exp.app,
    version: exp.version,
    exportedAt: exp.exportedAt,
    rev: exp.rev,
    master: exp.master || null,
    groups: exp.groups || [],
    items
  };
  await writeText(handle, 'zangke.json', JSON.stringify(manifest, null, 2));
  // 清理已删除条目对应的缩略图文件
  try {
    const stale = [];
    for await (const [name, h] of thumbsDir.entries()) {
      if (h.kind === 'file' && !keep.has(name)) stale.push(name);
    }
    for (const name of stale) { try { await thumbsDir.removeEntry(name); } catch (e) { /* ignore */ } }
  } catch (e) { /* ignore */ }
  return manifest;
}

function logImport(res, prefix) {
  if (!res || !res.ok) return;
  if (!res.changed && !(res.warnings && res.warnings.length)) {
    log(`${prefix}：外部目录没有新变化`);
    return;
  }
  log(`${prefix}：新增 ${res.added}，更新 ${res.updated}，跳过 ${res.skipped}${res.masterAdopted ? '；已采用共享主密码配置' : ''}`);
  for (const w of res.warnings || []) log(`  ⚠ ${w}`);
}

async function withSyncLock(fn) {
  if (navigator.locks && typeof navigator.locks.request === 'function') {
    return navigator.locks.request('zangke-sync', fn);
  }
  return fn();
}

function renderSyncState() {
  if (SYNC_MODE) renderSyncMode();
  else renderStorage();
}

async function runSync({ pull = true, push = true, reason = '', silent = false } = {}) {
  if (state.syncing) return { ok: false, busy: true };
  if (!state.handle) {
    if (!silent) toast('尚未配置外部目录', 'error');
    return { ok: false, error: 'missing' };
  }
  if (state.permission !== 'granted') {
    await refreshPermission();
    if (state.permission !== 'granted') {
      state.autoFailAt = Date.now();
      if (!silent) toast('外部目录尚未授权，请点击“重新授权”', 'error');
      renderSyncState();
      return { ok: false, needPermission: true };
    }
  }
  state.syncing = true;
  renderSyncState();
  let result = { ok: false };
  try {
    await withSyncLock(async () => {
      const handle = state.handle;
      if (pull) {
        const remote = await readManifest(handle);
        if (remote) {
          if (remote.exportedAt !== state.lastSeenStamp) {
            const data = await hydrateManifest(handle, remote);
            const res = await send({ type: 'ZANGKE_IMPORT', data, source: 'nas' });
            state.lastSeenStamp = remote.exportedAt;
            if (res && res.ok) {
              logImport(res, '拉取');
              if (res.changed) await refreshAdmin();
            }
          }
        } else {
          state.lastSeenStamp = null;
        }
      }
      if (push) {
        const expRes = await send({ type: 'ZANGKE_EXPORT' });
        if (!expRes || !expRes.ok) throw new Error('导出数据失败');
        const exp = expRes.data;
        const manifest = await writeManifest(handle, exp);
        state.lastSeenStamp = manifest.exportedAt;
        const mark = await send({ type: 'ZANGKE_MARK_SYNCED', rev: exp.rev, at: Date.now() });
        log(`${reason || '同步'}：已写入 zangke.json（${manifest.items.length} 条，rev ${manifest.rev}）${mark && mark.pendingSync ? '；仍有新改动，稍后继续同步' : ''}`);
        result = { ok: true };
      } else {
        log(`${reason || '仅拉取'}：完成`);
        result = { ok: true };
      }
    });
  } catch (e) {
    const msg = (e && e.message) || String(e);
    if (e && (e.name === 'NotAllowedError' || e.name === 'SecurityError')) state.permission = 'prompt';
    log(`同步失败：${msg}`);
    if (silent) state.autoFailAt = Date.now();
    else toast('同步失败：' + msg, 'error');
    result = { ok: false, error: msg };
  } finally {
    state.syncing = false;
    await refreshAdmin();
  }
  return result;
}

async function checkRemote() {
  if (state.syncing || !state.handle || state.permission !== 'granted' || !state.admin) return;
  if (!state.admin.settings.externalDir.enabled) return;
  let remote;
  try {
    remote = await readManifest(state.handle);
  } catch (e) {
    log('检查外部目录失败：' + ((e && e.message) || e));
    return;
  }
  if (!remote || remote.exportedAt === state.lastSeenStamp) return;

  state.syncing = true;
  renderSyncState();
  try {
    await withSyncLock(async () => {
      const again = await readManifest(state.handle);
      if (!again || again.exportedAt === state.lastSeenStamp) return;
      const data = await hydrateManifest(state.handle, again);
      const res = await send({ type: 'ZANGKE_IMPORT', data, source: 'nas' });
      state.lastSeenStamp = again.exportedAt;
      if (res && res.ok) {
        logImport(res, '自动拉取');
        if (res.changed) {
          await refreshAdmin();
          if (res.state && res.state.settings.pendingSync) scheduleAutoSync(300);
        }
      }
    });
  } catch (e) {
    log('拉取外部更新失败：' + ((e && e.message) || e));
  } finally {
    state.syncing = false;
    await refreshAdmin();
  }
}

function shouldAutoSync() {
  if (!state.admin) return false;
  const dir = state.admin.settings.externalDir;
  if (!dir.enabled || !dir.autoSync) return false;
  if (SYNC_MODE) return true;
  // 设置页：只有“同步守护”未运行时才由设置页代劳
  return !(state.admin.syncTab && state.admin.syncTab.open);
}

function scheduleAutoSync(delay = 900) {
  clearTimeout(state.autoSyncDebounce);
  state.autoSyncDebounce = setTimeout(async () => {
    await refreshAdmin();
    if (!shouldAutoSync()) return;
    if (state.syncing) { scheduleAutoSync(500); return; }
    if (Date.now() - state.autoFailAt < 12000) return;
    if (state.admin.settings.pendingSync) await runSync({ pull: true, push: true, reason: '自动同步', silent: true });
    else await checkRemote();
  }, delay);
}

// ---------------------------------------------------------------------------
// 渲染
// ---------------------------------------------------------------------------
async function refreshAdmin() {
  try {
    const res = await send({ type: 'ZANGKE_ADMIN_STATE' });
    if (res && res.ok) {
      // 0.14.1：数据没变化时跳过重绘，避免每 5 秒刷新打断分组展开 / 输入
      const sig = JSON.stringify(res);
      if (sig === state.adminSig) return;
      const prevUnlocked = !!(state.admin && state.admin.session && state.admin.session.unlocked);
      const nextUnlocked = !!(res.session && res.session.unlocked);
      state.adminSig = sig;
      state.admin = res;
      // 0.14.5：锁定时隐藏加密分组——锁定瞬间清掉加密分组的条目缓存；解锁瞬间重新加载已展开分组
      if (res.session) {
        if (!nextUnlocked) {
          for (const g of (res.groups || [])) if (g.encrypted) state.groupItems.delete(g.id);
        } else if (!prevUnlocked) {
          for (const gid of Array.from(state.expandedGroups)) state.groupItems.delete(gid);
          setTimeout(() => { for (const gid of Array.from(state.expandedGroups)) loadGroupItems(gid); }, 0);
        }
      }
      if (SYNC_MODE) renderSyncMode();
      else { renderAll(); refreshRemoteFetchPerm(); }
    }
  } catch (e) { /* 后台可能正在唤醒 */ }
}

function renderAll() {
  renderIncognito();
  renderTopbar();
  renderOverview();
  renderGroups();
  renderTags();
  renderSecurity();
  renderStorage();
}

function renderIncognito() {
  const a = state.admin;
  const badge = $('#topIncogBadge');
  const banner = $('#incogBanner');
  if (badge) badge.hidden = !IS_INCOGNITO;
  if (banner) banner.hidden = !IS_INCOGNITO;
  const mode = $('#incogMode');
  const allowed = $('#incogAllowed');
  if (mode) mode.textContent = IS_INCOGNITO ? '无痕模式（独立、仅内存）' : '普通模式';
  if (allowed) {
    const ok = IS_INCOGNITO || !!(a && a.incognitoAllowed);
    allowed.textContent = ok ? '已允许' : '未允许（在 chrome://extensions → 上上签 → 详情 → 允许无痕模式 中开启）';
    allowed.className = 'kv-v ' + (ok ? 'is-ok' : 'is-warn');
  }
}

function renderTopbar() {
  const a = state.admin;
  if (!a) return;
  const s = a.session;
  const badge = $('#topLockBadge');
  const btn = $('#topLockBtn');
  badge.className = 'badge ' + (!s.hasMaster ? '' : s.unlocked ? 'badge-green' : 'badge-amber');
  badge.innerHTML = `<span class="badge-dot"></span>${!s.hasMaster ? '加密未启用' : s.unlocked ? '已解锁' : '已锁定'}`;
  if (!s.hasMaster) { btn.hidden = true; return; }
  btn.hidden = false;
  btn.textContent = s.unlocked ? '立即锁定' : '解锁…';
  btn.onclick = s.unlocked ? lockNow : unlockDialog;
}

function renderOverview() {
  const a = state.admin;
  if (!a) return;
  const dir = a.settings.externalDir;
  $('#statTotal').textContent = String(a.stats.total);
  $('#statTotalSub').textContent = `普通 ${a.stats.total - a.stats.secret} · 加密 ${a.stats.secret}`;
  $('#statSecret').textContent = String(a.stats.secret);
  $('#statSecretSub').textContent = !a.session.hasMaster ? '未启用加密' : a.session.unlocked ? '已解锁' : '已锁定';
  $('#statGroups').textContent = String(a.stats.groups);
  $('#statBytes').textContent = formatBytes(a.stats.localBytes);

  const permText = !state.handle ? '未选择目录'
    : state.permission === 'granted' ? '已授权'
      : state.permission === 'prompt' ? '需要重新授权'
        : state.permission === 'denied' ? '已拒绝' : '未知';
  const rows = [
    kvRow('加密分组', !a.session.hasMaster ? '未启用（可在“加密与自动锁定”中设置主密码）' : a.session.unlocked ? '已解锁（会话密钥在内存中）' : '已锁定（密文不可读）'),
    kvRow('自定义标签', a.stats.tags ? `${a.stats.tags} 个标签 · ${(a.tagCategories || []).length} 个分类` : '未使用（可在「标签」中创建）'),
    kvRow('外部存储目录', dir.enabled ? `${(state.handle && state.handle.name) || dir.name || '未命名'} · ${permText}` : '未配置（数据仅保存在本地）'),
    kvRow('自动同步', dir.enabled ? (dir.autoSync ? (a.syncTab.open ? '运行中（同步守护标签页）' : '已开启，但同步守护未运行') : '关闭（可手动同步）') : '—'),
    kvRow('上次同步', a.settings.lastSyncAt ? formatClock(a.settings.lastSyncAt) : '尚未同步'),
    kvRow('待同步', a.settings.pendingSync ? '有改动等待写入外部目录' : '无')
  ];
  $('#overviewStatus').innerHTML = rows.join('');
}

// 0.15.0：分组树——按 parentId 分层渲染；加密分组未解锁时连同其下级一起隐藏
function visibleGroupTree(a) {
  const groups = Array.isArray(a.groups) ? a.groups : [];
  const lockedEnc = !a.session || !a.session.unlocked;
  const hidden = new Set();
  if (lockedEnc) {
    for (const g of groups) {
      if (!g.encrypted) continue;
      hidden.add(g.id);
      for (const id of groupDescendantIds(groups, g.id)) hidden.add(id);
    }
  }
  return flattenGroupTree(groups.filter((g) => !hidden.has(g.id)));
}

function siblingGroupsOf(g) {
  const groups = (state.admin && state.admin.groups) || [];
  const pid = g.parentId || null;
  return groups
    .filter((x) => (x.parentId || null) === pid)
    .sort((x, y) => (x.order || 0) - (y.order || 0) || (x.createdAt || 0) - (y.createdAt || 0));
}

function renderGroups() {
  const a = state.admin;
  if (!a) return;
  // 0.15.1：清理已不存在的选中项并刷新批量操作条
  if (state.selectedItemIds.size) {
    const known = new Set();
    for (const arr of state.groupItems.values()) for (const it of arr || []) known.add(it.id);
    for (const id of Array.from(state.selectedItemIds)) if (!known.has(id)) state.selectedItemIds.delete(id);
  }
  updateItemSelBar();
  const list = $('#groupList');
  list.innerHTML = '';
  if (!a.groups.length) {
    list.appendChild(el('div', 'note', '还没有分组。'));
    return;
  }
  const nodes = visibleGroupTree(a);
  for (const { group: g, depth } of nodes) list.appendChild(renderGroupBlock(g, depth, a));
}

// 0.15.3：分组名行内改名（双击分组名触发；Enter / 失焦保存，Esc 取消）
function startGroupNameEdit(g, nameEl) {
  if (!g || !nameEl || !nameEl.parentNode) return;
  if (nameEl.parentNode.querySelector('.g-name-input')) return;
  const input = document.createElement('input');
  input.type = 'text';
  input.className = 'g-name-input';
  input.maxLength = 20;
  input.value = g.name || '';
  input.setAttribute('aria-label', '编辑分组名称');
  input.draggable = false;
  input.addEventListener('dragstart', (e) => e.preventDefault());
  nameEl.replaceWith(input);
  let done = false;
  const restore = () => { if (input.parentNode) input.replaceWith(nameEl); };
  const finish = async (commit) => {
    if (done) return;
    done = true;
    const next = input.value.trim();
    if (!commit || next === g.name) { restore(); return; }
    if (!next) { toast('分组名称不能为空', 'error'); done = false; input.focus(); return; }
    let res = null;
    try { res = await send({ type: 'ZANGKE_RENAME_GROUP', id: g.id, name: next }); } catch (err) { res = null; }
    if (res && res.ok) {
      toast('已重命名', 'ok');
      await refreshAdmin();
    } else {
      toast((res && res.error) || '重命名失败', 'error');
      done = false;
      input.focus();
    }
  };
  input.addEventListener('keydown', (ev) => {
    if (ev.isComposing) return;
    if (ev.key === 'Enter') { ev.preventDefault(); ev.stopPropagation(); finish(true); }
    else if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); finish(false); }
  });
  input.addEventListener('click', (ev) => ev.stopPropagation());
  input.addEventListener('dblclick', (ev) => ev.stopPropagation());
  input.addEventListener('blur', () => { finish(true); });
  setTimeout(() => { try { input.focus(); input.select(); } catch (err) { /* ignore */ } }, 20);
}

function renderGroupBlock(g, depth, a) {
  const expanded = state.expandedGroups.has(g.id);
  const block = el('div', 'group-block' + (depth ? ' is-child' : ''));
  block.dataset.groupBlock = g.id;
  block.dataset.depth = String(depth);
  block.style.setProperty('--depth', String(depth));
  // 0.14.3：去掉小箭头，整行（分组名 / 计数 / 空白处）点击即展开或收起下级收藏
  const row = el('div', 'group-row' + (expanded ? ' is-open' : '') + (depth ? ' is-child-row' : ''));
  row.draggable = true;
  row.dataset.dragGroup = g.id;
  row.dataset.depth = String(depth);
  row.style.setProperty('--depth', String(depth));
  row.title = '点击展开 / 收起该分组的收藏；拖动可调整同级顺序，拖到某个分组中间可把它变为该分组的下级';
  const handle = el('span', 'g-handle');
  handle.setAttribute('aria-hidden', 'true');
  handle.innerHTML = '<svg viewBox="0 0 24 24" width="12" height="12" fill="currentColor"><circle cx="9" cy="6" r="1.5"/><circle cx="15" cy="6" r="1.5"/><circle cx="9" cy="12" r="1.5"/><circle cx="15" cy="12" r="1.5"/><circle cx="9" cy="18" r="1.5"/><circle cx="15" cy="18" r="1.5"/></svg>';
  row.appendChild(handle);
  const gname = el('span', 'g-name', g.name);
  row.appendChild(gname);
  row.appendChild(el('span', 'g-count', `${g.count} 条`));
  if (g.id === 'default') row.appendChild(el('span', 'badge badge-indigo', '默认'));
  if (g.encrypted) row.appendChild(el('span', 'badge badge-amber', '加密分组'));
  // 0.14.4：分组操作改为图标按钮；0.15.0 增加「新建下级分组」与「移出到顶层」
  const sibs = siblingGroupsOf(g);
  const sibIdx = sibs.findIndex((x) => x.id === g.id);
  const actions = el('div', 'g-actions');
  const left = iconBtn('arrowUp', '上移分组', '', () => moveGroup(g.id, -1));
  left.disabled = sibIdx <= 0;
  actions.appendChild(left);
  const right = iconBtn('arrowDown', '下移分组', '', () => moveGroup(g.id, 1));
  right.disabled = sibIdx < 0 || sibIdx >= sibs.length - 1;
  actions.appendChild(right);
  actions.appendChild(iconBtn('plus', '新建下级分组', 'is-add', () => createSubgroup(g)));
  if (g.parentId && g.id !== 'default') {
    actions.appendChild(iconBtn('cornerUpLeft', '移出到顶层', '', () => moveGroupToRoot(g)));
  }
  // 0.14.5：锁图标统一为闭合锁——普通分组灰色（点击设为加密），已加密分组红色（点击取消加密）
  actions.appendChild(iconBtn('lock', g.encrypted ? '取消加密分组（当前已加密）' : '设为加密分组', g.encrypted ? 'is-locked' : '', () => toggleGroupEncryption(g)));
  actions.appendChild(iconBtn('pencil', '重命名分组', '', () => renameGroup(g)));
  actions.appendChild(iconBtn('trash', '删除分组', 'is-danger', () => deleteGroup(g)));
  row.appendChild(actions);
  // 0.14.3：整行点击切换展开；行内操作按钮与拖拽手柄不触发
  // 0.15.3：分组名双击行内改名——单击分组名延迟 200ms 展开 / 收起，避免双击时先重绘导致改名失效
  let nameClickTimer = null;
  row.addEventListener('click', (e) => {
    if (e.target.closest('.g-actions') || e.target.closest('.g-handle')) return;
    if (e.target.closest('.g-name, .g-name-input')) return;
    toggleGroupExpand(g.id);
  });
  gname.addEventListener('click', (e) => {
    if (e.target.closest('.g-name-input')) return;
    if (e.detail > 1) {
      if (nameClickTimer) { clearTimeout(nameClickTimer); nameClickTimer = null; }
      return;
    }
    if (nameClickTimer) clearTimeout(nameClickTimer);
    nameClickTimer = setTimeout(() => { nameClickTimer = null; toggleGroupExpand(g.id); }, 200);
  });
  gname.addEventListener('dblclick', (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (nameClickTimer) { clearTimeout(nameClickTimer); nameClickTimer = null; }
    startGroupNameEdit(g, gname);
  });
  block.appendChild(row);
  if (expanded) block.appendChild(renderGroupItemsBlock(g));
  return block;
}

// 0.14.1：展开分组的条目列表（单条查看 / 编辑 / 删除）
function renderGroupItemsBlock(g) {
  const wrap = el('div', 'group-items');
  wrap.dataset.groupItems = g.id;
  if (state.groupItemsLoading.has(g.id)) {
    wrap.appendChild(el('div', 'group-items-note', '正在加载该分组的收藏…'));
    return wrap;
  }
  if (!state.groupItems.has(g.id)) {
    wrap.appendChild(el('div', 'group-items-note', '正在加载该分组的收藏…'));
    return wrap;
  }
  const items = state.groupItems.get(g.id) || [];
  if (!items.length) {
    wrap.appendChild(el('div', 'group-items-note', '该分组暂无收藏。'));
    return wrap;
  }
  for (const it of items) {
    const row = el('div', 'group-item' + (it.locked ? ' is-locked' : '') + (state.selectedItemIds.has(it.id) ? ' is-selected' : ''));
    row.dataset.itemId = it.id;
    // 0.15.1：拖拽手柄（竖向拖动调整组内顺序；横向拖动条目或双击可删除）
    const handle = el('span', 'gi-handle');
    handle.setAttribute('aria-hidden', 'true');
    handle.title = '拖动调整顺序';
    handle.innerHTML = '<svg viewBox="0 0 24 24" width="12" height="12" fill="currentColor"><circle cx="9" cy="6" r="1.5"/><circle cx="15" cy="6" r="1.5"/><circle cx="9" cy="12" r="1.5"/><circle cx="15" cy="12" r="1.5"/><circle cx="9" cy="18" r="1.5"/><circle cx="15" cy="18" r="1.5"/></svg>';
    row.appendChild(handle);
    const main = el('div', 'gi-main');
    if (it.locked) {
      main.appendChild(el('div', 'gi-title', '🔒 加密内容'));
      main.appendChild(el('div', 'gi-url', '解锁后可查看与编辑'));
    } else {
      const title = el('div', 'gi-title', it.title || it.url || '未命名');
      title.title = it.title || '';
      main.appendChild(title);
      const url = el('div', 'gi-url', it.url || '');
      url.title = it.url || '';
      main.appendChild(url);
      if (it.tags && it.tags.length) {
        const tags = el('div', 'gi-tags');
        for (const tg of it.tags) tags.appendChild(el('span', 'badge', tg));
        main.appendChild(tags);
      }
    }
    row.appendChild(main);
    // 0.14.4：编辑 / 删除改为图标按钮（铅笔 / 垃圾桶）
    const acts = el('div', 'gi-actions');
    if (!it.locked) {
      acts.appendChild(iconBtn('pencil', '编辑这条收藏', 'gi-edit', () => editGroupItem(g, it)));
    }
    acts.appendChild(iconBtn('trash', '删除这条收藏', 'gi-del is-danger', () => deleteGroupItem(g, it)));
    row.appendChild(acts);
    wrap.appendChild(row);
  }
  // 提示行同时是圈选的空白起手区（pointer-events: none，事件落在 .group-items 上）
  wrap.appendChild(el('div', 'gi-hint', '拖动手柄排序 · 横拖条目删除 · 双击名称编辑 · 拖动圈选（已选后：横拖批量删除 · 竖向拖动整批移动 · 拖到分组行移动到该组）'));
  return wrap;
}

async function toggleGroupExpand(gid) {
  if (state.expandedGroups.has(gid)) {
    state.expandedGroups.delete(gid);
    renderGroups();
    return;
  }
  state.expandedGroups.add(gid);
  renderGroups();
  if (!state.groupItems.has(gid)) await loadGroupItems(gid);
}

async function loadGroupItems(gid) {
  state.groupItemsLoading.add(gid);
  renderGroups();
  try {
    const res = await send({ type: 'ZANGKE_ADMIN_GROUP_ITEMS', groupId: gid });
    state.groupItems.set(gid, (res && res.ok && Array.isArray(res.items)) ? res.items : []);
    if (!res || !res.ok) toast((res && res.error) || '读取分组收藏失败', 'error');
  } catch (e) {
    state.groupItems.set(gid, []);
    toast('读取分组收藏失败', 'error');
  } finally {
    state.groupItemsLoading.delete(gid);
    renderGroups();
  }
}

// 重新拉取所有已展开分组的条目（编辑 / 删除 / 移动分组后调用）
async function reloadExpandedGroupItems(extraIds = []) {
  const ids = new Set([...state.expandedGroups, ...extraIds.filter(Boolean)]);
  for (const gid of ids) state.groupItems.delete(gid);
  for (const gid of Array.from(state.expandedGroups)) await loadGroupItems(gid);
}

// 0.14.1：单条收藏编辑弹窗（标题 / 描述 / 标签 / 所属分组）
function showItemEditDialog(item, groups) {
  return new Promise((resolve) => {
    const root = $('#dialogRoot');
    const opts = flattenGroupTree(groups).map(({ group: g, depth }) => `<option value="${esc(g.id)}"${g.id === item.groupId ? ' selected' : ''}>${esc(groupOptionLabel(g, depth))}${g.encrypted ? '（加密分组）' : ''}</option>`).join('');
    root.innerHTML = `<div class="dialog-layer"><div class="dialog dialog-item" role="dialog" aria-modal="true">
      <h3>编辑收藏</h3>
      <p>修改标题、描述、标签或所属分组；保存后立即生效。</p>
      <label class="field"><span>标题</span><input class="input" id="itemEditTitle" type="text" maxlength="300" value="${esc(item.title || '')}" autocomplete="off"></label>
      <label class="field"><span>描述</span><textarea class="input item-desc" id="itemEditDesc" rows="2" maxlength="500" placeholder="可选">${esc(item.description || '')}</textarea></label>
      <label class="field"><span>标签（英文或中文逗号分隔，最多 6 个）</span><input class="input" id="itemEditTags" type="text" maxlength="160" value="${esc((item.tags || []).join(', '))}" autocomplete="off"></label>
      <label class="field"><span>所属分组</span><select class="select" id="itemEditGroup">${opts}</select></label>
      <div class="error" id="itemEditError"></div>
      <div class="dialog-actions"><button class="btn btn-ghost" id="itemEditCancel" type="button">取消</button><button class="btn btn-primary" id="itemEditOk" type="button">保存修改</button></div>
    </div></div>`;
    const layer = root.querySelector('.dialog-layer');
    const titleEl = root.querySelector('#itemEditTitle');
    const descEl = root.querySelector('#itemEditDesc');
    const tagsEl = root.querySelector('#itemEditTags');
    const groupEl = root.querySelector('#itemEditGroup');
    const errEl = root.querySelector('#itemEditError');
    const finish = (val) => {
      document.removeEventListener('keydown', onKey, true);
      root.innerHTML = '';
      resolve(val);
    };
    const onKey = (e) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); finish(null); }
      if (e.key === 'Enter' && !e.isComposing && e.target !== descEl) { e.preventDefault(); ok(); }
    };
    document.addEventListener('keydown', onKey, true);
    root.querySelector('#itemEditCancel').addEventListener('click', () => finish(null));
    layer.addEventListener('mousedown', (e) => { if (e.target === layer) finish(null); });
    const ok = () => {
      const title = titleEl.value.trim();
      if (!title) {
        errEl.textContent = '标题不能为空';
        errEl.classList.add('is-show');
        titleEl.focus();
        return;
      }
      const tags = Array.from(new Set(
        tagsEl.value.split(/[,，]/).map((x) => x.trim()).filter(Boolean)
      )).slice(0, 6);
      finish({ title, description: descEl.value.trim(), tags, groupId: groupEl.value });
    };
    root.querySelector('#itemEditOk').addEventListener('click', ok);
    titleEl.addEventListener('input', () => { errEl.textContent = ''; errEl.classList.remove('is-show'); });
    setTimeout(() => { try { titleEl.focus(); titleEl.select(); } catch (e) { /* ignore */ } }, 30);
  });
}

async function editGroupItem(g, item) {
  const a = state.admin;
  if (!a) return;
  const val = await showItemEditDialog(item, a.groups);
  if (!val) return;
  const res = await send({
    type: 'ZANGKE_UPDATE_ITEM',
    id: item.id,
    patch: { title: val.title, description: val.description, tags: val.tags, groupId: val.groupId }
  });
  if (res && res.ok) {
    const moved = val.groupId !== item.groupId;
    toast(moved ? '已保存，收藏已移动到新分组' : '已保存修改', 'ok');
    await reloadExpandedGroupItems([item.groupId, val.groupId]);
    await refreshAdmin();
  } else {
    toast((res && res.error) || '保存失败', 'error');
  }
}

async function deleteGroupItem(g, item) {
  const label = item.locked ? '加密内容' : (item.title || item.url || '这条收藏');
  const ok = await showDialog({
    title: '删除这条收藏？',
    desc: `「${label}」${item.secret ? '是一条加密收藏，' : ''}删除后无法恢复。`,
    confirmText: '删除', danger: true
  });
  if (!ok) return;
  const res = await send({ type: 'ZANGKE_DELETE_ITEM', id: item.id });
  if (res && res.ok) {
    toast('收藏已删除', 'ok');
    await reloadExpandedGroupItems([item.groupId]);
    await refreshAdmin();
  } else {
    toast((res && res.error) || '删除失败', 'error');
  }
}

// 0.15.1：删除条目（横拖 / 双击 / 圈选批量）——即时删除，toast 带「撤销」
function recordLabel(rec) {
  if (!rec) return '这条收藏';
  if (rec.secret) return '加密内容';
  return rec.title || rec.url || '这条收藏';
}

function updateItemSelBar() {
  const bar = $('#itemSelBar');
  if (!bar) return;
  const n = state.selectedItemIds.size;
  bar.hidden = n === 0;
  const c = bar.querySelector('.is-count');
  if (c) c.textContent = `已选 ${n} 条`;
  const del = $('#itemSelDelete');
  if (del) del.disabled = n === 0;
}

function clearItemSelection(render = false) {
  state.selectedItemIds.clear();
  const list = $('#groupList');
  if (list) list.querySelectorAll('.group-item.is-selected').forEach((n) => n.classList.remove('is-selected'));
  updateItemSelBar();
  if (render) renderGroups();
}

async function undoDeletedItems(deleted) {
  if (!deleted || !deleted.length) return;
  const res = await send({ type: 'ZANGKE_RESTORE_ITEMS', items: deleted });
  if (res && res.ok) {
    toast(res.count > 1 ? `已恢复 ${res.count} 条收藏` : '已恢复收藏', 'ok');
    await reloadExpandedGroupItems(deleted.map((d) => d.groupId));
    await refreshAdmin();
  } else {
    toast((res && res.error) || '撤销失败', 'error');
  }
}

async function deleteItemsWithUndo(ids) {
  const uniq = Array.from(new Set((ids || []).filter(Boolean)));
  if (!uniq.length) return false;
  let res = null;
  try {
    res = await send({ type: 'ZANGKE_DELETE_ITEMS', ids: uniq });
  } catch (e) { res = null; }
  if (!res || !res.ok || !Array.isArray(res.deleted) || !res.deleted.length) {
    toast((res && res.error) || '删除失败', 'error');
    return false;
  }
  const deleted = res.deleted;
  for (const d of deleted) state.selectedItemIds.delete(d.id);
  updateItemSelBar();
  const msg = deleted.length === 1 ? `已删除「${recordLabel(deleted[0])}」` : `已删除 ${deleted.length} 条收藏`;
  toast(msg, 'ok', { actionLabel: '撤销', duration: 8000, onAction: () => undoDeletedItems(deleted) });
  await reloadExpandedGroupItems(Array.from(new Set(deleted.map((d) => d.groupId))));
  await refreshAdmin();
  return true;
}

// 0.15.1：条目拖拽排序（乐观更新本地顺序后提交后台）
async function commitGroupReorder(groupId, orderedIds) {
  const items = state.groupItems.get(groupId) || [];
  const byId = new Map(items.map((x) => [x.id, x]));
  const next = orderedIds.map((id) => byId.get(id)).filter(Boolean);
  if (next.length !== items.length) return;
  state.groupItems.set(groupId, next.map((it, i) => ({ ...it, order: i })));
  renderGroups();
  let res = null;
  try {
    res = await send({ type: 'ZANGKE_REORDER_ITEMS', groupId, orderedIds });
  } catch (e) { res = null; }
  if (!res || !res.ok) {
    toast((res && res.error) || '排序保存失败', 'error');
    await reloadExpandedGroupItems([groupId]);
  }
}

// 0.15.3：把选中的收藏批量移动到另一个分组（圈选后拖到分组行 / 分组块上）
async function moveItemsToGroup(ids, targetGid) {
  const uniq = Array.from(new Set((ids || []).filter(Boolean)));
  if (!uniq.length) return false;
  let res = null;
  try {
    res = await send({ type: 'ZANGKE_MOVE_ITEMS', ids: uniq, groupId: targetGid });
  } catch (e) { res = null; }
  if (res && res.ok) {
    const g = state.admin && state.admin.groups.find((x) => x.id === targetGid);
    const n = res.moved || 0;
    if (n > 0) toast(`已移动 ${n} 条收藏到「${g ? g.name : '目标分组'}」`, 'ok');
    state.selectedItemIds.clear();
    updateItemSelBar();
    await reloadExpandedGroupItems([targetGid]);
    await refreshAdmin();
    return true;
  }
  toast((res && res.error) || '移动失败', 'error');
  return false;
}

// 0.14.1：一键删除所有分组（保留默认分组，组内收藏移动到默认分组）
async function deleteAllGroups() {
  const a = state.admin;
  if (!a) return;
  // 0.14.5：锁定时加密分组整体隐藏——一键删除只处理可见分组，不触碰隐藏的加密分组、也不泄露其存在
  const lockedEnc = !a.session || !a.session.unlocked;
  const targets = a.groups.filter((g) => g.id !== 'default' && !(g.encrypted && lockedEnc));
  if (!targets.length) {
    toast('没有可删除的分组（默认分组会保留）', 'info');
    return;
  }
  const totalItems = targets.reduce((n, g) => n + (g.count || 0), 0);
  const encCount = targets.filter((g) => g.encrypted).length;
  const ok = await showDialog({
    title: `一键删除所有分组（${targets.length} 个）？`,
    desc: `将删除除「默认分组」外的全部分组，组内 ${totalItems} 条收藏会移动到默认分组，收藏本身不会被删除${encCount ? `；其中 ${encCount} 个加密分组会先自动解密为普通收藏` : ''}。`,
    confirmText: '全部删除', danger: true
  });
  if (!ok) return;
  let done = 0;
  let failed = '';
  for (const g of targets) {
    const res = await send({ type: 'ZANGKE_DELETE_GROUP', id: g.id });
    if (res && res.ok) done++;
    else { failed = (res && res.error) || '删除失败'; break; }
  }
  state.expandedGroups.clear();
  state.groupItems.clear();
  await refreshAdmin();
  if (failed) toast(`已删除 ${done}/${targets.length} 个分组：${failed}`, 'error');
  else toast(`已删除 ${done} 个分组，收藏已移动到默认分组`, 'ok');
}

// 0.15.0：分组移动（同级排序 / 拖入成下级 / 移出顶层）统一走后台 ZANGKE_MOVE_GROUP，
// 后台负责校验循环嵌套、加密边界与默认分组身份，再以返回状态刷新界面。
async function applyGroupMove(payload) {
  const res = await send({ type: 'ZANGKE_MOVE_GROUP', ...payload });
  if (!res || !res.ok) {
    toast((res && res.error) || '移动分组失败', 'error');
    await refreshAdmin();
    return false;
  }
  await refreshAdmin();
  return true;
}

async function moveGroup(id, delta) {
  const a = state.admin;
  if (!a) return;
  const g = a.groups.find((x) => x.id === id);
  if (!g) return;
  const sibs = siblingGroupsOf(g);
  const idx = sibs.findIndex((x) => x.id === id);
  const neighbor = sibs[idx + delta];
  if (idx < 0 || !neighbor) return;
  const payload = { id, parentId: g.parentId || null };
  if (delta < 0) payload.beforeId = neighbor.id;
  else payload.afterId = neighbor.id;
  await applyGroupMove(payload);
}

async function moveGroupToRoot(g) {
  await applyGroupMove({ id: g.id, parentId: null });
}

// 0.15.0：为选定分组直接建立下级分组
async function createSubgroup(parent) {
  const name = await showDialog({
    title: `新建「${parent.name}」的下级分组`,
    desc: parent.encrypted
      ? '上级是加密分组，新分组会自动加密（未解锁时随上级一起隐藏）。分组名称 1–20 个字符。'
      : '新分组将显示在「' + parent.name + '」的下方并缩进。分组名称 1–20 个字符。',
    input: { maxLength: 20, placeholder: '下级分组名称' },
    confirmText: '创建下级分组'
  });
  if (name == null) return;
  const res = await send({ type: 'ZANGKE_ADD_GROUP', name, encrypted: !!parent.encrypted, parentId: parent.id });
  if (res && res.ok) {
    toast(`已在「${parent.name}」下创建${parent.encrypted ? '加密' : ''}分组「${res.group.name}」`, 'ok');
    await refreshAdmin();
  } else {
    toast((res && res.error) || '创建失败', 'error');
  }
}

(function bindGroupDnD() {
  const list = $('#groupList');
  if (!list) return;
  let dragId = null;
  let dropInfo = null; // { id, mode: 'before'|'after'|'into' }
  const clearDrop = () => {
    dropInfo = null;
    list.classList.remove('is-drop-root');
    list.querySelectorAll('.group-row.is-drop-before, .group-row.is-drop-after, .group-row.is-drop-into')
      .forEach((n) => n.classList.remove('is-drop-before', 'is-drop-after', 'is-drop-into'));
  };
  const isDescendant = (ancestorId, id) => {
    const groups = (state.admin && state.admin.groups) || [];
    return groupDescendantIds(groups, ancestorId).has(id);
  };
  const dropBlocked = (targetId) => !targetId || targetId === dragId || isDescendant(dragId, targetId);
  list.addEventListener('dragstart', (e) => {
    const row = e.target.closest('.group-row[data-drag-group]');
    if (!row) return;
    dragId = row.dataset.dragGroup;
    try { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', dragId); } catch (err) { /* ignore */ }
    row.classList.add('is-dragging');
    list.classList.add('is-dragging');
  });
  list.addEventListener('dragend', () => {
    dragId = null;
    clearDrop();
    list.classList.remove('is-dragging');
    list.querySelectorAll('.group-row.is-dragging').forEach((n) => n.classList.remove('is-dragging'));
  });
  list.addEventListener('dragover', (e) => {
    if (!dragId) return;
    e.preventDefault();
    try { e.dataTransfer.dropEffect = 'move'; } catch (err) { /* ignore */ }
    const row = e.target.closest('.group-row[data-drag-group]');
    if (!row) {
      // 列表空白处：放到顶层末尾（把下级分组拖出时用）
      if (dropInfo !== 'root') {
        clearDrop();
        dropInfo = 'root';
        list.classList.add('is-drop-root');
      }
      return;
    }
    const targetId = row.dataset.dragGroup;
    if (dropBlocked(targetId)) { clearDrop(); return; }
    const rect = row.getBoundingClientRect();
    const ratio = rect.height > 0 ? (e.clientY - rect.top) / rect.height : 0.5;
    const mode = ratio < 0.28 ? 'before' : ratio > 0.72 ? 'after' : 'into';
    if (dropInfo && dropInfo.id === targetId && dropInfo.mode === mode) return;
    clearDrop();
    dropInfo = { id: targetId, mode };
    row.classList.add('is-drop-' + mode);
  });
  list.addEventListener('drop', async (e) => {
    if (!dragId) return;
    e.preventDefault();
    const drag = dragId;
    const info = dropInfo;
    dragId = null;
    clearDrop();
    list.classList.remove('is-dragging');
    list.querySelectorAll('.group-row.is-dragging').forEach((n) => n.classList.remove('is-dragging'));
    if (!info) return;
    if (info === 'root') {
      await applyGroupMove({ id: drag, parentId: null });
      return;
    }
    const groups = (state.admin && state.admin.groups) || [];
    const target = groups.find((g) => g.id === info.id);
    if (!target || target.id === drag) return;
    let payload;
    if (info.mode === 'into') {
      payload = { id: drag, parentId: target.id };
    } else {
      payload = { id: drag, parentId: target.parentId || null };
      if (info.mode === 'before') payload.beforeId = target.id;
      else payload.afterId = target.id;
    }
    await applyGroupMove(payload);
  });
})();

// 0.15.3：展开条目上的手势——手柄排序 / 横拖删除 / 双击名称改名 / 圈选批量（横拖批量删除、拖动批量排序、拖到分组批量移动）
(function bindItemGestures() {
  const list = $('#groupList');
  if (!list) return;
  const selBar = $('#itemSelBar');
  if (selBar) {
    const clearBtn = $('#itemSelClear');
    const delBtn = $('#itemSelDelete');
    if (clearBtn) clearBtn.addEventListener('click', () => clearItemSelection());
    if (delBtn) delBtn.addEventListener('click', async () => {
      const ids = Array.from(state.selectedItemIds);
      if (!ids.length) return;
      const ok = await showDialog({
        title: `删除所选的 ${ids.length} 条收藏？`,
        desc: `将删除当前选中的 ${ids.length} 条收藏；删除后可在右下角提示条中点击「撤销」恢复。`,
        confirmText: '删除', danger: true
      });
      if (!ok) return;
      await deleteItemsWithUndo(ids);
    });
  }
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && state.selectedItemIds.size) clearItemSelection();
  });

  const SWIPE_READY = 72; // 横向拖动超过该距离松手即删除
  const SWIPE_START = 28; // 横向移动达到该距离且纵向几乎不动，才判定为横拖删除
  const SWIPE_BAND = 10;  // 判定横拖时允许的纵向偏移
  const SWIPE_ABORT_Y = 18; // 横拖过程中纵向偏移超过该值 → 改判为圈选 / 整批拖动
  let g = null; // 条目行上的手势
  let mq = null; // 圈选

  const clearSwipe = (row) => {
    row.classList.remove('is-swiping', 'is-swipe-ready', 'is-swipe-right');
    row.style.removeProperty('--gi-swipe');
  };
  const clearGroupHighlights = () => {
    document.querySelectorAll('#groupList .group-row.is-item-drop').forEach((n) => n.classList.remove('is-item-drop'));
  };
  const detachRow = () => {
    window.removeEventListener('pointermove', onRowMove, true);
    window.removeEventListener('pointerup', onRowUp, true);
    window.removeEventListener('pointercancel', onRowCancel, true);
  };
  const cleanupReorder = (st) => {
    if (st.ghost) st.ghost.remove();
    if (st.line) st.line.remove();
    for (const r of st.affectedRows || []) r.classList.remove('is-reordering');
    clearGroupHighlights();
    document.body.classList.remove('is-gi-reordering');
  };

  // ---------- 拖动（手柄 / 已选条目）：组内批量或单条排序；已选条目还可拖到其它分组块批量移动 ----------
  const beginReorder = (e) => {
    g.mode = 'reorder';
    document.body.classList.add('is-gi-reordering');
    const rect = g.row.getBoundingClientRect();
    const ghost = g.row.cloneNode(true);
    ghost.classList.remove('is-reordering', 'is-swiping', 'is-swipe-ready', 'is-swipe-right', 'is-selected');
    ghost.classList.add('gi-ghost');
    ghost.style.width = rect.width + 'px';
    ghost.style.height = rect.height + 'px';
    ghost.style.left = rect.left + 'px';
    ghost.style.top = rect.top + 'px';
    if (g.multi && g.multi.length > 1) {
      const badge = el('span', 'gi-ghost-badge', `${g.multi.length} 条`);
      ghost.appendChild(badge);
    }
    document.body.appendChild(ghost);
    g.ghost = ghost;
    g.offX = g.startX - rect.left;
    g.offY = g.startY - rect.top;
    const affected = new Set(g.affectedRows);
    g.rows = Array.from(g.wrap.querySelectorAll('.group-item')).filter((r) => !affected.has(r));
    g.line = el('div', 'gi-drop-line');
    g.line.style.display = 'none';
    document.body.appendChild(g.line);
    g.dropIndex = null;
    g.dropGroupId = null;
    for (const r of g.affectedRows) r.classList.add('is-reordering');
    moveReorder(e);
  };

  const moveReorder = (e) => {
    g.ghost.style.left = (e.clientX - g.offX) + 'px';
    g.ghost.style.top = (e.clientY - g.offY) + 'px';
    const wrapRect = g.wrap.getBoundingClientRect();
    // 已选多条拖动时：指针移到其它分组块上 → 批量移动到该分组
    if (g.multi) {
      const under = document.elementFromPoint(e.clientX, e.clientY);
      const blk = under && under.closest ? under.closest('.group-block[data-group-block]') : null;
      const overGid = blk ? blk.dataset.groupBlock : null;
      if (overGid && overGid !== g.groupId) {
        g.dropGroupId = overGid;
        g.dropIndex = null;
        g.line.style.display = 'none';
        const targetRow = blk.querySelector('.group-row');
        document.querySelectorAll('#groupList .group-row.is-item-drop').forEach((n) => { if (n !== targetRow) n.classList.remove('is-item-drop'); });
        if (targetRow) targetRow.classList.add('is-item-drop');
        return;
      }
      clearGroupHighlights();
      g.dropGroupId = null;
      const inside = e.clientX >= wrapRect.left && e.clientX <= wrapRect.right && e.clientY >= wrapRect.top - 6 && e.clientY <= wrapRect.bottom + 6;
      if (!inside) {
        g.dropIndex = null;
        g.line.style.display = 'none';
        return;
      }
    }
    let idx = g.rows.length;
    for (let i = 0; i < g.rows.length; i++) {
      const r = g.rows[i].getBoundingClientRect();
      if (e.clientY < r.top + r.height / 2) { idx = i; break; }
    }
    g.dropIndex = idx;
    let y;
    if (idx < g.rows.length) y = g.rows[idx].getBoundingClientRect().top - 1;
    else if (g.rows.length) y = g.rows[g.rows.length - 1].getBoundingClientRect().bottom - 1;
    else y = wrapRect.top;
    g.line.style.display = 'block';
    g.line.style.left = wrapRect.left + 'px';
    g.line.style.top = y + 'px';
    g.line.style.width = wrapRect.width + 'px';
  };

  // ---------- 圈选 ----------
  const startMarquee = (pointerId, wrap, startX, startY) => {
    clearItemSelection();
    const m = { pointerId, wrap, startX, startY, moved: false, box: el('div', 'gi-marquee') };
    m.box.style.display = 'none';
    document.body.classList.add('is-gi-selecting');
    document.body.appendChild(m.box);
    mq = m;
    window.addEventListener('pointermove', onMarqueeMove, true);
    window.addEventListener('pointerup', onMarqueeUp, true);
    window.addEventListener('pointercancel', onMarqueeUp, true);
  };

  const onMarqueeMove = (e) => {
    if (!mq || e.pointerId !== mq.pointerId) return;
    const dx = e.clientX - mq.startX;
    const dy = e.clientY - mq.startY;
    if (!mq.moved && Math.max(Math.abs(dx), Math.abs(dy)) < 4) return;
    mq.moved = true;
    e.preventDefault();
    const r = {
      left: Math.min(mq.startX, e.clientX), right: Math.max(mq.startX, e.clientX),
      top: Math.min(mq.startY, e.clientY), bottom: Math.max(mq.startY, e.clientY)
    };
    Object.assign(mq.box.style, {
      display: 'block', left: r.left + 'px', top: r.top + 'px',
      width: (r.right - r.left) + 'px', height: (r.bottom - r.top) + 'px'
    });
    for (const row of mq.wrap.querySelectorAll('.group-item')) {
      const rr = row.getBoundingClientRect();
      const hit = rr.right > r.left && rr.left < r.right && rr.bottom > r.top && rr.top < r.bottom;
      row.classList.toggle('is-selected', hit);
      const id = row.dataset.itemId;
      if (!id) continue;
      if (hit) state.selectedItemIds.add(id); else state.selectedItemIds.delete(id);
    }
    updateItemSelBar();
  };

  const onMarqueeUp = (e) => {
    if (!mq || (e && e.pointerId !== mq.pointerId)) return;
    const m = mq;
    mq = null;
    window.removeEventListener('pointermove', onMarqueeMove, true);
    window.removeEventListener('pointerup', onMarqueeUp, true);
    window.removeEventListener('pointercancel', onMarqueeUp, true);
    document.body.classList.remove('is-gi-selecting');
    if (m.box) m.box.remove();
    updateItemSelBar();
  };

  const onMarqueeDown = (e) => {
    if (e.button !== 0) return;
    const wrap = e.target.closest('.group-items');
    if (!wrap || e.target !== wrap) return;
    if (!wrap.querySelector('.group-item') || g || mq) return;
    e.preventDefault();
    startMarquee(e.pointerId, wrap, e.clientX, e.clientY);
  };

  // ---------- 条目行手势 ----------
  const onRowDown = (e) => {
    if (e.button !== 0) return;
    if (g || mq) return;
    const row = e.target.closest('.group-item');
    if (!row) return;
    const onHandle = !!e.target.closest('.gi-handle');
    if (onHandle) {
      // 手柄用于拖动排序
    } else if (e.target.closest('.gi-actions, button, a, input, select, textarea')) {
      return;
    }
    const wrap = row.closest('.group-items');
    if (!wrap) return;
    const groupId = wrap.dataset.groupItems;
    const itemId = row.dataset.itemId;
    if (!groupId || !itemId) return;
    // 行处于「已圈选」状态 → 整批手势（横拖批量删除 / 拖动批量排序 / 拖到分组批量移动）
    const isSelected = state.selectedItemIds.has(itemId);
    let multi = null;
    if (isSelected) {
      const ids = (state.groupItems.get(groupId) || []).filter((x) => state.selectedItemIds.has(x.id)).map((x) => x.id);
      multi = ids.length ? ids : [itemId];
    }
    const affectedSet = new Set(multi || [itemId]);
    const affectedRows = Array.from(wrap.querySelectorAll('.group-item')).filter((r) => affectedSet.has(r.dataset.itemId));
    g = {
      mode: null, pointerId: e.pointerId, row, wrap, groupId, itemId,
      startX: e.clientX, startY: e.clientY, fromHandle: onHandle,
      multi, affectedRows: affectedRows.length ? affectedRows : [row]
    };
    window.addEventListener('pointermove', onRowMove, true);
    window.addEventListener('pointerup', onRowUp, true);
    window.addEventListener('pointercancel', onRowCancel, true);
  };

  const onRowMove = (e) => {
    if (!g || e.pointerId !== g.pointerId) return;
    const dx = e.clientX - g.startX;
    const dy = e.clientY - g.startY;
    if (!g.mode) {
      const ax = Math.abs(dx);
      const ay = Math.abs(dy);
      const max = Math.max(ax, ay);
      if (g.fromHandle) {
        if (max < 4) return;
        beginReorder(e);
        e.preventDefault();
        return;
      }
      if (max < 8) return;
      // 横拖删除：横向已达 SWIPE_START 且纵向偏移不超过 SWIPE_BAND。
      // 判定前不抢跑（斜向 / 纵向拖动前几帧的横向分量也很小，过早按比例判定会把圈选误判成删除）。
      if (ax >= SWIPE_START && ay <= SWIPE_BAND) {
        g.mode = 'swipe';
        for (const r of g.affectedRows) r.classList.add('is-swiping');
        document.body.classList.add('is-gi-dragging');
      } else if (ay >= 14 || ax >= SWIPE_START) {
        // 方向已明确不是横拖：已圈选的多条 → 整批拖动（排序 / 拖到其它分组）；单条 → 圈选
        if (g.multi) {
          beginReorder(e);
          e.preventDefault();
          return;
        }
        const st = g;
        g = null;
        detachRow();
        startMarquee(st.pointerId, st.wrap, st.startX, st.startY);
        onMarqueeMove(e);
        e.preventDefault();
        return;
      } else {
        return; // 方向未定，继续等待
      }
    }
    if (g.mode === 'swipe') {
      e.preventDefault();
      // 横拖途中纵向漂移过大 → 不是想删除，改判为圈选（单条）/ 整批拖动（已选多条）
      if (Math.abs(dy) > SWIPE_ABORT_Y) {
        for (const r of g.affectedRows) clearSwipe(r);
        document.body.classList.remove('is-gi-dragging');
        if (g.multi) {
          beginReorder(e);
          return;
        }
        const st = g;
        g = null;
        detachRow();
        startMarquee(st.pointerId, st.wrap, st.startX, st.startY);
        onMarqueeMove(e);
        return;
      }
      const max = Math.max(110, g.row.offsetWidth * 0.5);
      const v = Math.max(-max, Math.min(max, dx));
      g.swipeX = v;
      const ready = Math.abs(v) >= SWIPE_READY;
      for (const r of g.affectedRows) {
        r.style.setProperty('--gi-swipe', v + 'px');
        r.classList.toggle('is-swipe-right', v > 0);
        r.classList.toggle('is-swipe-ready', ready);
      }
    } else if (g.mode === 'reorder') {
      e.preventDefault();
      moveReorder(e);
    }
  };

  const onRowUp = async (e) => {
    if (!g || e.pointerId !== g.pointerId) return;
    const st = g;
    g = null;
    detachRow();
    if (st.mode === 'swipe') {
      const ready = Math.abs(st.swipeX || 0) >= SWIPE_READY;
      document.body.classList.remove('is-gi-dragging');
      for (const r of st.affectedRows) clearSwipe(r);
      if (ready) await deleteItemsWithUndo(st.multi || [st.itemId]);
      return;
    }
    if (st.mode === 'reorder') {
      const idx = st.dropIndex;
      const targetGid = st.dropGroupId;
      const ids = st.multi || [st.itemId];
      cleanupReorder(st);
      if (st.multi && targetGid) {
        await moveItemsToGroup(ids, targetGid);
        return;
      }
      if (idx == null) return;
      const cur = (state.groupItems.get(st.groupId) || []).map((x) => x.id);
      const movedSet = new Set(ids);
      if (!ids.some((id) => cur.includes(id))) return;
      const moved = cur.filter((id) => movedSet.has(id));
      const rest = cur.filter((id) => !movedSet.has(id));
      const at = Math.max(0, Math.min(idx, rest.length));
      rest.splice(at, 0, ...moved);
      if (rest.join('|') === cur.join('|')) return;
      await commitGroupReorder(st.groupId, rest);
    }
  };

  const onRowCancel = (e) => {
    if (!g || e.pointerId !== g.pointerId) return;
    const st = g;
    g = null;
    detachRow();
    document.body.classList.remove('is-gi-dragging');
    if (st.mode === 'swipe') for (const r of st.affectedRows) clearSwipe(r);
    if (st.mode === 'reorder') cleanupReorder(st);
  };

  // ---------- 双击条目名称：行内编辑收藏名称 ----------
  const startTitleEdit = (row) => {
    if (!row || row.querySelector('.gi-title-input')) return;
    if (row.classList.contains('is-locked')) { toast('解锁后才能修改名称', 'info'); return; }
    const wrap = row.closest('.group-items');
    const gid = wrap && wrap.dataset.groupItems;
    const itemId = row.dataset.itemId;
    const item = ((state.groupItems.get(gid)) || []).find((x) => x.id === itemId);
    const titleEl = row.querySelector('.gi-title');
    if (!item || !titleEl) return;
    const oldTitle = item.title || '';
    const input = document.createElement('input');
    input.type = 'text';
    input.className = 'gi-title-input';
    input.maxLength = 300;
    input.value = oldTitle;
    input.setAttribute('aria-label', '编辑收藏名称');
    titleEl.replaceWith(input);
    let done = false;
    const restore = () => {
      if (input.parentNode) input.replaceWith(titleEl);
    };
    const finish = async (commit) => {
      if (done) return;
      done = true;
      const next = input.value.trim();
      if (!commit || next === oldTitle) { restore(); return; }
      input.disabled = true;
      if (!next) { toast('名称不能为空', 'error'); done = false; input.disabled = false; input.focus(); return; }
      let res = null;
      try { res = await send({ type: 'ZANGKE_UPDATE_ITEM', id: itemId, patch: { title: next } }); } catch (err) { res = null; }
      if (res && res.ok) {
        item.title = next;
        titleEl.textContent = next;
        restore();
        toast('已修改名称', 'ok');
        await reloadExpandedGroupItems([gid]);
        await refreshAdmin();
      } else {
        toast((res && res.error) || '保存失败', 'error');
        restore();
      }
    };
    input.addEventListener('keydown', (ev) => {
      if (ev.isComposing) return;
      if (ev.key === 'Enter') { ev.preventDefault(); ev.stopPropagation(); finish(true); }
      else if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); finish(false); }
    });
    input.addEventListener('click', (ev) => ev.stopPropagation());
    input.addEventListener('dblclick', (ev) => ev.stopPropagation());
    input.addEventListener('blur', () => { finish(true); });
    setTimeout(() => { try { input.focus(); input.select(); } catch (err) { /* ignore */ } }, 20);
  };

  const onDblClick = (e) => {
    const row = e.target.closest('.group-item');
    if (!row) return;
    if (e.target.closest('.gi-actions, .gi-handle, input, button, a, select, textarea')) return;
    e.preventDefault();
    startTitleEdit(row);
  };

  list.addEventListener('pointerdown', (e) => {
    const row = e.target.closest('.group-item');
    if (row) onRowDown(e);
    else onMarqueeDown(e);
  });
  list.addEventListener('dblclick', onDblClick);
})();

function renderSecurity() {
  const a = state.admin;
  if (!a) return;
  const s = a.session;
  const badge = $('#secStatusBadge');
  badge.className = 'badge ' + (!s.hasMaster ? '' : s.unlocked ? 'badge-green' : 'badge-amber');
  badge.textContent = !s.hasMaster ? '未启用' : s.unlocked ? '已解锁' : '已锁定';

  const rows = [
    kvRow('主密码', s.hasMaster ? `已设置${a.masterInfo && a.masterInfo.updatedAt ? ' · ' + formatClock(a.masterInfo.updatedAt) : ''}` : '未设置'),
    kvRow('当前状态', !s.hasMaster ? '—' : s.unlocked ? '已解锁（会话密钥在内存中）' : '已锁定（密文不可读）'),
    kvRow('自动锁定', `${a.settings.autoLockMinutes} 分钟无操作`)
  ];
  $('#secStatus').innerHTML = rows.join('');

  $('#setupCard').hidden = !!s.hasMaster;
  $('#changeCard').hidden = !s.hasMaster;

  // 0.13.1：找回密码卡片（恢复码）
  const rec = (a.settings && a.settings.recovery) || { has: false, contact: '', updatedAt: 0 };
  $('#recoveryCard').hidden = !s.hasMaster;
  const rBadge = $('#recoveryBadge');
  rBadge.className = 'badge ' + (rec.has ? 'badge-green' : '');
  rBadge.textContent = rec.has ? '已创建' : '未创建';
  $('#recoveryInfo').innerHTML = [
    kvRow('恢复码', rec.has ? `已创建${rec.updatedAt ? ' · ' + formatClock(rec.updatedAt) : ''}（仅密文存本地）` : '未创建'),
    kvRow('绑定邮箱/手机号', rec.has && rec.contact ? rec.contact : '未绑定')
  ].join('');
  const createBtn = $('#recoveryCreateBtn');
  createBtn.textContent = rec.has ? '更新恢复码' : '创建恢复码';
  createBtn.disabled = s.hasMaster && !s.unlocked;
  createBtn.title = s.hasMaster && !s.unlocked ? '创建恢复码需要先解锁主密码' : '';
  $('#changeRecField').hidden = !rec.has;

  const actions = $('#secActions');
  actions.innerHTML = '';
  if (s.hasMaster) {
    if (s.unlocked) {
      const b = el('button', 'btn btn-ghost', '立即锁定');
      b.type = 'button';
      b.addEventListener('click', lockNow);
      actions.appendChild(b);
    } else {
      const b = el('button', 'btn btn-amber', '解锁…');
      b.type = 'button';
      b.addEventListener('click', unlockDialog);
      actions.appendChild(b);
    }
  }

  const sel = $('#autoLockSel');
  if (!Array.from(sel.options).some((o) => o.value === String(a.settings.autoLockMinutes))) {
    const o = document.createElement('option');
    o.value = String(a.settings.autoLockMinutes);
    o.textContent = `${a.settings.autoLockMinutes} 分钟`;
    sel.appendChild(o);
  }
  sel.value = String(a.settings.autoLockMinutes);
}

function renderStorage() {
  const a = state.admin;
  if (!a) return;
  const dir = a.settings.externalDir;
  const hasHandle = !!state.handle;
  const perm = state.permission;
  const permText = !hasHandle ? '未选择目录'
    : perm === 'granted' ? '已授权（可读写）'
      : perm === 'prompt' ? '需要重新授权'
        : perm === 'denied' ? '已拒绝' : '未知';

  const dirBadge = $('#dirBadge');
  if (!dir.enabled) {
    dirBadge.className = 'badge';
    dirBadge.textContent = '未配置';
  } else if (hasHandle && perm === 'granted') {
    dirBadge.className = 'badge badge-green';
    dirBadge.innerHTML = '<span class="badge-dot"></span>已连接';
  } else {
    dirBadge.className = 'badge badge-amber';
    dirBadge.innerHTML = '<span class="badge-dot"></span>需要授权';
  }

  $('#localInfo').innerHTML = [
    kvRow('条目总数', String(a.stats.total)),
    kvRow('加密条目', String(a.stats.secret)),
    kvRow('本地占用（估算）', formatBytes(a.stats.localBytes)),
    kvRow('存储引擎', 'IndexedDB（扩展本地，跨网站共享）')
  ].join('');

  $('#dirInfo').innerHTML = [
    kvRow('目录名称', hasHandle ? state.handle.name : (dir.name || '—')),
    kvRow('授权状态', permText, hasHandle && perm === 'granted' ? 'is-ok' : (dir.enabled ? 'is-warn' : 'is-muted')),
    kvRow('共享文件', 'zangke.json + thumbs/（16:9 WebP 缩略图）'),
    kvRow('同步守护', a.syncTab.open ? '运行中（已固定的标签页）' : '未运行', a.syncTab.open ? 'is-ok' : 'is-muted'),
    kvRow('上次同步', a.settings.lastSyncAt ? formatClock(a.settings.lastSyncAt) : '尚未同步'),
    kvRow('待同步', a.settings.pendingSync ? '有改动等待写入' : '无', a.settings.pendingSync ? 'is-warn' : '')
  ].join('');

  $('#pickDirBtn').textContent = hasHandle ? '更换目录…' : '选择目录…';
  $('#reauthBtn').hidden = !(hasHandle && perm !== 'granted');
  $('#syncNowBtn').disabled = state.syncing || !(hasHandle && dir.enabled);
  $('#syncNowBtn').textContent = state.syncing ? '正在同步…' : '立即同步（拉取 + 写入）';
  $('#pullNowBtn').disabled = state.syncing || !(hasHandle && dir.enabled);
  $('#forgetDirBtn').disabled = !hasHandle && !dir.enabled;

  const chk = $('#autoSyncChk');
  chk.checked = !!dir.autoSync;
  chk.disabled = !(hasHandle && dir.enabled);

  $('#ensureSyncTabBtn').disabled = !(dir.enabled && dir.autoSync) || a.syncTab.open;
  $('#closeSyncTabBtn').disabled = !a.syncTab.open;
}

function renderSyncMode() {
  const a = state.admin;
  if (!a) return;
  const dir = a.settings.externalDir;
  const hasHandle = !!state.handle;
  const perm = state.permission;
  const badge = $('#syncModeBadge');

  if (!dir.enabled) {
    badge.className = 'badge';
    badge.textContent = '未配置';
  } else if (!dir.autoSync) {
    badge.className = 'badge badge-amber';
    badge.textContent = '自动同步已关闭';
  } else if (!hasHandle) {
    badge.className = 'badge badge-rose';
    badge.textContent = '未选择目录';
  } else if (perm !== 'granted') {
    badge.className = 'badge badge-amber';
    badge.innerHTML = '<span class="badge-dot"></span>需要重新授权';
  } else if (state.syncing) {
    badge.className = 'badge badge-indigo';
    badge.innerHTML = '<span class="badge-dot"></span>同步中…';
  } else {
    badge.className = 'badge badge-green';
    badge.innerHTML = '<span class="badge-dot"></span>运行中';
  }

  $('#syncModeDesc').textContent = (IS_INCOGNITO ? '【无痕会话】此同步守护只作用于当前无痕实例，写入的条目为本次无痕会话的数据。' : '') + (!dir.enabled
    ? '尚未配置外部目录。请先打开完整设置，选择 NAS 目录并开启自动同步。'
    : !dir.autoSync
      ? '自动同步当前处于关闭状态。可在完整设置中开启，或继续使用手动同步。'
      : !hasHandle
        ? '尚未选择外部目录，请打开完整设置重新选择目录。'
        : perm !== 'granted'
          ? '外部目录的读写授权已失效（浏览器重启后可能需要重新授权），请点击“重新授权”。'
          : '此标签页保持打开时，上上签会在收藏变化后自动写入外部目录，并定时拉取其他设备的更新。');

  $('#syncModeInfo').innerHTML = [
    kvRow('运行实例', IS_INCOGNITO ? '无痕模式（数据仅内存）' : '普通模式'),
    kvRow('外部目录', hasHandle ? state.handle.name : (dir.name || '—')),
    kvRow('授权状态', !hasHandle ? '未选择目录' : perm === 'granted' ? '已授权（可读写）' : perm === 'prompt' ? '需要重新授权' : '已拒绝', perm === 'granted' ? 'is-ok' : 'is-warn'),
    kvRow('上次同步', a.settings.lastSyncAt ? formatClock(a.settings.lastSyncAt) : '尚未同步'),
    kvRow('待同步', a.settings.pendingSync ? '有改动等待写入' : '无', a.settings.pendingSync ? 'is-warn' : ''),
    kvRow('本地条目', String(a.stats.total)),
    kvRow('自动同步', dir.autoSync ? '已开启' : '已关闭')
  ].join('');

  $('#syncModeReauthBtn').hidden = !(hasHandle && perm !== 'granted');
  $('#syncModeNowBtn').disabled = state.syncing || !(hasHandle && dir.enabled);
  $('#syncModeNowBtn').textContent = state.syncing ? '正在同步…' : '立即同步';
}

// ---------------------------------------------------------------------------
// 导航
// ---------------------------------------------------------------------------
const SECTION_TITLES = {
  overview: '概览', guide: '功能介绍', groups: '分组', tags: '标签', security: '加密与自动锁定',
  storage: '存储与同步', data: '导入导出', about: '关于'
};

function switchSection(name) {
  $$('.nav-item').forEach((b) => b.classList.toggle('is-active', b.dataset.section === name));
  $$('.panel').forEach((p) => p.classList.toggle('is-active', p.dataset.panel === name));
  const title = $('#topTitle');
  if (title) title.textContent = SECTION_TITLES[name] || '设置';
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

// ---------------------------------------------------------------------------
// 分组操作
// ---------------------------------------------------------------------------
async function onGroupSubmit(e) {
  e.preventDefault();
  const input = $('#groupName');
  const name = input.value.trim();
  if (!name) { toast('请输入分组名称', 'error'); input.focus(); return; }
  const enc = !!(document.getElementById('groupEnc') && document.getElementById('groupEnc').checked);
  const res = await send({ type: 'ZANGKE_ADD_GROUP', name, encrypted: enc });
  if (res && res.ok) {
    input.value = '';
    if (document.getElementById('groupEnc')) document.getElementById('groupEnc').checked = false;
    toast(`已创建${enc ? '加密' : ''}分组「${name}」`, 'ok');
    await refreshAdmin();
  } else {
    toast((res && res.error) || '创建失败', 'error');
  }
}

async function toggleGroupEncryption(g) {
  const want = !g.encrypted;
  if (want && !state.admin.session.hasMaster) {
    toast('请先在「加密与自动锁定」中设置主密码', 'error');
    return;
  }
  if (!state.admin.session.unlocked) {
    toast('请先解锁后再更改分组加密状态', 'error');
    return;
  }
  const desc = want
    ? `组内 ${g.count} 条收藏将全部加密保存，锁定后不可见。${(() => { const n = groupDescendantIds(state.admin.groups, g.id).size; return n ? `其下 ${n} 个下级分组会一并加密。` : ''; })()}`
    : `组内 ${g.count} 条加密收藏将解密为普通条目。${(() => { const n = groupDescendantIds(state.admin.groups, g.id).size; return n ? `其下 ${n} 个下级分组会一并解密。` : ''; })()}`;
  const ok = await showDialog({
    title: want ? `加密分组「${g.name}」？` : `取消分组「${g.name}」的加密？`,
    desc,
    confirmText: want ? '设为加密分组' : '取消加密',
    danger: !want
  });
  if (!ok) return;
  const res = await send({ type: 'ZANGKE_SET_GROUP_ENCRYPTION', id: g.id, encrypted: want });
  if (res && res.ok) {
    toast(want ? '分组已加密' : '分组已取消加密', 'ok');
    await refreshAdmin();
  } else toast((res && res.error) || '操作失败', 'error');
}

async function renameGroup(g) {
  const name = await showDialog({
    title: '重命名分组', desc: '分组名称 1–20 个字符。',
    input: { value: g.name, maxLength: 20, placeholder: '分组名称' }, confirmText: '保存'
  });
  if (name == null) return;
  const res = await send({ type: 'ZANGKE_RENAME_GROUP', id: g.id, name });
  if (res && res.ok) { toast('已重命名', 'ok'); await refreshAdmin(); }
  else toast((res && res.error) || '重命名失败', 'error');
}

async function deleteGroup(g) {
  const isDefault = g.id === 'default';
  const childCount = groupDescendantIds(state.admin.groups, g.id).size;
  const childNote = childCount ? `它的 ${childCount} 个下级分组不会被删除，会提升到上一级。` : '';
  const ok = await showDialog({
    title: `删除分组「${g.name}」？`,
    desc: isDefault
      ? `这是默认分组：组内 ${g.count} 条收藏会移动到另一个普通分组（它就是新的默认分组），收藏本身不会被删除。${childNote}`
      : `组内 ${g.count} 条收藏会移动到默认分组，收藏本身不会被删除。${childNote}`,
    confirmText: '删除分组', danger: true
  });
  if (!ok) return;
  const res = await send({ type: 'ZANGKE_DELETE_GROUP', id: g.id });
  if (res && res.ok) { toast(isDefault ? '默认分组已删除，已切换新的默认分组' : '分组已删除，收藏已移动到默认分组', 'ok'); await refreshAdmin(); }
  else toast((res && res.error) || '删除失败', 'error');
}

// ---------------------------------------------------------------------------
// 标签操作（自定义标签 + 分类 + 缩略图三来源）
// ---------------------------------------------------------------------------
function renderTags() {
  const a = state.admin;
  if (!a) return;
  const cats = Array.isArray(a.tagCategories) ? a.tagCategories : [];
  const tags = Array.isArray(a.tags) ? a.tags : [];

  const catBadge = $('#tagCatBadge');
  if (catBadge) catBadge.textContent = `${cats.length} 个分类`;
  const tagBadge = $('#tagBadge');
  if (tagBadge) tagBadge.textContent = `${tags.length} 个标签`;

  // 新建标签的「所属分类」下拉：重建并尽量保留当前选中
  const sel = $('#tagCategory');
  if (sel) {
    const prev = sel.value;
    sel.innerHTML = '<option value="">未分类</option>' +
      cats.map((c) => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join('');
    sel.value = prev && cats.some((c) => c.id === prev) ? prev : '';
  }

  // 分类列表
  const catList = $('#tagCatList');
  if (catList) {
    catList.innerHTML = '';
    if (!cats.length) {
      catList.appendChild(el('div', 'note', '还没有分类。分类只用于在管理界面里归组标签，例如「影视」「工具」。'));
    } else {
      for (const c of cats) {
        const row = el('div', 'group-row tag-cat-row');
        row.appendChild(el('span', 'g-name', c.name));
        row.appendChild(el('span', 'g-count', `${c.count || 0} 个标签`));
        const actions = el('div', 'g-actions');
        const ren = el('button', 'btn btn-ghost btn-sm', '重命名');
        ren.type = 'button';
        ren.addEventListener('click', () => renameTagCategory(c));
        actions.appendChild(ren);
        const del = el('button', 'btn btn-danger-ghost btn-sm', '删除');
        del.type = 'button';
        del.addEventListener('click', () => deleteTagCategory(c));
        actions.appendChild(del);
        row.appendChild(actions);
        catList.appendChild(row);
      }
    }
  }

  // 标签列表：按分类分组展示，未分类排在最后
  const list = $('#tagList');
  if (!list) return;
  list.innerHTML = '';
  if (!tags.length) {
    list.appendChild(el('div', 'note', '还没有自定义标签。在上方输入名称（例如「复仇者联盟」）并选择分类即可创建；创建后在抽屉里编辑收藏时点选标签，即可在抽屉顶部按标签一键筛选。'));
    return;
  }
  const order = [...cats.map((c) => c.id), ''];
  const byCat = new Map();
  for (const t of tags) {
    const key = t.categoryId && cats.some((c) => c.id === t.categoryId) ? t.categoryId : '';
    if (!byCat.has(key)) byCat.set(key, []);
    byCat.get(key).push(t);
  }
  for (const key of order) {
    const group = byCat.get(key);
    if (!group || !group.length) continue;
    const cat = key ? cats.find((c) => c.id === key) : null;
    list.appendChild(el('div', 'tag-group-head', cat ? cat.name : '未分类'));
    for (const t of group) list.appendChild(tagRow(t));
  }
}

function tagRow(t) {
  const row = el('div', 'group-row tag-row');
  const first = String(t.name || '').trim().charAt(0) || '·';
  const mkPlaceholder = () => el('span', 'tag-row-thumb tag-row-thumb-none', first);
  if (typeof t.thumb === 'string' && t.thumb.indexOf('data:image/') === 0) {
    const img = el('img', 'tag-row-thumb');
    img.src = t.thumb;
    img.alt = '';
    img.addEventListener('error', () => { const ph = mkPlaceholder(); img.replaceWith(ph); });
    row.appendChild(img);
  } else {
    row.appendChild(mkPlaceholder());
  }
  row.appendChild(el('span', 'g-name', t.name));
  row.appendChild(el('span', 'g-count', `${t.count || 0} 条收藏`));
  const actions = el('div', 'g-actions');
  const edit = el('button', 'btn btn-ghost btn-sm', '编辑');
  edit.type = 'button';
  edit.addEventListener('click', () => editTag(t));
  actions.appendChild(edit);
  const del = el('button', 'btn btn-danger-ghost btn-sm', '删除');
  del.type = 'button';
  del.addEventListener('click', () => deleteTag(t));
  actions.appendChild(del);
  row.appendChild(actions);
  return row;
}

// 标签编辑弹窗：名称 + 分类 + 缩略图（本地上传 / 链接 / 粘贴图片地址三来源）。
// 返回 { name, categoryId, thumb: null|{kind:'data',dataUrl}|{kind:'url',url}, removeThumb } 或取消时 null。
function showTagDialog({ tag = null, categories = [] } = {}) {
  return new Promise((resolve) => {
    const root = $('#dialogRoot');
    const editing = !!tag;
    root.innerHTML = `<div class="dialog-layer"><div class="dialog dialog-wide" role="dialog" aria-modal="true">
      <h3>${editing ? '编辑标签' : '新建标签'}</h3>
      <p>${editing ? '重命名会同步更新所有收藏中的旧名称。' : '标签通过名称与收藏关联，可在抽屉编辑收藏时点选。'}</p>
      <div class="dlg-form">
        <label class="field"><span>标签名称</span><input class="input" id="dlgTagName" type="text" maxlength="24" placeholder="如：复仇者联盟" value="${esc(tag ? tag.name : '')}" autocomplete="off"></label>
        <label class="field"><span>所属分类</span><select class="select" id="dlgTagCat"><option value="">未分类</option>${categories.map((c) => `<option value="${esc(c.id)}"${tag && tag.categoryId === c.id ? ' selected' : ''}>${esc(c.name)}</option>`).join('')}</select></label>
        <div class="field"><span>缩略图（可选）</span>
          <div class="tag-thumb-row">
            <div class="tag-thumb-preview" id="dlgThumbPreview"></div>
            <div class="tag-thumb-src">
              <div class="tag-thumb-actions">
                <button class="btn btn-ghost btn-sm" id="dlgThumbUpload" type="button">本地上传…</button>
                <button class="btn btn-ghost btn-sm" id="dlgThumbClear" type="button">移除</button>
                <input id="dlgThumbFile" type="file" accept="image/*" hidden>
              </div>
              <input class="input" id="dlgThumbUrl" type="text" placeholder="图片链接，或直接粘贴图片地址（自动识别）" autocomplete="off">
              <div class="tag-thumb-hint" id="dlgThumbHint"></div>
            </div>
          </div>
        </div>
        <div class="error" id="dlgError"></div>
      </div>
      <div class="dialog-actions"><button class="btn btn-ghost" id="dlgCancel" type="button">取消</button><button class="btn btn-primary" id="dlgOk" type="button">${editing ? '保存' : '创建'}</button></div>
    </div></div>`;
    const layer = root.querySelector('.dialog-layer');
    const nameInput = root.querySelector('#dlgTagName');
    const catSelect = root.querySelector('#dlgTagCat');
    const urlInput = root.querySelector('#dlgThumbUrl');
    const fileInput = root.querySelector('#dlgThumbFile');
    const errEl = root.querySelector('#dlgError');
    let pending = null; // null | { kind: 'data', dataUrl } | { kind: 'url', url }
    let removed = false;

    const showError = (m) => { errEl.textContent = m; errEl.classList.add('is-show'); };
    const hideError = () => { errEl.textContent = ''; errEl.classList.remove('is-show'); };

    const renderPreview = () => {
      const box = root.querySelector('#dlgThumbPreview');
      const hint = root.querySelector('#dlgThumbHint');
      box.innerHTML = '';
      if (removed) {
        box.textContent = '无缩略图';
        hint.textContent = '保存后将移除现有缩略图';
        return;
      }
      if (pending && pending.kind === 'data') {
        const img = document.createElement('img');
        img.src = pending.dataUrl;
        img.alt = '';
        img.addEventListener('error', () => { box.textContent = '图片无法显示'; });
        box.appendChild(img);
        hint.textContent = '已选择本地图片，保存后自动裁切压缩';
        return;
      }
      if (pending && pending.kind === 'url') {
        const img = document.createElement('img');
        img.src = pending.url;
        img.alt = '';
        img.addEventListener('error', () => { box.textContent = '图片无法加载'; });
        box.appendChild(img);
        hint.textContent = '已识别图片地址，保存后自动裁切压缩';
        return;
      }
      if (tag && tag.thumb) {
        const img = document.createElement('img');
        img.src = tag.thumb;
        img.alt = '';
        img.addEventListener('error', () => { box.textContent = '暂无'; });
        box.appendChild(img);
        hint.textContent = '当前缩略图；可重新上传或输入新链接覆盖';
        return;
      }
      box.textContent = '暂无';
      const raw = urlInput.value.trim();
      hint.textContent = raw && !extractImageUrl(raw)
        ? '未识别到图片地址（需 http(s):// 开头）'
        : '支持本地上传、图片链接与粘贴图片地址；自动裁切为小尺寸压缩';
    };

    const finish = (val) => {
      document.removeEventListener('keydown', onKey, true);
      root.innerHTML = '';
      resolve(val);
    };
    const onKey = (e) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); finish(null); }
    };
    document.addEventListener('keydown', onKey, true);
    root.querySelector('#dlgCancel').addEventListener('click', () => finish(null));
    layer.addEventListener('mousedown', (e) => { if (e.target === layer) finish(null); });

    // 来源一：本地上传（FileReader → dataURL，客户端限 10MB，后台保留 20MB 防线）
    root.querySelector('#dlgThumbUpload').addEventListener('click', () => fileInput.click());
    fileInput.addEventListener('change', () => {
      const f = fileInput.files && fileInput.files[0];
      fileInput.value = '';
      if (!f) return;
      if (!/^image\//i.test(f.type)) { showError('请选择图片文件（JPG / PNG / WebP）'); return; }
      if (f.size > 10 * 1024 * 1024) { showError('图片过大（超过 10MB），请换小一点的图片'); return; }
      const reader = new FileReader();
      reader.onload = () => {
        pending = { kind: 'data', dataUrl: String(reader.result || '') };
        removed = false;
        urlInput.value = '';
        hideError();
        renderPreview();
      };
      reader.onerror = () => showError('读取图片失败，请重试');
      reader.readAsDataURL(f);
    });

    // 来源二/三：链接 与 粘贴图片地址（统一为 URL 输入，extractImageUrl 自动提取）
    urlInput.addEventListener('input', () => {
      const u = extractImageUrl(urlInput.value);
      if (u) {
        pending = { kind: 'url', url: u };
        removed = false;
      } else {
        pending = null;
      }
      hideError();
      renderPreview();
    });

    root.querySelector('#dlgThumbClear').addEventListener('click', () => {
      pending = null;
      removed = true;
      urlInput.value = '';
      hideError();
      renderPreview();
    });

    const ok = () => {
      const name = nameInput.value.trim();
      if (!name) { showError('请输入标签名称'); nameInput.focus(); return; }
      finish({ name, categoryId: catSelect.value || null, thumb: pending, removeThumb: removed });
    };
    root.querySelector('#dlgOk').addEventListener('click', ok);
    nameInput.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); ok(); } });
    renderPreview();
    setTimeout(() => {
      try { nameInput.focus(); nameInput.select(); } catch (e) { /* ignore */ }
    }, 30);
  });
}

async function editTag(t) {
  const result = await showTagDialog({ tag: t, categories: (state.admin && state.admin.tagCategories) || [] });
  if (!result) return;
  const up = await send({ type: 'ZANGKE_TAG_UPSERT', id: t.id, name: result.name, categoryId: result.categoryId });
  if (!up || !up.ok) { toast((up && up.error) || '保存失败', 'error'); return; }
  let thumbRes = null;
  if (result.thumb) {
    thumbRes = await send({
      type: 'ZANGKE_TAG_THUMB',
      id: up.tag.id,
      dataUrl: result.thumb.kind === 'data' ? result.thumb.dataUrl : '',
      url: result.thumb.kind === 'url' ? result.thumb.url : ''
    });
  } else if (result.removeThumb && t.thumb) {
    thumbRes = await send({ type: 'ZANGKE_TAG_THUMB_CLEAR', id: up.tag.id });
  }
  if (thumbRes && !thumbRes.ok) {
    toast(`标签已保存，但缩略图未更新：${thumbRes.error || '处理失败'}`, 'error');
  } else if (up.warnings && up.warnings.length) {
    toast(up.warnings.join('；'), 'info');
  } else {
    toast('标签已保存', 'ok');
  }
  await refreshAdmin();
}

async function deleteTag(t) {
  const used = t.count || 0;
  const ok = await showDialog({
    title: `删除标签「${t.name}」？`,
    desc: used
      ? `将从所有收藏中移除「${t.name}」标签（当前有 ${used} 条收藏使用）。收藏本身不会被删除。`
      : '收藏本身不会被删除。',
    confirmText: '删除标签', danger: true
  });
  if (!ok) return;
  const res = await send({ type: 'ZANGKE_TAG_DELETE', id: t.id });
  if (res && res.ok) {
    const removed = (res.plainStripped || 0) + (res.secretStripped || 0);
    let msg = removed ? `已删除标签，并从 ${removed} 条收藏中移除` : '已删除标签';
    if (res.warnings && res.warnings.length) msg += `（${res.warnings.join('；')}）`;
    toast(msg, 'ok');
    await refreshAdmin();
  } else toast((res && res.error) || '删除失败', 'error');
}

async function onTagCatSubmit(e) {
  e.preventDefault();
  const input = $('#tagCatName');
  const name = input.value.trim();
  if (!name) { toast('请输入分类名称', 'error'); input.focus(); return; }
  const res = await send({ type: 'ZANGKE_TAG_CATEGORY_UPSERT', name });
  if (res && res.ok) {
    input.value = '';
    toast(`已创建分类「${name}」`, 'ok');
    await refreshAdmin();
  } else toast((res && res.error) || '创建失败', 'error');
}

async function renameTagCategory(c) {
  const name = await showDialog({
    title: '重命名分类', desc: '分类名称 1–16 个字符。',
    input: { value: c.name, maxLength: 16, placeholder: '分类名称' }, confirmText: '保存'
  });
  if (name == null) return;
  const res = await send({ type: 'ZANGKE_TAG_CATEGORY_UPSERT', id: c.id, name });
  if (res && res.ok) { toast('已重命名', 'ok'); await refreshAdmin(); }
  else toast((res && res.error) || '重命名失败', 'error');
}

async function deleteTagCategory(c) {
  const ok = await showDialog({
    title: `删除分类「${c.name}」？`,
    desc: c.count
      ? `该分类下的 ${c.count} 个标签会变成「未分类」，标签与收藏不受影响。`
      : '删除分类不会删除标签。',
    confirmText: '删除分类', danger: true
  });
  if (!ok) return;
  const res = await send({ type: 'ZANGKE_TAG_CATEGORY_DELETE', id: c.id });
  if (res && res.ok) {
    toast(res.moved ? `分类已删除，${res.moved} 个标签变为未分类` : '分类已删除', 'ok');
    await refreshAdmin();
  } else toast((res && res.error) || '删除失败', 'error');
}

async function onTagSubmit(e) {
  e.preventDefault();
  const input = $('#tagName');
  const name = input.value.trim();
  if (!name) { toast('请输入标签名称', 'error'); input.focus(); return; }
  const sel = $('#tagCategory');
  const categoryId = sel && sel.value ? sel.value : null;
  const res = await send({ type: 'ZANGKE_TAG_UPSERT', name, categoryId });
  if (res && res.ok) {
    input.value = '';
    if (sel) sel.value = '';
    toast(`已创建标签「${name}」`, 'ok');
    await refreshAdmin();
  } else toast((res && res.error) || '创建失败', 'error');
}

// ---------------------------------------------------------------------------
// 加密操作
// ---------------------------------------------------------------------------
function showFormError(id, msg) {
  const e = $(id);
  if (!e) return;
  e.textContent = msg || '';
  e.classList.toggle('is-show', !!msg);
}

async function lockNow() {
  const res = await send({ type: 'ZANGKE_LOCK' });
  if (res && res.ok) { toast('已锁定，会话密钥已清除', 'ok'); await refreshAdmin(); }
}

async function unlockDialog() {
  const pw = await showDialog({
    title: '解锁加密分组', desc: '输入主密码以查看加密分组里的内容。',
    input: { type: 'password', placeholder: '主密码' }, confirmText: '解锁'
  });
  if (pw == null) return;
  const res = await send({ type: 'ZANGKE_UNLOCK', password: pw });
  if (res && res.ok) { toast('已解锁', 'ok'); await refreshAdmin(); scheduleAutoSync(150); }
  else toast((res && res.error) || '解锁失败', 'error');
}

async function onSetupSubmit(e) {
  e.preventDefault();
  const p1 = $('#setupPw1').value;
  const p2 = $('#setupPw2').value;
  if (p1.length < 8) { showFormError('#setupError', '主密码至少需要 8 位'); return; }
  if (p1 !== p2) { showFormError('#setupError', '两次输入的密码不一致'); return; }
  showFormError('#setupError', '');
  const btn = $('#setupBtn');
  btn.disabled = true;
  btn.textContent = '正在启用…';
  try {
    const res = await send({ type: 'ZANGKE_SETUP_MASTER', password: p1 });
    if (!res || !res.ok) {
      showFormError('#setupError', (res && res.error) || '设置失败');
      return;
    }
    $('#setupForm').reset();
    $('#setupStrength').dataset.score = '0';
    toast('加密已启用，加密分组已解锁', 'ok');
    await refreshAdmin();
  } catch (err) {
    showFormError('#setupError', (err && err.message) || '设置失败');
  } finally {
    btn.disabled = false;
    btn.textContent = '启用加密';
  }
}

async function onChangeSubmit(e) {
  e.preventDefault();
  const oldPw = $('#oldPw').value;
  const n1 = $('#newPw').value;
  const n2 = $('#newPw2').value;
  if (!oldPw) { showFormError('#changeError', '请输入当前密码'); return; }
  if (n1.length < 8) { showFormError('#changeError', '新密码至少需要 8 位'); return; }
  if (n1 !== n2) { showFormError('#changeError', '两次输入的新密码不一致'); return; }
  showFormError('#changeError', '');
  const btn = $('#changeBtn');
  btn.disabled = true;
  btn.textContent = '正在重新加密…';
  try {
    const res = await send({ type: 'ZANGKE_CHANGE_PASSWORD', oldPassword: oldPw, newPassword: n1, recoveryCode: ($('#changeRecCode').value || '').trim() });
    if (!res || !res.ok) {
      showFormError('#changeError', (res && res.error) || '修改失败');
      return;
    }
    $('#changeForm').reset();
    $('#changeStrength').dataset.score = '0';
    toast(res.recoveryInvalidated
      ? '主密码已修改；旧恢复码已作废，请重新创建'
      : '主密码已修改，全部加密条目已用新密钥重新加密', res.recoveryInvalidated ? 'info' : 'ok');
    await refreshAdmin();
  } catch (err) {
    showFormError('#changeError', (err && err.message) || '修改失败');
  } finally {
    btn.disabled = false;
    btn.textContent = '修改主密码';
  }
}

async function onAutoLockChange() {
  const m = Number($('#autoLockSel').value);
  const res = await send({ type: 'ZANGKE_UPDATE_SETTINGS', patch: { autoLockMinutes: m } });
  if (res && res.ok) {
    toast(`自动锁定已设为 ${m} 分钟`, 'ok');
    await refreshAdmin();
  } else {
    toast('设置失败', 'error');
  }
}

// ---------------------------------------------------------------------------
// 找回密码（0.13.1）：恢复码创建 / 忘记密码重置
// ---------------------------------------------------------------------------
function showRecoveryCodeDialog(code) {
  return new Promise((resolve) => {
    const root = $('#dialogRoot');
    root.innerHTML = `<div class="dialog-layer"><div class="dialog" role="dialog" aria-modal="true">
      <h3>恢复码已创建</h3>
      <p>这是恢复码<strong>唯一</strong>一次完整展示，关闭后无法再次查看。请立即抄写或保存：</p>
      <div class="recovery-code" id="dlgCode">${esc(code)}</div>
      <div class="dialog-actions">
        <button class="btn btn-ghost" id="dlgCopy" type="button">复制</button>
        <button class="btn btn-primary" id="dlgAck" type="button">我已妥善保存</button>
      </div>
    </div></div>`;
    const layer = root.querySelector('.dialog-layer');
    const finish = () => {
      document.removeEventListener('keydown', onKey, true);
      root.innerHTML = '';
      resolve(true);
    };
    const onKey = (e) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); finish(); }
    };
    document.addEventListener('keydown', onKey, true);
    root.querySelector('#dlgCopy').addEventListener('click', () => {
      navigator.clipboard.writeText(code).then(
        () => toast('恢复码已复制', 'ok'),
        () => toast('复制失败，请手动抄写', 'error')
      );
    });
    root.querySelector('#dlgAck').addEventListener('click', finish);
    layer.addEventListener('mousedown', (e) => { if (e.target === layer) finish(); });
    setTimeout(() => { try { root.querySelector('#dlgAck').focus(); } catch (e) { /* ignore */ } }, 30);
  });
}

function showResetDialog(contact, submit) {
  return new Promise((resolve) => {
    const root = $('#dialogRoot');
    root.innerHTML = `<div class="dialog-layer"><div class="dialog" role="dialog" aria-modal="true">
      <h3>忘记密码</h3>
      <p>${contact ? `绑定识别：${esc(contact)}。` : ''}输入创建时保存的恢复码并设置新主密码；全部加密条目会用新密钥重新加密，恢复码继续有效。</p>
      <label class="field"><span>恢复码</span><input class="input" id="dlgRecCode" type="text" maxlength="60" placeholder="25 位字符，连字符可有可无" autocomplete="off"></label>
      <label class="field"><span>新主密码</span><input class="input" id="dlgRecPw1" type="password" maxlength="64" placeholder="至少 8 位" autocomplete="new-password"></label>
      <label class="field"><span>确认新密码</span><input class="input" id="dlgRecPw2" type="password" maxlength="64" placeholder="再输入一次" autocomplete="new-password"></label>
      <div class="error" id="dlgError"></div>
      <div class="dialog-actions">
        <button class="btn btn-ghost" id="dlgCancel" type="button">取消</button>
        <button class="btn btn-primary" id="dlgOk" type="button">重置主密码</button>
      </div>
    </div></div>`;
    const layer = root.querySelector('.dialog-layer');
    const finish = (val) => {
      document.removeEventListener('keydown', onKey, true);
      root.innerHTML = '';
      resolve(val);
    };
    const onKey = (e) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); finish(null); }
    };
    document.addEventListener('keydown', onKey, true);
    root.querySelector('#dlgCancel').addEventListener('click', () => finish(null));
    layer.addEventListener('mousedown', (e) => { if (e.target === layer) finish(null); });
    const ok = async () => {
      const code = root.querySelector('#dlgRecCode').value.trim();
      const pw1 = root.querySelector('#dlgRecPw1').value;
      const pw2 = root.querySelector('#dlgRecPw2').value;
      const err = root.querySelector('#dlgError');
      if (!code) { err.textContent = '请输入恢复码'; err.classList.add('is-show'); return; }
      if (pw1.length < 8) { err.textContent = '新密码至少需要 8 位'; err.classList.add('is-show'); return; }
      if (pw1 !== pw2) { err.textContent = '两次输入的新密码不一致'; err.classList.add('is-show'); return; }
      const btn = root.querySelector('#dlgOk');
      btn.disabled = true;
      btn.textContent = '正在重置…';
      let res;
      try {
        res = await submit(code, pw1);
      } catch (e) {
        res = { ok: false, error: (e && e.message) || '重置失败' };
      }
      btn.disabled = false;
      btn.textContent = '重置主密码';
      if (!res || !res.ok) {
        err.textContent = (res && res.error) || '重置失败';
        err.classList.add('is-show');
        return;
      }
      finish(res);
    };
    root.querySelector('#dlgOk').addEventListener('click', ok);
    setTimeout(() => { try { root.querySelector('#dlgRecCode').focus(); } catch (e) { /* ignore */ } }, 30);
  });
}

async function onRecoveryCreate() {
  const btn = $('#recoveryCreateBtn');
  btn.disabled = true;
  try {
    const res = await send({ type: 'ZANGKE_RECOVERY_CREATE', contact: $('#recoveryContact').value.trim() });
    if (!res || !res.ok) {
      toast((res && res.error) || '创建失败', 'error');
      return;
    }
    await showRecoveryCodeDialog(res.code);
    toast('恢复码已创建，请妥善保管', 'ok');
  } catch (err) {
    toast((err && err.message) || '创建失败', 'error');
  } finally {
    await refreshAdmin();
  }
}

async function onRecoveryReset() {
  const rec = (state.admin && state.admin.settings.recovery) || null;
  const val = await showResetDialog(rec && rec.contact ? rec.contact : '', async (code, pw1) => {
    return send({ type: 'ZANGKE_RECOVERY_RESET', code, newPassword: pw1 });
  });
  if (!val) return;
  toast('主密码已重置，加密条目已用新密钥重新加密', 'ok');
  await refreshAdmin();
}

// ---------------------------------------------------------------------------
// 外部目录 / 同步操作
// ---------------------------------------------------------------------------
async function onPickDirClick() {
  if (typeof window.showDirectoryPicker !== 'function') {
    toast('当前 Chrome 不支持目录选择（需要 Chrome 116+）', 'error');
    return;
  }
  let handle;
  try {
    handle = await window.showDirectoryPicker({ id: 'zangke-nas', mode: 'readwrite', startIn: 'documents' });
  } catch (e) {
    if (!e || e.name !== 'AbortError') toast('选择目录失败：' + ((e && e.message) || e), 'error');
    return;
  }
  state.handle = handle;
  state.permission = 'granted';
  state.lastSeenStamp = null;
  try { await fsPut(handle); } catch (e) { toast('保存目录授权失败：' + ((e && e.message) || e), 'error'); }
  await send({ type: 'ZANGKE_SET_EXTERNAL_DIR', patch: { enabled: true, name: handle.name } });
  log(`已选择外部目录：${handle.name}`);
  toast('已选择外部目录：' + handle.name, 'ok');
  await refreshAdmin();
  await runSync({ pull: true, push: true, reason: '配置目录' });
}

async function onReauthClick() {
  if (!state.handle) { toast('请先选择外部目录', 'error'); return; }
  try {
    const p = await state.handle.requestPermission({ mode: 'readwrite' });
    state.permission = p;
    if (p === 'granted') {
      log('外部目录已重新授权');
      toast('已授权，可以读写外部目录', 'ok');
      await refreshAdmin();
      scheduleAutoSync(120);
    } else {
      toast('未获得授权', 'error');
      renderSyncState();
    }
  } catch (e) {
    toast('授权失败：' + ((e && e.message) || e), 'error');
    renderSyncState();
  }
}

async function onForgetDirClick() {
  const ok = await showDialog({
    title: '移除外部目录配置？',
    desc: '只会移除本机保存的目录授权与同步配置，不会删除外部目录里的 zangke.json，也不会删除本地收藏。',
    confirmText: '移除配置', danger: true
  });
  if (!ok) return;
  try { await fsDelete(); } catch (e) { /* ignore */ }
  state.handle = null;
  state.permission = 'missing';
  state.lastSeenStamp = null;
  await send({ type: 'ZANGKE_SET_EXTERNAL_DIR', patch: { enabled: false, autoSync: false, name: '' } });
  await send({ type: 'ZANGKE_CLOSE_SYNC_TAB' });
  log('已移除外部目录配置（外部文件与本地收藏均保留）');
  toast('已移除外部目录配置', 'ok');
  await refreshAdmin();
}

async function onAutoSyncChange() {
  const chk = $('#autoSyncChk');
  const on = chk.checked;
  if (on && (!state.handle || state.permission !== 'granted')) {
    chk.checked = false;
    toast('请先选择并授权外部目录', 'error');
    return;
  }
  await send({ type: 'ZANGKE_SET_EXTERNAL_DIR', patch: { autoSync: on } });
  if (on) {
    const r = await send({ type: 'ZANGKE_ENSURE_SYNC_TAB' });
    log(r && r.created ? '自动同步已开启，已打开并固定“同步守护”标签页' : '自动同步已开启');
    toast('自动同步已开启', 'ok');
  } else {
    await send({ type: 'ZANGKE_CLOSE_SYNC_TAB' });
    log('自动同步已关闭（本地数据与外部目录均保留）');
    toast('自动同步已关闭', 'ok');
  }
  await refreshAdmin();
  scheduleAutoSync(150);
}

async function onEnsureSyncTab() {
  const r = await send({ type: 'ZANGKE_ENSURE_SYNC_TAB' });
  if (r && r.ok) {
    log(r.created ? '已打开并固定“同步守护”标签页' : '“同步守护”标签页已在运行');
    toast(r.created ? '已打开同步守护标签页（已固定）' : '同步守护已在运行', 'ok');
  }
  await refreshAdmin();
  scheduleAutoSync(150);
}

async function onCloseSyncTab() {
  const r = await send({ type: 'ZANGKE_CLOSE_SYNC_TAB' });
  log(r && r.closed ? '已关闭“同步守护”标签页（自动同步暂停，本地数据保留）' : '“同步守护”标签页未在运行');
  await refreshAdmin();
}

async function onSyncNow() {
  await runSync({ pull: true, push: true, reason: '手动同步' });
}

async function onPullNow() {
  await runSync({ pull: true, push: false, reason: '仅拉取' });
}

// ---------------------------------------------------------------------------
// 导入导出
// ---------------------------------------------------------------------------
async function onExportClick() {
  try {
    const res = await send({ type: 'ZANGKE_EXPORT' });
    if (!res || !res.ok) { toast('导出失败', 'error'); return; }
    const blob = new Blob([JSON.stringify(res.data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const d = new Date();
    const p = (x) => String(x).padStart(2, '0');
    const name = `zangke-backup-${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}.json`;
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    toast(`已导出 ${res.data.items.length} 条收藏`, 'ok');
  } catch (e) {
    toast('导出失败：' + ((e && e.message) || e), 'error');
  }
}

async function onImportFileChange(e) {
  const file = e.target.files && e.target.files[0];
  if (!file) return;
  const resultBox = $('#importResult');
  try {
    const text = await file.text();
    let data;
    try { data = JSON.parse(text); }
    catch (err) { toast('文件不是有效的 JSON', 'error'); return; }
    const res = await send({ type: 'ZANGKE_IMPORT', data, source: 'file' });
    if (!res || !res.ok) { toast((res && res.error) || '导入失败', 'error'); return; }
    const lines = [`导入完成：新增 ${res.added} 条，更新 ${res.updated} 条，跳过 ${res.skipped} 条${res.masterAdopted ? '；已采用导入文件中的主密码配置' : ''}。`];
    for (const w of res.warnings || []) lines.push('⚠ ' + w);
    resultBox.textContent = lines.join(' ');
    resultBox.hidden = false;
    toast(`导入完成：新增 ${res.added}，更新 ${res.updated}`, 'ok');
    await refreshAdmin();
    scheduleAutoSync(300);
  } catch (err) {
    toast('导入失败：' + ((err && err.message) || err), 'error');
  } finally {
    e.target.value = '';
  }
}

// ---------------------------------------------------------------------------
// 浏览器收藏夹（书签）双向同步
// ---------------------------------------------------------------------------
function bmResult(text, sel = '#bmResult') {
  const box = $(sel);
  if (!box) return;
  box.textContent = text;
  box.hidden = !text;
}

async function onBmExport(mode) {
  const badge = $('#bmBadge');
  if (mode === 'replace') {
    const ok = await showDialog({
      title: '替换浏览器收藏夹中的「上上签」文件夹？',
      desc: '会先整体删除书签里已有的「上上签」文件夹，再写入当前全部普通收藏（分组变成子文件夹，只保留标题与网址）。加密条目不会导出。',
      confirmText: '替换导出', danger: true
    });
    if (!ok) return;
  }
  const btns = [$('#bmExportMergeBtn'), $('#bmExportReplaceBtn')];
  btns.forEach((b) => { b.disabled = true; });
  if (badge) { badge.className = 'badge badge-indigo'; badge.innerHTML = '<span class="badge-dot"></span>导出中…'; }
  try {
    const res = await send({ type: 'ZANGKE_BOOKMARK_EXPORT', mode });
    if (!res || !res.ok) { bmResult('导出失败：' + ((res && res.error) || '未知错误'), '#bmExportResult'); toast('导出失败', 'error'); return; }
    const lines = [`已${mode === 'replace' ? '替换' : '合并'}导出到「其他收藏夹 → 藏」：写入 ${res.added} 条，跳过 ${res.skipped} 条（重复）`];
    if (res.secretSkipped) lines.push(`另有 ${res.secretSkipped} 条加密条目未导出（书签不加密）`);
    bmResult(lines.join('；') + '。', '#bmExportResult');
    toast(`已导出 ${res.added} 条收藏到浏览器收藏夹`, 'ok');
  } catch (e) {
    bmResult('导出失败：' + ((e && e.message) || e), '#bmExportResult');
    toast('导出失败', 'error');
  } finally {
    btns.forEach((b) => { b.disabled = false; });
    if (badge) { badge.className = 'badge'; badge.textContent = '—'; }
  }
}

async function onBmImport() {
  const btn = $('#bmImportBtn');
  btn.disabled = true;
  bmResult('');
  try {
    const prev = await send({ type: 'ZANGKE_BOOKMARK_IMPORT_PREVIEW' });
    if (!prev || !prev.ok) { bmResult('读取书签失败：' + ((prev && prev.error) || '未知错误')); return; }
    if (!prev.bookmarkCount) { bmResult('浏览器书签里没有可导入的网页。'); toast('浏览器书签为空', 'error'); return; }

    let mode = 'merge';
    if (prev.hasData) {
      // 插件已有数据：让用户选择替换还是合并
      const choice = await showChoiceDialog({
        title: '如何导入浏览器书签？',
        desc: `浏览器书签里有 ${prev.bookmarkCount} 个网页；插件当前已有 ${prev.itemCount} 条收藏、${prev.groupCount} 个分组。文件夹层级会还原成分组，导入后自动补全标题、缩略图与标签。`,
        choices: [
          { value: 'merge', label: '合并导入', desc: '' },
          { value: 'replace', label: '替换导入', danger: true }
        ]
      });
      if (!choice) return;
      if (choice === 'replace') {
        const ok = await showDialog({
          title: '确认替换全部收藏？',
          desc: '替换导入会先删除插件里的全部收藏与分组（默认分组保留），再用浏览器书签重建。此操作不可撤销。',
          confirmText: '替换导入', danger: true
        });
        if (!ok) return;
      }
      mode = choice;
    } else {
      // 插件无数据：直接填入，不再询问
      toast('插件暂无收藏，直接导入浏览器书签', 'ok');
    }

    bmResult('正在导入…');
    const res = await send({ type: 'ZANGKE_BOOKMARK_IMPORT', mode });
    if (!res || !res.ok) { bmResult('导入失败：' + ((res && res.error) || '未知错误')); toast('导入失败', 'error'); return; }
    const lines = [`已${mode === 'replace' ? '替换' : '合并'}导入：新增 ${res.added} 条，跳过 ${res.skipped} 条（已收藏），新建 ${res.groupsCreated} 个分组`];
    if (res.enrichTotal) {
      lines.push(res.enrichCapped
        ? `正在后台补全前 ${res.enrichTotal} 条的标题、缩略图与标签…`
        : '正在后台补全标题、缩略图与标签…');
    }
    bmResult(lines.join('；') + '。');
    toast(`导入完成：新增 ${res.added} 条`, 'ok');
    await refreshAdmin();
  } catch (e) {
    bmResult('导入失败：' + ((e && e.message) || e));
    toast('导入失败', 'error');
  } finally {
    btn.disabled = false;
  }
}

// ---------------------------------------------------------------------------
// 批量导入链接：粘贴文本 / txt / csv / rtf，按网站地址自动归类
// ---------------------------------------------------------------------------
function linkResult(text) {
  const box = $('#linkResult');
  if (!box) return;
  box.textContent = text;
  box.hidden = !text;
}

async function runLinkImport(text) {
  if (!String(text || '').trim()) {
    linkResult('请先粘贴网址，或选择 txt / csv / rtf 文件。');
    toast('请先粘贴网址或选择文件', 'error');
    return;
  }
  const admin = state.admin;
  const plainGroups = admin ? admin.groups.filter((g) => !g.encrypted) : [];

  // 选择导入方式：自动归类 / 现有分组 / 新建分组
  const mode = await showChoiceDialog({
    title: '导入到哪个分组？',
    desc: `解析到有效网址后，你可以选择按网站自动归类，或导入到指定分组。`,
    choices: [
      { value: 'auto', label: '按网站自动归类' },
      { value: 'group', label: '导入到现有分组' },
      { value: 'new', label: '导入到新建分组' }
    ]
  });
  if (mode == null) return;

  let targetGroupId = null;
  let newGroupName = '';
  if (mode === 'group') {
    if (!plainGroups.length) {
      linkResult('当前没有非加密分组可选，请先创建一个普通分组。');
      toast('没有可选分组', 'error');
      return;
    }
    const gid = await showChoiceDialog({
      title: '选择目标分组',
      choices: flattenGroupTree(plainGroups).map(({ group: g, depth }) => ({ value: g.id, label: `${groupOptionLabel(g, depth)}（${g.count} 条）` }))
    });
    if (gid == null) return;
    targetGroupId = gid;
  } else if (mode === 'new') {
    const name = await showDialog({
      title: '新建分组',
      input: { maxLength: 20, placeholder: '分组名称（1–20 个字符）' },
      confirmText: '创建并导入'
    });
    if (name == null) return;
    newGroupName = name;
  }

  const btn = $('#linkImportBtn');
  const fileBtn = $('#linkFileBtn');
  btn.disabled = true;
  fileBtn.disabled = true;
  linkResult('正在导入…');
  try {
    const res = await send({
      type: 'ZANGKE_LINK_IMPORT',
      text,
      mode,
      targetGroupId,
      newGroupName
    });
    if (!res || !res.ok) { linkResult('导入失败：' + ((res && res.error) || '未知错误')); toast('导入失败', 'error'); return; }
    const lines = [`已导入：新增 ${res.added} 条，跳过 ${res.skipped} 条（已收藏）`];
    if (res.groupsCreated) lines.push(`新建 ${res.groupsCreated} 个分组`);
    else if (res.targetGroupName) lines.push(`目标分组：${res.targetGroupName}`);
    if (res.enrichTotal) {
      lines.push(res.enrichCapped
        ? `正在后台补全前 ${res.enrichTotal} 条的标题、缩略图与标签…`
        : '正在后台补全标题、缩略图与标签…');
    }
    linkResult(lines.join('；') + '。');
    toast(`导入完成：新增 ${res.added} 条`, 'ok');
    await refreshAdmin();
  } catch (e) {
    linkResult('导入失败：' + ((e && e.message) || e));
    toast('导入失败', 'error');
  } finally {
    btn.disabled = false;
    fileBtn.disabled = false;
  }
}

// 读文本文件：UTF-8 优先，失败按 GBK 兜底（Windows 上的 txt / csv 常见）
async function readTextFileSmart(file) {
  const buf = await file.arrayBuffer();
  try { return new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch (e) { /* 非 UTF-8 */ }
  try { return new TextDecoder('gbk').decode(buf); } catch (e) { /* ignore */ }
  return new TextDecoder().decode(buf);
}

async function onLinkFileChange(e) {
  const file = e.target.files && e.target.files[0];
  e.target.value = '';
  if (!file) return;
  try {
    const text = await readTextFileSmart(file);
    await runLinkImport(text);
  } catch (err) {
    linkResult('读取文件失败：' + ((err && err.message) || err));
    toast('读取文件失败', 'error');
  }
}

// ---------------------------------------------------------------------------
// 循环 / 消息
// ---------------------------------------------------------------------------
function startLoops() {
  setInterval(async () => {
    if (!SYNC_MODE && document.hidden) return;
    await refreshPermission();
    await refreshAdmin();
    if (shouldAutoSync() && !state.syncing) scheduleAutoSync(60);
  }, 5000);

  chrome.runtime.onMessage.addListener((msg) => {
    if (!msg || typeof msg.type !== 'string') return;
    if (msg.type === 'ZANGKE_DATA_CHANGED') { refreshAdmin(); scheduleAutoSync(750); }
    if (msg.type === 'ZANGKE_LOCKED') refreshAdmin();
    if (msg.type === 'ZANGKE_BOOKMARK_ENRICH') {
      const done = Number(msg.done) || 0;
      const total = Number(msg.total) || 0;
      if (total > 0) {
        const text = done >= total
          ? `导入完成：后台已补全 ${total} 条收藏的标题、缩略图与标签。`
          : `正在后台补全标题、缩略图与标签 ${done}/${total}…`;
        if (msg.source === 'links') linkResult(text);
        else bmResult(text);
      }
    }
  });
}

// ---------------------------------------------------------------------------
// 事件绑定 / 启动
// ---------------------------------------------------------------------------
// 0.14.5：联网补全（可选权限）——默认不抓取（避免后台跨域 fetch 被 CORS 拦截而报错），
//   用户在设置页主动授权 http/https 访问后才允许后台抓取标题 / 封面 / 标签缩略图
const REMOTE_ORIGINS = ['http://*/*', 'https://*/*'];

async function hasRemoteFetchPerm() {
  try { return await chrome.permissions.contains({ origins: REMOTE_ORIGINS }); }
  catch (e) { return false; }
}

async function refreshRemoteFetchPerm() {
  const btn = $('#remoteFetchToggle');
  const badge = $('#remoteFetchBadge');
  if (!btn || !badge) return;
  const on = await hasRemoteFetchPerm();
  btn.dataset.on = on ? '1' : '0';
  badge.className = 'badge ' + (on ? 'badge-green' : '');
  badge.textContent = on ? '已开启' : '未开启';
  btn.textContent = on ? '关闭联网补全' : '授权并开启联网补全';
  btn.className = on ? 'btn btn-ghost' : 'btn btn-primary';
}

async function onRemoteFetchToggle() {
  const btn = $('#remoteFetchToggle');
  const on = !!(btn && btn.dataset.on === '1');
  try {
    if (on) {
      const removed = await chrome.permissions.remove({ origins: REMOTE_ORIGINS });
      toast(removed ? '已关闭联网补全：导入时不再自动抓取标题与封面' : '关闭失败，请重试', removed ? 'ok' : 'error');
    } else {
      // 必须在用户手势内直接调用 request（不能先 await 其他异步操作）
      const granted = await chrome.permissions.request({ origins: REMOTE_ORIGINS });
      toast(granted ? '已开启联网补全：导入书签 / 链接时将自动抓取标题与封面' : '未授权，联网补全保持关闭', granted ? 'ok' : 'info');
    }
  } catch (e) {
    toast('权限操作失败：' + (e && e.message ? e.message : '未知错误'), 'error');
  }
  refreshRemoteFetchPerm();
}

function bindStaticEvents() {
  $$('.nav-item').forEach((btn) => btn.addEventListener('click', () => switchSection(btn.dataset.section)));

  $('#groupForm').addEventListener('submit', onGroupSubmit);
  $('#deleteAllGroupsBtn').addEventListener('click', deleteAllGroups);

  $('#tagCatForm').addEventListener('submit', onTagCatSubmit);
  $('#tagForm').addEventListener('submit', onTagSubmit);

  $('#setupForm').addEventListener('submit', onSetupSubmit);
  $('#changeForm').addEventListener('submit', onChangeSubmit);
  $('#recoveryCreateBtn').addEventListener('click', onRecoveryCreate);
  $('#recoveryResetBtn').addEventListener('click', onRecoveryReset);
  $('#setupPw1').addEventListener('input', (e) => { $('#setupStrength').dataset.score = String(passwordStrength(e.target.value).score); });
  $('#newPw').addEventListener('input', (e) => { $('#changeStrength').dataset.score = String(passwordStrength(e.target.value).score); });
  $('#autoLockSel').addEventListener('change', onAutoLockChange);

  $('#pickDirBtn').addEventListener('click', onPickDirClick);
  $('#reauthBtn').addEventListener('click', onReauthClick);
  $('#syncNowBtn').addEventListener('click', onSyncNow);
  $('#pullNowBtn').addEventListener('click', onPullNow);
  $('#forgetDirBtn').addEventListener('click', onForgetDirClick);
  $('#autoSyncChk').addEventListener('change', onAutoSyncChange);
  $('#ensureSyncTabBtn').addEventListener('click', onEnsureSyncTab);
  $('#closeSyncTabBtn').addEventListener('click', onCloseSyncTab);

  $('#exportBtn').addEventListener('click', onExportClick);
  $('#importBtn').addEventListener('click', () => $('#importFile').click());
  $('#importFile').addEventListener('change', onImportFileChange);

  $('#bmExportMergeBtn').addEventListener('click', () => onBmExport('merge'));
  $('#bmExportReplaceBtn').addEventListener('click', () => onBmExport('replace'));
  $('#bmImportBtn').addEventListener('click', onBmImport);

  $('#remoteFetchToggle').addEventListener('click', onRemoteFetchToggle);
  $('#linkImportBtn').addEventListener('click', () => runLinkImport($('#linkPaste').value));
  $('#linkFileBtn').addEventListener('click', () => $('#linkFile').click());
  $('#linkFile').addEventListener('change', onLinkFileChange);

  // 同步守护视图
  $('#syncModeNowBtn').addEventListener('click', onSyncNow);
  $('#syncModeReauthBtn').addEventListener('click', onReauthClick);
  $('#syncModeOpenBtn').addEventListener('click', () => {
    try { chrome.tabs.create({ url: chrome.runtime.getURL('options.html'), active: true }); } catch (e) { location.href = 'options.html'; }
  });
}

async function init() {
  if (SYNC_MODE) {
    document.body.classList.add('sync-mode');
    $('#app').hidden = true;
    $('#syncApp').hidden = false;
  }
  bindStaticEvents();
  await initHandle();
  await refreshAdmin();
  refreshRemoteFetchPerm();
  startLoops();
  if (SYNC_MODE) log('同步守护已启动，等待同步任务');
}

init().catch((e) => {
  console.error('[上上签] options init failed', e);
});
