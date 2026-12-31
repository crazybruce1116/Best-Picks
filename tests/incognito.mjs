// 上上签 · 无痕模式端到端测试
// 验证：manifest incognito=split；无痕窗口可打开抽屉、截图、收藏；无痕实例与普通窗口数据/设置完全隔离；
// 关闭无痕窗口后无痕数据清除；普通窗口数据不受影响。
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { bilibiliHtml, githubHtml } from './pages.mjs';

const require = createRequire(import.meta.url);
const { chromium } = require('/Users/chao/.npm/_npx/e41f203b7505f1fb/node_modules/playwright');

const ROOT = path.resolve('.');
const SRC = path.join(ROOT, 'zangke');
const EXT = path.join(ROOT, 'tests/.tmp-ext-incog');
const SHOTS = path.join(ROOT, 'assets/screenshots');
fs.mkdirSync(SHOTS, { recursive: true });

// 生成测试用扩展副本（独立目录，扩展 ID 与 e2e 不同）：追加 <all_urls> 模拟 activeTab，并注入测试钩子
fs.rmSync(EXT, { recursive: true, force: true });
fs.cpSync(SRC, EXT, { recursive: true });
{
  const mp = path.join(EXT, 'manifest.json');
  const m = JSON.parse(fs.readFileSync(mp, 'utf8'));
  m.host_permissions = ['<all_urls>'];
  fs.writeFileSync(mp, JSON.stringify(m, null, 2));
  const bp = path.join(EXT, 'background.js');
  let bg = fs.readFileSync(bp, 'utf8');
  bg += '\n// test-only hooks\nglobalThis.__zk = { handleActionClick, handleMessage, captureShot, session, lockNow, scheduleLockTimer, buildState, getSettings, getPublicSession };\n';
  fs.writeFileSync(bp, bg);
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zangke-incog-e2e-'));
let context;
let passed = 0;

function ok(name, extra = '') {
  passed++;
  console.log(`  ✓ ${name}${extra ? ' — ' + extra : ''}`);
}
function section(name) {
  console.log(`\n== ${name} ==`);
}

async function isIncogSw(w) {
  // 已关闭的无痕窗口可能留下失效的 worker 句柄：evaluate 会一直挂起，必须加超时
  try {
    return await Promise.race([
      w.evaluate(() => !!chrome.extension.inIncognitoContext),
      wait(1500).then(() => null)
    ]);
  } catch { return null; }
}
async function findSw(wantIncognito, timeout = 25000) {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    for (const w of context.serviceWorkers()) {
      if ((await isIncogSw(w)) === wantIncognito) return w;
    }
    await wait(250);
  }
  return null;
}
async function drawerState(p) {
  return p.evaluate(() => {
    const h = document.querySelector('#zangke-drawer-root');
    if (!h || !h.shadowRoot) return { exists: false };
    const root = h.shadowRoot;
    const r = root.querySelector('.zk-root');
    return {
      exists: true,
      open: r && r.dataset.open === 'true',
      listText: (root.querySelector('#zkList') || {}).innerText || '',
      incogBadge: !root.querySelector('#zkIncogBadge').hidden,
      incogNote: !root.querySelector('#zkIncogNote').hidden,
      foot: (root.querySelector('#zkFootLeft') || {}).innerText || ''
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
    const s = h && h.shadowRoot && h.shadowRoot.querySelector('#zkCollectGroup');
    return root && root.dataset.open === 'true' && s && s.options.length > 0;
  }, null, { timeout: 8000 });
  await wait(450);
}
// 用指定实例（普通 / 无痕）的后台，对当前活动标签页触发“点击图标”
async function openOn(p, sw) {
  await p.bringToFront();
  await wait(250);
  const tab = await sw.evaluate(async () => {
    const [t] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
    return t ? { id: t.id, windowId: t.windowId, url: t.url } : null;
  });
  assert.ok(tab, '找不到当前活动标签页');
  await sw.evaluate(async (tab) => { await globalThis.__zk.handleActionClick(tab); }, tab);
  await waitDrawerOpen(p);
  return tab;
}
async function saveCurrent(p) {
  await p.locator('#zkSaveBtn').click();
  await p.waitForFunction(() => {
    const h = document.querySelector('#zangke-drawer-root');
    const t = h && h.shadowRoot && h.shadowRoot.querySelector('#zkToast');
    return t && !t.hidden && t.classList.contains('is-show') && /已收藏|已更新|失败|错误/.test(t.innerText);
  }, null, { timeout: 15000 });
  const msg = await drawerText(p, '#zkToast');
  await wait(350);
  return msg;
}

try {
  section('启动与开启无痕权限');
  context = await chromium.launchPersistentContext(userDataDir, {
    headless: true,
    channel: 'chromium',
    args: [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`],
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 1
  });
  let sw = context.serviceWorkers()[0] || await context.waitForEvent('serviceworker', { timeout: 20000 });
  const extId = new URL(sw.url()).host;
  const extBase = `chrome-extension://${extId}`;
  ok('Service Worker 已启动', extId);
  assert.equal(await sw.evaluate(() => chrome.runtime.getManifest().incognito), 'split', 'manifest 应声明 incognito: split');
  ok('manifest 声明 incognito: split（无痕实例独立进程 + 独立内存存储）');

  await context.route('https://github.com/**', (r) => r.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: githubHtml }));

  // 普通窗口的初始状态
  let normalOpt = await context.newPage();
  await normalOpt.goto(`${extBase}/options.html`);
  await normalOpt.waitForSelector('.panel.is-active h1');
  await wait(500);
  assert.equal(await normalOpt.locator('#topIncogBadge').evaluate((n) => n.hidden), true);
  assert.equal(await normalOpt.locator('#incogBanner').evaluate((n) => n.hidden), true);
  assert.equal(await normalOpt.locator('#incogMode').innerText(), '普通模式');
  assert.ok(/未允许/.test(await normalOpt.locator('#incogAllowed').innerText()), '未开启无痕权限时应显示未允许');
  ok('普通实例：设置页无无痕横幅，关于页提示“未允许”');

  // 普通窗口先收藏一条（用于对比隔离）
  await normalOpt.goto('https://github.com/normal/keep');
  await wait(400);
  const normalAdd = await sw.evaluate(async () => {
    const r = await globalThis.__zk.handleMessage({
      type: 'ZANGKE_ADD',
      payload: { url: 'https://github.com/normal/keep', title: '普通窗口的收藏', description: '', groupId: 'default' }
    });
    return { ok: r.ok, total: r.state.stats.total };
  });
  assert.equal(normalAdd.ok, true);
  assert.equal(normalAdd.total, 1);
  ok('普通实例先收藏 1 条', '普通窗口的收藏');

  // 通过 chrome://extensions 的开发者接口开启“在无痕模式下启用”
  // （命令行 --load-extension 加载的扩展在切换后会被短暂禁用，再 setEnabled(true) 恢复）
  const extPage = await context.newPage();
  await extPage.goto(`chrome://extensions/?id=${extId}`);
  await wait(1000);
  await extPage.evaluate(async (id) => {
    await chrome.developerPrivate.updateExtensionConfiguration({ extensionId: id, incognitoAccess: true });
  }, extId);
  await wait(1200);
  await extPage.evaluate(async (id) => { await chrome.management.setEnabled(id, true); }, extId);
  await wait(1500);
  sw = await findSw(false, 15000);
  assert.ok(sw, '开启无痕后普通后台未恢复');
  const allowed = await sw.evaluate(() => new Promise((r) => chrome.extension.isAllowedIncognitoAccess((v) => r(!!v))));
  assert.equal(allowed, true);
  ok('已开启“在无痕模式下启用”', 'isAllowedIncognitoAccess = true');
  await extPage.close();
  await normalOpt.close();
  // 扩展重载后旧页面失效，重新打开普通实例的设置页
  normalOpt = await context.newPage();
  await normalOpt.goto(`${extBase}/options.html`);
  await normalOpt.waitForSelector('.panel.is-active h1');
  await wait(500);
  assert.ok(/已允许/.test(await normalOpt.locator('#incogAllowed').innerText()));
  assert.equal(await normalOpt.locator('#incogMode').innerText(), '普通模式');
  ok('普通实例关于页更新为“已允许”');

  section('无痕窗口：抽屉、缩略图、收藏');
  const beforePages = new Set(context.pages());
  await sw.evaluate(async () => { await chrome.windows.create({ url: 'about:blank', incognito: true }); });
  await wait(1500);
  const incogPage = context.pages().find((p) => !beforePages.has(p));
  assert.ok(incogPage, '未找到无痕窗口页面');
  await incogPage.route('https://www.bilibili.com/**', (r) => r.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: bilibiliHtml }));
  await incogPage.goto('https://www.bilibili.com/video/BV1incognito');
  await wait(500);
  assert.ok((await incogPage.title()).includes('AI 教程'));
  ok('无痕窗口已打开模拟页面', await incogPage.title());

  // 在无痕窗口里打开设置页（确认运行在无痕进程），并唤醒无痕后台
  const swIncogWait = context.waitForEvent('serviceworker', { timeout: 15000 }).catch(() => null);
  await incogPage.goto(`${extBase}/options.html`);
  await incogPage.waitForSelector('.panel.is-active h1');
  assert.equal(await incogPage.evaluate(() => chrome.extension.inIncognitoContext), true);
  await swIncogWait;
  const swIncog = await findSw(true, 15000);
  assert.ok(swIncog, '未找到无痕实例的 Service Worker');
  ok('无痕窗口内运行独立的扩展进程', 'inIncognitoContext = true');

  await wait(600);
  assert.equal(await incogPage.locator('#topIncogBadge').evaluate((n) => n.hidden), false);
  assert.equal(await incogPage.locator('#incogBanner').evaluate((n) => n.hidden), false);
  assert.ok((await incogPage.locator('#incogMode').innerText()).includes('无痕模式'));
  assert.ok(/已允许/.test(await incogPage.locator('#incogAllowed').innerText()));
  assert.equal(Number(await incogPage.locator('#statTotal').innerText()), 0, '无痕实例不应看到普通窗口的收藏');
  assert.equal(Number(await incogPage.locator('#statSecret').innerText()), 0);
  assert.ok((await incogPage.locator('#incogBanner').innerText()).includes('关闭无痕窗口'));
  ok('无痕设置页：顶部“无痕模式”徽标 + 说明横幅，统计为 0（数据隔离）');
  await incogPage.screenshot({ path: path.join(SHOTS, '12-options-incognito.png') });
  await incogPage.locator('.nav-item[data-section="about"]').click();
  await wait(350);
  const aboutText = await incogPage.locator('#incogInfo').innerText();
  assert.ok(aboutText.includes('无痕模式（独立、仅内存）') && aboutText.includes('已允许'), aboutText);
  ok('无痕实例关于页“无痕模式”状态正确');
  await incogPage.screenshot({ path: path.join(SHOTS, '14-options-incognito-about.png') });

  // 回到模拟页面，用无痕后台触发抽屉
  await incogPage.goto('https://www.bilibili.com/video/BV1incognito');
  await wait(500);
  const incogTab = await openOn(incogPage, swIncog);
  assert.equal(incogTab.url, 'https://www.bilibili.com/video/BV1incognito');
  let st = await drawerState(incogPage);
  assert.equal(st.exists, true);
  assert.equal(st.open, true);
  assert.equal(st.incogBadge, true, '抽屉顶栏应显示“无痕”徽标');
  assert.equal(st.incogNote, true, '抽屉内应显示无痕会话说明');
  assert.ok(st.foot.includes('无痕') && st.foot.includes('关闭后清除'), `页脚：${st.foot}`);
  const preview = await incogPage.evaluate(() => {
    const root = document.querySelector('#zangke-drawer-root').shadowRoot;
    const img = root.querySelector('#zkCapThumb img');
    return {
      title: root.querySelector('#zkCapTitle').innerText,
      tags: root.querySelector('#zkCapTags').innerText,
      src: img ? img.src.slice(0, 22) : '',
      w: img ? img.naturalWidth : 0,
      h: img ? img.naturalHeight : 0
    };
  });
  assert.ok(preview.title.includes('AI 教程'), `预览标题：${preview.title}`);
  assert.ok(preview.tags.includes('bilibili'), `自动标签：${preview.tags}`);
  assert.ok(preview.src.startsWith('data:image/webp'), `缩略图应为 webp：${preview.src}`);
  assert.equal(preview.w, 400);
  assert.equal(preview.h, 225);
  ok('无痕抽屉：打开正常，captureVisibleTab 预抓取 16:9 缩略图成功', `400×225 webp · 标签 ${preview.tags.replace(/\n/g, ' / ')}`);
  await incogPage.screenshot({ path: path.join(SHOTS, '13-incognito-drawer.png') });

  const incogMsg = await saveCurrent(incogPage);
  assert.ok(incogMsg.includes('已收藏'), incogMsg);
  assert.ok((await drawerText(incogPage, '#zkList')).includes('AI 教程'));
  assert.ok((await drawerText(incogPage, '#zkTagbar')).includes('bilibili'));
  ok('无痕窗口收藏成功并自动打标签分区', 'bilibili');

  // 在无痕抽屉切换为列表视图（验证偏好设置不会串到普通实例）
  await incogPage.locator('#zkViewSeg button[data-view="list"]').click();
  await wait(350);
  assert.ok((await incogPage.locator('.zk-row').count()) >= 1);
  ok('无痕窗口内切换列表视图');

  // 无痕实例设置独立的主密码（验证不会写入普通实例的 master 配置）
  const setup = await swIncog.evaluate(async () => {
    const r = await globalThis.__zk.handleMessage({ type: 'ZANGKE_SETUP_MASTER', password: 'Incognito#2026!Vault' });
    return { ok: r.ok, session: r.session, err: r.error };
  });
  assert.equal(setup.ok, true, `无痕实例设置主密码失败：${JSON.stringify(setup)}`);
  assert.equal(setup.session.hasMaster, true);
  ok('无痕实例可独立启用加密保险箱（主密码只属于本次无痕会话）');

  section('数据与设置隔离');
  const normalState = await sw.evaluate(async () => {
    const s = await globalThis.__zk.buildState();
    return { total: s.stats.total, secret: s.stats.secret, incognito: s.incognito, hasMaster: s.session.hasMaster, viewMode: s.settings.viewMode, titles: s.items.map((i) => i.title) };
  });
  const incogState = await swIncog.evaluate(async () => {
    const s = await globalThis.__zk.buildState();
    return { total: s.stats.total, secret: s.stats.secret, incognito: s.incognito, hasMaster: s.session.hasMaster, viewMode: s.settings.viewMode, titles: s.items.map((i) => i.title) };
  });
  assert.equal(normalState.incognito, false);
  assert.equal(incogState.incognito, true);
  assert.equal(normalState.total, 1, '普通实例条目数不应受无痕实例影响');
  assert.deepEqual(normalState.titles, ['普通窗口的收藏']);
  assert.equal(normalState.hasMaster, false, '无痕实例设置主密码不应影响普通实例');
  assert.equal(normalState.viewMode, 'card', '无痕实例切换视图不应影响普通实例');
  assert.equal(incogState.total, 1);
  assert.deepEqual(incogState.titles, ['AI 教程：从零构建你的第一个大模型应用']);
  assert.equal(incogState.hasMaster, true);
  assert.equal(incogState.viewMode, 'list');
  ok('条目隔离：普通 1 条 / 无痕 1 条，互不可见');
  ok('设置隔离：无痕实例的主密码配置、视图偏好未写入普通实例');

  // 标签隔离：无痕实例创建的标签普通实例不可见（反向亦然）
  const tagIso = await swIncog.evaluate(async () => {
    const r = await globalThis.__zk.handleMessage({ type: 'ZANGKE_TAG_UPSERT', name: 'IncognitoTag' });
    return { ok: r.ok, error: r.error };
  });
  assert.equal(tagIso.ok, true, `无痕实例创建标签失败：${JSON.stringify(tagIso)}`);
  const normalTagsAfter = await sw.evaluate(async () => {
    const st = await globalThis.__zk.buildState();
    return st.tags.map((t) => t.name);
  });
  assert.ok(!normalTagsAfter.includes('IncognitoTag'), `无痕标签不应出现在普通实例：${normalTagsAfter.join('|')}`);
  const normalTagRes = await sw.evaluate(async () => {
    const r = await globalThis.__zk.handleMessage({ type: 'ZANGKE_TAG_UPSERT', name: 'NormalTag' });
    if (!r.ok) return { ok: false, error: r.error };
    const d = await globalThis.__zk.handleMessage({ type: 'ZANGKE_TAG_DELETE', id: r.tag.id });
    return { ok: !!(d && d.ok) };
  });
  assert.equal(normalTagRes.ok, true, '普通实例创建/删除标签应正常');
  const incogTagsAfter = await swIncog.evaluate(async () => {
    const st = await globalThis.__zk.buildState();
    return st.tags.map((t) => t.name);
  });
  assert.ok(!incogTagsAfter.includes('NormalTag'), `普通实例标签不应出现在无痕实例：${incogTagsAfter.join('|')}`);
  assert.ok(incogTagsAfter.includes('IncognitoTag'), '无痕实例创建的标签应仍在');
  ok('标签隔离：无痕与普通实例的自定义标签互不可见');

  const storageCheck = await sw.evaluate(async () => {
    const local = await chrome.storage.local.get(null);
    const sess = await chrome.storage.session.get(null);
    return { localKeys: Object.keys(local), sessKeys: Object.keys(sess), localSettings: JSON.stringify(local.zk_settings_v1 || {}) };
  });
  assert.ok(!storageCheck.sessKeys.includes('zk_settings_v1'), '普通实例的 session 存储不应出现无痕设置');
  assert.ok(!storageCheck.localSettings.includes('"master"') || storageCheck.localSettings.includes('"master":null'), '普通实例的 storage.local 不应有无痕主密码配置');
  assert.ok(!storageCheck.localSettings.includes('"viewMode":"list"'), '普通实例的 storage.local 视图偏好不应被无痕实例改写');
  ok('落盘检查：无痕设置只写入无痕实例的独立 IndexedDB，未进入普通 storage', `普通 local 键：${storageCheck.localKeys.join(', ')}`);

  // 普通窗口的抽屉仍正常且不显示无痕标识
  await normalOpt.goto('https://github.com/normal/keep');
  await wait(400);
  await openOn(normalOpt, sw);
  st = await drawerState(normalOpt);
  assert.equal(st.open, true);
  assert.equal(st.incogBadge, false);
  assert.equal(st.incogNote, false);
  assert.ok(st.foot.includes('本地 1 条'), `普通页脚：${st.foot}`);
  ok('普通窗口抽屉不受影响：无“无痕”标识，页脚显示本地 1 条');

  section('关闭无痕窗口后无痕数据清除');
  // 关闭无痕窗口（最后一个无痕窗口关闭后 Chrome 会销毁无痕 profile 及其内存存储）
  await Promise.race([incogPage.close({ runBeforeUnload: false }).catch(() => {}), wait(4000)]);
  await wait(1500);
  console.log('  · 无痕窗口已关闭，重新打开新的无痕窗口…');
  const beforePages2 = new Set(context.pages());
  await sw.evaluate(async () => { await chrome.windows.create({ url: 'about:blank', incognito: true }); });
  await wait(1800);
  const incogPage2 = context.pages().find((p) => !beforePages2.has(p));
  assert.ok(incogPage2, '未找到新的无痕窗口');
  console.log('  · 新无痕窗口页面已出现，导航到设置页…');
  await incogPage2.goto(`${extBase}/options.html`, { timeout: 15000 });
  await incogPage2.waitForSelector('.panel.is-active h1', { timeout: 15000 });
  console.log('  · 设置页已加载，等待无痕后台…');
  assert.equal(await incogPage2.evaluate(() => chrome.extension.inIncognitoContext), true);
  const swIncog2 = await findSw(true, 15000);
  console.log('  · 无痕后台:', swIncog2 ? '已就绪' : '未找到');
  assert.ok(swIncog2);
  await wait(600);
  const afterState = await swIncog2.evaluate(async () => {
    const s = await globalThis.__zk.buildState();
    return { total: s.stats.total, hasMaster: s.session.hasMaster, viewMode: s.settings.viewMode, incognito: s.incognito, tags: s.tags.length };
  });
  const cleared = afterState.total === 0 && afterState.hasMaster === false && afterState.viewMode === 'card' && afterState.tags === 0;
  ok('新的无痕窗口是无痕会话的起点：数据是否清空', cleared ? '已清空（收藏 0、无主密码、默认视图、标签 0）' : `未清空：${JSON.stringify(afterState)}`);
  assert.equal(cleared, true, `关闭无痕窗口后无痕数据应清除：${JSON.stringify(afterState)}`);
  await incogPage2.screenshot({ path: path.join(SHOTS, '15-incognito-new-session.png') });

  // 普通实例数据完好
  const finalNormal = await sw.evaluate(async () => {
    const s = await globalThis.__zk.buildState();
    return { total: s.stats.total, titles: s.items.map((i) => i.title) };
  });
  assert.equal(finalNormal.total, 1);
  assert.deepEqual(finalNormal.titles, ['普通窗口的收藏']);
  ok('普通实例数据完好无损', '普通窗口的收藏 ×1');

  console.log(`\n无痕模式测试全部通过：${passed} 项`);
} catch (e) {
  console.error('\n无痕测试失败：', e);
  try {
    for (const p of context.pages()) {
      const name = p.url().includes('bilibili') ? 'incog-page' : p.url().includes('options') ? 'options' : 'other';
      await p.screenshot({ path: path.join(SHOTS, `_failure-incog-${name}.png`) }).catch(() => {});
    }
  } catch {}
  process.exitCode = 1;
} finally {
  await context?.close().catch(() => {});
  fs.rmSync(userDataDir, { recursive: true, force: true });
}
