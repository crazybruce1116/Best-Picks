import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import zlib from 'node:zlib';
import { bilibiliHtml, githubHtml, zhihuHtml, sspaiHtml, secretHtml, cspHtml, youtubeHtml, jsonLdHtml, firstImageHtml, noCorsHtml, githubRepoHtml, avatarOgHtml, githubNoImgHtml } from './pages.mjs';

const require = createRequire(import.meta.url);
const { chromium } = require('/Users/chao/.npm/_npx/e41f203b7505f1fb/node_modules/playwright');

const ROOT = path.resolve('.');
const SRC = path.join(ROOT, 'zangke');
const EXT = path.join(ROOT, 'tests/.tmp-ext');
const SHOTS = path.join(ROOT, 'assets/screenshots');
fs.mkdirSync(SHOTS, { recursive: true });

// 重新生成测试用扩展副本：增加 host_permissions（模拟 activeTab 已授权）与测试钩子
fs.rmSync(EXT, { recursive: true, force: true });
fs.cpSync(SRC, EXT, { recursive: true });
{
  const mp = path.join(EXT, 'manifest.json');
  const m = JSON.parse(fs.readFileSync(mp, 'utf8'));
  // 测试中直接调用 handleActionClick 而非真实点击工具栏图标，拿不到 activeTab；
  // 用 <all_urls> 等价模拟 activeTab 已授予（captureVisibleTab 需要其一）。
  m.host_permissions = ['<all_urls>'];
  fs.writeFileSync(mp, JSON.stringify(m, null, 2));
  const bp = path.join(EXT, 'background.js');
  let bg = fs.readFileSync(bp, 'utf8');
  bg += '\n// test-only hooks\nglobalThis.__zk = { handleActionClick, handleMessage, captureShot, session, lockNow, scheduleLockTimer, buildState, getSettings, getPublicSession };\n';
  fs.writeFileSync(bp, bg);
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zangke-e2e-'));
let context;
let sw;
let page;
let options;
let syncGuard;
let passed = 0;

function ok(name, extra = '') {
  passed++;
  console.log(`  ✓ ${name}${extra ? ' — ' + extra : ''}`);
}
function section(name) {
  console.log(`\n== ${name} ==`);
}

async function drawerState(p) {
  return p.evaluate(() => {
    const h = document.querySelector('#zangke-drawer-root');
    if (!h || !h.shadowRoot) return { exists: false };
    const root = h.shadowRoot.querySelector('.zk-root');
    const list = h.shadowRoot.querySelector('#zkList');
    return {
      exists: true,
      open: root && root.dataset.open === 'true',
      visible: getComputedStyle(h).visibility,
      listText: list ? list.innerText : '',
      modalOpen: !h.shadowRoot.querySelector('#zkModalLayer').hidden
    };
  });
}
async function drawerText(p, sel) {
  return p.evaluate((sel) => {
    const h = document.querySelector('#zangke-drawer-root');
    const el = h && h.shadowRoot && h.shadowRoot.querySelector(sel);
    return el ? el.innerText : null;
  }, sel);
}
async function waitDrawerOpen(p) {
  await p.waitForFunction(() => {
    const h = document.querySelector('#zangke-drawer-root');
    const root = h && h.shadowRoot && h.shadowRoot.querySelector('.zk-root');
    return root && root.dataset.open === 'true';
  }, null, { timeout: 8000 });
  await wait(450);
}
async function openOn(p, expectOpen = true) {
  await p.bringToFront();
  await wait(200);
  const tab = await sw.evaluate(async () => {
    const [t] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
    return { id: t.id, windowId: t.windowId, url: t.url };
  });
  await sw.evaluate(async (tab) => { await globalThis.__zk.handleActionClick(tab); }, tab);
  if (expectOpen) {
    await waitDrawerOpen(p);
    await p.waitForFunction(() => {
      const h = document.querySelector('#zangke-drawer-root');
      const s = h && h.shadowRoot && h.shadowRoot.querySelector('#zkCollectGroup');
      return s && s.options.length > 0;
    }, null, { timeout: 8000 });
    await wait(350);
  }
  return tab;
}
async function saveCurrent(p, secret = false) {
  await p.locator(secret ? '#zkSaveSecretBtn' : '#zkSaveBtn').click();
  await p.waitForFunction(() => {
    const h = document.querySelector('#zangke-drawer-root');
    const t = h && h.shadowRoot && h.shadowRoot.querySelector('#zkToast');
    return t && !t.hidden && t.classList.contains('is-show') && /已收藏|已加密|已更新|失败|错误/.test(t.innerText);
  }, null, { timeout: 15000 });
  const msg = await drawerText(p, '#zkToast');
  await wait(350);
  return msg;
}
async function closeDrawer(p) {
  await p.keyboard.press('Escape');
  await wait(550);
}
async function addSite(p, url, { secret = false } = {}) {
  await p.goto(url);
  await p.waitForLoadState('domcontentloaded');
  await openOn(p);
  const msg = await saveCurrent(p, secret);
  return msg;
}
async function rawItems() {
  return sw.evaluate(async () => new Promise((resolve, reject) => {
    const req = indexedDB.open('zangke');
    req.onsuccess = () => {
      const db = req.result;
      const tx = db.transaction('items', 'readonly');
      const g = tx.objectStore('items').getAll();
      g.onsuccess = () => resolve(g.result);
      g.onerror = () => reject(g.error);
    };
    req.onerror = () => reject(req.error);
  }));
}
// 读取缩略图中心像素颜色，用于验证使用的是封面图/首图而不是整页截图
async function thumbColor(p, dataUrl) {
  return p.evaluate(async (url) => {
    const img = new Image();
    img.src = url;
    await new Promise((res, rej) => { img.onload = () => res(); img.onerror = () => rej(new Error('thumb decode failed')); });
    const c = document.createElement('canvas');
    c.width = img.naturalWidth;
    c.height = img.naturalHeight;
    const ctx = c.getContext('2d');
    ctx.drawImage(img, 0, 0);
    const d = ctx.getImageData(Math.floor(c.width / 2), Math.floor(c.height / 2), 1, 1).data;
    return [d[0], d[1], d[2], c.width, c.height];
  }, dataUrl);
}
async function waitCoverKind(p, kind, timeout = 15000) {
  await p.waitForFunction((kind) => {
    const root = document.querySelector('#zangke-drawer-root').shadowRoot;
    const k = root.querySelector('#zkCapKind');
    return k && !k.hidden && k.textContent === kind;
  }, kind, { timeout });
}
// 测试用 OPFS 目录模拟 NAS：mock 的 showDirectoryPicker 返回 root/zangke-nas
const NAS_DIR = 'zangke-nas';
async function opfsReadJson(p, rel = 'zangke.json') {
  return p.evaluate(async ({ rel, NAS_DIR }) => {
    const root = await navigator.storage.getDirectory();
    const base = await root.getDirectoryHandle(NAS_DIR);
    const fh = await base.getFileHandle(rel);
    const f = await fh.getFile();
    return JSON.parse(await f.text());
  }, { rel, NAS_DIR });
}
async function opfsList(p, dirName) {
  return p.evaluate(async ({ dirName, NAS_DIR }) => {
    const root = await navigator.storage.getDirectory();
    const base = await root.getDirectoryHandle(NAS_DIR);
    const d = dirName ? await base.getDirectoryHandle(dirName) : base;
    const out = [];
    for await (const [name, h] of d.entries()) out.push({ name, kind: h.kind });
    return out;
  }, { dirName, NAS_DIR });
}

try {
  section('启动：加载扩展与测试页面');
  context = await chromium.launchPersistentContext(userDataDir, {
    headless: true,
    channel: 'chromium',
    args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`],
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 1
  });
  [sw] = context.serviceWorkers();
  if (!sw) sw = await context.waitForEvent('serviceworker', { timeout: 20000 });
  const extId = new URL(sw.url()).host;
  const extBase = `chrome-extension://${extId}`;
  ok('Service Worker 已启动', extId);

  for (const [pattern, body] of [
    ['https://www.bilibili.com/**', bilibiliHtml],
    ['https://github.com/**', githubHtml],
    ['https://www.zhihu.com/**', zhihuHtml],
    ['https://sspai.com/**', sspaiHtml],
    ['https://example.com/secret/**', secretHtml],
    ['https://example.com/csp/**', cspHtml],
    ['https://www.youtube.com/**', youtubeHtml],
    ['https://example.com/post/jsonld', jsonLdHtml],
    ['https://example.com/post/first-image', firstImageHtml],
    ['https://example.com/post/no-cors', noCorsHtml],
    ['https://example.com/post/avatar-og', avatarOgHtml],
    ['https://www.google.com/', '<!doctype html><html><head><meta charset="utf-8"><title>Google</title></head><body><h1>Google</h1><input placeholder="在 Google 中搜索，或输入网址"></body></html>'],
    // 注意：Playwright 后注册的路由优先匹配，GitHub 仓库页要放在 github.com/** 之后
    ['https://github.com/DavidHDev/react-bits', githubRepoHtml],
    ['https://github.com/foo/no-image-repo', githubNoImgHtml]
  ]) {
    await context.route(pattern, (route) => route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body }));
  }
  await context.route('https://example.com/missing-404', (route) => route.fulfill({
    status: 404,
    contentType: 'text/html; charset=utf-8',
    body: '<!doctype html><html><head><meta charset="utf-8"><title>404 Not Found - Example</title></head><body><h1>404 Not Found</h1><p>页面不存在，但仍应可收藏。</p></body></html>'
  }));

  // 生成纯色 PNG 作为封面图测试素材（纯 Node 编码，避免额外开标签页）
  const solidPng = (color, w = 640, h = 360) => {
    const r = parseInt(color.slice(1, 3), 16);
    const g = parseInt(color.slice(3, 5), 16);
    const b = parseInt(color.slice(5, 7), 16);
    const stride = w * 3 + 1;
    const raw = Buffer.alloc(stride * h);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const o = y * stride + 1 + x * 3;
        raw[o] = r;
        raw[o + 1] = g;
        raw[o + 2] = b;
      }
    }
    const crcTable = (() => {
      const t = new Uint32Array(256);
      for (let n = 0; n < 256; n++) {
        let c = n;
        for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
        t[n] = c >>> 0;
      }
      return t;
    })();
    const crc32 = (buf) => {
      let c = 0xffffffff;
      for (let i = 0; i < buf.length; i++) c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
      return (c ^ 0xffffffff) >>> 0;
    };
    const chunk = (type, data) => {
      const len = Buffer.alloc(4);
      len.writeUInt32BE(data.length, 0);
      const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
      const crc = Buffer.alloc(4);
      crc.writeUInt32BE(crc32(td), 0);
      return Buffer.concat([len, td, crc]);
    };
    const ihdr = Buffer.alloc(13);
    ihdr.writeUInt32BE(w, 0);
    ihdr.writeUInt32BE(h, 4);
    ihdr[8] = 8;
    ihdr[9] = 2;
    return Buffer.concat([
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
      chunk('IHDR', ihdr),
      chunk('IDAT', zlib.deflateSync(raw)),
      chunk('IEND', Buffer.alloc(0))
    ]);
  };
  const PNG = {
    red: solidPng('#e53935'),
    purple: solidPng('#8e44ad'),
    orange: solidPng('#ff8c00'),
    magenta: solidPng('#ff00cc'),
    blue: solidPng('#1e6bff')
  };
  const pngMap = {
    'cover-red.png': PNG.red,
    'cover-purple.png': PNG.purple,
    'cover-orange.png': PNG.orange,
    'cover-magenta.png': PNG.magenta,
    'cover-blue.png': PNG.blue
  };
  await context.route('https://cdn.example.org/**', (route) => {
    const name = route.request().url().split('/').pop().split('?')[0];
    if (pngMap[name]) {
      return route.fulfill({ status: 200, contentType: 'image/png', headers: { 'access-control-allow-origin': '*' }, body: pngMap[name] });
    }
    return route.fulfill({ status: 404, body: '' });
  });
  await context.route('https://i.ytimg.com/**', (route) => route.fulfill({ status: 200, contentType: 'image/png', headers: { 'access-control-allow-origin': '*' }, body: PNG.orange }));
  await context.route('https://nocors.example.org/**', (route) => {
    if (route.request().resourceType() === 'image') return route.fulfill({ status: 200, contentType: 'image/png', body: PNG.magenta });
    return route.abort('failed');
  });
  // 头像 / GitHub 自动生成的仓库卡片 / 徽章：若未被过滤就会以紫色（或蓝色）出现在缩略图里
  const purpleImg = (route) => route.fulfill({ status: 200, contentType: 'image/png', headers: { 'access-control-allow-origin': '*' }, body: PNG.purple });
  await context.route('https://avatars.githubusercontent.com/**', purpleImg);
  await context.route('https://repository-images.githubusercontent.com/**', purpleImg);
  await context.route('https://pbs.twimg.com/**', purpleImg);
  await context.route('https://img.shields.io/**', (route) => route.fulfill({ status: 200, contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="240" height="28"/>' }));

  options = await context.newPage();
  await options.goto(`${extBase}/options.html`);
  await options.waitForSelector('.panel.is-active h1');
  assert.equal(await options.title(), '上上签 · 设置');
  ok('设置页可打开');

  page = await context.newPage();
  await page.goto('https://www.bilibili.com/video/BV1zangkeTest');
  await page.waitForLoadState('domcontentloaded');
  await page.waitForTimeout(400);
  ok('模拟 bilibili 页面已加载', await page.title());

  section('抽屉：打开、预抓取缩略图、自动标签');
  await openOn(page);
  let st = await drawerState(page);
  assert.equal(st.open, true);
  const capTitle = await drawerText(page, '#zkCapTitle');
  assert.ok(capTitle.includes('AI 教程'), `预览标题：${capTitle}`);
  const capTags = await drawerText(page, '#zkCapTags');
  const capTagList = capTags.split('\n').map((s) => s.trim()).filter(Boolean);
  assert.equal(capTagList[0], 'bilibili', `站点标签应排第一：${capTags}`);
  assert.ok(capTagList.includes('AI') && (capTagList.includes('编程') || capTagList.includes('教程')), `标签建议：${capTags}`);
  assert.ok(capTagList.length <= 3, `自动标签最多 3 个：${capTags}`);
  const previewInfo = await page.evaluate(() => {
    const h = document.querySelector('#zangke-drawer-root');
    const img = h.shadowRoot.querySelector('#zkCapThumb img');
    const cv = h.shadowRoot.querySelector('#zkCapThumb canvas');
    return { img: !!img, src: img ? img.src.slice(0, 30) : '', nw: img ? img.naturalWidth : 0, nh: img ? img.naturalHeight : 0, canvas: !!cv };
  });
  assert.ok(previewInfo.src.startsWith('data:image/webp'), `预览缩略图应为 webp：${JSON.stringify(previewInfo)}`);
  assert.ok(previewInfo.nw === 400 && previewInfo.nh === 225, `缩略图应为 16:9 400x225：${JSON.stringify(previewInfo)}`);
  ok('打开抽屉并预抓取 16:9 缩略图', `400×225 webp`);
  // 0.13.1：品牌图标经 web_accessible_resources 声明后应能在网页 DOM 中加载
  const logoInfo = await page.evaluate(() => {
    const img = document.querySelector('#zangke-drawer-root').shadowRoot.querySelector('.zk-logo img');
    return { exists: !!img, nw: img ? img.naturalWidth : 0, complete: img ? img.complete : false };
  });
  assert.ok(logoInfo.exists && logoInfo.complete && logoInfo.nw > 0, `抽屉品牌图标应加载成功：${JSON.stringify(logoInfo)}`);
  ok('抽屉品牌图标加载成功（web_accessible_resources）', `${logoInfo.nw}px`);
  // 0.13.3：绿色按钮文字应为浅金色 #E9D8A6（不被 .zk-root button 重置规则 color:inherit 覆盖）
  const btnColor = await page.evaluate(() => {
    const btn = document.querySelector('#zangke-drawer-root').shadowRoot.querySelector('#zkSaveBtn');
    return btn ? getComputedStyle(btn).color : '';
  });
  assert.equal(btnColor, 'rgb(233, 216, 166)', `「收藏」按钮文字应为浅金色 #E9D8A6：${btnColor}`);
  ok('绿色按钮文字为浅金色（重置规则不再覆盖）', btnColor);
  ok('自动标签建议', capTags.replace(/\n/g, ' / '));
  await page.screenshot({ path: path.join(SHOTS, '01-drawer-fresh.png') });

  section('打赏入口已隐藏（0.14.3）');
  const tipHidden = await page.evaluate(() => {
    const h = document.querySelector('#zangke-drawer-root');
    const root = h.shadowRoot;
    const btn = root.querySelector('#zkTipBtn');
    const badge = root.querySelector('#zkTipperBadge');
    const view = root.querySelector('#zkTipView');
    const headBtns = Array.from(root.querySelectorAll('.zk-head-actions button')).map((b) => b.id);
    return { hasBtn: !!btn, badgeHidden: badge ? badge.hidden : null, viewHidden: view ? view.hidden : null, headBtns };
  });
  assert.equal(tipHidden.hasBtn, false, '打赏入口按钮应已隐藏（不渲染）');
  assert.ok(!tipHidden.headBtns.includes('zkTipBtn'), `头部不应有打赏按钮：${tipHidden.headBtns.join(',')}`);
  assert.equal(tipHidden.badgeHidden, true, '打赏徽标应隐藏');
  assert.equal(tipHidden.viewHidden, true, '打赏视图应保持隐藏');
  ok('打赏入口已隐藏：头部无打赏按钮、徽标与打赏视图均不可见', tipHidden.headBtns.join(' / '));

  section('收藏普通内容 + 分组 + 标签整理');
  let msg = await saveCurrent(page);
  assert.ok(msg.includes('已收藏'), msg);
  await page.waitForSelector('.zk-card');
  assert.ok((await drawerText(page, '#zkList')).includes('AI 教程'));
  assert.ok((await drawerText(page, '#zkTagbar')).includes('bilibili'));
  const secTitles = await page.evaluate(() => {
    const h = document.querySelector('#zangke-drawer-root');
    return Array.from(h.shadowRoot.querySelectorAll('.zk-sec-title')).map((n) => n.textContent);
  });
  assert.ok(secTitles.includes('bilibili'), `分区标题：${secTitles.join(',')}`);
  ok('普通收藏已保存，bilibili 标签分区生效');
  await closeDrawer(page);
  st = await drawerState(page);
  assert.equal(st.open, false);
  ok('Esc 收起抽屉');

  // 新建分组「稍后阅读」
  await openOn(page);
  await page.locator('#zkCollectGroup').selectOption('__new__');
  await page.waitForSelector('#zkGroupName');
  await page.locator('#zkGroupName').fill('稍后阅读');
  await page.locator('#zkModalOk').click();
  await page.waitForFunction(() => {
    const h = document.querySelector('#zangke-drawer-root');
    const s = h.shadowRoot.querySelector('#zkCollectGroup');
    const modal = h.shadowRoot.querySelector('#zkModalLayer');
    return modal.hidden && s.value !== '__new__' && s.value !== 'default';
  }, null, { timeout: 8000 });
  await wait(350);
  const collectVal = await page.locator('#zkCollectGroup').inputValue();
  assert.ok(collectVal.length > 5);
  ok('抽屉内新建分组并设为收藏目标', '稍后阅读');
  await closeDrawer(page);

  // 依次收藏 GitHub / 知乎 / CSP 严格页面 / 少数派（进入稍后阅读）
  await addSite(page, 'https://github.com/zangke/zangke');
  await closeDrawer(page);
  ok('收藏 GitHub 页面', await page.title());

  await addSite(page, 'https://www.zhihu.com/question/123456');
  await closeDrawer(page);
  ok('收藏知乎页面');

  await addSite(page, 'https://example.com/csp/page');
  await wait(300);
  const cspState = await page.evaluate(() => {
    const h = document.querySelector('#zangke-drawer-root');
    const root = h.shadowRoot;
    const cards = Array.from(root.querySelectorAll('.zk-card'));
    const cspCard = cards.find((c) => c.innerText.includes('CSP 严格页面'));
    if (!cspCard) return { found: false };
    const media = cspCard.querySelector('.zk-card-media');
    return {
      found: true,
      img: !!media.querySelector('img'),
      canvas: !!media.querySelector('canvas'),
      canvasW: media.querySelector('canvas') ? media.querySelector('canvas').width : 0
    };
  });
  assert.equal(cspState.found, true);
  assert.ok(cspState.canvas && !cspState.img, `CSP 页面缩略图应回退为 canvas：${JSON.stringify(cspState)}`);
  ok('严格 CSP（img-src self）下缩略图回退 canvas 正常显示', `canvas ${cspState.canvasW}px`);
  await closeDrawer(page);

  await addSite(page, 'https://sspai.com/post/zk-001');
  const collectAfterNav = await page.locator('#zkCollectGroup').inputValue();
  ok('新页面仍默认收藏到上次选择的分组', collectAfterNav);
  await closeDrawer(page);

  section('卡片 / 列表视图切换');
  await page.goto('https://www.bilibili.com/video/BV1zangkeTest');
  await page.waitForLoadState('domcontentloaded');
  await openOn(page);
  await page.locator('#zkViewSeg button[data-view="list"]').click();
  await wait(350);
  const rows = await page.locator('.zk-row').count();
  assert.ok(rows >= 5, `列表行数 ${rows}`);
  assert.equal(await page.locator('.zk-grid').count(), 0);
  ok('切换到列表视图', `${rows} 行，小缩略图在左`);
  await page.screenshot({ path: path.join(SHOTS, '03-list-view.png') });
  await page.locator('#zkViewSeg button[data-view="card"]').click();
  await wait(350);
  assert.ok((await page.locator('.zk-card').count()) >= 5);
  ok('切换回卡片视图', '大图在上、标题在下');
  await page.screenshot({ path: path.join(SHOTS, '02-card-view.png') });

  section('标签筛选与分组查看');
  await page.locator('.zk-chip[data-tag="GitHub"]').click();
  await wait(250);
  let listText = await drawerText(page, '#zkList');
  assert.ok(listText.includes('zangke/web-clipper') && !listText.includes('CSP 严格页面'), `标签筛选结果不正确：${listText}`);
  ok('点击顶部标签筛选', 'GitHub');
  await page.locator('.zk-chip[data-tag="all"]').click();
  await wait(200);
  const groupOptions = await page.evaluate(() => {
    const root = document.querySelector('#zangke-drawer-root').shadowRoot;
    return Array.from(root.querySelectorAll('#zkSideList .zk-side-group')).map((n) => ({
      id: n.dataset.group,
      name: n.querySelector('.zk-side-grow .zk-side-name').textContent,
      pages: Array.from(n.querySelectorAll('.zk-side-page')).map((p) => p.querySelector('.zk-side-page-name').textContent)
    }));
  });
  const later = groupOptions.find((g) => g.name.startsWith('稍后阅读'));
  assert.ok(later, `侧栏分组：${groupOptions.map((g) => g.name).join(' | ')}`);
  const biliGroup = groupOptions.find((g) => g.pages.some((t) => t.includes('AI 教程')));
  assert.ok(biliGroup, `侧栏应列出分组内收藏的页面：${JSON.stringify(groupOptions)}`);
  assert.equal(later.pages.length, 4, `稍后阅读 应列出 4 个页面：${later.pages.join(' | ')}`);
  assert.ok(!biliGroup.pages.includes('bilibili') && !biliGroup.pages.includes('AI'), `侧栏子项应为页面而非标签：${biliGroup.pages.join(' | ')}`);
  ok('侧栏分组列表（展开为分组内收藏的页面）', groupOptions.map((g) => `${g.name}(${g.pages.length})`).join(' · '));
  await page.locator(`#zkSideList .zk-side-item[data-group="${later.id}"]`).click();
  await wait(350);
  listText = await drawerText(page, '#zkList');
  assert.ok(listText.includes('高效收藏指南') && !listText.includes('AI 教程：从零'), '分组查看结果不正确');
  ok('点击侧栏分组查看', '稍后阅读 仅含对应收藏');
  // 扩展通过 chrome.tabs.create 新建标签页：当新标签页与当前页同网址时，Playwright 的
  // context.pages() / waitForEvent('page') 偶尔追踪不到它（flaky，导航会卡在 loading）。
  // 改用 service worker 的 chrome.tabs 做权威校验：点击前记录标签页 id，之后轮询 url/pendingUrl 匹配的新标签页。
  const MARK = 'BV1zangkeTest';
  const tabsBefore = await sw.evaluate(async () => (await chrome.tabs.query({})).map((t) => t.id));
  await page.locator(`#zkSideList .zk-side-group[data-group="${biliGroup.id}"] .zk-side-page`).first().click();
  let openedTab = null;
  for (let i = 0; i < 50 && !openedTab; i++) {
    const tabs = await sw.evaluate(async () => (await chrome.tabs.query({})).map((t) => ({ id: t.id, url: t.url || '', pendingUrl: t.pendingUrl || '' })));
    openedTab = tabs.find((t) => !tabsBefore.includes(t.id) && (t.url.includes(MARK) || t.pendingUrl.includes(MARK))) || null;
    if (!openedTab) await wait(160);
  }
  assert.ok(openedTab, '点击侧栏页面应打开新标签页');
  const openedUrl = openedTab.url || openedTab.pendingUrl;
  assert.ok(openedUrl.includes('bilibili.com/video/BV1zangkeTest'), `打开的网址：${openedUrl}`);
  await sw.evaluate(async (id) => { try { await chrome.tabs.remove(id); } catch (e) {} }, openedTab.id);
  await page.bringToFront();
  ok('点击侧栏中的页面直接打开', openedUrl);
  await page.locator('#zkSideList .zk-side-all').click();
  await wait(350);
  ok('回到全部收藏');

  section('分组级加密：加密分组、主密码、锁定与解锁');
  await closeDrawer(page);
  await page.goto('https://example.com/secret/roadmap');
  await page.waitForLoadState('domcontentloaded');
  await openOn(page);
  await page.locator('#zkSaveSecretBtn').click();
  await page.waitForSelector('#zkPw1');
  await wait(500);
  await page.locator('#zkPw1').fill('Zangke!2026#Vault');
  await page.locator('#zkPw2').fill('Zangke!2026#Vault');
  await page.screenshot({ path: path.join(SHOTS, '04a-setup-password.png') });
  await page.locator('#zkModalOk').click();
  await page.waitForFunction(() => {
    const h = document.querySelector('#zangke-drawer-root');
    const modal = h.shadowRoot.querySelector('#zkModalLayer');
    const vault = h.shadowRoot.querySelector('.zk-section-head.is-vault');
    const t = h.shadowRoot.querySelector('#zkToast');
    return modal.hidden && vault && t && /已加密收藏/.test(t.innerText);
  }, null, { timeout: 20000 });
  await wait(450);
  let vaultText = await drawerText(page, '.zk-section');
  assert.ok(vaultText.includes('私密') && vaultText.includes('加密分组'), `加密分组区标题：${vaultText.slice(0, 80)}`);
  assert.ok(vaultText.includes('机密：2026 年产品路线图与收购计划'));
  assert.ok(!vaultText.includes('已锁定'));
  const encGroups = await sw.evaluate(async () => {
    const req = indexedDB.open('zangke');
    return new Promise((res, rej) => {
      req.onsuccess = () => {
        const g = req.result.transaction('groups', 'readonly').objectStore('groups').getAll();
        g.onsuccess = () => res(g.result);
        g.onerror = () => rej(g.error);
      };
      req.onerror = () => rej(req.error);
    });
  });
  const secretGroup = encGroups.find((g) => g.encrypted);
  assert.ok(secretGroup, '应自动创建加密分组');
  const itemsRaw = await rawItems();
  assert.equal(itemsRaw.find((i) => i.secret).groupId, secretGroup.id, '加密条目应位于加密分组内');
  ok('设置主密码并加密收藏到「私密」加密分组', '标题在解锁状态可见');
  await page.screenshot({ path: path.join(SHOTS, '04-vault-unlocked.png') });

  // 检查 IDB 密文
  const secretRaw = itemsRaw.find((i) => i.secret);
  assert.ok(secretRaw && secretRaw.cipher && secretRaw.cipher.ct && secretRaw.cipher.iv);
  const rawStr = JSON.stringify(secretRaw);
  for (const leak of ['机密', '路线图', '收购', 'example.com/secret', 'Internal Docs', 'data:image']) {
    assert.ok(!rawStr.includes(leak), `密文中泄露明文：${leak}`);
  }
  assert.ok(!('title' in secretRaw) && !('url' in secretRaw) && !('thumb' in secretRaw) && !('tags' in secretRaw));
  const normalRaw = itemsRaw.find((i) => !i.secret && i.url.includes('bilibili'));
  assert.ok(normalRaw.title.includes('AI 教程') && normalRaw.thumb.startsWith('data:image/webp'));
  ok('落盘检查：加密条目仅含 AES-GCM 密文，无标题/网址/标签/缩略图明文', `密文 ${secretRaw.cipher.ct.length} 字符`);

  // 手动锁定（0.13.1：加密分组彻底隐藏——无占位、无提示行，仅顶栏胶囊可解锁）
  await page.locator('#zkLockPill').click();
  await page.waitForFunction(() => {
    const h = document.querySelector('#zangke-drawer-root');
    const root = h.shadowRoot;
    const pill = root.querySelector('#zkLockPill');
    return pill.classList.contains('is-locked')
      && !root.querySelector('.zk-section-head.is-vault')
      && !root.querySelector('.zk-side-item.is-encrypted');
  }, null, { timeout: 6000 });
  await wait(300);
  st = await drawerState(page);
  assert.ok(!st.listText.includes('机密：2026'), '锁定时不应显示加密标题');
  const lockedHidden = await page.evaluate(() => {
    const root = document.querySelector('#zangke-drawer-root').shadowRoot;
    return {
      noVaultSec: !root.querySelector('.zk-section-head.is-vault'),
      noEncSide: !root.querySelector('.zk-side-item.is-encrypted'),
      noHint: !root.querySelector('.zk-side-hidden')
    };
  });
  assert.equal(lockedHidden.noVaultSec, true, '锁定时加密分组分区应整组隐藏');
  assert.equal(lockedHidden.noEncSide, true, '锁定时侧栏不应显示加密分组');
  assert.equal(lockedHidden.noHint, true, '锁定时侧栏不应有任何解锁提示行（彻底隐藏）');
  // 注意：当前页面本身就是加密测试页，采集区标题显示的是“当前页面”而非已存条目，需排除 #zkCapture
  const secretInDom = await page.evaluate(() => {
    const root = document.querySelector('#zangke-drawer-root').shadowRoot;
    const clone = root.querySelector('.zk-root').cloneNode(true);
    const cap = clone.querySelector('#zkCapture');
    if (cap) cap.remove();
    const modal = clone.querySelector('#zkModalLayer');
    return {
      rest: clone.innerHTML.includes('机密：2026'),
      modal: modal ? modal.innerHTML.includes('机密：2026') : false,
      list: root.querySelector('#zkList').innerHTML.includes('机密：2026')
    };
  });
  assert.equal(secretInDom.rest, false, '锁定后除当前页采集区外不应残留加密条目的明文标题');
  assert.equal(secretInDom.modal, false, '锁定后弹窗中不应残留明文');
  assert.equal(secretInDom.list, false, '锁定后列表不应含明文标题');
  ok('点击锁定：加密分组彻底隐藏（侧栏无提示行、内容区无加密分区），DOM 无明文残留', '解锁入口仅顶栏锁状态胶囊');
  await page.screenshot({ path: path.join(SHOTS, '05-vault-locked.png') });

  // 错误密码
  await page.locator('#zkLockPill').click();
  await page.waitForSelector('#zkUnlockPw');
  await wait(450);
  await page.screenshot({ path: path.join(SHOTS, '04b-unlock-modal.png') });
  await page.locator('#zkUnlockPw').fill('wrong-password');
  await page.locator('#zkModalOk').click();
  await page.waitForFunction(() => {
    const h = document.querySelector('#zangke-drawer-root');
    const e = h.shadowRoot.querySelector('#zkModalError');
    return e && e.classList.contains('is-show') && /密码不正确/.test(e.innerText);
  }, null, { timeout: 8000 });
  assert.equal(await page.locator('#zkModalLayer').evaluate((n) => n.hidden), false);
  ok('错误密码被拒绝并提示');
  await page.locator('#zkUnlockPw').fill('Zangke!2026#Vault');
  await page.locator('#zkModalOk').click();
  await page.waitForFunction(() => {
    const h = document.querySelector('#zangke-drawer-root');
    const root = h.shadowRoot;
    return root.querySelector('#zkModalLayer').hidden && root.querySelector('#zkLockPill').classList.contains('is-unlocked') && root.querySelector('#zkList').innerText.includes('机密：2026');
  }, null, { timeout: 8000 });
  await wait(300);
  ok('正确密码解锁，加密标题/缩略图恢复显示');

  section('5 分钟自动锁定（用缩短的到期时间验证计时器与广播）');
  await sw.evaluate(() => {
    globalThis.__zk.session.expiresAt = Date.now() + 1400;
    globalThis.__zk.scheduleLockTimer();
  });
  await wait(2600);
  await page.waitForFunction(() => {
    const h = document.querySelector('#zangke-drawer-root');
    const root = h.shadowRoot;
    return root.querySelector('#zkLockPill').classList.contains('is-locked') && !root.querySelector('#zkList').innerText.includes('机密：2026');
  }, null, { timeout: 6000 });
  const sessionAfter = await sw.evaluate(async () => {
    const s = await globalThis.__zk.getSettings();
    return globalThis.__zk.getPublicSession(s);
  });
  assert.equal(sessionAfter.unlocked, false);
  ok('到期后自动锁定：会话密钥清除、抽屉收到广播并遮蔽密文');
  await page.screenshot({ path: path.join(SHOTS, '05b-autolocked.png') });

  // 重新解锁供后续测试
  await page.locator('#zkLockPill').click();
  await page.waitForSelector('#zkUnlockPw');
  await page.locator('#zkUnlockPw').fill('Zangke!2026#Vault');
  await page.locator('#zkModalOk').click();
  await page.waitForFunction(() => {
    const h = document.querySelector('#zangke-drawer-root');
    const root = h.shadowRoot;
    return root.querySelector('#zkLockPill').classList.contains('is-unlocked');
  }, null, { timeout: 8000 });
  await wait(300);

  section('热区：画布外 20% 缓冲内保持打开，离开后收起');
  const panelRect = await page.evaluate(() => {
    const h = document.querySelector('#zangke-drawer-root');
    const r = h.shadowRoot.querySelector('.zk-panel').getBoundingClientRect();
    return { left: r.left, width: r.width, right: r.right };
  });
  assert.ok(Math.abs(panelRect.width - 584) < 1, `画布宽度 ${panelRect.width}`);
  const heatLeft = panelRect.left - panelRect.width * 0.2;
  const bufferX = Math.round((heatLeft + panelRect.left) / 2);
  await page.mouse.move(bufferX, 450);
  await wait(900);
  st = await drawerState(page);
  assert.equal(st.open, true, `缓冲带 x=${bufferX} 不应收起（heatLeft=${heatLeft.toFixed(1)}）`);
  ok('鼠标在 20% 缓冲带内保持打开', `x=${bufferX}，heatLeft=${heatLeft.toFixed(1)}`);
  await page.mouse.move(Math.round(heatLeft - 160), 450);
  await wait(900);
  st = await drawerState(page);
  assert.equal(st.open, false, '离开热区应自动收起');
  ok('鼠标离开热区后自动收起');
  await wait(400);

  section('设置页：概览、分组、加密状态');
  await options.bringToFront();
  await wait(500);
  await options.reload();
  await options.waitForSelector('.panel.is-active h1');
  await wait(700);
  const statTotal = Number(await options.locator('#statTotal').innerText());
  const statSecret = Number(await options.locator('#statSecret').innerText());
  assert.ok(statTotal >= 6, `统计条目数 ${statTotal}`);
  assert.equal(statSecret, 1);
  ok('概览统计', `全部 ${statTotal} 条 · 加密 ${statSecret} 条`);
  await options.screenshot({ path: path.join(SHOTS, '06-options-overview.png') });

  await options.locator('.nav-item[data-section="groups"]').click();
  await wait(300);
  const groupListText = await options.locator('#groupList').innerText();
  assert.ok(groupListText.includes('默认分组') && groupListText.includes('稍后阅读'));
  ok('分组管理列表', '默认分组 / 稍后阅读');
  await options.screenshot({ path: path.join(SHOTS, '07-options-groups.png') });

  await options.locator('.nav-item[data-section="security"]').click();
  await wait(300);
  const secText = await options.locator('#secStatus').innerText();
  assert.ok(secText.includes('已设置') && secText.includes('自动锁定'));
  assert.ok(!secText.includes('加密算法') && !secText.includes('密钥派生'), `加密算法/密钥派生应隐藏：${secText}`);
  assert.equal(await options.locator('#setupCard').evaluate((n) => n.hidden), true);
  assert.equal(await options.locator('#changeCard').evaluate((n) => n.hidden), false);
  ok('加密设置状态与修改密码表单');
  await options.screenshot({ path: path.join(SHOTS, '08-options-security.png') });

  section('联网补全（可选权限，0.14.5）');
  await options.locator('.nav-item[data-section="data"]').click();
  await wait(300);
  const rf = await options.evaluate(() => {
    const card = document.querySelector('#remoteFetchCard');
    const badge = document.querySelector('#remoteFetchBadge');
    const btn = document.querySelector('#remoteFetchToggle');
    return { hasCard: !!card, badge: badge ? badge.innerText : '', btn: btn ? btn.innerText : '', txt: card ? card.innerText : '' };
  });
  assert.ok(rf.hasCard, '导入导出页应有「联网补全（可选）」卡片');
  assert.ok(/联网补全/.test(rf.txt) && /默认不开启/.test(rf.txt), `卡片应说明默认不开启：${rf.txt}`);
  ok('导入导出页：联网补全为可选权限卡片（默认关闭，需主动授权）', `${rf.badge} · ${rf.btn}`);
  await options.locator('.nav-item[data-section="groups"]').click();
  await wait(200);

  section('关于页：MIT 开源声明、隐私政策与 GitHub 反馈入口（0.14.0）');
  await options.locator('.nav-item[data-section="about"]').click();
  await wait(300);
  const aboutLinks = await options.evaluate(() => {
    const about = document.querySelector('.panel[data-panel="about"]');
    const txt = about ? about.innerText : '';
    const href = (sel) => { const n = document.querySelector(sel); return n ? n.getAttribute('href') || '' : ''; };
    return { txt, issue: href('#ghIssueBtn'), repo: href('#ghRepoBtn'), privacy: href('#privacyLinkBtn') };
  });
  assert.ok(aboutLinks.issue.startsWith('https://github.com/') && aboutLinks.issue.includes('/issues'), `GitHub Issue 链接：${aboutLinks.issue}`);
  assert.ok(aboutLinks.repo.startsWith('https://github.com/'), `GitHub 仓库链接：${aboutLinks.repo}`);
  assert.ok(aboutLinks.privacy.includes('PRIVACY.md'), `隐私政策链接：${aboutLinks.privacy}`);
  assert.ok(/MIT/.test(aboutLinks.txt), '关于页应写明 MIT 开源协议');
  assert.ok(!/闭源/.test(aboutLinks.txt), '关于页不应再出现「闭源」字样');
  assert.ok(/反馈与建议/.test(aboutLinks.txt), '关于页应有「反馈与建议」卡片');
  ok('关于页：MIT 开源声明 + 隐私政策链接 + GitHub 反馈入口', aboutLinks.issue);
  await options.screenshot({ path: path.join(SHOTS, '25-options-about-oss.png') });
  // 切回「加密与自动锁定」面板，后续找回密码用例仍在该面板操作
  await options.locator('.nav-item[data-section="security"]').click();
  await wait(250);

  section('找回密码：恢复码创建、错误码拒绝、忘记密码重置');
  assert.equal(await options.locator('#recoveryCard').evaluate((n) => n.hidden), false, '恢复码卡片应在加密启用时显示');
  assert.ok(/未创建/.test(await options.locator('#recoveryBadge').innerText()), '初始应未创建恢复码');
  await options.locator('#recoveryContact').fill('me@example.com');
  await options.locator('#recoveryCreateBtn').click();
  await options.waitForSelector('#dlgCode');
  const recCode = (await options.locator('#dlgCode').innerText()).trim();
  assert.ok(/^[0-9A-Z]{5}(-[0-9A-Z]{5}){4}$/.test(recCode), `恢复码格式：${recCode}`);
  await options.screenshot({ path: path.join(SHOTS, '08b-recovery-code.png') });
  await options.locator('#dlgAck').click();
  await options.waitForFunction(() => !document.querySelector('#dlgCode'), null, { timeout: 4000 });
  await wait(500);
  assert.ok(/已创建/.test(await options.locator('#recoveryBadge').innerText()), '创建后应显示已创建');
  const recInfo = await options.locator('#recoveryInfo').innerText();
  assert.ok(recInfo.includes('me***@example.com'), `绑定邮箱应脱敏显示：${recInfo}`);
  ok('创建恢复码：25 位 Crockford 格式、绑定邮箱脱敏展示');

  // 错误恢复码应被拒绝
  await options.locator('#recoveryResetBtn').click();
  await options.waitForSelector('#dlgRecCode');
  await options.locator('#dlgRecCode').fill('AAAAA-AAAAA-AAAAA-AAAAA-AAAAA');
  await options.locator('#dlgRecPw1').fill('Zangke!2027#Vault');
  await options.locator('#dlgRecPw2').fill('Zangke!2027#Vault');
  await options.locator('#dlgOk').click();
  await options.waitForFunction(() => {
    const e = document.querySelector('#dlgError');
    return e && e.classList.contains('is-show') && /恢复码不正确/.test(e.innerText);
  }, null, { timeout: 8000 });
  await options.locator('#dlgCancel').click();
  await wait(300);
  ok('错误恢复码被拒绝并提示');

  // 正确恢复码重置主密码
  await options.locator('#recoveryResetBtn').click();
  await options.waitForSelector('#dlgRecCode');
  await options.locator('#dlgRecCode').fill(recCode);
  await options.locator('#dlgRecPw1').fill('Zangke!2027#Vault');
  await options.locator('#dlgRecPw2').fill('Zangke!2027#Vault');
  await options.locator('#dlgOk').click();
  const resetOutcome = await options.waitForFunction(() => {
    const t = document.querySelector('#toastRoot');
    if (t && /主密码已重置/.test(t.innerText)) return 'toast';
    const e = document.querySelector('#dlgError');
    if (e && e.classList.contains('is-show')) return 'error:' + e.innerText;
    return false;
  }, null, { timeout: 20000 }).then((h) => h.jsonValue()).catch(() => 'timeout');
  assert.equal(resetOutcome, 'toast', `重置结果：${resetOutcome}`);
  await wait(500);
  assert.ok(/已创建/.test(await options.locator('#recoveryBadge').innerText()), '重置后恢复码应继续有效');
  ok('正确恢复码重置主密码：加密条目重新加密、恢复码保持有效');

  // 抽屉用新密码解锁、旧密码失效（热区测试后抽屉已收起，先重新打开）
  await openOn(page);
  await page.waitForFunction(() => {
    const root = document.querySelector('#zangke-drawer-root').shadowRoot;
    return root.querySelector('#zkLockPill').classList.contains('is-unlocked');
  }, null, { timeout: 8000 });
  await page.locator('#zkLockPill').click();
  await page.waitForFunction(() => {
    const root = document.querySelector('#zangke-drawer-root').shadowRoot;
    return root.querySelector('#zkLockPill').classList.contains('is-locked');
  }, null, { timeout: 8000 });
  await page.locator('#zkLockPill').click();
  await page.waitForSelector('#zkUnlockPw');
  await page.locator('#zkUnlockPw').fill('Zangke!2026#Vault');
  await page.locator('#zkModalOk').click();
  await page.waitForFunction(() => {
    const h = document.querySelector('#zangke-drawer-root');
    const e = h.shadowRoot.querySelector('#zkModalError');
    return e && e.classList.contains('is-show') && /密码不正确/.test(e.innerText);
  }, null, { timeout: 12000 });
  await page.locator('#zkUnlockPw').fill('Zangke!2027#Vault');
  await page.locator('#zkModalOk').click();
  await page.waitForFunction(() => {
    const h = document.querySelector('#zangke-drawer-root');
    const root = h.shadowRoot;
    return root.querySelector('#zkModalLayer').hidden && root.querySelector('#zkLockPill').classList.contains('is-unlocked')
      && root.querySelector('#zkList').innerText.includes('机密：2026');
  }, null, { timeout: 12000 });
  ok('重置后旧密码失效、新密码解锁加密内容恢复显示');
  await options.bringToFront();

  section('外部目录（NAS）授权、写入与本地保留');
  await options.locator('.nav-item[data-section="storage"]').click();
  await wait(300);
  await options.evaluate(async () => {
    window.showDirectoryPicker = async () => {
      const root = await navigator.storage.getDirectory();
      return await root.getDirectoryHandle('zangke-nas', { create: true });
    };
  });
  await options.locator('#pickDirBtn').click();
  await options.waitForFunction(() => {
    const b = document.querySelector('#dirBadge');
    const log = document.querySelector('#syncLog');
    return b && /已连接/.test(b.innerText) && log && /已写入 zangke\.json/.test(log.innerText);
  }, null, { timeout: 20000 });
  await wait(600);
  const dirInfoText = await options.locator('#dirInfo').innerText();
  assert.ok(dirInfoText.includes('zangke-nas') && dirInfoText.includes('已授权'));
  const manifest1 = await opfsReadJson(options);
  assert.equal(manifest1.schema, 1);
  assert.equal(manifest1.items.length, statTotal);
  const secretM = manifest1.items.find((i) => i.secret);
  assert.ok(secretM && secretM.cipher && !secretM.title && !secretM.url && !JSON.stringify(secretM).includes('机密'));
  const normalM = manifest1.items.find((i) => !i.secret && i.url.includes('bilibili'));
  assert.ok(normalM && /^thumbs\/[A-Za-z0-9._-]+\.webp$/.test(normalM.thumbFile) && !normalM.thumb);
  const thumbs = await opfsList(options, 'thumbs');
  assert.ok(thumbs.length >= 5 && thumbs.every((f) => f.name.endsWith('.webp')), `thumbs: ${thumbs.map((t) => t.name).join(',')}`);
  const thumbCheck = await options.evaluate(async () => {
    const root = await navigator.storage.getDirectory();
    const base = await root.getDirectoryHandle('zangke-nas');
    const d = await base.getDirectoryHandle('thumbs');
    let first = null;
    for await (const [name, h] of d.entries()) { first = { name, fh: h }; break; }
    const f = await first.fh.getFile();
    const buf = new Uint8Array(await f.arrayBuffer());
    return { name: first.name, size: f.size, type: f.type, magic: String.fromCharCode(buf[0], buf[1], buf[2], buf[3]), webp: String.fromCharCode(buf[8], buf[9], buf[10], buf[11]) };
  });
  assert.equal(thumbCheck.magic, 'RIFF');
  assert.equal(thumbCheck.webp, 'WEBP');
  assert.ok(thumbCheck.size > 1000);
  ok('选择外部目录并完成首次同步', `zangke.json ${manifest1.items.length} 条 + thumbs/ ${thumbs.length} 个 WebP`);
  ok('外部目录结构校验', `缩略图 ${thumbCheck.size} B，RIFF/WEBP`);
  await options.screenshot({ path: path.join(SHOTS, '09-options-storage.png') });

  section('自动同步：同步守护标签页 + 收藏后自动写入');
  const syncPagePromise = context.waitForEvent('page', { timeout: 10000 });
  await options.locator('#autoSyncChk').check();
  syncGuard = await syncPagePromise;
  await syncGuard.waitForLoadState('domcontentloaded');
  await syncGuard.waitForSelector('#syncModeInfo .kv');
  await wait(800);
  const syncBadge = await syncGuard.locator('#syncModeBadge').innerText();
  assert.ok(/运行中|同步中/.test(syncBadge), `同步守护状态：${syncBadge}`);
  assert.ok(syncGuard.url().includes('sync=1'));
  ok('开启自动同步并自动创建固定的同步守护标签页', syncGuard.url());
  await syncGuard.screenshot({ path: path.join(SHOTS, '10-sync-guard.png') });

  await page.bringToFront();
  await page.goto('https://sspai.com/post/zk-autosync');
  await page.waitForLoadState('domcontentloaded');
  await openOn(page);
  await saveCurrent(page);
  await closeDrawer(page);
  let synced = false;
  let manifest2;
  for (let i = 0; i < 24; i++) {
    await wait(500);
    manifest2 = await opfsReadJson(options);
    if (manifest2.items.some((it) => it.title && it.title.includes('高效收藏指南：用藏客把网页收进 NAS')) && manifest2.items.length >= statTotal + 1) { synced = true; break; }
  }
  assert.equal(synced, true, '收藏后同步守护未在 12 秒内写入外部目录');
  const localAfterAuto = await sw.evaluate(async () => (await globalThis.__zk.buildState()).stats.total);
  assert.equal(localAfterAuto, manifest2.items.length);
  ok('收藏新页面后自动写入外部目录', `${manifest2.items.length} 条，含少数派文章`);

  section('从目录拉取远端更新（模拟另一台设备写入）');
  await options.locator('#closeSyncTabBtn').click();
  await options.waitForFunction(() => !document.querySelector('#closeSyncTabBtn') || document.querySelector('#closeSyncTabBtn').disabled, null, { timeout: 6000 });
  await wait(500);
  const remoteStamp = new Date(Date.now() + 5000).toISOString();
  const remoteItem = {
    id: 'remote-shared-001', groupId: 'default', secret: false,
    url: 'https://example.org/shared-from-nas', title: '来自 NAS 的共享收藏', description: '另一台设备写入',
    tags: ['Example', 'NAS 共享'], thumbFile: null,
    createdAt: Date.now() + 5000, updatedAt: Date.now() + 5000
  };
  await options.evaluate(async ({ remoteItem, remoteStamp }) => {
    const root = await navigator.storage.getDirectory();
    const dir = await root.getDirectoryHandle('zangke-nas');
    const fh = await dir.getFileHandle('zangke.json');
    const f = await fh.getFile();
    const data = JSON.parse(await f.text());
    data.items.push(remoteItem);
    data.exportedAt = remoteStamp;
    data.rev = (data.rev || 0) + 1;
    const w = await fh.createWritable();
    await w.write(JSON.stringify(data, null, 2));
    await w.close();
  }, { remoteItem, remoteStamp });
  await options.locator('#pullNowBtn').click();
  await options.waitForFunction(() => {
    const log = document.querySelector('#syncLog');
    return log && /新增 1/.test(log.innerText);
  }, null, { timeout: 15000 });
  await wait(600);
  const stateAfterPull = await sw.evaluate(async () => await globalThis.__zk.buildState());
  assert.ok(stateAfterPull.items.some((i) => i.title === '来自 NAS 的共享收藏' && i.tags.includes('NAS 共享')));
  ok('仅从目录拉取：远端新增条目合并进本地', '来自 NAS 的共享收藏');

  section('本地始终保留一份：移除目录配置后数据仍在');
  await options.locator('#forgetDirBtn').click();
  await options.waitForSelector('#dlgOk');
  await options.locator('#dlgOk').click();
  await options.waitForFunction(() => {
    const b = document.querySelector('#dirBadge');
    return b && /未配置/.test(b.innerText);
  }, null, { timeout: 8000 });
  await wait(500);
  const stateAfterForget = await sw.evaluate(async () => await globalThis.__zk.buildState());
  assert.ok(stateAfterForget.items.length >= statTotal + 2);
  assert.ok(stateAfterForget.items.some((i) => i.title === '来自 NAS 的共享收藏'));
  const manifestStill = await opfsReadJson(options);
  assert.ok(manifestStill.items.length >= statTotal + 2);
  ok('移除外部目录配置：本地收藏完整保留，外部文件未被删除', `本地 ${stateAfterForget.items.length} 条`);

  section('导出 / 导入');
  await options.locator('.nav-item[data-section="data"]').click();
  await wait(300);
  const [download] = await Promise.all([
    options.waitForEvent('download', { timeout: 8000 }),
    options.locator('#exportBtn').click()
  ]);
  const dlPath = await download.path();
  const exported = JSON.parse(fs.readFileSync(dlPath, 'utf8'));
  assert.equal(exported.schema, 1);
  assert.equal(exported.items.length, stateAfterForget.items.length);
  const expSecret = exported.items.find((i) => i.secret);
  assert.ok(expSecret && expSecret.cipher && !JSON.stringify(expSecret).includes('机密'));
  assert.ok(exported.master && exported.master.salt && exported.master.verifier);
  ok('导出 JSON（普通内容明文 + 加密内容密文 + 主密码校验配置）', `${exported.items.length} 条`);
  const importPayload = JSON.parse(JSON.stringify(exported));
  importPayload.items.push({
    id: 'imported-from-file-001', groupId: 'default', secret: false,
    url: 'https://example.org/imported-from-backup', title: '从备份文件导入的收藏', description: '导入测试',
    tags: ['导入', '测试'], thumb: null, createdAt: Date.now() + 9000, updatedAt: Date.now() + 9000
  });
  await options.locator('#importFile').setInputFiles({
    name: 'zangke-import-test.json', mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(importPayload))
  });
  await options.waitForFunction(() => {
    const r = document.querySelector('#importResult');
    return r && !r.hidden && /新增 1/.test(r.innerText);
  }, null, { timeout: 10000 });
  const stateAfterImport = await sw.evaluate(async () => await globalThis.__zk.buildState());
  assert.ok(stateAfterImport.items.some((i) => i.title === '从备份文件导入的收藏'));
  ok('导入合并 JSON：新增 1 条', await options.locator('#importResult').innerText());

  section('自动锁定设置与修改主密码');
  await options.locator('.nav-item[data-section="security"]').click();
  await wait(300);
  await options.locator('#autoLockSel').selectOption('10');
  await wait(700);
  let settingsNow = await sw.evaluate(async () => await globalThis.__zk.getSettings());
  assert.equal(settingsNow.autoLockMinutes, 10);
  await options.locator('#autoLockSel').selectOption('5');
  await wait(700);
  settingsNow = await sw.evaluate(async () => await globalThis.__zk.getSettings());
  assert.equal(settingsNow.autoLockMinutes, 5);
  ok('自动锁定时间设置生效', '10 → 5 分钟');

  // 修改主密码（先确保解锁）
  const unlockedNow = await sw.evaluate(async () => {
    const s = await globalThis.__zk.getSettings();
    return globalThis.__zk.getPublicSession(s).unlocked;
  });
  if (!unlockedNow) {
    await sw.evaluate(async () => { const r = await globalThis.__zk.handleMessage({ type: 'ZANGKE_UNLOCK', password: 'Zangke!2027#Vault' }, {}); return r.ok; });
    await options.reload();
    await options.waitForSelector('.panel.is-active h1');
    await wait(500);
    await options.locator('.nav-item[data-section="security"]').click();
    await wait(300);
  }
  // 0.13.1：恢复码存在时改密表单显示可选恢复码字段；提供则恢复码继续有效
  assert.equal(await options.locator('#changeRecField').evaluate((n) => n.hidden), false, '有恢复码时改密表单应显示可选恢复码字段');
  await options.locator('#oldPw').fill('Zangke!2027#Vault');
  await options.locator('#newPw').fill('Zangke!2026#Vault2');
  await options.locator('#newPw2').fill('Zangke!2026#Vault2');
  await options.locator('#changeRecCode').fill(recCode);
  await options.locator('#changeBtn').click();
  await options.waitForFunction(() => {
    const t = document.querySelector('#toastRoot');
    return t && /主密码已修改/.test(t.innerText);
  }, null, { timeout: 20000 });
  await wait(500);
  assert.ok(/已创建/.test(await options.locator('#recoveryBadge').innerText()), '改密时提供恢复码应使其继续有效');
  // 直接调用后台消息处理函数验证新密码（SW 自身的 sendMessage 不会回环到自身）
  const unlockNew2 = await sw.evaluate(async () => {
    await globalThis.__zk.lockNow('manual');
    const r = await globalThis.__zk.handleMessage({ type: 'ZANGKE_UNLOCK', password: 'Zangke!2026#Vault2' }, {});
    return r && r.ok;
  });
  assert.equal(unlockNew2, true);
  const stateNew = await sw.evaluate(async () => await globalThis.__zk.buildState());
  const secView = stateNew.items.find((i) => i.secret);
  assert.ok(secView && secView.locked === false && secView.title.includes('机密：2026'));
  ok('修改主密码：全部加密条目用新密钥重新加密，可用新密码解锁', '旧密码失效');
  await options.screenshot({ path: path.join(SHOTS, '11-options-security-final.png') });

  section('标题提取与封面图（多来源打分 + 封面图替代截图）');
  // 1) YouTube：og:title 是泛化的 "YouTube"，真实标题在 h1 / document.title；封面由视频 ID 推导
  await page.goto('https://www.youtube.com/watch?v=TEST12345');
  await page.waitForLoadState('domcontentloaded');
  await openOn(page);
  const ytTitle = await drawerText(page, '#zkCapTitle');
  assert.equal(ytTitle, '开源AI图片模型！这5款值得推荐，一键本地部署，永久免费使用！', `YouTube 标题：${ytTitle}`);
  ok('泛化 og:title 被忽略，回退到站点标题节点', ytTitle);
  await waitCoverKind(page, '封面图');
  ok('封面图解析完成，预览标记为「封面图」');
  await page.screenshot({ path: path.join(SHOTS, '16-youtube-cover.png') });
  const ytMsg = await saveCurrent(page);
  assert.ok(ytMsg.includes('已收藏'), ytMsg);
  let itemsAll = await rawItems();
  const ytItem = itemsAll.find((i) => !i.secret && (i.url || '').includes('youtube.com/watch'));
  assert.ok(ytItem && ytItem.title === '开源AI图片模型！这5款值得推荐，一键本地部署，永久免费使用！', `保存的标题：${ytItem && ytItem.title}`);
  let color = await thumbColor(page, ytItem.thumb);
  assert.ok(color[0] > 180 && color[1] > 90 && color[1] < 180 && color[2] < 90, `YouTube 缩略图应为橙色封面图而非截图：rgb(${color.slice(0, 3)})`);
  assert.equal(color[3], 400);
  assert.equal(color[4], 225);
  ok('YouTube 封面图（视频 ID 推导）替代截图', `中心像素 rgb(${color.slice(0, 3).join(',')})`);
  await closeDrawer(page);

  // 2) JSON-LD：没有 og:title / h1，标题与封面来自 JSON-LD
  await page.goto('https://example.com/post/jsonld');
  await page.waitForLoadState('domcontentloaded');
  await openOn(page);
  const jdTitle = await drawerText(page, '#zkCapTitle');
  assert.equal(jdTitle, 'JSON-LD 标题：结构化数据里的文章标题', `JSON-LD 标题：${jdTitle}`);
  await waitCoverKind(page, '封面图');
  await saveCurrent(page);
  itemsAll = await rawItems();
  const jdItem = itemsAll.find((i) => !i.secret && (i.url || '').includes('/post/jsonld'));
  assert.ok(jdItem && jdItem.title === 'JSON-LD 标题：结构化数据里的文章标题');
  color = await thumbColor(page, jdItem.thumb);
  assert.ok(color[0] > 180 && color[1] < 90 && color[2] < 90, `JSON-LD 封面应为红色封面图：rgb(${color.slice(0, 3)})`);
  ok('JSON-LD：标题与封面图（无 og / h1）', jdItem.title);
  await closeDrawer(page);

  // 3) 无 og:image：标题回退到 h1，封面用正文懒加载首图（data-src）
  await page.goto('https://example.com/post/first-image');
  await page.waitForLoadState('domcontentloaded');
  await openOn(page);
  const fiTitle = await drawerText(page, '#zkCapTitle');
  assert.equal(fiTitle, '懒加载文章首图：没有 og:image 时使用正文首图', `h1 标题：${fiTitle}`);
  await waitCoverKind(page, '封面图');
  await saveCurrent(page);
  itemsAll = await rawItems();
  const fiItem = itemsAll.find((i) => !i.secret && (i.url || '').includes('/post/first-image'));
  color = await thumbColor(page, fiItem.thumb);
  assert.ok(color[2] > 150 && color[0] > 100 && color[0] < 190 && color[1] < 100, `正文首图应作为封面：rgb(${color.slice(0, 3)})`);
  ok('无 og:image 时使用正文首图（data-src 懒加载）', `中心像素 rgb(${color.slice(0, 3).join(',')})`);
  await closeDrawer(page);

  // 4) 封面图跨域不可读取：从截图里裁出页面上的封面元素
  await page.goto('https://example.com/post/no-cors');
  await page.waitForLoadState('domcontentloaded');
  await openOn(page);
  await waitCoverKind(page, '首图');
  ok('封面图无法直接读取时，从截图裁剪页面上的封面元素');
  await saveCurrent(page);
  itemsAll = await rawItems();
  const ncItem = itemsAll.find((i) => !i.secret && (i.url || '').includes('/post/no-cors'));
  color = await thumbColor(page, ncItem.thumb);
  assert.ok(color[0] > 180 && color[2] > 150 && color[1] < 80, `裁剪后的封面应来自页面封面元素：rgb(${color.slice(0, 3)})`);
  ok('裁剪封面区域写入缩略图', `中心像素 rgb(${color.slice(0, 3).join(',')})`);
  await page.screenshot({ path: path.join(SHOTS, '17-cover-crop.png') });
  await closeDrawer(page);

  // 5) GitHub 仓库页：og:image 是 owner 头像 / 自动生成的仓库卡片，应改用 README 正文第一张内容图（按文档顺序）
  await page.goto('https://github.com/DavidHDev/react-bits');
  await page.waitForLoadState('domcontentloaded');
  await page.waitForTimeout(500);
  await openOn(page);
  const ghTitle = await drawerText(page, '#zkCapTitle');
  assert.ok(ghTitle.includes('DavidHDev/react-bits'), `GitHub 标题：${ghTitle}`);
  ok('GitHub 仓库标题提取', ghTitle);
  await waitCoverKind(page, '封面图');
  await page.screenshot({ path: path.join(SHOTS, '18-github-readme-cover.png') });
  await saveCurrent(page);
  itemsAll = await rawItems();
  const ghItem = itemsAll.find((i) => !i.secret && (i.url || '').includes('github.com/DavidHDev/react-bits'));
  color = await thumbColor(page, ghItem.thumb);
  assert.ok(color[0] > 180 && color[1] > 90 && color[1] < 180 && color[2] < 90, `GitHub 应取 README 首图（橙色），而不是头像 / 卡片（紫色）或第二张大图（红色）：rgb(${color.slice(0, 3)})`);
  ok('GitHub 忽略头像 / 自动卡片，取 README 正文首图（文档顺序）', `中心像素 rgb(${color.slice(0, 3).join(',')})`);
  await closeDrawer(page);

  // 6) 通用站点：og:image / twitter:image 指向作者头像 → 过滤后改用正文首图
  await page.goto('https://example.com/post/avatar-og');
  await page.waitForLoadState('domcontentloaded');
  await openOn(page);
  const avTitle = await drawerText(page, '#zkCapTitle');
  assert.equal(avTitle, '作者文章：og:image 是头像时应改用正文首图', `头像页标题：${avTitle}`);
  await waitCoverKind(page, '封面图');
  await saveCurrent(page);
  itemsAll = await rawItems();
  const avItem = itemsAll.find((i) => !i.secret && (i.url || '').includes('/post/avatar-og'));
  color = await thumbColor(page, avItem.thumb);
  assert.ok(color[2] > 180 && color[0] < 90 && color[1] > 60 && color[1] < 160, `头像类 og:image 应被过滤，改用正文首图（蓝色）：rgb(${color.slice(0, 3)})`);
  ok('头像 / 资料图类 og:image、twitter:image 被过滤，改用正文首图', `中心像素 rgb(${color.slice(0, 3).join(',')})`);
  await closeDrawer(page);

  // 7) GitHub 仓库页且 README 无图片：回退到页面截图
  await page.goto('https://github.com/foo/no-image-repo');
  await page.waitForLoadState('domcontentloaded');
  await page.waitForTimeout(500);
  await openOn(page);
  await waitCoverKind(page, '页面截图');
  ok('GitHub 仓库页无 README 图片时回退到页面截图（忽略站点 preload 装饰图）');
  const ghNoMsg = await saveCurrent(page);
  assert.ok(ghNoMsg.includes('已收藏'), ghNoMsg);
  await closeDrawer(page);

  section('分隔条拖拽调整分组栏宽度');
  await page.goto('https://example.com/post/jsonld');
  await page.waitForLoadState('domcontentloaded');
  await openOn(page);
  const sideBefore = await page.evaluate(() => Math.round(
    document.querySelector('#zangke-drawer-root').shadowRoot.querySelector('#zkSide').getBoundingClientRect().width
  ));
  const resizerPos = await page.evaluate(() => {
    const r = document.querySelector('#zangke-drawer-root').shadowRoot.querySelector('#zkResizer').getBoundingClientRect();
    return { x: r.x + r.width / 2, y: r.y + 140 };
  });
  await page.mouse.move(resizerPos.x, resizerPos.y);
  await page.mouse.down();
  await page.mouse.move(resizerPos.x + 90, resizerPos.y, { steps: 10 });
  await page.mouse.up();
  await wait(400);
  const sideAfter = await page.evaluate(() => Math.round(
    document.querySelector('#zangke-drawer-root').shadowRoot.querySelector('#zkSide').getBoundingClientRect().width
  ));
  assert.ok(sideAfter >= sideBefore + 70, `拖拽后分组栏应变宽：${sideBefore} → ${sideAfter}`);
  const savedSide = await sw.evaluate(async () => (await globalThis.__zk.getSettings()).sideWidth);
  assert.ok(savedSide >= sideAfter - 2, `宽度应写入设置：${savedSide}`);
  ok('拖拽分隔条调整分组栏宽度并持久化', `${sideBefore}px → ${sideAfter}px`);
  await closeDrawer(page);

  section('分组级加密：切换普通分组为加密分组');
  const toggleGroup = await sw.evaluate(async () => {
    const r = await globalThis.__zk.handleMessage({ type: 'ZANGKE_ADD_GROUP', name: '加密切换测试', encrypted: false });
    return r.group;
  });
  await page.goto('https://example.com/post/first-image');
  await page.waitForLoadState('domcontentloaded');
  await openOn(page);
  await page.locator('#zkCollectGroup').selectOption(toggleGroup.id);
  await wait(150);
  await saveCurrent(page);
  await page.locator(`.zk-side-enc[data-enc-group="${toggleGroup.id}"]`).click();
  await wait(900);
  let toggleItems = await rawItems();
  const groupsNow = await sw.evaluate(async () => (await globalThis.__zk.buildState()).groups);
  assert.equal(groupsNow.find((g) => g.id === toggleGroup.id).encrypted, true, '分组应标记为加密');
  assert.ok(toggleItems.some((i) => i.groupId === toggleGroup.id && i.secret && i.cipher), '加密分组内条目应为密文');
  ok('分组设为加密后，组内已有页面自动加密');
  await page.locator(`.zk-side-enc[data-enc-group="${toggleGroup.id}"]`).click();
  await wait(900);
  const groupsBack = await sw.evaluate(async () => (await globalThis.__zk.buildState()).groups);
  assert.equal(groupsBack.find((g) => g.id === toggleGroup.id).encrypted, false, '分组应取消加密标记');
  toggleItems = await rawItems();
  assert.ok(toggleItems.some((i) => i.groupId === toggleGroup.id && !i.secret && (i.url || '').includes('/post/first-image')), '取消加密后条目应恢复明文');
  ok('取消分组加密后，组内页面自动解密为普通收藏');
  await closeDrawer(page);

  section('Google 与 404 页面均可正常收藏');
  for (const [url, expect] of [['https://www.google.com/', 'Google'], ['https://example.com/missing-404', '404']]) {
    await page.goto(url);
    await openOn(page);
    const capT = await drawerText(page, '#zkCapTitle');
    assert.ok(capT && capT.includes(expect), `${url} 标题：${capT}`);
    await saveCurrent(page);
    const all = await rawItems();
    assert.ok(all.some((i) => !i.secret && i.url === url), `${url} 应已保存`);
    ok(`${url} 可打开抽屉并保存`, capT);
    await closeDrawer(page);
  }

  section('无法注入时的简化提示：分类文案与右侧定位');
  async function openFallbackFor(url) {
    const before = new Set(context.pages());
    await sw.evaluate(async (u) => {
      const t = await chrome.tabs.create({ url: u, active: true });
      await globalThis.__zk.handleActionClick(t);
    }, url);
    let popup = null;
    for (let i = 0; i < 60; i++) {
      popup = context.pages().find((p) => !before.has(p) && p.url().includes('fallback.html'));
      if (popup) break;
      await wait(200);
    }
    assert.ok(popup, `打开 ${url} 时应弹出 fallback.html 提示窗口`);
    await popup.waitForLoadState('domcontentloaded');
    return popup;
  }
  const fbRestricted = await openFallbackFor('chrome://settings');
  assert.equal(await fbRestricted.locator('#fbTitle').innerText(), '此页面不支持收藏');
  assert.ok((await fbRestricted.locator('#fbDesc').innerText()).includes('chrome://'));
  const fbWin = await fbRestricted.evaluate(() => new Promise((r) => chrome.windows.getCurrent(r)));
  const disp = await sw.evaluate(async () => (await chrome.system.display.getInfo())[0].bounds);
  assert.ok(Math.abs(fbWin.left - (disp.left + disp.width - 440)) <= 6, `提示窗口应贴右侧（440px 面板）：left=${fbWin.left}, screen=${disp.width}`);
  ok('内置页面提示文案精简且窗口位于右侧', `left=${fbWin.left}（屏宽 ${disp.width}，面板 440px）`);
  await fbRestricted.screenshot({ path: path.join(SHOTS, '19-fallback-right.png') });
  await fbRestricted.close();

  const fbNewtab = await openFallbackFor('chrome://newtab');
  assert.equal(await fbNewtab.locator('#fbTitle').innerText(), '这是新标签页');
  ok('新标签页给出对应提示并提供打开 Google 按钮');
  await fbNewtab.close();

  section('浏览器收藏夹（书签）双向同步');
  const countBookmarks = (n) => (n.url ? 1 : 0) + (n.children || []).reduce((m, c) => m + countBookmarks(c), 0);
  const findNode = (nodes, pred) => {
    for (const n of nodes) {
      if (pred(n)) return n;
      if (n.children) { const f = findNode(n.children, pred); if (f) return f; }
    }
    return null;
  };
  const bmExport = (mode) => sw.evaluate(async (m) => globalThis.__zk.handleMessage({ type: 'ZANGKE_BOOKMARK_EXPORT', mode: m }), mode);

  // 1) 合并导出：收藏写入「上上签」文件夹，加密条目不导出
  const bmExp1 = await bmExport('merge');
  assert.ok(bmExp1.ok && bmExp1.added >= 1, `第一次合并导出：${JSON.stringify(bmExp1)}`);
  const bmTree1 = await sw.evaluate(async () => chrome.bookmarks.getTree());
  const root1 = findNode(bmTree1, (n) => n.title === '上上签' && !n.url);
  assert.ok(root1, '书签树中应有「上上签」文件夹');
  assert.ok(!findNode(bmTree1, (n) => n.title === '加密内容'), '加密条目不应导出到书签');
  ok('导出（合并）：收藏写入「上上签」文件夹，加密条目不导出', `${bmExp1.added} 条`);

  // 2) 再次合并导出：按网址去重
  const bmExp2 = await bmExport('merge');
  assert.equal(bmExp2.added, 0, '重复导出不应新增');
  assert.ok(bmExp2.skipped >= 1, `重复导出应跳过：${JSON.stringify(bmExp2)}`);
  ok('合并导出按网址去重', `跳过 ${bmExp2.skipped} 条`);

  // 3) 替换导出：整体重建「上上签」文件夹
  const bmExp3 = await bmExport('replace');
  assert.ok(bmExp3.ok && bmExp3.added === bmExp1.total, `替换导出条数：${bmExp3.added} / ${bmExp1.total}`);
  const bmTree3 = await sw.evaluate(async () => chrome.bookmarks.getTree());
  const collectNodes = (nodes, out) => { for (const n of nodes) { out.push(n); if (n.children) collectNodes(n.children, out); } return out; };
  const roots3 = collectNodes(bmTree3, []).filter((n) => n.title === '上上签' && !n.url);
  assert.equal(roots3.length, 1, '替换后书签树中只应有一个「上上签」文件夹');
  assert.equal(countBookmarks(roots3[0]), bmExp1.total, '替换后文件夹内容应与普通收藏一致');
  ok('导出（替换）：旧「上上签」文件夹整体重建', `${bmExp3.added} 条`);

  // 4) 导入：清空插件数据后，按书签文件夹层级还原分组
  const bmPrev1 = await sw.evaluate(async () => globalThis.__zk.handleMessage({ type: 'ZANGKE_BOOKMARK_IMPORT_PREVIEW' }));
  assert.ok(bmPrev1.ok && bmPrev1.hasData, '有收藏与分组时预览应标记 hasData');
  await sw.evaluate(async () => new Promise((resolve, reject) => {
    const req = indexedDB.open('zangke');
    req.onsuccess = () => {
      const db = req.result;
      const tx = db.transaction(['items', 'groups'], 'readwrite');
      tx.objectStore('items').clear();
      const g = tx.objectStore('groups').getAll();
      g.onsuccess = () => {
        for (const grp of g.result) if (grp.id !== 'default') tx.objectStore('groups').delete(grp.id);
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    };
    req.onerror = () => reject(req.error);
  }));
  // 原生清空绕过了 deleteGroup 的设置重置：collectGroupId/currentGroupId 若指向被删分组
  // 会成为孤儿引用，这里同步重置回初始值，保持数据一致（与 deleteGroup / 替换导入的处理一致）
  await sw.evaluate(async () => globalThis.__zk.handleMessage({ type: 'ZANGKE_UPDATE_SETTINGS', patch: { collectGroupId: 'default', currentGroupId: 'all' } }));
  await sw.evaluate(async () => {
    // 清掉测试用的「藏」导出文件夹，避免干扰导入源
    const tree = await chrome.bookmarks.getTree();
    const otherId = ((tree[0] || {}).children || []).find((n) => n.id === '2' || /其他收藏夹|Other/i.test(n.title || '')).id;
    const kids = await chrome.bookmarks.getChildren(otherId);
    for (const n of kids.filter((x) => x.title === '上上签' && !x.url)) await chrome.bookmarks.removeTree(n.id);
    const folder = await chrome.bookmarks.create({ title: '编程学习', parentId: otherId });
    await chrome.bookmarks.create({ title: 'GitHub 项目', url: 'https://github.com/zangke/demo', parentId: folder.id });
    await chrome.bookmarks.create({ title: '少数派文章', url: 'https://sspai.com/post/import-test', parentId: folder.id });
    // 0.15.5：嵌套子文件夹 → 应还原为下级分组（保留父子层级）
    const sub = await chrome.bookmarks.create({ title: '前端', parentId: folder.id });
    await chrome.bookmarks.create({ title: 'MDN 文档', url: 'https://developer.mozilla.org/zh-CN/', parentId: sub.id });
    const sub2 = await chrome.bookmarks.create({ title: '框架', parentId: sub.id });
    await chrome.bookmarks.create({ title: 'React 文档', url: 'https://react.dev/learn', parentId: sub2.id });
    await chrome.bookmarks.create({ title: '随手一藏', url: 'https://example.com/bookmark-loose', parentId: otherId });
  });
  const bmImp = await sw.evaluate(async () => globalThis.__zk.handleMessage({ type: 'ZANGKE_BOOKMARK_IMPORT', mode: 'merge' }));
  assert.ok(bmImp.ok && bmImp.added >= 3, `导入条数：${JSON.stringify(bmImp)}`);
  assert.ok(bmImp.groupsCreated >= 1, '应新建「编程学习」分组');
  const stGroups = await sw.evaluate(async () => (await globalThis.__zk.buildState()).groups);
  const studyGroup = stGroups.find((g) => g.name === '编程学习');
  assert.ok(studyGroup, '分组结构应保留');
  const itemsAfterImp = await rawItems();
  assert.equal(itemsAfterImp.filter((i) => i.groupId === studyGroup.id).length, 2, '文件夹内书签应归入对应分组');
  assert.ok(itemsAfterImp.some((i) => i.groupId === 'default' && i.url === 'https://example.com/bookmark-loose'), '无文件夹的书签应落入默认分组');
  // 0.15.5：嵌套文件夹 → 多级分组（parentId 保留父子层级，不再压平成「编程学习 / 前端」一个分组名）
  const feGroup = stGroups.find((g) => g.name === '前端');
  const fwGroup = stGroups.find((g) => g.name === '框架');
  assert.ok(feGroup && feGroup.parentId === studyGroup.id, `二级文件夹应成为编程学习的下级分组：${JSON.stringify(stGroups.map((g) => ({ n: g.name, p: g.parentId || null })))}`);
  assert.ok(fwGroup && fwGroup.parentId === feGroup.id, '三级文件夹应成为「前端」的下级分组');
  assert.ok(!stGroups.some((g) => /\//.test(g.name)), `不应再生成「A / B」拼接名分组：${stGroups.map((g) => g.name).join('|')}`);
  assert.equal(itemsAfterImp.filter((i) => i.groupId === feGroup.id).map((i) => i.url)[0], 'https://developer.mozilla.org/zh-CN/', '二级文件夹里的书签应归入二级分组');
  assert.equal(itemsAfterImp.filter((i) => i.groupId === fwGroup.id).map((i) => i.url)[0], 'https://react.dev/learn', '三级文件夹里的书签应归入三级分组');
  ok('导入：书签文件夹多级层级还原为父子分组（parentId 保留）', `新增 ${bmImp.added}、分组 ${bmImp.groupsCreated} · 编程学习 → 前端 → 框架`);

  // 4b) 导出保留分组层级：子分组写成父分组文件夹下的子文件夹（用替换导出整体重建，避免合并模式按全书签去重跳过已存在网址）
  const bmExpNested = await bmExport('replace');
  assert.ok(bmExpNested.ok, `嵌套导出应成功：${JSON.stringify(bmExpNested)}`);
  const bmTreeNested = await sw.evaluate(async () => chrome.bookmarks.getTree());
  const rootNested = findNode(bmTreeNested, (n) => n.title === '上上签' && !n.url);
  const studyFolder = rootNested && (rootNested.children || []).find((n) => n.title === '编程学习' && !n.url);
  const feFolder = studyFolder && (studyFolder.children || []).find((n) => n.title === '前端' && !n.url);
  const fwFolder = feFolder && (feFolder.children || []).find((n) => n.title === '框架' && !n.url);
  assert.ok(studyFolder, '导出应有顶层文件夹「编程学习」');
  assert.ok(feFolder, '「前端」应写成「编程学习」文件夹下的子文件夹（保留层级）');
  assert.ok(fwFolder && (fwFolder.children || []).some((n) => n.url === 'https://react.dev/learn'), '「框架」应是「前端」下的子文件夹并含对应书签');
  assert.ok((feFolder.children || []).some((n) => n.url === 'https://developer.mozilla.org/zh-CN/'), '二级分组里的书签应写入二级文件夹');
  ok('导出：分组层级写成嵌套文件夹（父分组 → 子分组 → 孙分组）');

  // 5) 导入后自动补全：标签按网址生成（GitHub → GitHub 标签），缩略图为 data URL
  let enriched = [];
  for (let i = 0; i < 80; i++) {
    enriched = (await rawItems()).filter((x) => Array.isArray(x.tags) && x.tags.length && typeof x.thumb === 'string' && x.thumb.startsWith('data:image/'));
    if (enriched.length >= 3) break;
    await wait(400);
  }
  assert.ok(enriched.length >= 3, `补全应完成：${enriched.length}/3`);
  const bmGhItem = enriched.find((x) => x.url === 'https://github.com/zangke/demo');
  assert.ok(bmGhItem && bmGhItem.tags.includes('GitHub'), `GitHub 书签应打 GitHub 标签：${bmGhItem ? bmGhItem.tags.join('/') : '缺失'}`);
  ok('导入后自动补全标题、缩略图与标签', bmGhItem ? bmGhItem.tags.join('/') : '');

  // 6) 设置页入口：已有数据时点击导入弹出「替换 / 合并」选择
  await options.bringToFront();
  await options.click('.nav-item[data-section="data"]');
  await options.waitForSelector('#bmImportBtn');
  assert.ok(await options.locator('#bmImportBtn').isVisible(), '导入按钮应可见');
  await options.click('#bmImportBtn');
  await options.waitForSelector('.dialog-layer [data-choice]', { timeout: 6000 });
  const choiceTexts = await options.locator('.dialog [data-choice]').allInnerTexts();
  assert.ok(choiceTexts.some((t) => t.includes('合并导入')) && choiceTexts.some((t) => t.includes('替换导入')), `选择弹窗按钮：${choiceTexts.join('|')}`);
  await options.click('.dialog [data-choice="__cancel__"]');
  await wait(300);
  ok('设置页导入入口：已有数据时弹出替换/合并选择');

  section('批量导入链接：粘贴 / csv / rtf，按网站自动归类');
  // 等上一节的补全任务结束，避免补全并发锁影响本节
  await wait(2500);
  const pasteText = [
    'https://github.com/zangke/link-test',
    'AI 教程 https://sspai.com/post/link-test',
    'https://github.com/zangke/link-test',
    'https://www.bilibili.com/video/BVlinktest'
  ].join('\n');
  const linkRes = await sw.evaluate(async (t) => globalThis.__zk.handleMessage({ type: 'ZANGKE_LINK_IMPORT', text: t }), pasteText);
  // 输入 4 行（第 3 行与第 1 行重复）：解析阶段即去重，只导入 3 条
  assert.ok(linkRes.ok && linkRes.added === 3, `粘贴导入条数：${JSON.stringify(linkRes)}`);
  const linkGroups = await sw.evaluate(async () => (await globalThis.__zk.buildState()).groups);
  const ghGroup = linkGroups.find((g) => g.name === 'GitHub');
  const linkBiliGroup = linkGroups.find((g) => g.name === 'bilibili');
  const sspaiGroup = linkGroups.find((g) => g.name === '少数派');
  assert.ok(ghGroup && linkBiliGroup && sspaiGroup, `应自动新建 GitHub / bilibili / 少数派 分组：${linkGroups.map((g) => g.name).join('|')}`);
  const linkItems = await rawItems();
  assert.ok(linkItems.some((i) => i.url === 'https://github.com/zangke/link-test' && i.groupId === ghGroup.id), 'GitHub 链接应归入 GitHub 分组');
  assert.ok(linkItems.some((i) => i.url === 'https://www.bilibili.com/video/BVlinktest' && i.groupId === linkBiliGroup.id), 'bilibili 链接应归入 bilibili 分组');
  assert.ok(linkItems.some((i) => i.title === 'AI 教程' && i.groupId === sspaiGroup.id), '「标题 网址」行应提取标题并归类');
  ok('粘贴导入：按网站地址自动归类，重复网址跳过', `新增 ${linkRes.added}、分组 ${linkRes.groupsCreated}`);

  // CSV：引号包裹含逗号的标题
  const csvText = '名称,网址\n"藏, 好用",https://example.com/link-csv\n插件,https://example.com/link-csv2\n';
  const csvRes = await sw.evaluate(async (t) => globalThis.__zk.handleMessage({ type: 'ZANGKE_LINK_IMPORT', text: t }), csvText);
  assert.ok(csvRes.ok && csvRes.added === 2, `CSV 导入：${JSON.stringify(csvRes)}`);
  const csvItems = await rawItems();
  const csvGroup = (await sw.evaluate(async () => (await globalThis.__zk.buildState()).groups)).find((g) => g.name === 'example.com');
  assert.ok(csvGroup, 'example.com 应以主域名建组');
  assert.ok(csvItems.some((i) => i.title === '藏, 好用' && i.groupId === csvGroup.id), 'CSV 标题应正确解析');
  ok('CSV 导入：标题与网址按列解析，主域名建组', `新增 ${csvRes.added}`);

  // RTF：控制字剥离后按行解析
  const rtfText = '{\\rtf1\\ansi{\\fonttbl{\\f0 Arial;}}RTF 链接 https://example.com/link-rtf\\par}';
  const rtfRes = await sw.evaluate(async (t) => globalThis.__zk.handleMessage({ type: 'ZANGKE_LINK_IMPORT', text: t }), rtfText);
  assert.ok(rtfRes.ok && rtfRes.added === 1, `RTF 导入：${JSON.stringify(rtfRes)}`);
  const rtfItems = await rawItems();
  assert.ok(rtfItems.some((i) => i.url === 'https://example.com/link-rtf' && i.title === 'RTF 链接'), 'RTF 应剥离控制字并提取标题');
  ok('RTF 导入：剥离控制字后解析标题与网址');

  // 设置页入口：粘贴框 / 文件按钮存在；空粘贴给出提示；UI 路径真实导入一条
  await options.bringToFront();
  await options.click('.nav-item[data-section="data"]');
  await options.waitForSelector('#linkPaste');
  assert.ok(await options.locator('#linkImportBtn').isVisible() && await options.locator('#linkFileBtn').isVisible(), '导入按钮应可见');
  await options.fill('#linkPaste', '');
  await options.click('#linkImportBtn');
  // 空粘贴提示走 toast（不受后台补全进度消息覆盖影响）
  await options.waitForFunction(() => {
    const t = document.querySelector('#toastRoot');
    return t && /请先粘贴/.test(t.innerText);
  }, null, { timeout: 5000 });
  await options.fill('#linkPaste', 'https://example.com/link-ui-import\n');
  await options.click('#linkImportBtn');
  // 0.11.0 起导入前先选择目标：自动归类 / 现有分组 / 新建分组
  await options.waitForSelector('.dialog-layer [data-choice]', { timeout: 6000 });
  const modeTexts = await options.locator('.dialog [data-choice]').allInnerTexts();
  assert.ok(modeTexts.some((t) => t.includes('按网站自动归类')) && modeTexts.some((t) => t.includes('导入到现有分组')) && modeTexts.some((t) => t.includes('导入到新建分组')), `目标分组选择弹窗：${modeTexts.join('|')}`);
  await options.click('.dialog [data-choice="auto"]');
  await options.waitForFunction(() => {
    const t = document.querySelector('#linkResult');
    return t && !t.hidden && /已导入|失败/.test(t.innerText);
  }, null, { timeout: 15000 });
  const uiLinkText = await options.locator('#linkResult').innerText();
  // 结果框可能被后台补全进度消息覆盖，导入成功以入库为准
  assert.ok(/已导入|已补全|失败/.test(uiLinkText), `UI 导入结果：${uiLinkText}`);
  const uiLinkItems = await rawItems();
  assert.ok(uiLinkItems.some((i) => i.url === 'https://example.com/link-ui-import'), 'UI 导入的条目应入库');
  ok('设置页批量导入入口：粘贴框与文件按钮可用', uiLinkText.split('；')[0]);

  // 导入到新建分组（UI 路径：选择「导入到新建分组」→ 输入名称 → 创建并导入）
  await options.waitForFunction(() => {
    const b = document.querySelector('#linkImportBtn');
    return b && !b.disabled;
  }, null, { timeout: 20000 });
  await options.fill('#linkPaste', '图床工具 https://picsum.photos/link-ui-new\n');
  await options.click('#linkImportBtn');
  await options.waitForSelector('.dialog [data-choice="new"]', { timeout: 6000 });
  await options.click('.dialog [data-choice="new"]');
  await options.waitForSelector('#dlgInput', { timeout: 6000 });
  await options.fill('#dlgInput', '素材素材');
  await options.click('#dlgOk');
  // 导入结果框可能被上一轮补全进度覆盖：等弹窗关闭、结果框出现「已导入」即认为 UI 路径走完
  await options.waitForFunction(() => {
    const dlg = document.querySelector('.dialog-layer');
    const t = document.querySelector('#linkResult');
    return !dlg && t && !t.hidden && /已导入|失败/.test(t.innerText);
  }, null, { timeout: 30000 });
  const afterNewGroup = await sw.evaluate(async () => (await globalThis.__zk.buildState()).groups);
  const newUiGroup = afterNewGroup.find((g) => g.name === '素材素材');
  assert.ok(newUiGroup, `新建分组应出现：${afterNewGroup.map((g) => g.name).join('|')}`);
  const newUiItems = await rawItems();
  assert.ok(newUiItems.some((i) => i.url === 'https://picsum.photos/link-ui-new' && i.groupId === newUiGroup.id), '新建分组的条目应归入该分组');
  ok('设置页批量导入入口：导入到新建分组', newUiGroup.name);

  // 导入到现有分组（后台消息路径 + 加密分组拒绝 + UI 路径）
  const existingGroup = (await sw.evaluate(async () => (await globalThis.__zk.buildState()).groups)).find((g) => g.name === '素材素材');
  const resToGroup = await sw.evaluate(async (gid) => globalThis.__zk.handleMessage({ type: 'ZANGKE_LINK_IMPORT', text: '示例 https://example.com/link-to-group', mode: 'group', targetGroupId: gid }), existingGroup.id);
  assert.ok(resToGroup.ok && resToGroup.added === 1 && resToGroup.targetGroupName === '素材素材', `导入到现有分组：${JSON.stringify(resToGroup)}`);
  const toGroupItems = await rawItems();
  assert.ok(toGroupItems.some((i) => i.url === 'https://example.com/link-to-group' && i.groupId === existingGroup.id), '应归入指定分组');
  const encTarget = (await sw.evaluate(async () => (await globalThis.__zk.buildState()).groups)).find((g) => g.encrypted);
  if (encTarget) {
    const resToEnc = await sw.evaluate(async (gid) => globalThis.__zk.handleMessage({ type: 'ZANGKE_LINK_IMPORT', text: 'https://example.com/link-to-enc', mode: 'group', targetGroupId: gid }), encTarget.id);
    assert.ok(!resToEnc.ok, '加密分组不应作为导入目标');
  }
  await options.waitForFunction(() => {
    const b = document.querySelector('#linkImportBtn');
    return b && !b.disabled;
  }, null, { timeout: 20000 });
  await options.fill('#linkPaste', 'https://example.com/link-ui-group\n');
  await options.click('#linkImportBtn');
  await options.waitForSelector('.dialog [data-choice="group"]', { timeout: 6000 });
  await options.click('.dialog [data-choice="group"]');
  await options.waitForSelector(`.dialog [data-choice="${existingGroup.id}"]`, { timeout: 6000 });
  const groupChoices = await options.locator('.dialog [data-choice]').allInnerTexts();
  assert.ok(groupChoices.some((t) => t.includes('素材素材')), `目标分组列表应包含普通分组：${groupChoices.join('|')}`);
  await options.click(`.dialog [data-choice="${existingGroup.id}"]`);
  await options.waitForFunction(() => {
    const dlg = document.querySelector('.dialog-layer');
    const t = document.querySelector('#linkResult');
    return !dlg && t && !t.hidden && /已导入|失败/.test(t.innerText);
  }, null, { timeout: 30000 });
  const uiGroupResult = await options.locator('#linkResult').innerText();
  const uiGroupItems = await rawItems();
  assert.ok(uiGroupItems.some((i) => i.url === 'https://example.com/link-ui-group' && i.groupId === existingGroup.id), 'UI 导入到现有分组的条目应归入该分组');
  ok('设置页批量导入入口：导入到现有分组', uiGroupResult.split('；').slice(0, 2).join('；'));

  section('分组拖拽排序 / 默认分组 / 收藏分组');
  const reorderRes = await sw.evaluate(async () => globalThis.__zk.handleMessage({ type: 'ZANGKE_REORDER_GROUPS', orderedIds: ['does-not-exist', '__bad__'] }));
  assert.ok(!reorderRes.ok, '无效的排序参数应被拒绝');
  const beforeOrder = await sw.evaluate(async () => (await globalThis.__zk.buildState()).groups.map((g) => ({ id: g.id, name: g.name, encrypted: !!g.encrypted })));
  assert.ok(beforeOrder.length >= 3, '至少应有 3 个分组');
  // 把最后一个分组拖到最前
  const lastG = beforeOrder[beforeOrder.length - 1];
  const targetG = beforeOrder[0];
  const draggedRes = await sw.evaluate(async ({ drag, target }) => {
    const ids = (await globalThis.__zk.buildState()).groups.map((g) => g.id);
    const from = ids.indexOf(drag);
    const to = ids.indexOf(target);
    ids.splice(from, 1);
    ids.splice(to, 0, drag);
    return globalThis.__zk.handleMessage({ type: 'ZANGKE_REORDER_GROUPS', orderedIds: ids });
  }, { drag: lastG.id, target: targetG.id });
  assert.ok(draggedRes.ok, `拖拽排序应成功：${JSON.stringify(draggedRes)}`);
  const afterOrder = await sw.evaluate(async () => (await globalThis.__zk.buildState()).groups.map((g) => ({ id: g.id, name: g.name, encrypted: !!g.encrypted })));
  const afterNames = afterOrder.map((g) => g.name).join('|');
  // 首位 = 被拖的分组（按名称断言）。若它原本是普通分组（非默认、非加密），'default' 身份会
  // 转交给它，原默认分组换新 id 留在原位置（仍在列表中，只是不再持有 'default'）；
  // 若被拖的是加密分组，默认身份交给最靠前的普通分组，原默认分组位置与 id 不变。
  assert.equal(afterOrder[0].name, lastG.name, `拖到最前的分组应在首位：${afterNames}`);
  // 分组总数与 id 唯一性不变
  assert.equal(afterOrder.length, beforeOrder.length, `分组总数不应变化：${afterNames}`);
  const idsAll = afterOrder.map((g) => g.id);
  assert.equal(new Set(idsAll).size, idsAll.length, `分组 id 不应重复：${idsAll.join('|')}`);
  // 默认身份跟随首位：首位若是普通分组，应持有 'default'
  if (!afterOrder[0].encrypted) assert.equal(afterOrder[0].id, 'default', `首位普通分组应持有默认身份：${afterNames}`);
  // 原默认分组不应丢失（按名称仍存在）；身份是否转交给被拖分组取决于被拖分组的类型
  const origDef = afterOrder.find((g) => g.name === targetG.name);
  assert.ok(origDef, `原默认分组应仍存在：${afterNames}`);
  if (targetG.id === 'default' && lastG.id !== 'default' && !lastG.encrypted) {
    assert.notEqual(origDef.id, 'default', '身份转交后原默认分组不应再持有默认身份');
  } else {
    assert.equal(origDef.id, 'default', '未发生转交时原默认分组仍持有默认身份');
  }
  const itemsAfterReorder = await rawItems();
  const firstItem = itemsAfterReorder.find((i) => i.groupId === afterOrder[0].id);
  assert.ok(firstItem || afterOrder[0].id === 'default', '首位的条目应仍在首位分组中');
  ok('拖拽排序：任意分组可移到最前，默认身份跟随首位', afterNames);

  // 默认分组（持有默认身份的第一项）拖到最末尾：默认身份应转交给“最靠前的普通分组”（即原列表的第二项）
  const defBefore = afterOrder.find((g) => g.id === 'default');
  const plainAfter = afterOrder.find((g) => !g.encrypted && g.id !== 'default');
  if (defBefore && plainAfter) {
    const resDefBack = await sw.evaluate(async (defId) => {
      const ids = (await globalThis.__zk.buildState()).groups.map((g) => g.id);
      const from = ids.indexOf(defId);
      if (from < 0) return { ok: false, error: '未找到默认分组' };
      ids.splice(from, 1);
      ids.push(defId);
      return globalThis.__zk.handleMessage({ type: 'ZANGKE_REORDER_GROUPS', orderedIds: ids });
    }, defBefore.id);
    assert.ok(resDefBack.ok, '默认分组拖到后面应成功');
    const stDefBack = await sw.evaluate(async () => (await globalThis.__zk.buildState()).groups);
    assert.equal(stDefBack[0].id, 'default', '默认身份应交给最靠前的普通分组');
    assert.equal(stDefBack[0].name, plainAfter.name, `最靠前的普通分组应成为新的默认分组：${stDefBack.map((g) => g.name).join('|')}`);
    assert.equal(stDefBack[0].encrypted, false, '新默认分组必须是普通分组');
    const idsBack = stDefBack.map((g) => g.id);
    assert.equal(new Set(idsBack).size, idsBack.length, `分组 id 不应重复：${idsBack.join('|')}`);
    ok('默认分组被拖到后面：默认身份转交给最靠前的普通分组', stDefBack.map((g) => g.name).join(' · '));
  }

  // 收藏分组（collectGroupId）与当前查看分组跟着默认身份走：收集页面时仍落入“默认分组”对应的首位分组
  const collectAfter = await sw.evaluate(async () => (await globalThis.__zk.getSettings()).collectGroupId);
  const validGroups = await sw.evaluate(async () => (await globalThis.__zk.buildState()).groups);
  const validGroupIds = validGroups.map((g) => g.id);
  assert.ok(collectAfter === 'default' || validGroupIds.includes(collectAfter), `收藏分组应是有效分组 id：${collectAfter}`);
  ok('收藏分组指向仍有效', collectAfter === 'default' ? '默认分组' : collectAfter);

  // 删除默认分组：默认身份应转交给最早的普通分组，设置里的收藏分组被重置
  const delState = await sw.evaluate(async () => {
    const before = (await globalThis.__zk.buildState()).groups.map((g) => ({ id: g.id, name: g.name, encrypted: !!g.encrypted }));
    const res = await globalThis.__zk.handleMessage({ type: 'ZANGKE_DELETE_GROUP', id: 'default' });
    const after = res.ok ? res.state.groups.map((g) => ({ id: g.id, name: g.name, encrypted: !!g.encrypted })) : [];
    return { before, res, after, collect: (await globalThis.__zk.getSettings()).collectGroupId };
  });
  assert.ok(delState.res.ok, `删除默认分组应成功：${JSON.stringify(delState.res)}`);
  assert.ok(!delState.after.some((g) => g.name === delState.before[0].name), '原默认分组不应再存在');
  assert.ok(delState.after.some((g) => g.id === 'default'), '应存在新的默认分组');
  assert.equal(delState.after.find((g) => g.id === 'default').encrypted, false, '新默认分组应为普通分组');
  assert.equal(delState.collect, 'default', '收藏分组应重置到新的默认分组');
  ok('删除默认分组：默认身份转交最早的普通分组', `${delState.before[0].name} → ${delState.after.find((g) => g.id === 'default').name}`);

  // 侧栏 DOM 中分组可拖动：每一行都带 draggable 与 data-drag-group
  await page.bringToFront();
  await openOn(page);
  await wait(500);
  const sideDrag = await page.evaluate(() => {
    const root = document.querySelector('#zangke-drawer-root').shadowRoot;
    const items = Array.from(root.querySelectorAll('#zkSideList .zk-side-item[data-drag-group]'));
    return items.map((n) => ({ id: n.dataset.dragGroup, draggable: n.draggable, title: n.title }));
  });
  assert.ok(sideDrag.length >= 2, `侧栏应至少有两个可拖动分组：${JSON.stringify(sideDrag)}`);
  assert.ok(sideDrag.every((x) => x.draggable), '侧栏分组项应全部可拖动');
  assert.ok(sideDrag.every((x) => /可拖动排序/.test(x.title)), `侧栏分组项应带拖动提示：${JSON.stringify(sideDrag.map((x) => x.title))}`);

  // 真实鼠标拖拽：把最后一个分组拖到第一个分组上，顺序应被持久化
  // 0.15.5：侧栏现在含多级分组（书签导入会生成子分组行），此用例只针对顶层分组的同级排序
  const TOP_ROW = '#zkSideList .zk-side-group[data-depth="0"] > .zk-side-grow > .zk-side-item[data-drag-group]';
  const sideNamesBefore = await page.evaluate((sel) => {
    const root = document.querySelector('#zangke-drawer-root').shadowRoot;
    return Array.from(root.querySelectorAll(sel)).map((n) => n.querySelector('.zk-side-name').textContent);
  }, TOP_ROW);
  // 先让侧栏滚动到首行与最后一行尽可能同时可见，再取坐标（滚动位置变化会让旧坐标失效）
  const scrollInfo = await page.evaluate(() => {
    const root = document.querySelector('#zangke-drawer-root').shadowRoot;
    const sl = root.querySelector('#zkSideList');
    sl.scrollTop = 0;
    const rows = root.querySelectorAll('#zkSideList .zk-side-item[data-drag-group]');
    const first = rows[0].getBoundingClientRect(), last = rows[rows.length - 1].getBoundingClientRect();
    const sr = sl.getBoundingClientRect();
    return { firstTop: Math.round(first.top), lastBottom: Math.round(last.bottom), viewTop: Math.round(sr.top), viewBottom: Math.round(sr.bottom), scrollTop: sl.scrollTop, sh: sl.scrollHeight, h: sl.clientHeight };
  });
  const dragLast = page.locator(TOP_ROW).last();
  const dropFirst = page.locator(TOP_ROW).first();
  const boxLast = await dragLast.boundingBox();
  const boxFirst = await dropFirst.boundingBox();
  if (boxLast && boxFirst) {
    await page.mouse.move(boxLast.x + boxLast.width / 2, boxLast.y + boxLast.height / 2);
    await wait(60);
    await page.mouse.down();
    await wait(90);
    // 0.15.0：拖到分组行中间 = 成为它的下级；拖到行上边缘 = 插入到它前面（同级排序）
    // 逐帧移动并留出间隔，确保 dragover 在落点触发（过快时浏览器会合并事件）
    {
      const sx = boxLast.x + boxLast.width / 2, sy = boxLast.y + boxLast.height / 2;
      const tx = boxFirst.x + boxFirst.width / 2, ty = boxFirst.y + 3;
      for (let i = 1; i <= 16; i++) {
        await page.mouse.move(sx + (tx - sx) * i / 16, sy + (ty - sy) * i / 16);
        await wait(22);
      }
      // 末尾在落点附近微移，确保最后一次 dragover 命中最终目标（真实鼠标事件可能被合并）
      await page.mouse.move(tx + 1, ty);
      await wait(60);
      await page.mouse.move(tx, ty);
    }
    await wait(220);
    const overMark = await page.evaluate(() => {
      const root = document.querySelector('#zangke-drawer-root').shadowRoot;
      return {
        over: root.querySelectorAll('#zkSideList .zk-side-item.is-drop-before, #zkSideList .zk-side-item.is-drop-after, #zkSideList .zk-side-item.is-drop-into').length,
        dragging: root.querySelectorAll('#zkSideList .zk-side-item.is-dragging').length
      };
    });
    await page.mouse.up();
    await wait(1200);
    const sideNamesAfter = await page.evaluate((sel) => {
      const root = document.querySelector('#zangke-drawer-root').shadowRoot;
      return Array.from(root.querySelectorAll(sel)).map((n) => n.querySelector('.zk-side-name').textContent);
    }, TOP_ROW);
    assert.equal(sideNamesAfter[0], sideNamesBefore[sideNamesBefore.length - 1], `拖到最前的分组应排在首位：${sideNamesBefore.join('|')} → ${sideNamesAfter.join('|')}；over=${JSON.stringify(overMark)}；scroll=${JSON.stringify(scrollInfo)}`);
    const persisted = await sw.evaluate(async () => (await globalThis.__zk.buildState()).groups.map((g) => g.name));
    assert.equal(persisted[0], sideNamesBefore[sideNamesBefore.length - 1], `顺序应持久化：${persisted.join('|')}`);
    ok('侧栏拖拽：真实鼠标拖动分组调整顺序', `${sideNamesBefore.join(' · ')} → ${sideNamesAfter.join(' · ')}${overMark.over ? '（有落点高亮）' : ''}`);
  } else {
    assert.fail('无法获取侧栏分组的屏幕坐标');
  }
  await closeDrawer(page);

  section('自定义标签：管理页 + 抽屉筛选');
  // 1) 设置页：UI 创建分类与标签
  await options.bringToFront();
  await options.reload();
  await options.waitForSelector('.panel.is-active h1');
  await wait(700);
  await options.locator('.nav-item[data-section="tags"]').click();
  await wait(300);
  await options.locator('#tagCatName').fill('影视');
  await options.locator('#tagCatForm button[type="submit"]').click();
  await options.waitForFunction(() => {
    const b = document.querySelector('#tagCatBadge');
    return b && /1 个分类/.test(b.innerText);
  }, null, { timeout: 8000 });
  ok('设置页：UI 创建标签分类「影视」');

  await options.locator('#tagName').fill('复仇者联盟');
  await options.locator('#tagCategory').selectOption({ label: '影视' });
  await options.locator('#tagForm button[type="submit"]').click();
  await options.waitForFunction(() => {
    const b = document.querySelector('#tagBadge');
    const list = document.querySelector('#tagList');
    return b && /1 个标签/.test(b.innerText) && list && /复仇者联盟/.test(list.innerText);
  }, null, { timeout: 8000 });
  const catHeadText = await options.locator('#tagList .tag-group-head').first().innerText();
  assert.equal(catHeadText, '影视', '标签应按分类分组展示');
  ok('设置页：UI 创建标签「复仇者联盟」并归入分类「影视」');

  // 2) 消息层：标签名唯一性（大小写/空白不敏感）
  const dupRes = await sw.evaluate(async () => {
    const r1 = await globalThis.__zk.handleMessage({ type: 'ZANGKE_TAG_UPSERT', name: '复仇者联盟' });
    const r2 = await globalThis.__zk.handleMessage({ type: 'ZANGKE_TAG_UPSERT', name: 'avengers' });
    const r3 = await globalThis.__zk.handleMessage({ type: 'ZANGKE_TAG_UPSERT', name: 'Avengers ' });
    const av = r2.ok ? r2.tag : null;
    const del = av ? await globalThis.__zk.handleMessage({ type: 'ZANGKE_TAG_DELETE', id: av.id }) : null;
    return { r1ok: r1.ok, r1err: r1.error, r2ok: r2.ok, r3ok: r3.ok, r3err: r3.error, delok: !!(del && del.ok) };
  });
  assert.equal(dupRes.r1ok, false, '重复标签名应被拒绝');
  assert.ok(/已存在/.test(dupRes.r1err || ''), `重名错误文案：${dupRes.r1err}`);
  assert.equal(dupRes.r2ok, true, '新标签名应可创建');
  assert.equal(dupRes.r3ok, false, '大小写/空白不同的重名也应被拒绝');
  assert.equal(dupRes.delok, true, '测试标签清理应成功');
  ok('标签名唯一性：大小写/空白不敏感查重');

  // 3) 缩略图管线：本地图片 dataUrl → 16:9 WebP 小尺寸
  const thumbDataUrl = await options.evaluate(() => {
    const c = document.createElement('canvas');
    c.width = 320; c.height = 180;
    const ctx = c.getContext('2d');
    const g = ctx.createLinearGradient(0, 0, 320, 180);
    g.addColorStop(0, '#184A3C'); g.addColorStop(1, '#C9A86C');
    ctx.fillStyle = g; ctx.fillRect(0, 0, 320, 180);
    ctx.fillStyle = '#FFFDF9'; ctx.font = 'bold 40px sans-serif'; ctx.fillText('AVENGERS', 40, 100);
    return c.toDataURL('image/png');
  });
  const thumbRes = await sw.evaluate(async (dataUrl) => {
    const st = await globalThis.__zk.buildState();
    const t = st.tags.find((x) => x.name === '复仇者联盟');
    if (!t) return { ok: false, error: '未找到标签' };
    const r = await globalThis.__zk.handleMessage({ type: 'ZANGKE_TAG_THUMB', id: t.id, dataUrl });
    return { ok: r.ok, error: r.error, thumb: r.ok ? r.tag.thumb : null };
  }, thumbDataUrl);
  assert.ok(thumbRes.ok, `缩略图处理失败：${thumbRes.error}`);
  assert.ok(/^data:image\/webp;base64,/.test(thumbRes.thumb || ''), `缩略图格式：${String(thumbRes.thumb).slice(0, 40)}`);
  const thumbLen = (thumbRes.thumb || '').length;
  assert.ok(thumbLen < 40000, `缩略图应为小尺寸压缩（base64 ${thumbLen} 字符）`);
  ok('缩略图管线：本地图片 → 16:9 WebP', `base64 ${thumbLen} 字符（约 ${Math.round(thumbLen * 0.75 / 1024)}KB）`);

  // 4) 设置页：标签行显示 WebP 缩略图
  await options.reload();
  await options.waitForSelector('.panel.is-active h1');
  await wait(700);
  await options.locator('.nav-item[data-section="tags"]').click();
  await wait(300);
  const rowInfo = await options.evaluate(() => {
    const img = document.querySelector('#tagList .tag-row img.tag-row-thumb');
    const none = document.querySelector('#tagList .tag-row .tag-row-thumb-none');
    return { hasImg: !!img, src: img ? img.src.slice(0, 30) : '', hasNone: !!none };
  });
  assert.ok(rowInfo.hasImg && rowInfo.src.startsWith('data:image/webp'), `标签行缩略图：${rowInfo.src}`);
  assert.equal(rowInfo.hasNone, false, '仅一个带缩略图的标签时不应出现占位');
  ok('设置页：标签行缩略图展示', rowInfo.src);

  // 5) 绑定标签到收藏 → 抽屉芯片（带缩略图）与筛选
  const bindRes = await sw.evaluate(async () => {
    await globalThis.__zk.handleMessage({ type: 'ZANGKE_UPDATE_SETTINGS', patch: { currentGroupId: 'all' } });
    const st = await globalThis.__zk.buildState();
    const item = st.items.find((i) => !i.secret && i.url.includes('bilibili'));
    if (!item) return { ok: false, error: '未找到 bilibili 收藏' };
    const r = await globalThis.__zk.handleMessage({ type: 'ZANGKE_UPDATE_ITEM', id: item.id, patch: { tags: ['复仇者联盟'] } });
    return { ok: r.ok, error: r.error };
  });
  assert.ok(bindRes.ok, `绑定标签失败：${bindRes.error}`);
  await page.bringToFront();
  await page.goto('https://www.bilibili.com/video/BV1zangkeTest');
  await page.waitForLoadState('domcontentloaded');
  await openOn(page);
  await wait(400);
  const chipInfo = await page.evaluate(() => {
    const root = document.querySelector('#zangke-drawer-root').shadowRoot;
    const chip = root.querySelector('.zk-chip[data-tag="复仇者联盟"]');
    if (!chip) return { exists: false };
    const img = chip.querySelector('img.zk-chip-thumb');
    return { exists: true, title: chip.title || '', hasThumb: !!img, src: img ? img.src.slice(0, 30) : '' };
  });
  assert.ok(chipInfo.exists, '顶部应有自定义标签芯片');
  assert.ok(chipInfo.hasThumb && chipInfo.src.startsWith('data:image/webp'), `芯片缩略图：${chipInfo.src}`);
  assert.ok(/自定义标签/.test(chipInfo.title), `芯片提示：${chipInfo.title}`);
  ok('抽屉：自定义标签芯片（带缩略图）', chipInfo.src);

  await page.locator('.zk-chip[data-tag="复仇者联盟"]').click();
  await wait(350);
  const filtered = await drawerText(page, '#zkList');
  assert.ok(filtered.includes('AI 教程'), `筛选结果应含目标收藏：${filtered.slice(0, 100)}`);
  assert.ok(!filtered.includes('CSP 严格页面'), '筛选结果不应含其他收藏');
  const secThumbSrc = await page.evaluate(() => {
    const root = document.querySelector('#zangke-drawer-root').shadowRoot;
    const img = root.querySelector('#zkList .zk-sec-thumb');
    return img ? img.src.slice(0, 30) : '';
  });
  assert.ok(secThumbSrc.startsWith('data:image/webp'), `筛选分区缩略图：${secThumbSrc}`);
  ok('抽屉：按自定义标签筛选', '仅显示该标签收藏，分区标题带缩略图');
  await page.locator('.zk-chip[data-tag="all"]').click();
  await wait(300);

  // 6) 编辑弹窗：自定义标签点选区添加/移除
  await page.waitForFunction(() => {
    const h = document.querySelector('#zangke-drawer-root');
    return h && h.shadowRoot && h.shadowRoot.querySelector('.zk-card, .zk-row');
  }, null, { timeout: 5000 });
  const editBtn = page.locator('.zk-card:has-text("AI 教程") .zk-mini[title="编辑"], .zk-row:has-text("AI 教程") .zk-mini[title="编辑"]').first();
  await editBtn.click();
  await page.waitForFunction(() => {
    const h = document.querySelector('#zangke-drawer-root');
    return h && h.shadowRoot && h.shadowRoot.querySelector('#zkEditTagPick');
  }, null, { timeout: 5000 });
  await wait(250);
  const pickInfo = await page.evaluate(() => {
    const root = document.querySelector('#zangke-drawer-root').shadowRoot;
    const btn = root.querySelector('#zkEditTagPick .zk-pick[data-tag="复仇者联盟"]');
    const input = root.querySelector('#zkEditTags');
    return {
      exists: !!btn,
      isOn: btn ? btn.classList.contains('is-on') : false,
      hasThumb: !!(btn && btn.querySelector('img.zk-pick-thumb')),
      value: input ? input.value : ''
    };
  });
  assert.ok(pickInfo.exists, '编辑弹窗应有自定义标签点选区');
  assert.equal(pickInfo.isOn, true, '已使用的标签应为选中态');
  assert.ok(pickInfo.hasThumb, '点选区按钮应带缩略图');
  assert.ok(pickInfo.value.includes('复仇者联盟'), `标签输入框：${pickInfo.value}`);
  await page.locator('#zkEditTagPick .zk-pick[data-tag="复仇者联盟"]').click();
  await wait(200);
  const afterRemove = await page.evaluate(() => {
    const root = document.querySelector('#zangke-drawer-root').shadowRoot;
    const btn = root.querySelector('#zkEditTagPick .zk-pick[data-tag="复仇者联盟"]');
    const input = root.querySelector('#zkEditTags');
    return { isOn: btn.classList.contains('is-on'), value: input.value };
  });
  assert.equal(afterRemove.isOn, false, '点击后应取消选中');
  assert.ok(!afterRemove.value.includes('复仇者联盟'), `点击后应移除标签：${afterRemove.value}`);
  await page.locator('#zkEditTagPick .zk-pick[data-tag="复仇者联盟"]').click();
  await wait(200);
  const afterAdd = await page.evaluate(() => {
    const root = document.querySelector('#zangke-drawer-root').shadowRoot;
    return root.querySelector('#zkEditTags').value;
  });
  assert.ok(afterAdd.includes('复仇者联盟'), `点击后应加回标签：${afterAdd}`);
  await page.locator('#zkModalCancel').click();
  await wait(300);
  ok('编辑弹窗：自定义标签点选区添加/移除与缩略图');

  // 7) 改名传播：所有收藏中的标签名同步更新
  const renameRes = await sw.evaluate(async () => {
    const st = await globalThis.__zk.buildState();
    const t = st.tags.find((x) => x.name === '复仇者联盟');
    if (!t) return { ok: false, error: '未找到标签' };
    const r = await globalThis.__zk.handleMessage({ type: 'ZANGKE_TAG_UPSERT', id: t.id, name: '复仇者联盟：终局之战' });
    return { ok: r.ok, error: r.error, warnings: r.warnings || [] };
  });
  assert.ok(renameRes.ok, `改名失败：${renameRes.error}`);
  const itemsAfterRename = await rawItems();
  const biliAfterRename = itemsAfterRename.find((i) => !i.secret && i.url.includes('bilibili'));
  assert.ok((biliAfterRename.tags || []).includes('复仇者联盟：终局之战'), `收藏标签应同步改名：${JSON.stringify(biliAfterRename.tags)}`);
  assert.ok(!(biliAfterRename.tags || []).includes('复仇者联盟'), '旧名不应残留');
  ok('改名传播：收藏中的标签名同步更新', renameRes.warnings.length ? renameRes.warnings.join('；') : '无警告');

  // 8) 删除传播：标签名从所有收藏中剥离
  const delRes = await sw.evaluate(async () => {
    const st = await globalThis.__zk.buildState();
    const t = st.tags.find((x) => x.name === '复仇者联盟：终局之战');
    if (!t) return { ok: false, error: '未找到标签' };
    const r = await globalThis.__zk.handleMessage({ type: 'ZANGKE_TAG_DELETE', id: t.id });
    return { ok: r.ok, error: r.error, plain: r.plainStripped, secret: r.secretStripped, warnings: r.warnings || [] };
  });
  assert.ok(delRes.ok, `删除失败：${delRes.error}`);
  assert.ok((delRes.plain || 0) >= 1, `应至少从 1 条明文收藏剥离标签名：plain=${delRes.plain}`);
  const itemsAfterDel = await rawItems();
  const biliAfterDel = itemsAfterDel.find((i) => !i.secret && i.url.includes('bilibili'));
  assert.ok(!(biliAfterDel.tags || []).some((t) => /复仇者联盟/.test(t)), `旧名应被剥离：${JSON.stringify(biliAfterDel.tags)}`);
  ok('删除传播：收藏中的标签名被剥离', `明文 ${delRes.plain} 条 · 加密 ${delRes.secret} 条`);

  // 9) 分类删除：其下标签变为「未分类」
  const catDelRes = await sw.evaluate(async () => {
    const admin = await globalThis.__zk.handleMessage({ type: 'ZANGKE_ADMIN_STATE' });
    if (!admin.ok) return { ok: false, error: admin.error };
    const cat = (admin.tagCategories || []).find((c) => c.name === '影视');
    if (!cat) return { ok: false, error: '未找到分类' };
    const t1 = await globalThis.__zk.handleMessage({ type: 'ZANGKE_TAG_UPSERT', name: '钢铁侠', categoryId: cat.id });
    if (!t1.ok) return { ok: false, error: t1.error };
    const r = await globalThis.__zk.handleMessage({ type: 'ZANGKE_TAG_CATEGORY_DELETE', id: cat.id });
    const iron = r.ok ? (r.state.tags || []).find((x) => x.name === '钢铁侠') : null;
    if (iron) await globalThis.__zk.handleMessage({ type: 'ZANGKE_TAG_DELETE', id: iron.id });
    return { ok: r.ok, error: r.error, moved: r.moved, ironCat: iron ? iron.categoryId : 'missing' };
  });
  assert.ok(catDelRes.ok, `分类删除失败：${catDelRes.error}`);
  assert.ok((catDelRes.moved || 0) >= 1, `分类下标签应变未分类：moved=${catDelRes.moved}`);
  assert.equal(catDelRes.ironCat, null, '被删分类的标签应变为未分类');
  ok('分类删除：其下标签变为「未分类」', `moved ${catDelRes.moved} 个`);

  // 10) 导出包含标签/分类 + 导入往返幂等
  const expRes = await sw.evaluate(async () => {
    const c = await globalThis.__zk.handleMessage({ type: 'ZANGKE_TAG_CATEGORY_UPSERT', name: '导出验证' });
    if (!c.ok) return { ok: false, error: c.error };
    const t = await globalThis.__zk.handleMessage({ type: 'ZANGKE_TAG_UPSERT', name: '导出标签', categoryId: c.category.id });
    if (!t.ok) return { ok: false, error: t.error };
    const ex = await globalThis.__zk.handleMessage({ type: 'ZANGKE_EXPORT' });
    if (!ex.ok) return { ok: false, error: ex.error };
    const d = ex.data;
    const cat = (d.tagCategories || []).find((x) => x.name === '导出验证');
    const tag = (d.tags || []).find((x) => x.name === '导出标签');
    const im = await globalThis.__zk.handleMessage({ type: 'ZANGKE_IMPORT', data: d, source: 'file' });
    const st2 = im.ok ? await globalThis.__zk.buildState() : null;
    if (tag) await globalThis.__zk.handleMessage({ type: 'ZANGKE_TAG_DELETE', id: tag.id });
    if (cat) await globalThis.__zk.handleMessage({ type: 'ZANGKE_TAG_CATEGORY_DELETE', id: cat.id });
    return {
      ok: true,
      hasCat: !!cat, hasTag: !!tag,
      tagCatMatch: !!(tag && cat && tag.categoryId === cat.id),
      importOk: im.ok, importErr: im.error,
      tagsAfter: st2 ? st2.tags.map((x) => x.name) : []
    };
  });
  assert.ok(expRes.ok, `导出校验失败：${expRes.error}`);
  assert.ok(expRes.hasCat && expRes.hasTag, '导出应包含分类与标签');
  assert.ok(expRes.tagCatMatch, '导出的标签应保留 categoryId');
  assert.ok(expRes.importOk, `导入往返失败：${expRes.importErr}`);
  assert.ok(expRes.tagsAfter.includes('导出标签'), `导入后标签应仍在：${expRes.tagsAfter.join('|')}`);
  ok('导出/导入：标签与分类纳入导出，往返幂等');

  // =========================================================================
  section('分组页：展开查看、单条编辑 / 删除、一键删除所有分组（0.14.1）');
  // 准备：确保已解锁（一键删除加密分组需要会话密钥），新建一个普通分组（2 条收藏）与一个加密分组（1 条收藏）
  const prep041 = await sw.evaluate(async () => {
    const s0 = globalThis.__zk.getPublicSession(await globalThis.__zk.getSettings());
    let unlocked = !!s0.unlocked;
    if (!unlocked) {
      const u = await globalThis.__zk.handleMessage({ type: 'ZANGKE_UNLOCK', password: 'Zangke!2026#Vault2' }, {});
      unlocked = !!u.ok;
    }
    if (!unlocked) return { unlocked: false };
    const g1 = await globalThis.__zk.handleMessage({ type: 'ZANGKE_ADD_GROUP', name: '0.14.1 单条编辑测试', encrypted: false });
    const g2 = await globalThis.__zk.handleMessage({ type: 'ZANGKE_ADD_GROUP', name: '0.14.1 加密删除测试', encrypted: true });
    if (!g1.ok || !g2.ok) return { unlocked: true, ok: false, err: g1.error || g2.error };
    const a = await globalThis.__zk.handleMessage({ type: 'ZANGKE_ADD', payload: { url: 'https://example.com/ssq-0141-a', title: '单条编辑 A', description: '原始描述 A', groupId: g1.group.id } });
    const b = await globalThis.__zk.handleMessage({ type: 'ZANGKE_ADD', payload: { url: 'https://example.com/ssq-0141-b', title: '待删除 B', groupId: g1.group.id } });
    const s = await globalThis.__zk.handleMessage({ type: 'ZANGKE_ADD', payload: { url: 'https://example.com/ssq-0141-s', title: '加密收藏 S', groupId: g2.group.id } });
    const okAll = !!(a.ok && b.ok && s.ok && s.item && s.item.secret);
    return {
      unlocked: true, ok: okAll,
      g1: g1.group.id, g2: g2.group.id,
      aId: a.item && a.item.id, bId: b.item && b.item.id, sId: s.item && s.item.id,
      err: a.error || b.error || s.error || (okAll ? '' : '加密分组的条目未加密')
    };
  });
  assert.ok(prep041.unlocked, '会话应处于解锁状态（一键删除加密分组需要）');
  assert.ok(prep041.ok, `准备 0.14.1 测试数据失败：${prep041.err}`);

  // —— 锁定状态（0.14.5）：加密分组与其中内容整体隐藏；一键删除只处理可见分组 ——
  await sw.evaluate(async () => { await globalThis.__zk.handleMessage({ type: 'ZANGKE_LOCK' }, {}); });
  await options.bringToFront();
  await options.reload();
  await options.waitForSelector('.panel.is-active h1');
  await wait(600);
  await options.locator('.nav-item[data-section="groups"]').click();
  await options.waitForSelector(`#groupList .group-block[data-group-block="${prep041.g1}"] .g-name`, { timeout: 8000 });
  assert.equal(await options.locator(`#groupList .group-block[data-group-block="${prep041.g2}"]`).count(), 0, '锁定状态下加密分组应完全隐藏（不渲染分组行）');
  const lockedListText = await options.locator('#groupList').innerText();
  assert.ok(!lockedListText.includes('0.14.1 加密删除测试') && !lockedListText.includes('加密分组'), `锁定状态下不应出现加密分组及其名称：${lockedListText}`);
  ok('锁定状态：加密分组与其中内容完全隐藏，解锁后才出现');

  // 一键删除：锁定时只统计可见分组（隐藏的加密分组不参与，也不提示解锁）
  await options.locator('#deleteAllGroupsBtn').click();
  await options.waitForSelector('#dlgOk');
  const lockDlg = await options.locator('#dialogRoot').innerText();
  assert.ok(!lockDlg.includes('0.14.1 加密删除测试') && !lockDlg.includes('加密分组'), `锁定时确认框不应提及隐藏的加密分组：${lockDlg}`);
  assert.ok(!/尚未解锁/.test(await options.locator('#toastRoot').innerText()), '锁定时一键删除不应要求先解锁');
  await options.locator('#dlgCancel').click();
  await wait(200);
  assert.equal(await options.locator('#dlgOk').count(), 0, '取消后确认框应关闭');
  ok('锁定状态：一键删除只处理可见分组，不提及隐藏的加密分组');

  // —— 解锁后：展开普通分组，逐条查看 / 编辑 / 移动分组 / 删除 ——
  const unlocked041 = await sw.evaluate(async () => {
    const r = await globalThis.__zk.handleMessage({ type: 'ZANGKE_UNLOCK', password: 'Zangke!2026#Vault2' }, {});
    return !!r.ok;
  });
  assert.ok(unlocked041, '重新解锁失败');
  await options.reload();
  await options.waitForSelector('.panel.is-active h1');
  await wait(600);
  await options.locator('.nav-item[data-section="groups"]').click();
  await options.waitForSelector(`#groupList .group-block[data-group-block="${prep041.g1}"] .g-name`, { timeout: 8000 });
  // 0.14.5：解锁后加密分组重新出现；普通分组为灰色锁，加密分组为红色锁
  await options.waitForSelector(`#groupList .group-block[data-group-block="${prep041.g2}"] .g-name`, { timeout: 8000 });
  const lockIcon041 = await options.evaluate(({ g1, g2 }) => {
    const q = (gid) => document.querySelector(`#groupList .group-block[data-group-block="${gid}"] .g-actions .icon-btn[title*="加密"]`);
    const a = q(g1), b = q(g2);
    return {
      plainHasLock: !!a, plainLockedCls: a ? a.classList.contains('is-locked') : null, plainColor: a ? getComputedStyle(a).color : '',
      encHasLock: !!b, encLockedCls: b ? b.classList.contains('is-locked') : null, encColor: b ? getComputedStyle(b).color : ''
    };
  }, { g1: prep041.g1, g2: prep041.g2 });
  assert.ok(lockIcon041.plainHasLock && lockIcon041.encHasLock, `普通分组与加密分组都应有锁图标：${JSON.stringify(lockIcon041)}`);
  assert.equal(lockIcon041.plainLockedCls, false, '普通分组的锁不应带 is-locked（灰色）');
  assert.equal(lockIcon041.encLockedCls, true, '加密分组的锁应带 is-locked（红色）');
  assert.equal(lockIcon041.encColor, 'rgb(168, 64, 44)', `加密分组的锁应为红色：${lockIcon041.encColor}`);
  assert.notEqual(lockIcon041.plainColor, lockIcon041.encColor, `普通分组的锁应为灰色而非红色：${lockIcon041.plainColor}`);
  ok('解锁后：加密分组重新出现，锁图标普通分组灰色 / 加密分组红色', `${lockIcon041.plainColor} / ${lockIcon041.encColor}`);
  // 未展开时不显示条目
  assert.equal(await options.locator(`#groupList .group-items[data-group-items="${prep041.g1}"]`).count(), 0, '未展开时不应显示分组条目');
  await options.locator(`#groupList .group-block[data-group-block="${prep041.g1}"] .g-name`).click();
  await options.waitForSelector(`#groupList .group-items[data-group-items="${prep041.g1}"] .group-item[data-item-id="${prep041.aId}"]`, { timeout: 8000 });
  const expBlock = await options.locator(`#groupList .group-items[data-group-items="${prep041.g1}"]`).innerText();
  assert.ok(expBlock.includes('单条编辑 A') && expBlock.includes('待删除 B'), `展开后应列出分组内收藏：${expBlock}`);
  assert.ok(expBlock.includes('example.com/ssq-0141-a'), `条目应显示链接：${expBlock}`);
  assert.equal(await options.locator(`#groupList .group-items[data-group-items="${prep041.g1}"] .group-item`).count(), 2, '分组内应有 2 条收藏');
  ok('展开分组：列出该分组内的收藏条目（标题 / 链接 / 标签）');
  const style041 = await options.evaluate(() => {
    const item = document.querySelector('#groupList .group-items .group-item');
    const items = document.querySelector('#groupList .group-items');
    const row = document.querySelector('#groupList .group-row.is-open');
    const cs = item ? getComputedStyle(item) : null;
    const cis = items ? getComputedStyle(items) : null;
    const crs = row ? getComputedStyle(row) : null;
    return {
      toggles: document.querySelectorAll('#groupList .g-toggle').length,
      openRows: document.querySelectorAll('#groupList .group-row.is-open').length,
      itemBorderBottom: cs ? cs.borderBottomWidth + ' ' + cs.borderBottomStyle : '',
      itemsBorderLeft: cis ? cis.borderLeftWidth + ' ' + cis.borderLeftStyle : '',
      rowBorderWidth: crs ? crs.borderTopWidth + ' ' + crs.borderTopStyle : '',
      rowBg: crs ? crs.backgroundColor : '',
      rowIconBtns: document.querySelectorAll('#groupList .group-row .g-actions .icon-btn').length,
      rowTextBtns: document.querySelectorAll('#groupList .group-row .g-actions .btn').length,
      editIcon: !!document.querySelector('#groupList .group-item .gi-edit svg'),
      delIcon: !!document.querySelector('#groupList .group-item .gi-del svg'),
      editIconBtn: !!document.querySelector('#groupList .group-item .gi-edit.icon-btn'),
      delIconBtn: !!document.querySelector('#groupList .group-item .gi-del.icon-btn')
    };
  });
  assert.equal(style041.toggles, 0, '分组行不应再有小箭头按钮');
  assert.ok(style041.openRows >= 1, '展开的分组行应带 is-open 高亮');
  assert.ok(style041.itemBorderBottom.startsWith('0px'), `收藏条目不应再用卡片/分割线边框：${style041.itemBorderBottom}`);
  assert.equal(style041.itemsBorderLeft, '1px solid', `子项应有左侧层级竖线：${style041.itemsBorderLeft}`);
  assert.ok(style041.rowBorderWidth.startsWith('0px'), `分组行不应再是带边框的卡片：${style041.rowBorderWidth}`);
  assert.ok(style041.rowBg !== 'rgba(0, 0, 0, 0)', `展开的分组行应有浅底高亮：${style041.rowBg}`);
  assert.ok(style041.rowIconBtns >= 5, `分组行操作应为图标按钮（每组 5 个）：${style041.rowIconBtns}`);
  assert.equal(style041.rowTextBtns, 0, '分组行不应再有文字按钮');
  assert.ok(style041.editIcon && style041.editIconBtn, '条目编辑按钮应为铅笔图标按钮');
  assert.ok(style041.delIcon && style041.delIconBtn, '条目删除按钮应为垃圾桶图标按钮');
  ok('0.14.4 样式：树形简单层级（分组行无卡片、子项缩进竖线）、操作按钮统一为图标', JSON.stringify(style041));
  await options.screenshot({ path: path.join(SHOTS, '26-options-groups-expanded.png') });

  // 单条编辑弹窗：空标题拦截 → 保存标题 / 描述 / 标签
  await options.locator(`#groupList .group-item[data-item-id="${prep041.aId}"] .gi-edit`).click();
  await options.waitForSelector('#itemEditTitle');
  assert.equal(await options.locator('#itemEditTitle').inputValue(), '单条编辑 A', '编辑弹窗应带出原标题');
  assert.equal(await options.locator('#itemEditDesc').inputValue(), '原始描述 A', '编辑弹窗应带出原描述');
  await options.locator('#itemEditTitle').fill('   ');
  await options.locator('#itemEditOk').click();
  await wait(150);
  assert.ok(/标题不能为空/.test(await options.locator('#itemEditError').innerText()), '空标题应被拦截并提示');
  assert.equal(await options.locator('#itemEditTitle').count(), 1, '校验失败时弹窗应保持打开');
  await options.locator('#itemEditTitle').fill('单条编辑 A（已改）');
  await options.locator('#itemEditDesc').fill('新的描述文本');
  await options.locator('#itemEditTags').fill('新标签，第二个标签');
  await options.screenshot({ path: path.join(SHOTS, '27-options-item-edit.png') });
  await options.locator('#itemEditOk').click();
  await options.waitForFunction((id) => {
    const row = document.querySelector('#groupList .group-item[data-item-id="' + id + '"]');
    if (!row) return false;
    const t = row.innerText;
    return t.includes('单条编辑 A（已改）') && t.includes('新标签') && t.includes('第二个标签');
  }, prep041.aId, { timeout: 8000 });
  const afterEdit041 = await sw.evaluate(async (id) => {
    const st = await globalThis.__zk.buildState();
    const it = st.items.find((x) => x.id === id);
    return it ? { title: it.title, description: it.description, tags: it.tags, groupId: it.groupId } : null;
  }, prep041.aId);
  assert.ok(afterEdit041, '编辑后条目应仍存在');
  assert.equal(afterEdit041.title, '单条编辑 A（已改）');
  assert.equal(afterEdit041.description, '新的描述文本');
  assert.deepEqual(afterEdit041.tags, ['新标签', '第二个标签']);
  assert.equal(afterEdit041.groupId, prep041.g1, '未改所属分组时应留在原分组');
  ok('单条编辑：标题 / 描述 / 标签保存到后台并刷新列表', `标签：${afterEdit041.tags.join('、')}`);

  // 通过编辑弹窗修改所属分组：条目应移出当前分组
  await options.locator(`#groupList .group-item[data-item-id="${prep041.aId}"] .gi-edit`).click();
  await options.waitForSelector('#itemEditGroup');
  await options.locator('#itemEditGroup').selectOption('default');
  await options.locator('#itemEditOk').click();
  await options.waitForFunction(({ gid, id }) => !document.querySelector('#groupList .group-items[data-group-items="' + gid + '"] .group-item[data-item-id="' + id + '"]'), { gid: prep041.g1, id: prep041.aId }, { timeout: 8000 });
  const movedGroup041 = await sw.evaluate(async (id) => {
    const st = await globalThis.__zk.buildState();
    const it = st.items.find((x) => x.id === id);
    return it ? it.groupId : null;
  }, prep041.aId);
  assert.equal(movedGroup041, 'default', '在编辑弹窗中修改所属分组后条目应移动到默认分组');
  ok('单条编辑：修改所属分组，条目移出原分组并进入默认分组');

  // 单条删除：确认弹窗 → 删除 → 列表与后台同步
  await options.locator(`#groupList .group-item[data-item-id="${prep041.bId}"] .gi-del`).click();
  await options.waitForSelector('#dlgOk');
  const delDlg041 = await options.locator('#dialogRoot').innerText();
  assert.ok(delDlg041.includes('删除这条收藏') && delDlg041.includes('待删除 B'), `删除确认弹窗文案：${delDlg041}`);
  await options.locator('#dlgOk').click();
  await options.waitForFunction(({ gid, id }) => !document.querySelector('#groupList .group-items[data-group-items="' + gid + '"] .group-item[data-item-id="' + id + '"]'), { gid: prep041.g1, id: prep041.bId }, { timeout: 8000 });
  const delB041 = await sw.evaluate(async (id) => {
    const st = await globalThis.__zk.buildState();
    return { has: st.items.some((x) => x.id === id) };
  }, prep041.bId);
  assert.equal(delB041.has, false, '删除后条目不应再存在');
  await options.waitForFunction((gid) => {
    const n = document.querySelector('#groupList .group-items[data-group-items="' + gid + '"]');
    return n && n.innerText.includes('该分组暂无收藏');
  }, prep041.g1, { timeout: 8000 });
  ok('单条删除：确认后删除该收藏并刷新列表，空分组显示「该分组暂无收藏」');

  // —— 一键删除所有分组：保留默认分组，收藏全部移入默认分组 ——
  const beforeAll041 = await sw.evaluate(async () => {
    const st = await globalThis.__zk.buildState();
    const gids = new Set(st.groups.map((g) => g.id));
    return {
      total: st.items.length,
      groups: st.groups.map((g) => ({ id: g.id, name: g.name, encrypted: !!g.encrypted })),
      secret: st.items.filter((i) => i.secret).length,
      orphans: st.items.filter((i) => !gids.has(i.groupId)).map((i) => ({ t: i.title, g: i.groupId }))
    };
  });
  assert.equal(beforeAll041.orphans.length, 0, `删除前不应存在指向已删除分组的孤儿条目：${JSON.stringify(beforeAll041.orphans)}`);
  const nonDefault041 = beforeAll041.groups.filter((g) => g.id !== 'default');
  assert.ok(nonDefault041.length >= 2, `应至少有 2 个非默认分组：${JSON.stringify(beforeAll041.groups)}`);
  await options.locator('#deleteAllGroupsBtn').click();
  await options.waitForSelector('#dlgOk');
  const allDlg041 = await options.locator('#dialogRoot').innerText();
  assert.ok(allDlg041.includes(`一键删除所有分组（${nonDefault041.length} 个）`), `确认弹窗应写明待删分组数量：${allDlg041}`);
  assert.ok(allDlg041.includes('默认分组') && allDlg041.includes('收藏本身不会被删除'), `确认弹窗应说明收藏会保留：${allDlg041}`);
  await wait(260);
  await options.screenshot({ path: path.join(SHOTS, '28-options-delete-all-confirm.png') });
  await options.locator('#dlgOk').click();
  await options.waitForFunction(() => document.querySelectorAll('#groupList .group-block').length === 1, null, { timeout: 20000 });
  const afterAll041 = await sw.evaluate(async ({ aId, sId }) => {
    const st = await globalThis.__zk.buildState();
    const pick = (id) => { const it = st.items.find((x) => x.id === id); return it ? { title: it.title, description: it.description, tags: it.tags, groupId: it.groupId } : null; };
    return {
      total: st.items.length,
      groups: st.groups.map((g) => ({ id: g.id, name: g.name, encrypted: !!g.encrypted })),
      itemGroups: Array.from(new Set(st.items.map((i) => i.groupId))),
      secret: st.items.filter((i) => i.secret).length,
      a: pick(aId), s: pick(sId)
    };
  }, { aId: prep041.aId, sId: prep041.sId });
  assert.equal(afterAll041.groups.length, 1, `一键删除后只应剩默认分组：${JSON.stringify(afterAll041.groups)}`);
  assert.equal(afterAll041.groups[0].id, 'default', '保留的应是默认分组');
  assert.equal(afterAll041.groups[0].encrypted, false, '默认分组不应为加密分组');
  assert.equal(afterAll041.total, beforeAll041.total, `收藏总数不应变化：${beforeAll041.total} → ${afterAll041.total}`);
  assert.deepEqual(afterAll041.itemGroups, ['default'], `全部收藏应移动到默认分组：${afterAll041.itemGroups.join('|')}`);
  assert.equal(afterAll041.secret, 0, `加密分组删除后条目应解密为普通收藏（此前 ${beforeAll041.secret} 条加密）`);
  assert.ok(afterAll041.a && afterAll041.a.title === '单条编辑 A（已改）' && afterAll041.a.description === '新的描述文本', `已编辑的收藏应完整保留：${JSON.stringify(afterAll041.a)}`);
  assert.deepEqual(afterAll041.a.tags, ['新标签', '第二个标签']);
  assert.ok(afterAll041.s && afterAll041.s.title === '加密收藏 S', `加密分组内的收藏应保留并解密：${JSON.stringify(afterAll041.s)}`);
  const afterAllText = await options.locator('#groupList').innerText();
  assert.ok(afterAllText.includes(`${beforeAll041.total} 条`) && afterAllText.includes('默认'), `保留的默认分组应显示全部收藏数：${afterAllText}`);
  assert.ok(/已删除/.test(await options.locator('#toastRoot').innerText()), '应提示已删除分组数量');
  ok('一键删除所有分组：保留默认分组，收藏全部移入默认分组且不丢失', `删除 ${nonDefault041.length} 个分组，${afterAll041.total} 条收藏归入默认分组`);

  // 展开默认分组：全部收藏可见
  await options.locator('#groupList .group-block[data-group-block="default"] .g-name').click();
  await options.waitForFunction((n) => document.querySelectorAll('#groupList .group-items[data-group-items="default"] .group-item').length === n, afterAll041.total, { timeout: 8000 });
  await options.screenshot({ path: path.join(SHOTS, '29-options-groups-after-delete-all.png') });
  ok('一键删除后：展开默认分组可见全部收藏', `${afterAll041.total} 条`);

  // 再次点击：已没有可删除的分组
  await options.locator('#deleteAllGroupsBtn').click();
  await options.waitForFunction(() => /没有可删除的分组/.test(document.querySelector('#toastRoot').innerText), null, { timeout: 4000 });
  assert.equal(await options.locator('#dlgOk').count(), 0, '没有可删除分组时不应弹出确认框');
  ok('再次点击一键删除：提示没有可删除的分组（默认分组保留）');


  // ===================== 0.15.1：分组条目手势（拖拽排序 / 横拖删除 / 双击删除 / 圈选批量删除） =====================
  section('分组条目手势：拖拽排序、横拖删除、双击改名、圈选批量删除（0.15.2）');
  {
    const prep = await sw.evaluate(async () => {
      const add = await globalThis.__zk.handleMessage({ type: 'ZANGKE_ADD_GROUP', name: '手势测试组' });
      const gid = add.state.groups.find((g) => g.name === '手势测试组').id;
      for (const name of ['手势A', '手势B', '手势C', '手势D']) {
        await globalThis.__zk.handleMessage({ type: 'ZANGKE_ADD', payload: { url: `https://example.com/gest-${name}`, title: name, groupId: gid } });
        await new Promise((r) => setTimeout(r, 25));
      }
      return { gid };
    });
    await options.bringToFront();
    await options.locator('.nav-item[data-section="groups"]').click();
    await options.waitForSelector(`#groupList .group-block[data-group-block="${prep.gid}"] .g-name`, { timeout: 8000 });
    await options.locator(`#groupList .group-block[data-group-block="${prep.gid}"] .g-name`).click();
    await options.waitForSelector(`#groupList .group-items[data-group-items="${prep.gid}"] .group-item`, { timeout: 8000 });
    await wait(300);

    const gid = prep.gid;
    const gTitles = async () => options.evaluate((gid) => Array.from(document.querySelectorAll(`#groupList .group-items[data-group-items="${gid}"] .group-item .gi-title`)).map((n) => n.textContent), gid);
    const gBox = async (title) => options.evaluate(({ gid, title }) => {
      const row = Array.from(document.querySelectorAll(`#groupList .group-items[data-group-items="${gid}"] .group-item`)).find((r) => (r.querySelector('.gi-title') || {}).textContent === title);
      if (!row) return null;
      row.scrollIntoView({ block: 'nearest' });
      const r = row.getBoundingClientRect();
      const h = row.querySelector('.gi-handle').getBoundingClientRect();
      const t = row.querySelector('.gi-title').getBoundingClientRect();
      return { handle: { x: h.x + h.width / 2, y: h.y + h.height / 2 }, title: { x: t.x + Math.min(40, t.width / 2), y: t.y + t.height / 2 }, top: r.top, bottom: r.bottom, left: r.left, right: r.right };
    }, { gid, title });

    // ① 条目带拖拽手柄与提示行
    const struct = await options.evaluate((gid) => {
      const wrap = document.querySelector(`#groupList .group-items[data-group-items="${gid}"]`);
      return { items: wrap.querySelectorAll('.group-item').length, handles: wrap.querySelectorAll('.group-item .gi-handle').length, hint: !!wrap.querySelector('.gi-hint') };
    }, gid);
    assert.ok(struct.items === 4 && struct.handles === 4 && struct.hint, `条目行应带拖拽手柄与提示行：${JSON.stringify(struct)}`);
    let gOrder = await gTitles();
    assert.deepEqual(gOrder, ['手势D', '手势C', '手势B', '手势A'], '初始应新收藏在上');
    ok('条目行新增拖拽手柄与手势提示行', gOrder.join(' · '));

    // ② 拖拽手柄：把最后一条拖到最前 → 顺序持久化
    {
      const from = await gBox('手势A');
      const to = await gBox('手势D');
      await options.mouse.move(from.handle.x, from.handle.y);
      await wait(40);
      await options.mouse.down();
      const ty = to.top + 4;
      for (let i = 1; i <= 14; i++) {
        await options.mouse.move(from.handle.x, from.handle.y + (ty - from.handle.y) * i / 14);
        await wait(20);
      }
      await wait(100);
      const mid = await options.evaluate(() => ({ ghost: document.querySelectorAll('.gi-ghost').length, line: document.querySelectorAll('.gi-drop-line').length }));
      assert.ok(mid.ghost === 1 && mid.line === 1, `拖拽排序应显示浮层与插入指示线：${JSON.stringify(mid)}`);
      await options.mouse.up();
      await wait(900);
      gOrder = await gTitles();
      assert.equal(gOrder[0], '手势A', `拖拽后手势A应在首位：${gOrder.join('|')}`);
      const persisted = await sw.evaluate(async (gid) => (await globalThis.__zk.handleMessage({ type: 'ZANGKE_ADMIN_GROUP_ITEMS', groupId: gid })).items.map((i) => i.title), gid);
      assert.equal(persisted[0], '手势A', `排序应持久化到后台：${persisted.join('|')}`);
      ok('条目拖拽排序：真实鼠标拖动调整组内顺序并持久化', gOrder.join(' · '));
    }

    // ③ 横拖删除 → 撤销
    {
      const row = await gBox('手势C');
      await options.mouse.move(row.title.x, row.title.y);
      await wait(40);
      await options.mouse.down();
      for (let i = 1; i <= 12; i++) {
        await options.mouse.move(row.title.x - 110 * i / 12, row.title.y);
        await wait(20);
      }
      await wait(100);
      const ready = await options.evaluate((gid) => {
        const r = Array.from(document.querySelectorAll(`#groupList .group-items[data-group-items="${gid}"] .group-item`)).find((x) => (x.querySelector('.gi-title') || {}).textContent === '手势C');
        return r ? r.classList.contains('is-swipe-ready') : false;
      }, gid);
      assert.ok(ready, '横拖超过阈值应进入可删除高亮');
      await options.mouse.up();
      await wait(1100);
      gOrder = await gTitles();
      assert.ok(!gOrder.includes('手势C'), `横拖松手应删除该条目：${gOrder.join('|')}`);
      const toastTxt = await options.locator('.toast.is-ok').last().innerText();
      assert.ok(/手势C/.test(toastTxt) && /撤销/.test(toastTxt), `删除提示应带撤销：${toastTxt}`);
      await options.locator('.toast.is-ok .toast-action').last().click();
      await wait(1200);
      gOrder = await gTitles();
      assert.ok(gOrder.includes('手势C') && gOrder.length === 4, `撤销应恢复条目：${gOrder.join('|')}`);
      ok('条目横拖删除：横向拖动超过阈值松手删除，toast 撤销恢复');
    }

    // ④ 双击条目名称 → 行内改名（Enter 保存 / Esc 取消），不会删除条目
    {
      const row = await gBox('手势B');
      await options.mouse.dblclick(row.title.x, row.title.y);
      await wait(300);
      const editInfo = await options.evaluate((gid) => {
        const wrap = document.querySelector(`#groupList .group-items[data-group-items="${gid}"]`);
        const inp = wrap.querySelector('.gi-title-input');
        return { exists: !!inp, value: inp ? inp.value : null, focused: inp ? document.activeElement === inp : false, items: wrap.querySelectorAll('.group-item').length };
      }, gid);
      assert.ok(editInfo.exists && editInfo.value === '手势B' && editInfo.focused, `双击名称应出现行内编辑输入框并带出原名：${JSON.stringify(editInfo)}`);
      assert.equal(editInfo.items, 4, '双击不应删除条目');
      await options.locator('.gi-title-input').fill('手势B改名');
      await options.locator('.gi-title-input').press('Enter');
      await wait(1000);
      gOrder = await gTitles();
      assert.ok(gOrder.includes('手势B改名') && !gOrder.includes('手势B') && gOrder.length === 4, `回车后应保存新名称且条目仍在：${gOrder.join('|')}`);
      assert.equal(await options.locator('.gi-title-input').count(), 0, '保存后输入框应关闭');
      // Esc 取消改名
      const rowA = await gBox('手势A');
      await options.mouse.dblclick(rowA.title.x, rowA.title.y);
      await wait(250);
      await options.locator('.gi-title-input').fill('不应保存');
      await options.locator('.gi-title-input').press('Escape');
      await wait(500);
      gOrder = await gTitles();
      assert.ok(gOrder.includes('手势A') && !gOrder.includes('不应保存'), `Esc 应取消改名：${gOrder.join('|')}`);
      ok('条目双击名称：行内改名，Enter 保存 / Esc 取消（不再误删）', gOrder.join(' · '));
    }

    // ⑤ 从条目上纵向拖动圈选多条（不会误触发横拖删除）→ 批量删除 → 撤销
    {
      const rowD = await gBox('手势D');
      const geo = await options.evaluate((gid) => {
        const wrap = document.querySelector(`#groupList .group-items[data-group-items="${gid}"]`);
        const rows = Array.from(wrap.querySelectorAll('.group-item')).map((r) => r.getBoundingClientRect().bottom);
        return { lastBottom: Math.max(...rows) };
      }, gid);
      const sx = rowD.title.x, sy = rowD.title.y;
      const ex = sx - 130, ey = geo.lastBottom + 6;
      await options.mouse.move(sx, sy);
      await wait(40);
      await options.mouse.down();
      for (let i = 1; i <= 14; i++) {
        await options.mouse.move(sx + (ex - sx) * i / 14, sy + (ey - sy) * i / 14);
        await wait(22);
      }
      await wait(120);
      const mq = await options.evaluate((gid) => {
        const wrap = document.querySelector(`#groupList .group-items[data-group-items="${gid}"]`);
        const bar = document.querySelector('#itemSelBar');
        return {
          marquee: document.querySelectorAll('.gi-marquee').length,
          swiping: wrap.querySelectorAll('.group-item.is-swiping').length,
          selected: Array.from(wrap.querySelectorAll('.group-item.is-selected .gi-title')).map((n) => n.textContent),
          barHidden: bar.hidden,
          count: bar.querySelector('.is-count').textContent
        };
      }, gid);
      assert.ok(mq.marquee === 1 && mq.swiping === 0, `条目上纵向拖动应拉出选择框而不是横拖删除：${JSON.stringify(mq)}`);
      assert.deepEqual(mq.selected, ['手势D', '手势C', '手势B改名'], `应圈住第 2~4 条：${JSON.stringify(mq.selected)}`);
      assert.ok(mq.barHidden === false && /已选 3 条/.test(mq.count), `圈选后应显示批量操作条：${JSON.stringify(mq)}`);
      await options.mouse.up();
      await wait(250);
      await options.locator('#itemSelDelete').click();
      await options.waitForSelector('#dlgOk', { timeout: 5000 });
      await options.locator('#dlgOk').click();
      await wait(1300);
      gOrder = await gTitles();
      assert.deepEqual(gOrder, ['手势A'], `批量删除后应只剩未选中的条目：${gOrder.join('|')}`);
      const bToast = await options.locator('.toast.is-ok').last().innerText();
      assert.ok(/已删除 3 条收藏/.test(bToast), `批量删除提示应显示数量：${bToast}`);
      assert.equal(await options.evaluate(() => document.querySelector('#itemSelBar').hidden), true, '删除后批量操作条应隐藏');
      await options.locator('.toast.is-ok .toast-action').last().click();
      await wait(1300);
      gOrder = await gTitles();
      assert.ok(gOrder.length === 4, `撤销应恢复全部 4 条：${gOrder.join('|')}`);
      ok('圈选批量删除：在条目上纵向拖动圈选 3 条 → 删除所选 → 撤销恢复');
    }

    // ⑤b 列表下方空白处拖动同样可以圈选全部 → 取消选择
    {
      const geo = await options.evaluate((gid) => {
        const wrap = document.querySelector(`#groupList .group-items[data-group-items="${gid}"]`);
        wrap.scrollIntoView({ block: 'center' });
        const hint = wrap.querySelector('.gi-hint').getBoundingClientRect();
        const first = wrap.querySelector('.group-item').getBoundingClientRect();
        const wr = wrap.getBoundingClientRect();
        return { hint: { x: hint.x + 40, y: hint.y + hint.height / 2 }, firstTop: first.top, wrap: { left: wr.left, right: wr.right } };
      }, gid);
      const sx = geo.wrap.right - 160, sy = geo.hint.y;
      const ex = geo.wrap.left + 20, ey = geo.firstTop + 4;
      await options.mouse.move(sx, sy);
      await wait(40);
      await options.mouse.down();
      for (let i = 1; i <= 16; i++) {
        await options.mouse.move(sx + (ex - sx) * i / 16, sy + (ey - sy) * i / 16);
        await wait(22);
      }
      await wait(100);
      const cnt = await options.evaluate((gid) => ({
        selected: document.querySelectorAll(`#groupList .group-items[data-group-items="${gid}"] .group-item.is-selected`).length,
        text: document.querySelector('#itemSelBar .is-count').textContent
      }), gid);
      assert.ok(cnt.selected === 4 && /已选 4 条/.test(cnt.text), `空白处拖动应圈选全部 4 条：${JSON.stringify(cnt)}`);
      await options.mouse.up();
      await wait(200);
      await options.locator('#itemSelClear').click();
      await wait(250);
      const cleared = await options.evaluate((gid) => ({
        selected: document.querySelectorAll(`#groupList .group-items[data-group-items="${gid}"] .group-item.is-selected`).length,
        barHidden: document.querySelector('#itemSelBar').hidden
      }), gid);
      assert.ok(cleared.selected === 0 && cleared.barHidden === true, `取消选择应清空选中并隐藏操作条：${JSON.stringify(cleared)}`);
      ok('圈选：列表下方空白处拖动可圈选全部，取消选择清空');
    }

    // ⑥ 批量删除 / 恢复 API：直接走消息验证
    {
      const api = await sw.evaluate(async (gid) => {
        const list = (await globalThis.__zk.handleMessage({ type: 'ZANGKE_ADMIN_GROUP_ITEMS', groupId: gid })).items;
        const ids = list.slice(0, 2).map((i) => i.id);
        const del = await globalThis.__zk.handleMessage({ type: 'ZANGKE_DELETE_ITEMS', ids });
        const afterDel = (await globalThis.__zk.handleMessage({ type: 'ZANGKE_ADMIN_GROUP_ITEMS', groupId: gid })).items.length;
        const undo = await globalThis.__zk.handleMessage({ type: 'ZANGKE_RESTORE_ITEMS', items: del.deleted });
        const afterUndo = (await globalThis.__zk.handleMessage({ type: 'ZANGKE_ADMIN_GROUP_ITEMS', groupId: gid })).items.length;
        return { deleted: del.deleted.length, afterDel, restored: undo.count, afterUndo };
      }, gid);
      assert.deepEqual(api, { deleted: 2, afterDel: 2, restored: 2, afterUndo: 4 }, `批量删除 / 恢复接口应正确：${JSON.stringify(api)}`);
      ok('批量删除与撤销恢复接口：DELETE_ITEMS / RESTORE_ITEMS');
    }
  }

  // ===================== 0.15.3：已选条目批量手势（横拖批量删除 / 批量移动位置 / 拖到分组批量移动）+ 双击分组名改名 =====================
  section('已选条目批量手势（横拖批量删除 / 批量移动位置 / 拖到分组）与双击分组名改名（0.15.3）');
  {
    const prep = await sw.evaluate(async () => {
      const a = await globalThis.__zk.handleMessage({ type: 'ZANGKE_ADD_GROUP', name: '批量测试组' });
      const src = a.state.groups.find((g) => g.name === '批量测试组').id;
      for (const name of ['批量A', '批量B', '批量C', '批量D']) {
        await globalThis.__zk.handleMessage({ type: 'ZANGKE_ADD', payload: { url: `https://example.com/batch-${name}`, title: name, groupId: src } });
        await new Promise((r) => setTimeout(r, 25));
      }
      const b = await globalThis.__zk.handleMessage({ type: 'ZANGKE_ADD_GROUP', name: '批量目标组' });
      const dst = b.state.groups.find((g) => g.name === '批量目标组').id;
      return { src, dst };
    });
    const src = prep.src, dst = prep.dst;
    await options.bringToFront();
    await options.waitForSelector(`#groupList .group-block[data-group-block="${src}"] .g-name`, { timeout: 8000 });
    // 把源分组滚到视口上方，展开后的条目与下方的目标分组行同时可见
    await options.evaluate((src) => {
      const blk = document.querySelector(`#groupList .group-block[data-group-block="${src}"]`);
      window.scrollBy(0, blk.getBoundingClientRect().top - 110);
    }, src);
    await options.locator(`#groupList .group-block[data-group-block="${src}"] .g-name`).click();
    await options.waitForSelector(`#groupList .group-items[data-group-items="${src}"] .group-item`, { timeout: 8000 });
    await wait(350);

    const bTitles = async (group = src) => options.evaluate((group) => Array.from(document.querySelectorAll(`#groupList .group-items[data-group-items="${group}"] .group-item .gi-title`)).map((n) => n.textContent), group);
    const bRow = async (title, group = src) => options.evaluate(({ group, title }) => {
      const wrap = document.querySelector(`#groupList .group-items[data-group-items="${group}"]`);
      const row = Array.from(wrap.querySelectorAll('.group-item')).find((r) => (r.querySelector('.gi-title') || {}).textContent === title);
      if (!row) return null;
      const r = row.getBoundingClientRect();
      const t = row.querySelector('.gi-title').getBoundingClientRect();
      const wr = wrap.getBoundingClientRect();
      return { title: { x: t.x + Math.min(40, t.width / 2), y: t.y + t.height / 2 }, bottom: r.bottom, wrap: { left: wr.left, right: wr.right, top: wr.top, bottom: wr.bottom } };
    }, { group, title });
    const bSel = async (group = src) => options.evaluate((group) => {
      const wrap = document.querySelector(`#groupList .group-items[data-group-items="${group}"]`);
      const bar = document.querySelector('#itemSelBar');
      return {
        selected: Array.from(wrap.querySelectorAll('.group-item.is-selected .gi-title')).map((n) => n.textContent),
        swiping: wrap.querySelectorAll('.group-item.is-swiping').length,
        swipeReady: wrap.querySelectorAll('.group-item.is-swipe-ready').length,
        barHidden: bar.hidden,
        count: bar.querySelector('.is-count').textContent,
        dropGroups: Array.from(document.querySelectorAll('#groupList .group-row.is-item-drop .g-name')).map((n) => n.textContent)
      };
    }, group);
    const bDrag = async (sx, sy, ex, ey, steps = 12) => {
      await options.mouse.move(sx, sy);
      await wait(40);
      await options.mouse.down();
      for (let i = 1; i <= steps; i++) { await options.mouse.move(sx + (ex - sx) * i / steps, sy + (ey - sy) * i / steps); await wait(22); }
      await wait(110);
    };
    // 从 fromTitle 行标题处斜向下拖到 toTitle 行底边内 → 圈选连续若干行
    const marquee = async (fromTitle, toTitle) => {
      const a = await bRow(fromTitle);
      const b = await bRow(toTitle);
      await bDrag(a.title.x, a.title.y, a.title.x - 130, b.bottom - 3);
      const info = await bSel();
      await options.mouse.up();
      await wait(240);
      return info;
    };

    let order = await bTitles();
    assert.deepEqual(order, ['批量D', '批量C', '批量B', '批量A'], `批量测试组初始顺序应为新收藏在上：${order.join('|')}`);

    // ① 圈选两条 → 横拖批量删除 → toast 撤销恢复
    {
      const info = await marquee('批量D', '批量C');
      assert.deepEqual(info.selected, ['批量D', '批量C'], `应圈选前两条：${JSON.stringify(info.selected)}`);
      assert.ok(info.barHidden === false && /已选 2 条/.test(info.count), `圈选后应显示已选 2 条：${JSON.stringify(info)}`);
      const r = await bRow('批量D');
      await bDrag(r.title.x, r.title.y, r.title.x - 115, r.title.y);
      const mid = await bSel();
      assert.ok(mid.swiping === 2 && mid.swipeReady === 2, `已选中的两行应一起进入横拖可删除状态：${JSON.stringify(mid)}`);
      await options.mouse.up();
      await wait(1100);
      order = await bTitles();
      assert.deepEqual(order, ['批量B', '批量A'], `横拖松手应批量删除所选的 2 条：${order.join('|')}`);
      const t = await options.locator('.toast.is-ok').last().innerText();
      assert.ok(/已删除 2 条收藏/.test(t) && /撤销/.test(t), `批量删除提示应显示已删除 2 条并带撤销：${t}`);
      await options.locator('.toast.is-ok .toast-action').last().click();
      await wait(1300);
      order = await bTitles();
      assert.equal(order.length, 4, `撤销应恢复 2 条：${order.join('|')}`);
      ok('已选条目横拖：批量删除所选的 2 条收藏，toast 撤销恢复', order.join(' · '));
    }

    // ② 圈选两条 → 竖向拖动到组内末尾 → 整批移动位置（浮层显示 N 条）
    {
      const cur = await bTitles();
      const info = await marquee(cur[0], cur[1]);
      assert.deepEqual(info.selected, [cur[0], cur[1]], `应圈选当前前两条：${JSON.stringify(info.selected)}`);
      const r = await bRow(cur[0]);
      const w = r.wrap;
      await bDrag(r.title.x, r.title.y, r.title.x - 8, w.bottom - 4, 14);
      const badge = await options.evaluate(() => { const n = document.querySelector('.gi-ghost-badge'); return n ? n.textContent : null; });
      const mid = await bSel();
      assert.ok(badge === '2 条', `整批拖动浮层应显示「2 条」：${badge}`);
      assert.deepEqual(mid.dropGroups, [], `组内拖动不应高亮其它分组：${JSON.stringify(mid.dropGroups)}`);
      await options.mouse.up();
      await wait(900);
      order = await bTitles();
      const expected = [cur[2], cur[3], cur[0], cur[1]];
      assert.deepEqual(order, expected, `选中块应整体移到末尾并保持相对顺序：${order.join('|')}`);
      const persisted = await sw.evaluate(async (gid) => (await globalThis.__zk.handleMessage({ type: 'ZANGKE_ADMIN_GROUP_ITEMS', groupId: gid })).items.map((i) => i.title), src);
      assert.deepEqual(persisted, expected, `整批排序应持久化：${persisted.join('|')}`);
      ok('已选条目拖动排序：整批移到组内末尾并持久化（浮层显示 2 条）', order.join(' · '));
    }

    // ③ 圈选两条 → 拖到「批量目标组」分组行 → 批量移动
    {
      const cur = await bTitles();
      const info = await marquee(cur[0], cur[1]);
      assert.deepEqual(info.selected, [cur[0], cur[1]], `应圈选当前前两条：${JSON.stringify(info.selected)}`);
      const r = await bRow(cur[0]);
      const target = await options.evaluate((dst) => {
        const row = document.querySelector(`#groupList .group-block[data-group-block="${dst}"] .group-row`);
        const b = row.getBoundingClientRect();
        return { x: b.x + b.width / 2, y: b.y + b.height / 2, inView: b.top > 0 && b.bottom < window.innerHeight };
      }, dst);
      assert.ok(target.inView, '目标分组行应在视口内以便真实拖拽');
      await bDrag(r.title.x, r.title.y, target.x, target.y, 18);
      const mid = await bSel();
      const badge = await options.evaluate(() => { const n = document.querySelector('.gi-ghost-badge'); return n ? n.textContent : null; });
      assert.deepEqual(mid.dropGroups, ['批量目标组'], `悬停在目标分组行上应高亮该分组：${JSON.stringify(mid.dropGroups)}`);
      assert.ok(badge === '2 条', `拖到分组时浮层应显示 2 条：${badge}`);
      await options.mouse.up();
      await wait(1400);
      order = await bTitles();
      assert.deepEqual(order, [cur[2], cur[3]], `被选中的两条应移出源分组：${order.join('|')}`);
      const dstItems = await sw.evaluate(async (dst) => (await globalThis.__zk.handleMessage({ type: 'ZANGKE_ADMIN_GROUP_ITEMS', groupId: dst })).items.map((i) => i.title).sort(), dst);
      assert.deepEqual(dstItems, [cur[0], cur[1]].sort(), `目标分组应收到移入的两条：${dstItems.join('|')}`);
      const t = await options.locator('.toast.is-ok').last().innerText();
      assert.ok(new RegExp(`已移动 2 条收藏到「批量目标组」`).test(t), `应提示已移动 2 条到目标分组：${t}`);
      const after = await options.evaluate(() => ({
        barHidden: document.querySelector('#itemSelBar').hidden,
        dropHighlights: document.querySelectorAll('#groupList .group-row.is-item-drop').length,
        ghost: document.querySelectorAll('.gi-ghost').length
      }));
      assert.ok(after.barHidden === true && after.dropHighlights === 0 && after.ghost === 0, `移动后应清空选择、移除高亮与浮层：${JSON.stringify(after)}`);
      ok('已选条目拖到分组行：整批移动到目标分组并清空选择', `剩余 ${order.join(' · ')}`);
    }

    // ④ 双击分组名 → 行内改名（Enter 保存 / Esc 取消 / 单击仍能展开收起）
    {
      const gName = options.locator(`#groupList .group-block[data-group-block="${dst}"] .g-name`);
      await gName.dblclick();
      await wait(260);
      const edit = await options.evaluate((dst) => {
        const inp = document.querySelector(`#groupList .group-block[data-group-block="${dst}"] .g-name-input`);
        return { exists: !!inp, value: inp ? inp.value : null, focused: inp ? document.activeElement === inp : false };
      }, dst);
      assert.ok(edit.exists && edit.value === '批量目标组' && edit.focused, `双击分组名应出现行内输入框并带出原名：${JSON.stringify(edit)}`);
      await options.locator('.g-name-input').fill('批量目标组改名');
      await options.locator('.g-name-input').press('Enter');
      await wait(900);
      const renamed = await sw.evaluate(async (dst) => (await globalThis.__zk.buildState()).groups.find((g) => g.id === dst).name, dst);
      assert.equal(renamed, '批量目标组改名', '分组新名称应保存到后台');
      assert.equal(await options.locator('.g-name-input').count(), 0, '保存后输入框应关闭');
      assert.ok((await gName.innerText()) === '批量目标组改名', '分组行应显示新名称');
      assert.ok(/已重命名/.test(await options.locator('#toastRoot').innerText()), '应提示已重命名');
      // Esc 取消
      await options.locator(`#groupList .group-block[data-group-block="${src}"] .g-name`).dblclick();
      await wait(260);
      await options.locator('.g-name-input').fill('不应保存');
      await options.locator('.g-name-input').press('Escape');
      await wait(450);
      const still = await sw.evaluate(async (src) => (await globalThis.__zk.buildState()).groups.find((g) => g.id === src).name, src);
      assert.equal(still, '批量测试组', 'Esc 应取消分组改名');
      assert.equal(await options.locator('.g-name-input').count(), 0, '取消后输入框应关闭');
      // 单击分组名（延迟 200ms）仍能展开 / 收起
      const before = await options.locator(`#groupList .group-items[data-group-items="${src}"]`).count();
      await options.locator(`#groupList .group-block[data-group-block="${src}"] .g-name`).click();
      await wait(400);
      const midCount = await options.locator(`#groupList .group-items[data-group-items="${src}"]`).count();
      assert.notEqual(midCount, before, '单击分组名应切换展开状态');
      await options.locator(`#groupList .group-block[data-group-block="${src}"] .g-name`).click();
      await wait(400);
      const afterCount = await options.locator(`#groupList .group-items[data-group-items="${src}"]`).count();
      assert.equal(afterCount, before, '再次单击分组名应切回原状态');
      ok('双击分组名行内改名：Enter 保存 / Esc 取消，单击仍可展开收起', `展开 ${before}→${midCount}→${afterCount}`);
    }

    // ⑤ 跨分组批量移动接口：ZANGKE_MOVE_ITEMS
    {
      const api = await sw.evaluate(async ({ src, dst }) => {
        const inDst = (await globalThis.__zk.handleMessage({ type: 'ZANGKE_ADMIN_GROUP_ITEMS', groupId: dst })).items;
        const ids = inDst.map((i) => i.id);
        const bad = await globalThis.__zk.handleMessage({ type: 'ZANGKE_MOVE_ITEMS', ids, groupId: 'no-such-group' });
        const moved = await globalThis.__zk.handleMessage({ type: 'ZANGKE_MOVE_ITEMS', ids, groupId: src });
        const srcAfter = (await globalThis.__zk.handleMessage({ type: 'ZANGKE_ADMIN_GROUP_ITEMS', groupId: src })).items.map((i) => i.title).sort();
        const dstLeft = (await globalThis.__zk.handleMessage({ type: 'ZANGKE_ADMIN_GROUP_ITEMS', groupId: dst })).items.length;
        return { badOk: bad.ok, error: bad.error, movedCount: moved.moved, srcAfter, dstLeft };
      }, { src, dst });
      assert.ok(api.badOk === false && /不存在/.test(api.error || ''), `不存在的目标分组应报错：${JSON.stringify(api)}`);
      assert.equal(api.movedCount, 2, `应移动 2 条：${JSON.stringify(api)}`);
      assert.equal(api.dstLeft, 0, '目标分组应已清空');
      assert.deepEqual(api.srcAfter, ['批量A', '批量B', '批量C', '批量D'], `移回的条目应在源分组中：${api.srcAfter.join('|')}`);
      ok('跨分组移动接口：ZANGKE_MOVE_ITEMS 校验目标分组并整批移动');
    }
  }

  // ===================== 0.15.4：导入导出页重构（导入置顶合并为一张卡片、粘贴在最下；导出合并为一张卡片） =====================
  section('导入导出页布局：导入卡片置顶（JSON / 书签 / 粘贴链接合并，粘贴在最下）+ 导出卡片合并（0.15.4）');
  {
    await options.locator('.nav-item[data-section="data"]').click();
    await options.waitForSelector('#importCard', { timeout: 8000 });
    await wait(300);
    const layout = await options.evaluate(() => {
      const panel = document.querySelector('[data-panel="data"]');
      const imp = document.querySelector('#importCard');
      const exp = document.querySelector('#exportCard');
      const subs = (card) => Array.from(card.querySelectorAll(':scope > .sub-block')).map((b) => ({ id: b.id, title: ((b.querySelector('h3') || {}).textContent || '').trim() }));
      const impSubs = subs(imp);
      const expSubs = subs(exp);
      const lastSub = imp.querySelector(':scope > .sub-block:last-of-type');
      const y = (sel) => { const n = document.querySelector(sel); return n ? n.getBoundingClientRect().top : null; };
      return {
        cardIds: Array.from(panel.querySelectorAll('.card')).map((c) => c.id),
        impSubs, expSubs,
        cardsInPanel: panel.querySelectorAll(':scope > .card').length,
        impBeforeExp: !!(imp.compareDocumentPosition(exp) & Node.DOCUMENT_POSITION_FOLLOWING),
        lastSubHasPaste: !!(lastSub && lastSub.querySelector('#linkPaste') && lastSub.querySelector('#linkImportBtn') && lastSub.querySelector('#linkFileBtn')),
        inImport: { json: !!imp.querySelector('#importBtn'), bm: !!imp.querySelector('#bmImportBtn'), paste: !!imp.querySelector('#linkPaste') },
        inExport: { json: !!exp.querySelector('#exportBtn'), bmMerge: !!exp.querySelector('#bmExportMergeBtn'), bmReplace: !!exp.querySelector('#bmExportReplaceBtn'), badge: !!exp.querySelector('#bmBadge') },
        impY: y('#importCard'), expY: y('#exportCard'), remoteY: y('#remoteFetchCard'),
        jsonBtnY: y('#importBtn'), bmImportY: y('#bmImportBtn'), pasteY: y('#linkPaste'),
        exportJsonY: y('#exportBtn'), exportBmY: y('#bmExportMergeBtn')
      };
    });
    assert.deepEqual(layout.cardIds, ['importCard', 'exportCard', 'remoteFetchCard'], `导入导出页卡片顺序应为 导入 → 导出 → 联网补全：${JSON.stringify(layout.cardIds)}`);
    assert.ok(layout.impBeforeExp && layout.impY < layout.expY && layout.expY < layout.remoteY, `导入卡片应在导出卡片之上：${JSON.stringify({ impY: layout.impY, expY: layout.expY, remoteY: layout.remoteY })}`);
    assert.deepEqual(layout.impSubs.map((s) => s.id), ['importJsonBlock', 'importBookmarkBlock', 'importLinksBlock'], `导入卡片应合并三种导入方式：${JSON.stringify(layout.impSubs)}`);
    assert.ok(layout.inImport.json && layout.inImport.bm && layout.inImport.paste, `三种导入方式都应在导入卡片内：${JSON.stringify(layout.inImport)}`);
    assert.ok(layout.lastSubHasPaste, '粘贴导入（文本框 + 两个按钮）应在导入卡片最下面的分项内');
    assert.ok(layout.bmImportY < layout.pasteY && layout.jsonBtnY < layout.pasteY, `粘贴导入应在 JSON / 书签导入之下：${JSON.stringify({ jsonBtnY: layout.jsonBtnY, bmImportY: layout.bmImportY, pasteY: layout.pasteY })}`);
    assert.deepEqual(layout.expSubs.map((s) => s.id), ['exportJsonBlock', 'exportBookmarkBlock'], `导出卡片应合并两种导出方式：${JSON.stringify(layout.expSubs)}`);
    assert.ok(layout.inExport.json && layout.inExport.bmMerge && layout.inExport.bmReplace && layout.inExport.badge, `导出方式与书签徽标都应在导出卡片内：${JSON.stringify(layout.inExport)}`);
    assert.ok(layout.exportJsonY < layout.exportBmY, '导出卡片内 JSON 导出在上、书签导出在下');
    ok('导入置顶合并：JSON / 书签 / 粘贴链接在同一卡片，粘贴在最下', layout.impSubs.map((s) => s.title).join(' → '));
    ok('导出合并：JSON 备份与浏览器收藏夹导出在同一卡片', layout.expSubs.map((s) => s.title).join(' → '));

    // 书签导出结果写入导出卡片内独立结果框，不再与书签导入结果混用
    const bmBoxesBefore = await options.evaluate(() => ({
      imp: document.querySelector('#bmResult').hidden, exp: document.querySelector('#bmExportResult').hidden
    }));
    assert.ok(bmBoxesBefore.imp === true && bmBoxesBefore.exp === true, `初始两个书签结果框都应隐藏：${JSON.stringify(bmBoxesBefore)}`);
    await options.locator('#bmExportMergeBtn').click();
    await options.waitForFunction(() => {
      const b = document.querySelector('#bmExportResult');
      return b && !b.hidden && /已合并导出/.test(b.innerText);
    }, null, { timeout: 10000 });
    const bmAfter = await options.evaluate(() => ({
      impHidden: document.querySelector('#bmResult').hidden,
      expText: document.querySelector('#bmExportResult').innerText,
      expInExportCard: !!document.querySelector('#exportCard #bmExportResult'),
      impBoxInImportCard: !!document.querySelector('#importCard #bmResult')
    }));
    assert.ok(bmAfter.impHidden === true, '书签导出结果不应写入导入卡片里的 #bmResult');
    assert.ok(bmAfter.expInExportCard && bmAfter.impBoxInImportCard, `结果框应分别位于导出 / 导入卡片内：${JSON.stringify(bmAfter)}`);
    ok('书签导出结果写入导出卡片内的结果框', (bmAfter.expText || '').slice(0, 40));
  }

  // ===================== 0.15.5：抽屉侧栏 / 主列表条目拖拽 + 书签导入导出保留多级分组 =====================
  section('抽屉拖拽条目（侧栏排序 / 拖到分组 / 主列表卡片）+ 书签导入导出保留多级分组（0.15.5）');
  {
    const prep = await sw.evaluate(async () => {
      const addGroup = async (name) => {
        const r = await globalThis.__zk.handleMessage({ type: 'ZANGKE_ADD_GROUP', name });
        return r.state.groups.find((g) => g.name === name).id;
      };
      const gDrag = await addGroup('抽屉拖拽组');
      const gTarget = await addGroup('抽屉拖拽目标组');
      for (const name of ['拖拽A', '拖拽B', '拖拽C']) {
        await globalThis.__zk.handleMessage({ type: 'ZANGKE_ADD', payload: { url: `https://example.com/drag-${name}`, title: name, groupId: gDrag } });
        await new Promise((r) => setTimeout(r, 25));
      }
      await globalThis.__zk.handleMessage({ type: 'ZANGKE_ADD', payload: { url: 'https://example.com/drag-X', title: '拖拽X', groupId: gTarget } });
      return { gDrag, gTarget };
    });
    const { gDrag, gTarget } = prep;

    const dGroupItems = (gid) => sw.evaluate(async (gid) => {
      const r = await globalThis.__zk.handleMessage({ type: 'ZANGKE_ADMIN_GROUP_ITEMS', groupId: gid });
      return r.items.map((i) => ({ title: i.title, order: typeof i.order === 'number' ? i.order : null }));
    }, gid);
    const sidePages = async (groupName) => page.evaluate((groupName) => {
      const root = document.querySelector('#zangke-drawer-root').shadowRoot;
      const wrap = Array.from(root.querySelectorAll('#zkSideList .zk-side-group')).find((w) => w.querySelector(':scope > .zk-side-grow .zk-side-name').textContent === groupName);
      if (!wrap) return null;
      wrap.scrollIntoView({ block: 'nearest' });
      return Array.from(wrap.querySelectorAll(':scope > .zk-side-pages .zk-side-page')).map((p) => ({
        name: p.querySelector('.zk-side-page-name').textContent, draggable: p.draggable, title: p.title
      }));
    }, groupName);
    const sidePageBox = async (groupName, pageName) => page.evaluate(({ groupName, pageName }) => {
      const root = document.querySelector('#zangke-drawer-root').shadowRoot;
      const wrap = Array.from(root.querySelectorAll('#zkSideList .zk-side-group')).find((w) => w.querySelector(':scope > .zk-side-grow .zk-side-name').textContent === groupName);
      const p = Array.from(wrap.querySelectorAll(':scope > .zk-side-pages .zk-side-page')).find((x) => x.querySelector('.zk-side-page-name').textContent === pageName);
      if (!p) return null;
      p.scrollIntoView({ block: 'nearest' });
      const r = p.getBoundingClientRect();
      return { x: r.x + r.width / 2, y: r.y + r.height / 2, top: r.y, h: r.height, bottom: r.bottom };
    }, { groupName, pageName });
    const sideGroupBox = async (groupName) => page.evaluate((groupName) => {
      const root = document.querySelector('#zangke-drawer-root').shadowRoot;
      const w = Array.from(root.querySelectorAll('#zkSideList .zk-side-group')).find((x) => x.querySelector(':scope > .zk-side-grow .zk-side-name').textContent === groupName);
      if (!w) return null;
      const b = w.querySelector(':scope > .zk-side-grow .zk-side-item');
      b.scrollIntoView({ block: 'nearest' });
      const r = b.getBoundingClientRect();
      return { x: r.x + r.width / 2, y: r.y + r.height / 2, top: r.y, h: r.height, left: r.x, right: r.x + r.width };
    }, groupName);
    const drawerMarks = () => page.evaluate(() => {
      const root = document.querySelector('#zangke-drawer-root').shadowRoot;
      return {
        pageBefore: Array.from(root.querySelectorAll('#zkSideList .zk-side-page.is-drop-before')).map((n) => n.querySelector('.zk-side-page-name').textContent),
        pageAfter: Array.from(root.querySelectorAll('#zkSideList .zk-side-page.is-drop-after')).map((n) => n.querySelector('.zk-side-page-name').textContent),
        groupInto: Array.from(root.querySelectorAll('#zkSideList .zk-side-item.is-drop-into')).map((n) => n.querySelector('.zk-side-name').textContent),
        cardAfter: Array.from(root.querySelectorAll('#zkList .zk-card.is-drop-after, #zkList .zk-row.is-drop-after')).map((n) => (n.querySelector('.zk-card-title, .zk-row-title') || {}).textContent || '')
      };
    });
    const drawerToast = () => page.evaluate(() => {
      const root = document.querySelector('#zangke-drawer-root').shadowRoot;
      const t = root.querySelector('#zkToast');
      return t && !t.hidden ? t.textContent.trim() : '';
    });
    // 真实鼠标逐帧拖拽，末端在落点附近微移以确保 dragover 命中最终目标
    const realDrag = async (from, tx, ty) => {
      await page.mouse.move(from.x, from.y);
      await wait(60);
      await page.mouse.down();
      await wait(90);
      for (let i = 1; i <= 16; i++) {
        await page.mouse.move(from.x + (tx - from.x) * i / 16, from.y + (ty - from.y) * i / 16);
        await wait(24);
      }
      await page.mouse.move(tx + 1, ty);
      await wait(60);
      await page.mouse.move(tx, ty);
      await wait(200);
      const m = await drawerMarks();
      await page.mouse.up();
      await wait(950);
      return m;
    };

    // 前一段（导入导出布局）操作的是管理页，抽屉可能仍处于打开状态：先关闭再重新打开，确保状态刷新
    const dsBefore = await drawerState(page);
    if (dsBefore.open) await closeDrawer(page);
    await openOn(page);
    await wait(400);
    let pagesDrag = await sidePages('抽屉拖拽组');
    assert.deepEqual(pagesDrag.map((p) => p.name), ['拖拽C', '拖拽B', '拖拽A'], `侧栏应按新收藏在上显示条目：${JSON.stringify(pagesDrag.map((p) => p.name))}`);
    assert.ok(pagesDrag.every((p) => p.draggable), '侧栏每个收藏条目应可拖动');
    assert.ok(pagesDrag.every((p) => /可拖动排序/.test(p.title) && /拖到其它分组可移动/.test(p.title)), `侧栏条目应带拖动提示：${JSON.stringify(pagesDrag.map((p) => p.title))}`);
    ok('侧栏收藏条目可拖动（draggable + 提示）', pagesDrag.map((p) => p.name).join(' · '));

    // ① 侧栏拖拽排序：把「拖拽A」拖到「拖拽C」上边缘 → 排到最前并持久化 order
    {
      const from = await sidePageBox('抽屉拖拽组', '拖拽A');
      const to = await sidePageBox('抽屉拖拽组', '拖拽C');
      const m = await realDrag(from, to.x, to.top + to.h * 0.2);
      assert.deepEqual(m.pageBefore, ['拖拽C'], `拖到条目上半部分应显示插到它前面：${JSON.stringify(m)}`);
      pagesDrag = await sidePages('抽屉拖拽组');
      assert.deepEqual(pagesDrag.map((p) => p.name), ['拖拽A', '拖拽C', '拖拽B'], `侧栏拖动后顺序应更新：${pagesDrag.map((p) => p.name).join('|')}`);
      const order = await dGroupItems(gDrag);
      assert.deepEqual(order.map((x) => x.title), ['拖拽A', '拖拽C', '拖拽B'], `侧栏排序应持久化到 order：${JSON.stringify(order)}`);
      ok('抽屉侧栏拖动条目排序并持久化', pagesDrag.map((p) => p.name).join(' · '));
    }

    // ② 侧栏条目拖到其它分组行 → 移动到该分组
    {
      // 先定位目标分组行（可能触发侧栏滚动），再取起点坐标，避免滚动后起点坐标失效
      const g = await sideGroupBox('抽屉拖拽目标组');
      const from = await sidePageBox('抽屉拖拽组', '拖拽B');
      const m = await realDrag(from, g.x, g.y);
      assert.deepEqual(m.groupInto, ['抽屉拖拽目标组'], `拖到分组行应高亮该分组：${JSON.stringify(m)}`);
      const t = await drawerToast();
      assert.ok(/已移动到「抽屉拖拽目标组」/.test(t), `应提示已移动到目标分组：${t}`);
      pagesDrag = await sidePages('抽屉拖拽组');
      assert.deepEqual(pagesDrag.map((p) => p.name), ['拖拽A', '拖拽C'], `拖拽B 应移出原分组：${pagesDrag.map((p) => p.name).join('|')}`);
      const targetItems = await dGroupItems(gTarget);
      assert.ok(targetItems.some((x) => x.title === '拖拽B'), `目标分组应收到拖拽B：${JSON.stringify(targetItems)}`);
      ok('抽屉侧栏拖到分组行：条目移动到该分组', `已移动到「抽屉拖拽目标组」`);
    }

    // ③ 主列表卡片：同组拖动排序 + 拖到侧栏分组移动
    {
      await page.evaluate((gid) => {
        const root = document.querySelector('#zangke-drawer-root').shadowRoot;
        const wrap = root.querySelector(`#zkSideList .zk-side-group[data-group="${gid}"]`);
        wrap.querySelector(':scope > .zk-side-grow .zk-side-item').click();
      }, gDrag);
      await wait(650);
      const cards = await page.evaluate(() => {
        const root = document.querySelector('#zangke-drawer-root').shadowRoot;
        return Array.from(root.querySelectorAll('#zkList .zk-card')).map((c) => ({ title: (c.querySelector('.zk-card-title') || {}).textContent || '', draggable: c.draggable }));
      });
      assert.deepEqual(cards.map((c) => c.title), ['拖拽A', '拖拽C'], `主列表应按手动顺序显示分组内条目：${JSON.stringify(cards)}`);
      assert.ok(cards.every((c) => c.draggable), '主列表卡片应可拖动');
      const cardBox = async (title) => page.evaluate((title) => {
        const root = document.querySelector('#zangke-drawer-root').shadowRoot;
        const c = Array.from(root.querySelectorAll('#zkList .zk-card')).find((x) => (x.querySelector('.zk-card-title') || {}).textContent === title);
        if (!c) return null;
        c.scrollIntoView({ block: 'nearest' });
        const r = c.getBoundingClientRect();
        return { x: r.x + r.width / 2, y: r.y + r.height / 2, top: r.y, h: r.height };
      }, title);
      const fromA = await cardBox('拖拽A');
      const toC = await cardBox('拖拽C');
      // 拖到「拖拽C」卡片右半部分 → 插到它后面（顺序变为 拖拽C · 拖拽A）
      const m = await realDrag(fromA, toC.x + toC.h * 0.3, toC.y);
      assert.deepEqual(m.cardAfter, ['拖拽C'], `拖到卡片右半部分应高亮插到它后面：${JSON.stringify(m)}`);
      const order = await dGroupItems(gDrag);
      assert.deepEqual(order.map((x) => x.title), ['拖拽C', '拖拽A'], `主列表卡片拖动应调整顺序：${JSON.stringify(order)}`);
      // 再把「拖拽A」卡片拖到侧栏目标分组行
      const fromA2 = await cardBox('拖拽A');
      const g = await sideGroupBox('抽屉拖拽目标组');
      const m2 = await realDrag(fromA2, g.x, g.y);
      assert.deepEqual(m2.groupInto, ['抽屉拖拽目标组'], `主列表卡片拖到侧栏分组行应高亮：${JSON.stringify(m2)}`);
      const left = await sidePages('抽屉拖拽组');
      assert.deepEqual(left.map((p) => p.name), ['拖拽C'], `拖拽A 应移出抽屉拖拽组：${JSON.stringify(left)}`);
      const targetItems = await dGroupItems(gTarget);
      assert.ok(targetItems.some((x) => x.title === '拖拽A'), `目标分组应收到拖拽A：${JSON.stringify(targetItems)}`);
      ok('主列表卡片拖动排序 + 拖到侧栏分组移动', '拖拽C · 拖拽A → 已移动到「抽屉拖拽目标组」');
    }
    await closeDrawer(page);
    await wait(300);

    // ④ 书签导入导出保留多级分组：导出为嵌套文件夹 → 替换导入 → 父子层级不变
    {
      const rt = await sw.evaluate(async () => {
        const mk = async (name, parentId = null) => {
          const r = await globalThis.__zk.handleMessage({ type: 'ZANGKE_ADD_GROUP', name, ...(parentId ? { parentId } : {}) });
          return (await globalThis.__zk.buildState()).groups.find((g) => g.name === name && (g.parentId || null) === (parentId || null)).id;
        };
        const gA = await mk('书签父组A');
        const gB = await mk('书签子组B', gA);
        const gC = await mk('书签孙组C', gB);
        await globalThis.__zk.handleMessage({ type: 'ZANGKE_ADD', payload: { url: 'https://example.com/bookmark-grand', title: '孙组书签', groupId: gC } });
        await globalThis.__zk.handleMessage({ type: 'ZANGKE_ADD', payload: { url: 'https://example.com/bookmark-child', title: '子组书签', groupId: gB } });
        const exp = await globalThis.__zk.handleMessage({ type: 'ZANGKE_BOOKMARK_EXPORT', mode: 'replace' });
        const tree = await chrome.bookmarks.getTree();
        const find = (nodes, pred) => { for (const n of nodes) { if (pred(n)) return n; if (n.children) { const f = find(n.children, pred); if (f) return f; } } return null; };
        const root = find(tree, (n) => n.title === '上上签' && !n.url);
        const fa = root && (root.children || []).find((n) => n.title === '书签父组A' && !n.url);
        const fb = fa && (fa.children || []).find((n) => n.title === '书签子组B' && !n.url);
        const fc = fb && (fb.children || []).find((n) => n.title === '书签孙组C' && !n.url);
        const exportNested = !!(fa && fb && fc && (fc.children || []).some((n) => n.url === 'https://example.com/bookmark-grand') && (fb.children || []).some((n) => n.url === 'https://example.com/bookmark-child'));
        const imp = await globalThis.__zk.handleMessage({ type: 'ZANGKE_BOOKMARK_IMPORT', mode: 'replace' });
        const st = await globalThis.__zk.buildState();
        const sA = st.groups.find((g) => g.name === '书签父组A');
        const sB = st.groups.find((g) => g.name === '书签子组B');
        const sC = st.groups.find((g) => g.name === '书签孙组C');
        const itemsIn = async (gid) => gid ? (await globalThis.__zk.handleMessage({ type: 'ZANGKE_ADMIN_GROUP_ITEMS', groupId: gid })).items.map((i) => i.url) : [];
        return {
          expOk: !!exp.ok, expAdded: exp.added, exportNested,
          impOk: !!imp.ok, impAdded: imp.added,
          chain: { aRoot: sA ? (sA.parentId || null) : 'missing', bParentIsA: !!(sB && sA && sB.parentId === sA.id), cParentIsB: !!(sC && sB && sC.parentId === sB.id) },
          flatNames: st.groups.filter((g) => /\//.test(g.name)).map((g) => g.name),
          bItems: await itemsIn(sB && sB.id), cItems: await itemsIn(sC && sC.id)
        };
      });
      assert.ok(rt.expOk && rt.exportNested, `导出应把分组层级写成嵌套文件夹：${JSON.stringify(rt)}`);
      assert.ok(rt.impOk, `书签导入应成功：${JSON.stringify(rt)}`);
      assert.equal(rt.chain.aRoot, null, '书签父组A 应回到顶层分组');
      assert.ok(rt.chain.bParentIsA, `书签子组B 的上级应为书签父组A：${JSON.stringify(rt.chain)}`);
      assert.ok(rt.chain.cParentIsB, `书签孙组C 的上级应为书签子组B：${JSON.stringify(rt.chain)}`);
      assert.deepEqual(rt.flatNames, [], `不应出现「A / B」拼接名分组：${rt.flatNames.join('|')}`);
      assert.ok(rt.bItems.includes('https://example.com/bookmark-child'), `子组书签应回到书签子组B：${JSON.stringify(rt.bItems)}`);
      assert.ok(rt.cItems.includes('https://example.com/bookmark-grand'), `孙组书签应回到书签孙组C：${JSON.stringify(rt.cItems)}`);
      ok('书签导出 → 替换导入往返：多级分组层级（父 → 子 → 孙）与条目归属完整保留', `导出 ${rt.expAdded} 条 / 导入 ${rt.impAdded} 条`);
    }
  }

  console.log(`\n全部 E2E 步骤通过：${passed} 项\n`);
} catch (e) {
  console.error('\nE2E 失败：', e && e.stack ? e.stack : e);
  try {
    if (page && !page.isClosed()) {
      const st = await drawerState(page);
      console.error('drawer state:', st);
      console.error('drawer toast:', await drawerText(page, '#zkToast').catch(() => null));
      await page.screenshot({ path: path.join(SHOTS, '_failure-page.png') });
    }
    if (options && !options.isClosed()) {
      console.error('options toast:', await options.locator('#toastRoot').innerText().catch(() => null));
      await options.screenshot({ path: path.join(SHOTS, '_failure-options.png') });
    }
    if (sw) {
      const s = await sw.evaluate(async () => {
        try {
          const s = await globalThis.__zk.getSettings();
          const st = await globalThis.__zk.buildState();
          return { settings: { viewMode: s.viewMode, pendingSync: s.pendingSync, externalDir: s.externalDir, rev: s.rev }, session: globalThis.__zk.getPublicSession(s), stats: st.stats, itemTitles: st.items.map((i) => ({ t: i.title, s: i.secret, l: !!i.locked, g: i.groupId })) };
        } catch (err) { return { err: String(err) }; }
      });
      console.error('sw state:', JSON.stringify(s, null, 2));
    }
  } catch (err) { console.error('dump failed', err); }
  process.exitCode = 1;
} finally {
  try { if (context) await context.close(); } catch {}
  fs.rmSync(userDataDir, { recursive: true, force: true });
}
