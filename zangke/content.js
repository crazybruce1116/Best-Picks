// 上上签 · 抽屉 UI（注入到页面，Shadow DOM 隔离）
(() => {
  'use strict';
  if (window.__zangkeInjected) return;
  window.__zangkeInjected = true;

  // -------------------------------------------------------------------------
  // 图标（全部静态内联 SVG）
  // -------------------------------------------------------------------------
  const PATHS = {
    bookmark: '<path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"/>',
    lock: '<rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
    unlock: '<rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 9.9-1"/>',
    shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="M9 12l2 2 4-4"/>',
    gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>',
    x: '<path d="M18 6L6 18M6 6l12 12"/>',
    search: '<circle cx="11" cy="11" r="8"/><path d="M21 21l-4.3-4.3"/>',
    grid: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
    list: '<path d="M8 6h13M8 12h13M8 18h13"/><circle cx="3.5" cy="6" r="1"/><circle cx="3.5" cy="12" r="1"/><circle cx="3.5" cy="18" r="1"/>',
    trash: '<path d="M3 6h18M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6M10 11v6M14 11v6"/>',
    edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4z"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    check: '<path d="M20 6L9 17l-5-5"/>',
    alert: '<path d="M10.3 3.9L1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/><path d="M12 9v4M12 17h.01"/>',
    folder: '<path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/>',
    key: '<circle cx="7.5" cy="15.5" r="5.5"/><path d="M11.5 11.5L21 2M17 6l3 3M14 9l2 2"/>',
    sparkles: '<path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z"/><path d="M19 15l.9 2.1L22 18l-2.1.9L19 21l-.9-2.1L16 18l2.1-.9z"/>',
    chevron: '<path d="M6 9l6 6 6-6"/>',
    layers: '<path d="M12 2l9 5-9 5-9-5 9-5z"/><path d="M3 12l9 5 9-5"/><path d="M3 17l9 5 9-5"/>',
    heart: '<path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.6l-1-1a5.5 5.5 0 0 0-7.8 7.8l1 1L12 21.2l7.8-7.8 1-1a5.5 5.5 0 0 0 0-7.8z"/>',
    back: '<path d="M19 12H5M12 19l-7-7 7-7"/>',
    copy: '<rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>'
  };

  function svg(name, size = 16) {
    const p = PATHS[name] || PATHS.bookmark;
    return `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;
  }

  // 品牌图标（0.11.0 起使用 icons/icon128.png，与工具栏图标同源）
  const LOGO_SVG = `<img src="${chrome.runtime.getURL('icons/icon128.png')}" alt="上上签" draggable="false">`;

  // -------------------------------------------------------------------------
  // 打赏（0.13.5 新增；0.13.6 三等级徽标；0.13.7 收款码集成 + 轻凭证确认；0.13.8 仅支付宝）
  // 0.13.8：只保留支付宝收款码（icons/tip-alipay.png，已内置）——PayPal 与
  // 「打开支付宝收款页」按钮均已移除：qr.alipay.com 链接是给手机扫码用的，
  // 桌面浏览器直接打开只会跳到支付宝下载页，所以只展示收款码本身。
  // TODO(开发者)：alipayAccount 为可选的支付宝账号（手机号或邮箱，转账用），
  //   不填时仅展示收款码；填了则额外展示账号 + 复制按钮。
  // -------------------------------------------------------------------------
  // 0.14.3：暂时隐藏打赏入口（用户要求「先去掉、隐藏掉」）——
  //   入口按钮不渲染、打赏视图不可打开、已有徽标不显示；全部打赏代码与历史 settings.tip 数据保留，
  //   以后把 TIP_ENABLED 改回 true 即可恢复。
  const TIP_ENABLED = false;
  const TIP_CONFIG = {
    alipayAccount: 'TODO-你的支付宝账号'
  };
  // 0.13.6：按三档金额定三个等级，图标用 emoji，名称走「荣誉系」
  const TIP_TIERS = [
    { id: 'supporter', tier: '后援团', emoji: '🤝', cny: 6.6, usd: 1, desc: '轻支持，保持更新' },
    { id: 'booster', tier: '超级助力', emoji: '🚀', cny: 18.8, usd: 3, desc: '最多人选，动力加倍', hot: true },
    { id: 'legend', tier: '榜一大佬', emoji: '👑', cny: 66.6, usd: 10, desc: '深度支持，功能优先响应' }
  ];
  // 0.13.7：确认改为「账单订单号后 4 位」轻凭证（防「没打赏也点亮徽标」）；
  // 0.14.2：支付宝账单详情里显示的是「订单号」（28 位，即交易号），文案统一改为「订单号」
  // 确认之后仍全自动：写身份 → 点亮徽标 → 感谢页 → 自动返回主界面
  const TIP_AUTO_CLOSE_DELAY = 5000;

  // -------------------------------------------------------------------------
  // 样式（Tailwind UI 风格 · 深色玻璃质感）
  // -------------------------------------------------------------------------
  const CSS = `
:host { all: initial; }
.zk-root, .zk-root * { box-sizing: border-box; }
.zk-root [hidden] { display: none !important; }
.zk-root {
  --zk-bg: #F8F6F0;
  --zk-panel: #FBF9F4;
  --zk-card: #FFFDF9;
  --zk-line: rgba(24, 74, 60, 0.14);
  --zk-line-strong: rgba(24, 74, 60, 0.26);
  --zk-emerald: #184A3C;
  --zk-emerald-deep: #113629;
  --zk-emerald-soft: #DFEAE4;
  --zk-gold: #C9A86C;
  --zk-gold-soft: #F1E6CE;
  --zk-gold-ink: #7A5F2A;
  --zk-text: #17352C;
  --zk-text-strong: #0F2A22;
  --zk-muted: #55705F;
  --zk-faint: #83948A;
  --zk-rose: #A8402C;
  --zk-green: #2F6B4F;
  position: absolute; inset: 0; pointer-events: none;
  font-family: "Inter", ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", sans-serif;
  font-size: 13px; line-height: 1.5; color: var(--zk-text);
  -webkit-font-smoothing: antialiased; text-rendering: optimizeLegibility;
  text-align: left;
}
.zk-root button, .zk-root input, .zk-root select, .zk-root textarea { font: inherit; color: inherit; margin: 0; letter-spacing: normal; text-transform: none; }
.zk-root button { -webkit-tap-highlight-color: transparent; }
.zk-panel {
  position: fixed; top: 0; right: 0; bottom: 0; width: 584px; max-width: 96vw;
  display: flex; flex-direction: column; pointer-events: auto; overflow: hidden;
  background: linear-gradient(180deg, #FCFAF5 0%, #F8F6F0 100%);
  border-left: 1px solid rgba(201, 168, 108, 0.55);
  border-radius: 22px 0 0 22px;
  box-shadow: -24px 0 70px rgba(24, 74, 60, 0.22), -2px 0 0 rgba(255, 255, 255, 0.75);
  --zk-side-w: 146px;
  transform: translateX(105%);
  transition: transform .34s cubic-bezier(.32,.72,0,1);
  will-change: transform; outline: none;
}
.zk-root[data-open="true"] .zk-panel { transform: translateX(0); }
.zk-glow {
  position: absolute; inset: 0; pointer-events: none; z-index: 0;
  background:
    radial-gradient(520px 260px at 90% -8%, rgba(201, 168, 108, 0.22), transparent 70%),
    radial-gradient(380px 240px at -12% 102%, rgba(24, 74, 60, 0.08), transparent 70%);
}
.zk-head {
  position: relative; z-index: 2; display: flex; align-items: center; justify-content: space-between; gap: 8px;
  padding: 15px 14px 12px 18px; border-bottom: 1px solid var(--zk-line); flex: none;
}
.zk-brand { display: flex; align-items: center; gap: 11px; min-width: 0; }
.zk-logo {
  width: 38px; height: 38px; border-radius: 11px; overflow: hidden; display: grid; place-items: center; flex: none;
  background: var(--zk-emerald);
  box-shadow: inset 0 0 0 1px rgba(201, 168, 108, 0.55), 0 8px 18px rgba(24, 74, 60, 0.28);
}
.zk-logo img { width: 100%; height: 100%; display: block; object-fit: cover; }
.zk-logo svg { width: 22px; height: 22px; display: block; }
.zk-name { font-size: 16px; font-weight: 700; letter-spacing: 0.04em; color: var(--zk-text-strong); display: flex; align-items: center; gap: 6px; white-space: nowrap; line-height: 1.2; }
.zk-ver { font-size: 10px; font-weight: 700; letter-spacing: 0.02em; color: var(--zk-gold-ink); background: rgba(201, 168, 108, 0.2); border: 1px solid rgba(201, 168, 108, 0.5); padding: 1px 6px; border-radius: 999px; }
.zk-incog { font-size: 10px; font-weight: 700; color: var(--zk-muted); background: rgba(24, 74, 60, 0.08); border: 1px solid var(--zk-line-strong); padding: 1px 6px; border-radius: 999px; letter-spacing: .04em; }
.zk-incog[hidden] { display: none; }
.zk-sub { font-size: 11px; color: var(--zk-faint); margin-top: 2px; white-space: nowrap; }
.zk-head-actions { display: flex; align-items: center; gap: 5px; flex: none; }
.zk-pill {
  display: inline-flex; align-items: center; gap: 5px; height: 28px; padding: 0 9px; border-radius: 999px;
  border: 1px solid var(--zk-line-strong); background: #FFFDF9; color: var(--zk-muted);
  font-size: 11px; font-weight: 600; cursor: pointer; white-space: nowrap; transition: all .18s;
}
.zk-pill:hover { border-color: var(--zk-gold); color: var(--zk-emerald-deep); background: #FFFFFF; }
.zk-pill svg { width: 13px; height: 13px; flex: none; }
.zk-pill.is-locked { color: var(--zk-gold-ink); border-color: rgba(201, 168, 108, 0.65); background: var(--zk-gold-soft); }
.zk-pill.is-locked:hover { color: #5C4519; background: #EBD9B5; }
.zk-pill.is-unlocked { color: var(--zk-green); border-color: rgba(47, 107, 79, 0.45); background: rgba(47, 107, 79, 0.1); }
.zk-pill.is-unlocked:hover { color: #1F5A40; background: rgba(47, 107, 79, 0.16); }
.zk-iconbtn {
  width: 30px; height: 30px; border-radius: 9px; display: grid; place-items: center; flex: none;
  border: 1px solid transparent; background: transparent; color: var(--zk-muted); cursor: pointer; transition: all .18s;
}
.zk-iconbtn:hover { background: rgba(24, 74, 60, 0.08); color: var(--zk-emerald-deep); border-color: var(--zk-line); }
.zk-iconbtn svg { width: 16px; height: 16px; }

.zk-body { position: relative; z-index: 1; display: flex; flex: 1 1 auto; min-height: 0; min-width: 0; }

.zk-side {
  flex: 0 0 var(--zk-side-w); width: var(--zk-side-w); display: flex; flex-direction: column; min-height: 0; min-width: 0;
  border-right: 1px solid var(--zk-line); background: rgba(239, 235, 224, 0.55);
}
.zk-resizer {
  position: relative; z-index: 3; flex: 0 0 6px; width: 6px; margin: 0 -3px;
  cursor: col-resize; touch-action: none; outline: none;
}
.zk-resizer::before {
  content: ''; position: absolute; left: 2px; top: 0; bottom: 0; width: 2px; border-radius: 2px;
  background: transparent; transition: background .16s;
}
.zk-resizer:hover::before, .zk-resizer:focus-visible::before, .zk-panel.is-resizing .zk-resizer::before {
  background: var(--zk-gold);
}
.zk-panel.is-resizing { user-select: none; -webkit-user-select: none; cursor: col-resize; }
.zk-side-head { display: flex; align-items: center; justify-content: space-between; padding: 12px 8px 6px 14px; flex: none; }
.zk-side-title { font-size: 10px; font-weight: 700; letter-spacing: .08em; text-transform: uppercase; color: var(--zk-gold-ink); }
.zk-side-add {
  width: 22px; height: 22px; border-radius: 7px; border: 1px solid transparent; background: transparent;
  color: var(--zk-muted); display: grid; place-items: center; cursor: pointer; padding: 0; transition: all .15s;
}
.zk-side-add:hover { background: #FFFDF9; color: var(--zk-emerald-deep); border-color: rgba(201, 168, 108, 0.55); }
.zk-side-add svg { width: 12px; height: 12px; }
.zk-side-list {
  flex: 1 1 auto; min-height: 0; overflow-y: auto; overflow-x: hidden; padding: 2px 8px 14px;
  scrollbar-width: thin; scrollbar-color: rgba(24, 74, 60, 0.25) transparent;
}
.zk-side-list::-webkit-scrollbar { width: 6px; }
.zk-side-list::-webkit-scrollbar-thumb { background: rgba(24, 74, 60, 0.24); border-radius: 999px; }
.zk-side-item {
  display: flex; align-items: center; gap: 6px; width: 100%; min-width: 0; height: 30px; padding: 0 7px;
  border-radius: 8px; border: 1px solid transparent; background: transparent; color: var(--zk-muted);
  font-size: 12px; font-weight: 600; cursor: pointer; text-align: left; transition: all .15s; outline: none;
}
.zk-side-item:hover { background: rgba(255, 253, 249, 0.9); color: var(--zk-emerald-deep); }
.zk-side-item:focus-visible { border-color: var(--zk-gold); }
.zk-side-item.is-active { background: var(--zk-emerald-soft); color: var(--zk-emerald-deep); border-color: rgba(201, 168, 108, 0.6); box-shadow: inset 3px 0 0 var(--zk-gold); }
.zk-side-item > svg { width: 13px; height: 13px; flex: none; opacity: .85; }
.zk-side-name { flex: 1 1 auto; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.zk-side-count {
  font-size: 10px; font-weight: 700; color: var(--zk-faint); background: rgba(24, 74, 60, 0.08);
  padding: 0 5px; border-radius: 999px; flex: none; line-height: 16px; min-width: 18px; text-align: center;
}
.zk-side-item.is-active .zk-side-count { color: var(--zk-emerald); background: rgba(201, 168, 108, 0.28); }
.zk-side-item.is-encrypted { color: var(--zk-gold-ink); }
.zk-side-item.is-encrypted:hover { color: #5C4519; background: rgba(201, 168, 108, 0.16); }
.zk-side-item.is-encrypted.is-active { color: #5C4519; background: var(--zk-gold-soft); border-color: rgba(201, 168, 108, 0.7); box-shadow: inset 3px 0 0 var(--zk-gold); }
.zk-side-item.is-encrypted.is-active .zk-side-count { color: #5C4519; background: rgba(201, 168, 108, 0.35); }
.zk-side-enc {
  width: 20px; height: 24px; flex: none; display: grid; place-items: center; border: none;
  background: transparent; color: var(--zk-faint); border-radius: 6px; cursor: pointer; padding: 0;
  opacity: 0; transition: all .15s;
}
.zk-side-group:hover .zk-side-enc, .zk-side-enc:focus-visible { opacity: 1; }
.zk-side-enc:hover { color: var(--zk-gold-ink); background: rgba(201, 168, 108, 0.22); }
.zk-side-enc.is-on { color: var(--zk-rose); opacity: .9; }
.zk-side-enc.is-on:hover { color: #8A2F1E; background: rgba(168, 64, 44, 0.12); }
.zk-side-enc svg { width: 11px; height: 11px; }
.zk-side-all { margin-bottom: 8px; }
.zk-side-group { display: flex; flex-direction: column; margin-top: 1px; }
.zk-side-item.is-drag-over { border: 1px dashed var(--zk-gold); background: rgba(201, 168, 108, 0.18); box-shadow: inset 0 2px 0 rgba(201, 168, 108, 0.6); }
.zk-side-list.is-dragging .zk-side-item { cursor: grabbing; }
.zk-side-item.is-dragging { opacity: .4; }
.zk-side-grow { display: flex; align-items: center; gap: 1px; min-width: 0; }
.zk-side-grow .zk-side-item { flex: 1 1 auto; width: auto; padding-left: 3px; }
.zk-side-caret {
  width: 17px; height: 26px; flex: none; display: grid; place-items: center; border: none; background: transparent;
  color: var(--zk-faint); cursor: pointer; border-radius: 6px; padding: 0; transition: all .15s;
}
.zk-side-caret:hover { color: var(--zk-emerald-deep); background: rgba(24, 74, 60, 0.08); }
.zk-side-caret svg { width: 11px; height: 11px; transition: transform .16s; }
.zk-side-group.is-collapsed .zk-side-caret svg { transform: rotate(-90deg); }
.zk-side-group.is-leaf .zk-side-caret { visibility: hidden; pointer-events: none; }
.zk-side-pages { display: flex; flex-direction: column; gap: 1px; padding: 1px 0 3px; }
.zk-side-group.is-collapsed .zk-side-pages { display: none; }
.zk-side-page {
  display: flex; align-items: center; gap: 6px; width: 100%; min-width: 0; height: 27px; padding: 0 7px 0 21px;
  border-radius: 7px; border: 1px solid transparent; background: transparent; color: var(--zk-muted);
  font-size: 11.5px; font-weight: 500; cursor: pointer; text-align: left; transition: all .15s; outline: none;
}
.zk-side-page:hover { background: rgba(255, 253, 249, 0.9); color: var(--zk-emerald-deep); }
.zk-side-page:focus-visible { border-color: var(--zk-gold); }
.zk-side-page.is-secret { color: var(--zk-gold-ink); }
.zk-side-page.is-secret:hover { color: #5C4519; }
.zk-side-fav {
  width: 14px; height: 14px; border-radius: 4px; flex: none; display: grid; place-items: center;
  font-size: 8px; font-weight: 800; color: #FBF8F1; background: hsl(var(--h, 160) 34% 30%);
}
.zk-side-fav svg { width: 10px; height: 10px; color: var(--zk-gold-ink); }
.zk-side-page-name { flex: 1 1 auto; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }

/* 0.15.0：分组层级——下级分组缩进、可折叠；拖动提示（插入前 / 后 / 成为下级 / 移到顶层） */
.zk-side-grow { margin-left: calc(var(--zk-depth, 0) * 10px); }
.zk-side-children { display: flex; flex-direction: column; }
.zk-side-group.is-collapsed .zk-side-children { display: none; }
.zk-side-page { padding-left: calc(21px + var(--zk-depth, 0) * 10px); }
.zk-side-addchild {
  width: 18px; height: 24px; flex: none; display: grid; place-items: center; border: none;
  background: transparent; color: var(--zk-faint); border-radius: 6px; cursor: pointer; padding: 0;
  opacity: 0; transition: all .15s;
}
.zk-side-group:hover .zk-side-addchild, .zk-side-addchild:focus-visible { opacity: 1; }
.zk-side-addchild:hover { color: var(--zk-emerald-deep); background: rgba(24, 74, 60, 0.1); }
.zk-side-addchild svg { width: 11px; height: 11px; }
.zk-side-item.is-drop-before {
  box-shadow: inset 0 2px 0 var(--zk-gold); background: rgba(201, 168, 108, 0.14); border-radius: 8px;
}
.zk-side-item.is-drop-after {
  box-shadow: inset 0 -2px 0 var(--zk-gold); background: rgba(201, 168, 108, 0.14); border-radius: 8px;
}
.zk-side-item.is-drop-into {
  border: 1px dashed var(--zk-gold); background: rgba(201, 168, 108, 0.26); color: var(--zk-emerald-deep);
}
.zk-side-list.is-drop-root {
  outline: 1.5px dashed rgba(201, 168, 108, 0.85); outline-offset: -4px; border-radius: 10px;
}
/* 0.15.5：收藏条目拖拽（侧栏页面行 / 主列表卡片与列表行）高亮与排序落点 */
.zk-side-page.is-dragging, .zk-side-item.is-dragging { opacity: .4; }
.zk-side-page.is-drop-before { box-shadow: inset 0 2px 0 var(--zk-gold); background: rgba(201, 168, 108, 0.14); }
.zk-side-page.is-drop-after { box-shadow: inset 0 -2px 0 var(--zk-gold); background: rgba(201, 168, 108, 0.14); }
.zk-side-list.is-dragging .zk-side-page { cursor: grabbing; }
.zk-card.is-dragging, .zk-row.is-dragging { opacity: .45; }
.zk-card.is-drop-before, .zk-card.is-drop-after { outline: 1.5px dashed var(--zk-gold); outline-offset: 2px; }
.zk-card.is-drop-before { box-shadow: inset 3px 0 0 var(--zk-gold); }
.zk-card.is-drop-after { box-shadow: inset -3px 0 0 var(--zk-gold); }
.zk-row.is-drop-before { box-shadow: inset 0 2px 0 var(--zk-gold); }
.zk-row.is-drop-after { box-shadow: inset 0 -2px 0 var(--zk-gold); }

.zk-scroll {
  position: relative; z-index: 1; flex: 1 1 auto; min-height: 0; min-width: 0; overflow-y: auto; overflow-x: hidden;
  padding: 14px 14px 18px; scrollbar-width: thin; scrollbar-color: rgba(24, 74, 60, 0.28) transparent;
  overscroll-behavior: contain;
}
.zk-scroll::-webkit-scrollbar { width: 8px; }
.zk-scroll::-webkit-scrollbar-thumb { background: rgba(24, 74, 60, 0.24); border-radius: 999px; border: 2px solid transparent; background-clip: padding-box; }

.zk-incog-note {
  display: flex; align-items: flex-start; gap: 6px; margin: 0 2px 10px; padding: 7px 9px; border-radius: 10px;
  font-size: 10.5px; line-height: 1.55; color: var(--zk-muted);
  background: rgba(201, 168, 108, 0.12); border: 1px solid rgba(201, 168, 108, 0.45);
}
.zk-incog-note[hidden] { display: none; }
.zk-incog-note svg { width: 12px; height: 12px; flex: none; margin-top: 1px; color: var(--zk-gold-ink); }
.zk-incog-note b { color: var(--zk-emerald-deep); font-weight: 700; }

.zk-capture {
  position: relative; border-radius: 16px; padding: 12px;
  background: linear-gradient(165deg, #FFFFFF 0%, #FCF8EF 100%);
  border: 1px solid rgba(201, 168, 108, 0.5);
  box-shadow: 0 10px 24px rgba(24, 74, 60, 0.1), inset 0 1px 0 rgba(255, 255, 255, 0.8);
}
.zk-cap-top { display: flex; gap: 11px; align-items: flex-start; }
.zk-cap-thumb {
  width: 112px; height: 63px; flex: none; border-radius: 10px; overflow: hidden; position: relative;
  background: var(--zk-emerald-soft); border: 1px solid rgba(24, 74, 60, 0.16);
}
.zk-cap-thumb img, .zk-cap-thumb canvas { width: 100%; height: 100%; object-fit: cover; display: block; }
.zk-cap-fallback {
  position: absolute; inset: 0; display: flex; align-items: center; justify-content: center;
  font-weight: 700; font-size: 22px; color: rgba(255, 255, 255, .9);
  background: linear-gradient(135deg, hsl(var(--h, 160) 32% 34%), #184A3C 92%);
}
.zk-cap-meta { min-width: 0; flex: 1; }
.zk-cap-eyebrow { display: flex; align-items: center; gap: 6px; font-size: 10px; font-weight: 700; letter-spacing: .08em; text-transform: uppercase; color: var(--zk-gold-ink); margin-bottom: 3px; line-height: 1.2; }
.zk-cap-kind { font-size: 9px; font-weight: 700; letter-spacing: .02em; text-transform: none; color: var(--zk-muted); background: rgba(24, 74, 60, 0.07); border: 1px solid var(--zk-line); padding: 0 5px; border-radius: 999px; line-height: 14px; white-space: nowrap; }
.zk-cap-kind[hidden] { display: none; }
.zk-live-dot { width: 6px; height: 6px; border-radius: 999px; background: var(--zk-gold); box-shadow: 0 0 0 3px rgba(201, 168, 108, 0.25); flex: none; }
.zk-cap-title { font-size: 13.5px; font-weight: 650; color: var(--zk-text-strong); line-height: 1.4; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; word-break: break-word; }
.zk-cap-domain { font-size: 11px; color: var(--zk-faint); margin-top: 3px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.zk-cap-tags { display: flex; flex-wrap: wrap; gap: 5px; margin-top: 9px; }
.zk-cap-tags:empty { display: none; }
.zk-tag-mini {
  display: inline-flex; align-items: center; gap: 3px; height: 20px; padding: 0 7px; border-radius: 6px;
  font-size: 10.5px; font-weight: 600; color: var(--zk-emerald-deep); background: var(--zk-emerald-soft);
  border: 1px solid rgba(24, 74, 60, 0.16); white-space: nowrap; max-width: 150px; overflow: hidden; text-overflow: ellipsis;
}
.zk-tag-mini::before { content: '✦'; font-size: 8px; opacity: .7; color: var(--zk-gold-ink); }
.zk-cap-actions { display: flex; gap: 7px; margin-top: 11px; align-items: center; }

.zk-select {
  appearance: none; -webkit-appearance: none; height: 34px; padding: 0 26px 0 10px; border-radius: 9px;
  border: 1px solid var(--zk-line-strong); background-color: #FFFDF9;
  background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%234E6759' stroke-width='2.2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M6 9l6 6 6-6'/%3E%3C/svg%3E");
  background-repeat: no-repeat; background-position: right 8px center; background-size: 12px;
  color: var(--zk-text-strong); font-size: 12px; font-weight: 500; cursor: pointer; outline: none;
  transition: border-color .18s, box-shadow .18s; text-overflow: ellipsis; min-width: 0;
}
.zk-select:hover { border-color: rgba(201, 168, 108, 0.75); }
.zk-select:focus { border-color: var(--zk-gold); box-shadow: 0 0 0 3px rgba(201, 168, 108, 0.22); }
.zk-select option { background: #FFFDF9; color: var(--zk-text-strong); }
.zk-collect-select { flex: 0 0 104px; }

.zk-btn {
  display: inline-flex; align-items: center; justify-content: center; gap: 6px; height: 34px; padding: 0 12px;
  border-radius: 9px; border: 1px solid transparent; font-size: 12.5px; font-weight: 600; cursor: pointer;
  white-space: nowrap; transition: all .18s; user-select: none; outline: none;
}
.zk-btn svg { width: 14px; height: 14px; flex: none; }
.zk-btn:disabled { opacity: .55; cursor: not-allowed; transform: none !important; }
.zk-root .zk-btn-primary {
  flex: 1; color: #E9D8A6; background: linear-gradient(180deg, #1F5A49, var(--zk-emerald));
  border-color: rgba(201, 168, 108, 0.55);
  box-shadow: 0 8px 18px rgba(24, 74, 60, 0.24), inset 0 1px 0 rgba(255, 255, 255, 0.14);
}
.zk-root .zk-btn-primary:hover { background: linear-gradient(180deg, #246655, #153F33); transform: translateY(-1px); }
.zk-root .zk-btn-primary:active { transform: translateY(0); }
.zk-root .zk-btn-amber { flex: 1; color: var(--zk-gold-ink); background: var(--zk-gold-soft); border-color: rgba(201, 168, 108, 0.6); }
.zk-root .zk-btn-amber:hover { background: #EBD9B5; border-color: rgba(201, 168, 108, 0.85); color: #5C4519; }
.zk-root .zk-btn-ghost { color: var(--zk-emerald); background: #FFFDF9; border-color: var(--zk-line-strong); }
.zk-root .zk-btn-ghost:hover { background: #FFFFFF; border-color: var(--zk-gold); color: var(--zk-emerald-deep); }
.zk-root .zk-btn-danger { color: var(--zk-rose); background: rgba(168, 64, 44, 0.07); border-color: rgba(168, 64, 44, 0.35); }
.zk-root .zk-btn-danger:hover { background: rgba(168, 64, 44, 0.13); color: #8A2F1E; }
.zk-btn-sm { height: 30px; padding: 0 10px; font-size: 11.5px; border-radius: 8px; }
.zk-btn-sm svg { width: 12px; height: 12px; }

.zk-toolbar { margin-top: 14px; display: flex; flex-direction: column; gap: 8px; }
.zk-toolbar-row { display: flex; align-items: center; gap: 8px; }
.zk-toolbar-row .zk-search { flex: 1 1 auto; min-width: 0; }
.zk-toolbar-row .zk-select { flex: 1; min-width: 0; height: 34px; }
.zk-seg { display: inline-flex; padding: 3px; gap: 2px; border-radius: 10px; background: #F1EEE4; border: 1px solid var(--zk-line); flex: none; }
.zk-seg button {
  display: inline-flex; align-items: center; gap: 4px; height: 26px; padding: 0 8px; border-radius: 7px;
  border: none; background: transparent; color: var(--zk-faint); font-size: 11px; font-weight: 600; cursor: pointer; transition: all .16s;
}
.zk-seg button svg { width: 13px; height: 13px; }
.zk-seg button:hover { color: var(--zk-emerald); }
.zk-seg button.is-active { background: #FFFDF9; color: var(--zk-emerald-deep); box-shadow: inset 0 0 0 1px rgba(201, 168, 108, 0.6), 0 2px 6px rgba(24, 74, 60, 0.08); }
.zk-search { position: relative; display: flex; align-items: center; }
.zk-search > svg { position: absolute; left: 10px; width: 14px; height: 14px; color: var(--zk-faint); pointer-events: none; }
.zk-search input {
  width: 100%; height: 34px; padding: 0 30px 0 31px; border-radius: 9px; border: 1px solid var(--zk-line-strong);
  background: #FFFDF9; color: var(--zk-text-strong); font-size: 12px; outline: none; transition: all .18s;
}
.zk-search input::placeholder { color: var(--zk-faint); }
.zk-search input:focus { border-color: var(--zk-gold); box-shadow: 0 0 0 3px rgba(201, 168, 108, 0.22); background: #FFFFFF; }
.zk-search-clear { position: absolute; right: 6px; width: 22px; height: 22px; border-radius: 6px; border: none; background: rgba(24, 74, 60, 0.1); color: var(--zk-muted); display: grid; place-items: center; cursor: pointer; }
.zk-search-clear:hover { color: var(--zk-emerald-deep); background: rgba(24, 74, 60, 0.16); }
.zk-search-clear svg { width: 11px; height: 11px; }

.zk-tagbar {
  position: sticky; top: 0; z-index: 6; display: flex; gap: 6px; align-items: center;
  padding: 10px 0 9px; margin: 2px 0; overflow-x: auto; overflow-y: hidden; scrollbar-width: none;
  background: linear-gradient(180deg, rgba(249, 247, 241, 0.99) 68%, rgba(249, 247, 241, 0));
}
.zk-tagbar::-webkit-scrollbar { display: none; }
.zk-tagbar:empty { display: none; }
.zk-chip {
  display: inline-flex; align-items: center; gap: 5px; height: 26px; padding: 0 10px; border-radius: 999px;
  border: 1px solid var(--zk-line-strong); background: #FFFDF9; color: var(--zk-muted);
  font-size: 11.5px; font-weight: 600; cursor: pointer; white-space: nowrap; flex: none; transition: all .16s;
}
.zk-chip:hover { color: var(--zk-emerald-deep); border-color: var(--zk-gold); }
.zk-chip-count { font-size: 10px; font-weight: 700; color: var(--zk-faint); background: rgba(24, 74, 60, 0.08); padding: 1px 5px; border-radius: 999px; }
.zk-chip.is-active { color: var(--zk-emerald-deep); background: var(--zk-emerald-soft); border-color: var(--zk-gold); box-shadow: inset 0 0 0 1px rgba(201, 168, 108, 0.4); }
.zk-chip.is-active .zk-chip-count { color: var(--zk-emerald); background: rgba(201, 168, 108, 0.3); }
.zk-chip-thumb { width: 18px; height: 10px; border-radius: 3px; object-fit: cover; flex: none; display: block; }
.zk-sec-thumb { width: 22px; height: 12px; border-radius: 3px; object-fit: cover; flex: none; }
.zk-pick-wrap { display: flex; flex-wrap: wrap; gap: 6px; }
.zk-pick {
  display: inline-flex; align-items: center; gap: 5px; height: 26px; padding: 0 9px; border-radius: 999px;
  border: 1px solid var(--zk-line-strong); background: #FFFDF9; color: var(--zk-muted);
  font-size: 11.5px; font-weight: 600; cursor: pointer; white-space: nowrap; transition: all .16s; outline: none;
}
.zk-pick:hover { color: var(--zk-emerald-deep); border-color: var(--zk-gold); }
.zk-pick.is-on { color: var(--zk-emerald-deep); background: var(--zk-emerald-soft); border-color: var(--zk-gold); box-shadow: inset 0 0 0 1px rgba(201, 168, 108, 0.4); }
.zk-pick-thumb { width: 18px; height: 10px; border-radius: 3px; object-fit: cover; flex: none; display: block; }

.zk-list { display: flex; flex-direction: column; gap: 15px; margin-top: 4px; }
.zk-section { display: flex; flex-direction: column; }
.zk-section-head { display: flex; align-items: center; gap: 7px; padding: 0 2px 7px; min-height: 22px; }
.zk-sec-title { font-size: 11px; font-weight: 700; letter-spacing: .06em; text-transform: uppercase; color: var(--zk-emerald); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 60%; }
.zk-sec-count { font-size: 10px; font-weight: 700; color: var(--zk-faint); background: rgba(24, 74, 60, 0.08); padding: 1px 6px; border-radius: 999px; flex: none; }
.zk-sec-line { flex: 1; height: 1px; background: linear-gradient(90deg, rgba(201, 168, 108, 0.55), transparent); min-width: 10px; }
.zk-sec-meta { font-size: 10px; color: var(--zk-faint); display: flex; align-items: center; gap: 4px; white-space: nowrap; flex: none; letter-spacing: .03em; }
.zk-section-head.is-vault .zk-sec-title { color: var(--zk-gold-ink); }
.zk-section-head.is-vault .zk-sec-count { color: var(--zk-gold-ink); background: var(--zk-gold-soft); }
.zk-section-head.is-vault .zk-sec-line { background: linear-gradient(90deg, rgba(201, 168, 108, 0.55), transparent); }
.zk-section-head.is-vault > svg { width: 13px; height: 13px; color: var(--zk-gold-ink); flex: none; }

.zk-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
.zk-card {
  position: relative; display: flex; flex-direction: column; border-radius: 13px; overflow: hidden; min-width: 0;
  background: var(--zk-card);
  border: 1px solid var(--zk-line); cursor: pointer;
  transition: transform .18s, border-color .18s, box-shadow .18s; outline: none;
}
.zk-card:hover, .zk-card:focus-visible { transform: translateY(-2px); border-color: var(--zk-gold); box-shadow: 0 14px 26px rgba(24, 74, 60, 0.14), 0 0 0 1px rgba(201, 168, 108, 0.25); }
.zk-card-media { position: relative; width: 100%; aspect-ratio: 16 / 9; background: var(--zk-emerald-soft); overflow: hidden; }
.zk-card-media img, .zk-card-media canvas { width: 100%; height: 100%; object-fit: cover; display: block; }
.zk-thumb-fallback {
  position: absolute; inset: 0; display: flex; align-items: center; justify-content: center;
  font-weight: 700; font-size: 30px; color: rgba(255, 255, 255, .9);
  background: linear-gradient(135deg, hsl(var(--h, 160) 32% 34%), #184A3C 92%);
}
.zk-card-body { padding: 8px 9px 9px; display: flex; flex-direction: column; gap: 4px; min-width: 0; }
.zk-card-title {
  font-size: 12.5px; font-weight: 650; line-height: 1.42; color: var(--zk-text-strong);
  display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden;
  word-break: break-word; min-height: 2.84em;
}
.zk-card-meta { display: flex; align-items: center; justify-content: space-between; gap: 6px; font-size: 10.5px; color: var(--zk-faint); min-width: 0; }
.zk-card-domain { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; min-width: 0; display: flex; align-items: center; gap: 4px; }
.zk-fav { width: 14px; height: 14px; border-radius: 4px; flex: none; display: grid; place-items: center; font-size: 8.5px; font-weight: 800; color: #FBF8F1; background: hsl(var(--h, 160) 34% 30%); }
.zk-card-tags { display: flex; gap: 4px; flex-wrap: wrap; margin-top: 1px; max-height: 38px; overflow: hidden; }
.zk-tag {
  display: inline-flex; align-items: center; height: 18px; padding: 0 6px; border-radius: 5px;
  font-size: 9.5px; font-weight: 600; color: var(--zk-emerald-deep); background: var(--zk-emerald-soft);
  border: 1px solid rgba(24, 74, 60, 0.14); white-space: nowrap; max-width: 100%; overflow: hidden; text-overflow: ellipsis;
}
.zk-tag.is-more { color: var(--zk-faint); background: rgba(24, 74, 60, 0.06); border-color: var(--zk-line); }
.zk-card-actions { position: absolute; top: 6px; right: 6px; display: flex; gap: 4px; opacity: 0; transform: translateY(-2px); transition: all .16s; z-index: 3; }
.zk-card:hover .zk-card-actions, .zk-card:focus-within .zk-card-actions { opacity: 1; transform: none; }
.zk-mini {
  width: 24px; height: 24px; border-radius: 7px; display: grid; place-items: center;
  border: 1px solid rgba(24, 74, 60, 0.16); background: rgba(255, 253, 249, 0.92); color: var(--zk-emerald);
  cursor: pointer; backdrop-filter: blur(8px); transition: all .15s; padding: 0;
}
.zk-mini:hover { background: #FFFFFF; border-color: var(--zk-gold); color: var(--zk-emerald-deep); }
.zk-mini.is-danger:hover { background: var(--zk-rose); border-color: var(--zk-rose); color: #FFF7F4; }
.zk-mini svg { width: 12px; height: 12px; }
.zk-card.is-secret { border-color: rgba(201, 168, 108, 0.6); background: linear-gradient(180deg, #FBF4E3, #FFFDF9); }
.zk-card.is-secret:hover, .zk-card.is-secret:focus-visible { border-color: var(--zk-gold); box-shadow: 0 14px 26px rgba(24, 74, 60, 0.14), 0 0 0 1px rgba(201, 168, 108, 0.35); }
.zk-card.is-secret .zk-card-title { color: #4E3A14; }
.zk-card.is-locked .zk-card-title { color: var(--zk-gold-ink); letter-spacing: .02em; }
.zk-secret-badge {
  position: absolute; left: 6px; top: 6px; z-index: 2; display: inline-flex; align-items: center; gap: 3px;
  height: 20px; padding: 0 6px; border-radius: 6px; background: rgba(255, 253, 249, 0.94);
  border: 1px solid rgba(201, 168, 108, 0.75); color: var(--zk-gold-ink); font-size: 9px; font-weight: 700; letter-spacing: .04em;
  backdrop-filter: blur(8px);
}
.zk-secret-badge svg { width: 10px; height: 10px; }
.zk-lock-cover {
  position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 5px;
  background: radial-gradient(120% 120% at 50% 0%, #EAD9B8, #F8F1E2 72%); color: var(--zk-gold-ink);
}
.zk-lock-cover svg { width: 26px; height: 26px; opacity: .95; }
.zk-lock-cover span { font-size: 9.5px; font-weight: 700; letter-spacing: .08em; color: #7A5F2A; text-transform: uppercase; }
.zk-vault-note {
  display: flex; align-items: center; gap: 8px; padding: 9px 10px; border-radius: 10px; margin-bottom: 9px;
  background: rgba(201, 168, 108, 0.14); border: 1px solid rgba(201, 168, 108, 0.5); color: var(--zk-gold-ink); font-size: 11px; line-height: 1.45;
}
.zk-vault-note > svg { width: 14px; height: 14px; flex: none; }
.zk-vault-note .zk-btn { margin-left: auto; flex: none; }

.zk-rows { display: flex; flex-direction: column; gap: 7px; }
.zk-row {
  position: relative; display: flex; align-items: center; gap: 10px; padding: 7px; border-radius: 12px;
  background: var(--zk-card); border: 1px solid var(--zk-line); cursor: pointer; transition: all .16s; outline: none;
}
.zk-row:hover, .zk-row:focus-visible { border-color: var(--zk-gold); background: #FFFFFF; box-shadow: 0 8px 20px rgba(24, 74, 60, 0.1); }
.zk-row-thumb { position: relative; width: 96px; height: 54px; flex: none; border-radius: 8px; overflow: hidden; background: var(--zk-emerald-soft); border: 1px solid var(--zk-line); }
.zk-row-thumb img, .zk-row-thumb canvas { width: 100%; height: 100%; object-fit: cover; display: block; }
.zk-row-thumb .zk-thumb-fallback { font-size: 20px; }
.zk-row-thumb .zk-lock-cover svg { width: 18px; height: 18px; }
.zk-row-thumb .zk-lock-cover span { display: none; }
.zk-row-thumb .zk-secret-badge { left: 3px; top: 3px; height: 16px; padding: 0 4px; font-size: 8px; gap: 2px; }
.zk-row-thumb .zk-secret-badge svg { width: 8px; height: 8px; }
.zk-row-main { min-width: 0; flex: 1; display: flex; flex-direction: column; gap: 2px; }
.zk-row-title { font-size: 12.5px; font-weight: 650; color: var(--zk-text-strong); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.zk-row.is-secret .zk-row-title { color: #4E3A14; }
.zk-row.is-locked .zk-row-title { color: var(--zk-gold-ink); }
.zk-row-sub { font-size: 10.5px; color: var(--zk-faint); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.zk-row-tags { display: flex; gap: 4px; overflow: hidden; margin-top: 1px; max-height: 18px; }
.zk-row-actions { display: flex; gap: 4px; flex: none; opacity: .5; transition: opacity .16s; }
.zk-row:hover .zk-row-actions, .zk-row:focus-within .zk-row-actions { opacity: 1; }
.zk-row .zk-mini { width: 22px; height: 22px; background: transparent; border-color: transparent; }
.zk-row .zk-mini:hover { background: rgba(24, 74, 60, 0.08); border-color: var(--zk-line-strong); }
.zk-row.is-secret { border-color: rgba(201, 168, 108, 0.6); background: linear-gradient(180deg, #FBF4E3, #FFFDF9); }

.zk-empty {
  display: flex; flex-direction: column; align-items: center; text-align: center; padding: 34px 18px 30px;
  border-radius: 16px; border: 1px dashed rgba(201, 168, 108, 0.55); background: rgba(255, 253, 249, 0.6); margin-top: 4px;
}
.zk-empty-icon {
  width: 54px; height: 54px; border-radius: 16px; display: grid; place-items: center; margin-bottom: 12px;
  background: linear-gradient(150deg, var(--zk-emerald-soft), #FFFDF9);
  border: 1px solid rgba(201, 168, 108, 0.55); color: var(--zk-emerald);
}
.zk-empty-icon svg { width: 26px; height: 26px; }
.zk-empty-title { font-size: 13px; font-weight: 650; color: var(--zk-emerald-deep); }
.zk-empty-desc { font-size: 11.5px; color: var(--zk-faint); margin-top: 4px; line-height: 1.6; max-width: 250px; }

.zk-foot {
  position: relative; z-index: 2; display: flex; align-items: center; justify-content: space-between; gap: 8px;
  padding: 10px 16px; border-top: 1px solid var(--zk-line); background: rgba(241, 238, 228, 0.7);
  font-size: 10.5px; color: var(--zk-faint); flex: none;
}
.zk-foot-left, .zk-foot-right { display: flex; align-items: center; gap: 5px; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.zk-foot svg { width: 12px; height: 12px; flex: none; }
.zk-dot { width: 6px; height: 6px; border-radius: 999px; background: rgba(24, 74, 60, 0.35); flex: none; }
.zk-dot.is-ok { background: var(--zk-green); box-shadow: 0 0 0 3px rgba(47, 107, 79, 0.16); }
.zk-dot.is-warn { background: var(--zk-gold); box-shadow: 0 0 0 3px rgba(201, 168, 108, 0.22); }
.zk-dot.is-local { background: var(--zk-faint); }
.zk-foot .is-emerald { color: var(--zk-green); }
.zk-foot .is-amber { color: var(--zk-gold-ink); }
.zk-foot .zk-tip-thanks-text { color: var(--zk-gold-ink); font-weight: 600; display: inline-flex; align-items: center; gap: 3px; }
.zk-foot .zk-tip-thanks-text svg { width: 11px; height: 11px; }

/* 打赏（0.13.5）：入口徽标 + 全屏打赏视图 */
.zk-tipper-badge {
  display: inline-flex; align-items: center; gap: 3px; font-size: 9.5px; font-weight: 700; letter-spacing: .04em;
  color: var(--zk-gold-ink); background: linear-gradient(180deg, #F1E6CE, #E7D5AE);
  border: 1px solid rgba(201, 168, 108, 0.75); padding: 1px 7px; border-radius: 999px; white-space: nowrap;
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.6);
}
.zk-tipper-badge svg { width: 10px; height: 10px; }
/* 0.13.6：打赏入口改为「心形 + 文字」药丸按钮，比纯图标更醒目 */
.zk-root .zk-tip-entry {
  display: inline-flex; align-items: center; gap: 4px; height: 28px; padding: 0 10px; border-radius: 999px;
  border: 1px solid rgba(201, 168, 108, 0.65); background: var(--zk-gold-soft); color: var(--zk-gold-ink);
  font-family: inherit; font-size: 11px; font-weight: 700; cursor: pointer; white-space: nowrap; transition: all .18s;
}
.zk-root .zk-tip-entry:hover { color: #5C4519; border-color: rgba(201, 168, 108, 0.85); background: #EBD9B5; }
.zk-root .zk-tip-entry svg { width: 13px; height: 13px; flex: none; }

.zk-tip-view {
  position: absolute; inset: 0; z-index: 25; display: flex; flex-direction: column;
  background: linear-gradient(180deg, #FCFAF5 0%, #F8F6F0 100%); animation: zk-fade .2s ease-out;
}
.zk-tip-head {
  display: flex; align-items: center; gap: 10px; padding: 13px 16px; border-bottom: 1px solid var(--zk-line); flex: none;
}
.zk-tip-back {
  width: 30px; height: 30px; border-radius: 9px; display: grid; place-items: center; flex: none; cursor: pointer;
  background: #FFFDF9; border: 1px solid var(--zk-line-strong); color: var(--zk-emerald); transition: all .16s;
}
.zk-tip-back:hover { background: #FFF; border-color: var(--zk-gold); transform: translateX(-1px); }
.zk-tip-back svg { width: 15px; height: 15px; }
.zk-tip-title { font-size: 14px; font-weight: 700; color: var(--zk-emerald-deep); }
.zk-tip-sub { font-size: 10.5px; color: var(--zk-faint); margin-top: 1px; }
.zk-tip-body { flex: 1; overflow-y: auto; padding: 16px 18px 20px; }
.zk-tip-intro {
  font-size: 12px; color: var(--zk-muted); line-height: 1.7; margin-bottom: 14px;
  padding: 11px 13px; border-radius: 12px; background: rgba(201, 168, 108, 0.1); border: 1px solid rgba(201, 168, 108, 0.35);
}
.zk-tip-intro b { color: var(--zk-emerald-deep); }
.zk-tip-tiers { display: grid; grid-template-columns: repeat(3, 1fr); gap: 9px; }
.zk-tier {
  position: relative; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 5px; text-align: center;
  padding: 15px 8px 13px; border-radius: 14px; cursor: pointer; font-family: inherit;
  background: var(--zk-card); border: 1.5px solid var(--zk-line-strong); transition: all .16s;
}
.zk-tier:hover { border-color: var(--zk-gold); transform: translateY(-2px); box-shadow: 0 10px 22px rgba(24, 74, 60, 0.1); }
.zk-tier.is-hot { border-color: rgba(201, 168, 108, 0.9); background: linear-gradient(180deg, #FFFDF9, #F7EFDD); }
.zk-tier.is-selected { border-color: var(--zk-emerald); box-shadow: 0 0 0 2.5px rgba(24, 74, 60, 0.2); }
.zk-tier-hot-tag {
  position: absolute; top: -9px; left: 50%; transform: translateX(-50%); white-space: nowrap;
  font-size: 9px; font-weight: 700; letter-spacing: .06em; color: #FFF8EA;
  background: linear-gradient(180deg, #C9A86C, #A8864A); padding: 2px 9px; border-radius: 999px;
  box-shadow: 0 4px 10px rgba(168, 134, 74, 0.35);
}
.zk-tier-emoji { font-size: 20px; line-height: 1.2; }
.zk-tier-name { font-size: 12px; font-weight: 700; color: var(--zk-text-strong); }
.zk-tier-price { font-size: 19px; font-weight: 800; color: var(--zk-emerald); letter-spacing: -.01em; line-height: 1.1; }
.zk-tier-price small { font-size: 10px; font-weight: 600; color: var(--zk-gold-ink); margin-left: 3px; }
.zk-tier-desc { font-size: 10px; color: var(--zk-muted); line-height: 1.5; }
.zk-tip-pay {
  margin-top: 14px; padding: 13px 14px; border-radius: 14px;
  background: var(--zk-card); border: 1px solid rgba(201, 168, 108, 0.55);
  box-shadow: 0 10px 26px rgba(24, 74, 60, 0.08); animation: zk-pop .2s cubic-bezier(.2,.9,.3,1.15);
}
.zk-tip-pay-title { font-size: 12px; font-weight: 700; color: var(--zk-emerald-deep); margin-bottom: 10px; }
.zk-tip-alipay-box {
  margin-top: 0; padding: 11px 12px; border-radius: 11px; font-size: 11.5px; color: var(--zk-text);
  background: rgba(24, 74, 60, 0.045); border: 1px dashed rgba(201, 168, 108, 0.6); line-height: 1.7;
  text-align: center;
}
.zk-tip-alipay-row { display: flex; align-items: center; gap: 7px; margin-top: 5px; text-align: left; }
.zk-tip-alipay-row code {
  flex: 1; min-width: 0; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 12px;
  color: var(--zk-emerald-deep); word-break: break-all; user-select: all;
}
/* 0.13.9：收款码放大居中（220px，原 120px 偏小且靠左） */
.zk-tip-alipay-qr { width: 220px; height: 220px; border-radius: 12px; border: 1px solid var(--zk-line-strong); margin: 12px auto 2px; display: block; background: #FFF; }
/* 0.13.7：轻凭证确认块（账单「订单号」后 4 位）——替代 0.13.6 的纯倒计时自动确认 */
.zk-tip-verify {
  margin-top: 11px; padding: 11px 12px; border-radius: 11px;
  background: rgba(24, 74, 60, 0.045); border: 1px dashed rgba(201, 168, 108, 0.6);
}
.zk-tip-verify-title {
  font-size: 11.5px; font-weight: 700; color: var(--zk-emerald-deep); margin-bottom: 8px;
  display: flex; align-items: center; gap: 5px;
}
.zk-tip-verify-title svg { width: 13px; height: 13px; flex: none; }
.zk-tip-verify-row { display: flex; gap: 7px; }
.zk-tip-proof {
  flex: 1; min-width: 0; height: 30px; padding: 0 10px; border-radius: 9px; font-family: inherit; font-size: 12px;
  color: var(--zk-text-strong); background: #FFF; border: 1px solid var(--zk-line-strong); outline: none; transition: border-color .16s;
}
.zk-tip-proof:focus { border-color: var(--zk-gold); }
.zk-tip-verify-note { margin-top: 7px; font-size: 10px; color: var(--zk-faint); line-height: 1.6; }
.zk-tip-note { margin-top: 11px; font-size: 10px; color: var(--zk-faint); line-height: 1.7; }
/* 0.14.0：反馈入口（指向 GitHub Issues / 仓库） */
.zk-tip-feedback { margin-top: 9px; padding-top: 9px; border-top: 1px dashed rgba(201, 168, 108, 0.45); font-size: 10.5px; color: var(--zk-muted); text-align: center; line-height: 1.7; }
.zk-tip-feedback a { color: var(--zk-gold-ink); font-weight: 600; text-decoration: underline; text-underline-offset: 2px; cursor: pointer; }
.zk-tip-feedback a:hover { color: #5C4519; }
.zk-tip-thanks { display: flex; flex-direction: column; align-items: center; text-align: center; padding: 30px 16px 16px; }
.zk-tip-thanks-heart {
  width: 72px; height: 72px; border-radius: 999px; display: grid; place-items: center; margin-bottom: 15px;
  font-size: 34px; line-height: 1;
  color: #FFF6E3; background: linear-gradient(180deg, #C9A86C, #A8864A);
  box-shadow: 0 14px 34px rgba(168, 134, 74, 0.4), inset 0 1px 0 rgba(255, 255, 255, 0.5);
  animation: zk-pop .3s cubic-bezier(.2,.9,.3,1.25);
}
.zk-tip-thanks-heart svg { width: 32px; height: 32px; fill: currentColor; }
.zk-tip-thanks-title { font-size: 17px; font-weight: 800; color: var(--zk-emerald-deep); margin-bottom: 8px; }
.zk-tip-thanks-text { font-size: 12px; color: var(--zk-muted); line-height: 1.8; margin-bottom: 6px; max-width: 320px; }
.zk-tip-thanks-sign { font-size: 11px; color: var(--zk-gold-ink); font-weight: 600; margin: 10px 0 16px; }
.zk-tip-thanks .zk-btn { min-width: 150px; }
/* 0.13.6：感谢页自动返回倒计时提示 */
.zk-tip-thanks-auto { margin-top: 10px; font-size: 10.5px; color: var(--zk-faint); }

.zk-toast {
  position: absolute; left: 50%; bottom: 54px; transform: translate(-50%, 8px); z-index: 30;
  display: flex; align-items: center; gap: 7px; max-width: calc(100% - 40px); padding: 9px 13px; border-radius: 11px;
  background: #FFFDF9; border: 1px solid rgba(201, 168, 108, 0.65);
  box-shadow: 0 16px 40px rgba(24, 74, 60, 0.18); color: var(--zk-text-strong); font-size: 12px; font-weight: 500;
  opacity: 0; pointer-events: none; transition: opacity .22s, transform .22s;
}
.zk-toast.is-show { opacity: 1; transform: translate(-50%, 0); }
.zk-toast.is-error { border-color: rgba(168, 64, 44, 0.45); color: var(--zk-rose); }
.zk-toast.is-ok { border-color: rgba(47, 107, 79, 0.4); color: var(--zk-green); }
.zk-toast svg { width: 14px; height: 14px; flex: none; }

.zk-modal-layer {
  position: absolute; inset: 0; z-index: 40; display: flex; align-items: center; justify-content: center; padding: 22px;
  background: rgba(17, 44, 35, 0.38); backdrop-filter: blur(4px); animation: zk-fade .18s ease-out;
}
.zk-modal {
  width: 100%; max-width: 342px; border-radius: 18px; padding: 18px;
  background: linear-gradient(180deg, #FFFDF9, #FBF8F1);
  border: 1px solid rgba(201, 168, 108, 0.55);
  box-shadow: 0 30px 70px rgba(17, 44, 35, 0.24), inset 0 1px 0 rgba(255, 255, 255, 0.7);
  animation: zk-pop .22s cubic-bezier(.2,.9,.3,1.2);
}
.zk-modal-head { display: flex; align-items: flex-start; gap: 10px; margin-bottom: 13px; }
.zk-modal-icon { width: 34px; height: 34px; border-radius: 10px; display: grid; place-items: center; flex: none; background: var(--zk-emerald-soft); border: 1px solid rgba(24, 74, 60, 0.2); color: var(--zk-emerald); }
.zk-modal-icon.is-amber { background: var(--zk-gold-soft); border-color: rgba(201, 168, 108, 0.55); color: var(--zk-gold-ink); }
.zk-modal-icon.is-rose { background: rgba(168, 64, 44, 0.1); border-color: rgba(168, 64, 44, 0.3); color: var(--zk-rose); }
.zk-modal-icon svg { width: 17px; height: 17px; }
.zk-modal-title { font-size: 14.5px; font-weight: 700; color: var(--zk-emerald-deep); line-height: 1.35; }
.zk-modal-desc { font-size: 11.5px; color: var(--zk-muted); line-height: 1.6; margin-top: 3px; word-break: break-word; }
.zk-modal-body { display: flex; flex-direction: column; gap: 10px; }
.zk-check-row { display: flex; align-items: center; gap: 8px; font-size: 11.5px; color: var(--zk-muted); cursor: pointer; padding: 4px 0; }
.zk-check-row input { width: 14px; height: 14px; accent-color: var(--zk-emerald); cursor: pointer; }
.zk-check-row svg { width: 13px; height: 13px; color: var(--zk-gold-ink); }
.zk-field { display: flex; flex-direction: column; gap: 5px; }
.zk-label { font-size: 11px; font-weight: 650; color: var(--zk-muted); letter-spacing: .02em; }
.zk-input {
  width: 100%; height: 36px; padding: 0 11px; border-radius: 9px; border: 1px solid var(--zk-line-strong);
  background: #FFFDF9; color: var(--zk-text-strong); font-size: 12.5px; outline: none; transition: all .18s;
}
.zk-input::placeholder { color: var(--zk-faint); }
.zk-input:focus { border-color: var(--zk-gold); box-shadow: 0 0 0 3px rgba(201, 168, 108, 0.22); background: #FFFFFF; }
.zk-hint { font-size: 10.5px; color: var(--zk-faint); line-height: 1.55; display: flex; align-items: flex-start; gap: 5px; }
.zk-hint svg { width: 12px; height: 12px; flex: none; margin-top: 1px; }
.zk-error { font-size: 11px; color: var(--zk-rose); display: none; }
.zk-error.is-show { display: block; }
.zk-strength { display: flex; gap: 4px; margin-top: -4px; }
.zk-strength i { flex: 1; height: 3px; border-radius: 999px; background: rgba(24, 74, 60, 0.14); transition: background .2s; }
.zk-strength[data-score="1"] i:nth-child(1) { background: var(--zk-rose); }
.zk-strength[data-score="2"] i:nth-child(-n+2) { background: var(--zk-gold); }
.zk-strength[data-score="3"] i:nth-child(-n+3) { background: #2E7D8A; }
.zk-strength[data-score="4"] i { background: var(--zk-green); }
.zk-modal-actions { display: flex; gap: 8px; margin-top: 15px; }
.zk-modal-actions .zk-btn { flex: 1; height: 36px; }
.zk-shake { animation: zk-shake .34s ease; }
@keyframes zk-fade { from { opacity: 0; } to { opacity: 1; } }
@keyframes zk-pop { from { opacity: 0; transform: translateY(8px) scale(.97); } to { opacity: 1; transform: none; } }
@keyframes zk-shake { 0%,100% { transform: translateX(0); } 20% { transform: translateX(-5px); } 40% { transform: translateX(5px); } 60% { transform: translateX(-3px); } 80% { transform: translateX(3px); } }
@media (max-width: 600px) {
  .zk-panel { --zk-side-w: 112px; }
  .zk-side-page { padding-left: 16px; }
}
@media (prefers-reduced-motion: reduce) {
  .zk-panel, .zk-card, .zk-row, .zk-btn, .zk-toast { transition: none !important; }
  .zk-modal, .zk-modal-layer, .zk-shake { animation: none !important; }
}
`;

  // -------------------------------------------------------------------------
  // 基础工具（content script 无法 import，保持自包含）
  // -------------------------------------------------------------------------
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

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

  function clampText(value, max = 300) {
    return String(value == null ? '' : value).replace(/\s+/g, ' ').trim().slice(0, max);
  }

  function splitTags(str) {
    const out = [];
    const seen = new Set();
    for (const raw of String(str || '').split(/[,，;；\n]+/)) {
      const t = raw.replace(/^#+/, '').trim();
      if (!t) continue;
      const key = t.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(Array.from(t).slice(0, 24).join(''));
      if (out.length >= 6) break;
    }
    return out;
  }

  // 标签名唯一性键（与后台 lib/util.js 的 tagKey 一致）：自定义标签与条目标签按它匹配
  function tagKey(name) {
    return String(name == null ? '' : name).trim().toLowerCase();
  }

  function hashHue(str) {
    let h = 0;
    const s = String(str || '');
    for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
    return h % 360;
  }

  function domainOf(url) {
    try { return new URL(url).hostname.replace(/^www\./i, ''); } catch { return ''; }
  }

  function relativeTime(ts) {
    if (!ts) return '';
    const diff = Math.max(0, Date.now() - ts);
    const min = Math.floor(diff / 60000);
    if (min < 1) return '刚刚';
    if (min < 60) return `${min} 分钟前`;
    const hr = Math.floor(min / 60);
    if (hr < 24) return `${hr} 小时前`;
    const day = Math.floor(hr / 24);
    if (day === 1) return '昨天';
    if (day < 30) return `${day} 天前`;
    const d = new Date(ts);
    const p = (x) => String(x).padStart(2, '0');
    return `${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  }

  function formatClock(ts) {
    if (!ts) return '—';
    const d = new Date(ts);
    const p = (x) => String(x).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
  }

  function b64ToBytes(b64) {
    const bin = atob(String(b64 || ''));
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  function pwScore(pw) {
    const s = String(pw || '');
    const checks = {
      length: s.length >= 8, long: s.length >= 12,
      lower: /[a-z]/.test(s), upper: /[A-Z]/.test(s), digit: /\d/.test(s), symbol: /[^A-Za-z0-9]/.test(s)
    };
    let score = 0;
    if (checks.length) score++;
    if (checks.long) score++;
    if ((checks.lower && checks.upper) || (checks.lower && checks.digit) || (checks.upper && checks.digit)) score++;
    if ((checks.symbol ? 1 : 0) + [checks.lower, checks.upper, checks.digit].filter(Boolean).length >= 3) score++;
    return Math.min(4, score);
  }

  function extractPageInfoLocal() {
    // 优先使用 lib/extract.js 注入的完整提取器（标题多源打分 + 封面图候选）
    try {
      if (typeof globalThis.__zangkeExtractPageInfo === 'function') {
        const info = globalThis.__zangkeExtractPageInfo();
        if (info && info.url) return info;
      }
    } catch (e) { /* 回退到基础提取 */ }
    const meta = (sel) => {
      const n = document.querySelector(sel);
      return n ? (n.getAttribute('content') || '') : '';
    };
    return {
      url: location.href,
      title: clampText(meta('meta[property="og:title"]') || document.title || '', 300),
      description: clampText(meta('meta[name="description"]') || meta('meta[property="og:description"]') || '', 500),
      siteName: clampText(meta('meta[property="og:site_name"]') || '', 60),
      covers: [],
      cover: '',
      coverRect: null,
      viewport: { w: window.innerWidth || 0, h: window.innerHeight || 0 }
    };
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

  // -------------------------------------------------------------------------
  // 状态
  // -------------------------------------------------------------------------
  const state = {
    open: false,
    incognito: false,
    pageInfo: null,
    shot: null,
    shotDirty: false,
    thumb: null,
    thumbSource: '',
    coverSeq: 0,
    coverPromise: null,
    suggestedTags: [],
    items: [],
    groups: [],
    tags: [],
    settings: {},
    session: {},
    stats: {},
    filterGroup: 'all',
    filterTag: 'all',
    collapsedGroups: new Set(),
    collectGroup: 'default',
    query: '',
    busy: false,
    captureBusy: false,
    modal: null,
    pendingSecret: false,
    closeTimerAuto: null,
    closeTimerHide: null,
    toastTimer: null,
    countdownTimer: null,
    touchAt: 0,
    tipSelected: null,
    tipChannel: 'alipay',
    tipAutoClose: null
  };

  // -------------------------------------------------------------------------
  // 分组层级工具（0.15.0）：parentId 指向上级分组；content script 独立内联，与 lib/util.js 同逻辑
  // -------------------------------------------------------------------------
  function groupParentOf(g) {
    const p = g && g.parentId;
    return (typeof p === 'string' && p) ? p : null;
  }
  function sortSiblings(list) {
    return [...list].sort((a, b) =>
      (a.order || 0) - (b.order || 0) || (a.createdAt || 0) - (b.createdAt || 0) || String(a.id || '').localeCompare(String(b.id || ''))
    );
  }
  function buildGroupKids(groups) {
    const list = (Array.isArray(groups) ? groups : []).filter((g) => g && g.id);
    const byId = new Map(list.map((g) => [g.id, g]));
    const parentOf = new Map();
    for (const g of list) {
      let p = groupParentOf(g);
      if (p && (!byId.has(p) || p === g.id)) p = null;
      parentOf.set(g.id, p);
    }
    // 破环：沿父链上行若回到自己，则提升为顶层
    for (const g of list) {
      const seen = new Set([g.id]);
      let cur = parentOf.get(g.id);
      while (cur) {
        if (seen.has(cur)) { parentOf.set(g.id, null); break; }
        seen.add(cur);
        cur = parentOf.get(cur);
      }
    }
    const kids = new Map();
    for (const g of list) {
      const key = parentOf.get(g.id) || '';
      if (!kids.has(key)) kids.set(key, []);
      kids.get(key).push(g);
    }
    for (const [key, arr] of kids) kids.set(key, sortSiblings(arr));
    return { kids, parentOf };
  }
  function flattenGroupNodes(groups) {
    const { kids } = buildGroupKids(groups);
    const out = [];
    const walk = (pid, depth) => {
      for (const g of kids.get(pid) || []) {
        const children = kids.get(g.id) || [];
        out.push({ group: g, depth, hasChildren: children.length > 0 });
        walk(g.id, depth + 1);
      }
    };
    walk('', 0);
    return out;
  }
  function groupDescendantIdsOf(groups, id) {
    const { kids } = buildGroupKids(groups);
    const out = new Set();
    const walk = (pid) => {
      for (const c of kids.get(pid) || []) {
        if (out.has(c.id)) continue;
        out.add(c.id);
        walk(c.id);
      }
    };
    walk(id);
    return out;
  }
  // 0.15.5：条目在分组内的显示顺序（与管理页共用同一规则：带 order 的按 order 升序排在后面；
  // 没有 order 的新收藏 / 刚移入条目排在最前，按 createdAt 倒序）
  function compareManualItems(a, b) {
    const ao = a && typeof a.order === 'number' && Number.isFinite(a.order) ? a.order : null;
    const bo = b && typeof b.order === 'number' && Number.isFinite(b.order) ? b.order : null;
    const byTime = (b && b.createdAt ? b.createdAt : 0) - (a && a.createdAt ? a.createdAt : 0)
      || String((a && a.id) || '').localeCompare(String((b && b.id) || ''));
    if (ao === null && bo === null) return byTime;
    if (ao === null) return -1;
    if (bo === null) return 1;
    return (ao - bo) || byTime;
  }
  // 当前会话下可见的分组：锁定时隐藏加密分组及其全部下级
  function visibleGroups() {
    const lockedEnc = !state.session || !state.session.unlocked;
    if (!lockedEnc) return state.groups;
    const hidden = new Set();
    for (const g of state.groups) {
      if (!g.encrypted) continue;
      hidden.add(g.id);
      for (const id of groupDescendantIdsOf(state.groups, g.id)) hidden.add(id);
    }
    return state.groups.filter((g) => !hidden.has(g.id));
  }

  // -------------------------------------------------------------------------
  // Shadow DOM 宿主
  // -------------------------------------------------------------------------
  const host = document.createElement('div');
  host.id = 'zangke-drawer-root';
  host.style.cssText = 'all:initial;position:fixed;inset:0;z-index:2147483647;pointer-events:none;visibility:hidden;';
  const shadow = host.attachShadow({ mode: 'open' });
  try {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(CSS);
    shadow.adoptedStyleSheets = [sheet];
  } catch (e) {
    const styleEl = document.createElement('style');
    styleEl.textContent = CSS;
    shadow.appendChild(styleEl);
  }

  const root = document.createElement('div');
  root.className = 'zk-root';
  root.dataset.open = 'false';
  root.innerHTML = `
    <aside class="zk-panel" role="dialog" aria-label="上上签 · 收藏抽屉" tabindex="-1">
      <div class="zk-glow"></div>
      <header class="zk-head">
        <div class="zk-brand">
          <div class="zk-logo">${LOGO_SVG}</div>
          <div>
            <div class="zk-name">上上签 <span class="zk-ver">0.15.5</span><span class="zk-tipper-badge" id="zkTipperBadge" hidden>💛 支持者</span><span class="zk-incog" id="zkIncogBadge" hidden>无痕</span></div>
            <div class="zk-sub">网页收藏抽屉</div>
          </div>
        </div>
        <div class="zk-head-actions">
          ${TIP_ENABLED ? `<button class="zk-tip-entry" id="zkTipBtn" type="button" title="打赏支持开发者" aria-label="打赏支持开发者">${svg('heart', 13)}<span>打赏</span></button>` : ''}
          <button class="zk-pill" id="zkLockPill" type="button"></button>
          <button class="zk-iconbtn" id="zkSettingsBtn" type="button" title="设置" aria-label="设置">${svg('gear')}</button>
          <button class="zk-iconbtn" id="zkCloseBtn" type="button" title="收起 (Esc)" aria-label="收起">${svg('x')}</button>
        </div>
      </header>

      <div class="zk-body">
        <aside class="zk-side" id="zkSide" aria-label="分组与标签">
          <div class="zk-side-head">
            <span class="zk-side-title">分组</span>
            <button class="zk-side-add" id="zkSideAddBtn" type="button" title="新建分组" aria-label="新建分组">${svg('plus', 12)}</button>
          </div>
          <div class="zk-side-list" id="zkSideList"></div>
        </aside>

        <div class="zk-resizer" id="zkResizer" role="separator" aria-orientation="vertical" aria-label="拖动调整分组栏宽度" tabindex="0" title="拖动调整分组栏宽度"></div>

        <div class="zk-scroll" id="zkScroll">
        <div class="zk-incog-note" id="zkIncogNote" hidden>${svg('shield')}<span><b>无痕会话</b>：收藏与加密分组独立保存，只留在本次无痕会话中，关闭无痕窗口后自动清除。</span></div>
        <section class="zk-capture" id="zkCapture">
          <div class="zk-cap-top">
            <div class="zk-cap-thumb" id="zkCapThumb"></div>
            <div class="zk-cap-meta">
              <div class="zk-cap-eyebrow"><span class="zk-live-dot"></span> 当前页面 <span class="zk-cap-kind" id="zkCapKind" hidden></span></div>
              <div class="zk-cap-title" id="zkCapTitle">—</div>
              <div class="zk-cap-domain" id="zkCapDomain"></div>
            </div>
          </div>
          <div class="zk-cap-tags" id="zkCapTags"></div>
          <div class="zk-cap-actions">
            <select class="zk-select zk-collect-select" id="zkCollectGroup" title="收藏到分组"></select>
            <button class="zk-btn zk-btn-primary" id="zkSaveBtn" type="button">${svg('bookmark')} 收藏</button>
            <button class="zk-btn zk-btn-amber" id="zkSaveSecretBtn" type="button">${svg('lock')} 加密收藏</button>
          </div>
        </section>

        <section class="zk-toolbar">
          <div class="zk-toolbar-row">
            <div class="zk-search">
              ${svg('search')}
              <input id="zkSearch" type="text" placeholder="搜索标题、网址或标签" autocomplete="off" spellcheck="false">
              <button class="zk-search-clear" id="zkSearchClear" type="button" aria-label="清空搜索" hidden>${svg('x')}</button>
            </div>
            <div class="zk-seg" id="zkViewSeg" role="group" aria-label="显示方式">
              <button type="button" data-view="card" title="卡片视图">${svg('grid')}<span>卡片</span></button>
              <button type="button" data-view="list" title="列表视图">${svg('list')}<span>列表</span></button>
            </div>
          </div>
        </section>

        <div class="zk-tagbar" id="zkTagbar"></div>
        <div class="zk-list" id="zkList"></div>
        </div>
      </div>

      <footer class="zk-foot">
        <div class="zk-foot-left" id="zkFootLeft"></div>
        <div class="zk-foot-right" id="zkFootRight"></div>
      </footer>

      <div class="zk-tip-view" id="zkTipView" hidden>
        <div class="zk-tip-head">
          <button class="zk-tip-back" id="zkTipBack" type="button" title="返回主界面" aria-label="返回主界面">${svg('back')}</button>
          <div>
            <div class="zk-tip-title">打赏支持开发者</div>
            <div class="zk-tip-sub">上上签由 CrazyDev 独立开发与维护</div>
          </div>
        </div>
        <div class="zk-tip-body" id="zkTipBody"></div>
      </div>

      <div class="zk-modal-layer" id="zkModalLayer" hidden></div>
      <div class="zk-toast" id="zkToast" hidden></div>
    </aside>
  `;
  shadow.appendChild(root);

  const q = (sel) => root.querySelector(sel);
  const panel = q('.zk-panel');
  const lockPill = q('#zkLockPill');
  const settingsBtn = q('#zkSettingsBtn');
  const closeBtn = q('#zkCloseBtn');
  const capThumb = q('#zkCapThumb');
  const incogBadge = q('#zkIncogBadge');
  const incogNote = q('#zkIncogNote');
  const capTitle = q('#zkCapTitle');
  const capDomain = q('#zkCapDomain');
  const capKind = q('#zkCapKind');
  const capTags = q('#zkCapTags');
  const collectGroupSel = q('#zkCollectGroup');
  const saveBtn = q('#zkSaveBtn');
  const saveSecretBtn = q('#zkSaveSecretBtn');
  const sideList = q('#zkSideList');
  const sideAddBtn = q('#zkSideAddBtn');
  const resizer = q('#zkResizer');
  const viewSeg = q('#zkViewSeg');
  const searchInput = q('#zkSearch');
  const searchClear = q('#zkSearchClear');
  const tagbar = q('#zkTagbar');
  const listEl = q('#zkList');
  const footLeft = q('#zkFootLeft');
  const footRight = q('#zkFootRight');
  const modalLayer = q('#zkModalLayer');
  const toastEl = q('#zkToast');
  const tipBtn = q('#zkTipBtn');
  const tipView = q('#zkTipView');
  const tipBack = q('#zkTipBack');
  const tipBody = q('#zkTipBody');
  const tipperBadge = q('#zkTipperBadge');

  // -------------------------------------------------------------------------
  // 缩略图：img 优先，若被页面 CSP（img-src）拦截则回退到 canvas 解码
  // -------------------------------------------------------------------------
  function drawDataUrlToCanvas(canvas, dataUrl) {
    try {
      const comma = dataUrl.indexOf(',');
      const mimeMatch = /^data:([^;,]+)/.exec(dataUrl);
      const mime = mimeMatch ? mimeMatch[1] : 'image/webp';
      const bytes = b64ToBytes(dataUrl.slice(comma + 1));
      const blob = new Blob([bytes], { type: mime });
      createImageBitmap(blob).then((bmp) => {
        canvas.width = bmp.width;
        canvas.height = bmp.height;
        const ctx = canvas.getContext('2d');
        if (ctx) ctx.drawImage(bmp, 0, 0);
        if (typeof bmp.close === 'function') bmp.close();
      }).catch(() => {});
    } catch (e) { /* ignore */ }
  }

  function mountThumb(container, dataUrl, fallbackLetter, hue) {
    container.innerHTML = '';
    if (!dataUrl || typeof dataUrl !== 'string' || dataUrl.indexOf('data:image/') !== 0) {
      const fb = el('div', 'zk-thumb-fallback', fallbackLetter || '签');
      fb.style.setProperty('--h', String(hue == null ? 230 : hue));
      container.appendChild(fb);
      return;
    }
    const img = document.createElement('img');
    img.alt = '';
    img.decoding = 'async';
    img.loading = 'lazy';
    img.addEventListener('error', () => {
      if (!img.parentNode) return;
      const canvas = document.createElement('canvas');
      canvas.setAttribute('aria-hidden', 'true');
      img.replaceWith(canvas);
      drawDataUrlToCanvas(canvas, dataUrl);
    }, { once: true });
    img.src = dataUrl;
    container.appendChild(img);
  }

  // -------------------------------------------------------------------------
  // 渲染
  // -------------------------------------------------------------------------
  function option(value, label) {
    const o = document.createElement('option');
    o.value = value;
    o.textContent = label;
    return o;
  }

  function renderLockPill() {
    const s = state.session || {};
    lockPill.classList.remove('is-locked', 'is-unlocked', 'is-none');
    if (!s.hasMaster) {
      lockPill.classList.add('is-none');
      lockPill.innerHTML = `${svg('shield')}<span>加密未启用</span>`;
      lockPill.title = '点击设置主密码，启用 AES-256 加密';
    } else if (s.unlocked) {
      lockPill.classList.add('is-unlocked');
      lockPill.innerHTML = `${svg('unlock')}<span>已解锁</span>`;
      lockPill.title = '点击立即锁定';
    } else {
      lockPill.classList.add('is-locked');
      lockPill.innerHTML = `${svg('lock')}<span>已锁定</span>`;
      lockPill.title = '点击输入密码解锁';
    }
  }

  function renderCaptureTags() {
    capTags.innerHTML = '';
    for (const t of state.suggestedTags || []) {
      capTags.appendChild(el('span', 'zk-tag-mini', t));
    }
  }

  function renderCapture() {
    const info = state.pageInfo || {};
    capTitle.textContent = info.title || '（无标题）';
    const domain = domainOf(info.url);
    capDomain.textContent = domain || info.url || '';
    const preview = state.thumb || state.shot;
    if (preview) {
      mountThumb(capThumb, preview, (domain[0] || '签').toUpperCase(), hashHue(domain));
    } else {
      capThumb.innerHTML = '';
      const fb = el('div', 'zk-cap-fallback', (domain[0] || '签').toUpperCase());
      fb.style.setProperty('--h', String(hashHue(domain)));
      capThumb.appendChild(fb);
    }
    if (capKind) {
      const kind = state.thumb
        ? (state.thumbSource === 'cover-crop' ? '首图' : (state.thumbSource === 'cover-icon' ? '站点图标' : '封面图'))
        : (state.shot ? '页面截图' : '');
      capKind.textContent = kind;
      capKind.hidden = !kind;
    }
    renderCaptureTags();
  }

  function renderSelects() {
    // 0.13.0：加密分组默认隐藏——锁定时不出现在收藏目标下拉里，解锁后才列出
    collectGroupSel.innerHTML = '';
    for (const { group: g, depth } of flattenGroupNodes(visibleGroups())) {
      const prefix = depth ? '　'.repeat(depth) : '';
      collectGroupSel.appendChild(option(g.id, `${prefix}${g.name}${g.encrypted ? ' · 加密' : ''}`));
    }
    collectGroupSel.appendChild(option('__new__', '＋ 新建分组…'));
    collectGroupSel.value = state.collectGroup;
    const encSelected = !!(state.groups.find((g) => g.id === state.collectGroup) || {}).encrypted;
    saveBtn.innerHTML = `${svg(encSelected ? 'lock' : 'bookmark')} ${encSelected ? '加密收藏' : '收藏'}`;
    saveSecretBtn.hidden = encSelected;
    saveSecretBtn.title = '保存到加密分组；若还没有加密分组，会自动创建「私密」';

    const mode = state.settings.viewMode === 'list' ? 'list' : 'card';
    viewSeg.querySelectorAll('button[data-view]').forEach((b) => {
      b.classList.toggle('is-active', b.dataset.view === mode);
    });
  }

  // 侧栏：分组树为多级（下级缩进、可折叠）；每行可拖动排序或拖入其它分组成为下级，展开后列出该分组里的收藏页面。
  // 0.13.1：加密分组彻底隐藏——锁定时连同其全部下级分组一起不渲染；解锁后正常显示。
  function renderSide() {
    if (!sideList) return;
    sideList.innerHTML = '';
    const frag = document.createDocumentFragment();

    const all = el('button', 'zk-side-item zk-side-all' + (state.filterGroup === 'all' ? ' is-active' : ''));
    all.type = 'button';
    all.dataset.group = 'all';
    all.title = '查看全部收藏';
    all.innerHTML = `${svg('layers', 13)}<span class="zk-side-name">全部收藏</span><span class="zk-side-count">${state.items.length}</span>`;
    frag.appendChild(all);

    const { kids } = buildGroupKids(visibleGroups());
    const buildNode = (g, depth) => {
      const gItems = state.items
        .filter((i) => i.groupId === g.id)
        .sort(compareManualItems);
      const childGroups = kids.get(g.id) || [];
      const collapsed = state.collapsedGroups.has(g.id);
      const active = state.filterGroup === g.id;
      const wrap = el('div', 'zk-side-group' + (collapsed ? ' is-collapsed' : '') + ((gItems.length || childGroups.length) ? '' : ' is-leaf'));
      wrap.dataset.group = g.id;
      wrap.dataset.depth = String(depth);
      wrap.style.setProperty('--zk-depth', String(Math.min(depth, 4)));

      const grow = el('div', 'zk-side-grow');
      const caret = el('button', 'zk-side-caret');
      caret.type = 'button';
      caret.dataset.caret = g.id;
      caret.title = collapsed ? '展开页面与下级分组' : '收起页面与下级分组';
      caret.setAttribute('aria-label', collapsed ? '展开页面与下级分组' : '收起页面与下级分组');
      caret.setAttribute('aria-expanded', String(!collapsed));
      caret.innerHTML = svg('chevron');
      grow.appendChild(caret);

      const gbtn = el('button', 'zk-side-item' + (active ? ' is-active' : '') + (g.encrypted ? ' is-encrypted' : ''));
      gbtn.type = 'button';
      gbtn.draggable = true;
      gbtn.dataset.group = g.id;
      gbtn.dataset.dragGroup = g.id;
      gbtn.title = (g.encrypted ? `${g.name}（加密分组）` : g.name) + ' · 可拖动排序，拖到分组上成为下级';
      gbtn.innerHTML = `${svg(g.encrypted ? 'lock' : 'folder', 13)}<span class="zk-side-name">${esc(g.name)}</span><span class="zk-side-count">${gItems.length}</span>`;
      grow.appendChild(gbtn);
      const encBtn = el('button', 'zk-side-enc' + (g.encrypted ? ' is-on' : ''));
      encBtn.type = 'button';
      encBtn.dataset.encGroup = g.id;
      encBtn.title = g.encrypted ? '取消分组加密（组内内容将解密）' : '设为加密分组（组内内容将加密）';
      encBtn.setAttribute('aria-label', encBtn.title);
      // 0.14.5：锁图标统一为闭合锁——未加密灰色，已加密红色（is-on）
      encBtn.innerHTML = svg('lock', 11);
      grow.appendChild(encBtn);
      // 0.15.0：为当前分组直接建立下级分组
      const addChildBtn = el('button', 'zk-side-addchild');
      addChildBtn.type = 'button';
      addChildBtn.dataset.addChild = g.id;
      addChildBtn.title = '新建下级分组';
      addChildBtn.setAttribute('aria-label', '新建下级分组');
      addChildBtn.innerHTML = svg('plus', 11);
      grow.appendChild(addChildBtn);
      wrap.appendChild(grow);

      if (childGroups.length) {
        const childBox = el('div', 'zk-side-children');
        for (const child of childGroups) childBox.appendChild(buildNode(child, depth + 1));
        wrap.appendChild(childBox);
      }

      if (gItems.length) {
        const pagesBox = el('div', 'zk-side-pages');
        for (const it of gItems) {
          const locked = !!(it.secret && it.locked);
          const title = locked ? '加密内容' : (it.title || '（无标题）');
          const pb = el('button', 'zk-side-page' + (it.secret ? ' is-secret' : ''));
          pb.type = 'button';
          pb.draggable = true;
          pb.dataset.item = it.id;
          pb.dataset.itemGroup = g.id;
          pb.title = (locked ? '加密内容 · 点击解锁' : `${title}\n${it.url || ''}`) + '\n可拖动排序，拖到其它分组可移动';
          if (it.secret) {
            pb.innerHTML = `<span class="zk-side-fav">${svg('lock', 10)}</span><span class="zk-side-page-name">${esc(title)}</span>`;
          } else {
            const dom = domainOf(it.url);
            pb.innerHTML = `<span class="zk-side-fav" style="--h:${hashHue(dom)}">${esc((dom[0] || '签').toUpperCase())}</span><span class="zk-side-page-name">${esc(title)}</span>`;
          }
          pagesBox.appendChild(pb);
        }
        wrap.appendChild(pagesBox);
      }
      return wrap;
    };
    for (const g of kids.get('') || []) frag.appendChild(buildNode(g, 0));
    sideList.appendChild(frag);
  }

  function selectGroup(gid, tag) {
    const valid = gid === 'all' || state.groups.some((g) => g.id === gid);
    const next = valid ? gid : 'all';
    const nextTag = next === 'all' ? 'all' : (tag || 'all');
    if (next !== 'all') state.collapsedGroups.delete(next);
    const same = state.filterGroup === next && state.filterTag === nextTag;
    state.filterGroup = next;
    state.filterTag = nextTag;
    state.settings.currentGroupId = next;
    renderSelects();
    renderTagbarAndList();
    renderSide();
    if (!same) send({ type: 'ZANGKE_UPDATE_SETTINGS', patch: { currentGroupId: next } }).catch(() => {});
  }

  function addTagChips(container, tags, limit = 2) {
    const arr = Array.isArray(tags) ? tags : [];
    for (const t of arr.slice(0, limit)) container.appendChild(el('span', 'zk-tag', t));
    if (arr.length > limit) container.appendChild(el('span', 'zk-tag is-more', `+${arr.length - limit}`));
    if (!arr.length) container.appendChild(el('span', 'zk-tag is-more', '未分类'));
  }

  function openItem(item) {
    if (item.secret && item.locked) { openUnlockModal(); return; }
    if (!item.url) return;
    send({ type: 'ZANGKE_OPEN_URL', url: item.url }).catch(() => { /* 通信失败时静默：后台已处理业务错误 */ });
  }

  function addItemActions(container, item) {
    if (!(item.secret && item.locked)) {
      const edit = el('button', 'zk-mini');
      edit.type = 'button';
      edit.title = '编辑';
      edit.setAttribute('aria-label', '编辑');
      edit.innerHTML = svg('edit');
      edit.addEventListener('click', (e) => { e.stopPropagation(); openEditModal(item); });
      container.appendChild(edit);
    }
    const del = el('button', 'zk-mini is-danger');
    del.type = 'button';
    del.title = '删除';
    del.setAttribute('aria-label', '删除');
    del.innerHTML = svg('trash');
    del.addEventListener('click', (e) => { e.stopPropagation(); openDeleteModal(item); });
    container.appendChild(del);
  }

  function buildCard(item) {
    const card = el('article', 'zk-card' + (item.secret ? ' is-secret' : '') + (item.locked ? ' is-locked' : ''));
    card.tabIndex = 0;
    card.draggable = true;
    card.dataset.item = item.id;
    card.setAttribute('role', 'button');
    const media = el('div', 'zk-card-media');
    const domain = domainOf(item.url);
    const hue = hashHue(item.secret ? (item.id || 'secret') : (domain || item.title || ''));

    if (item.locked) {
      const cover = el('div', 'zk-lock-cover');
      cover.innerHTML = `${svg('lock')}<span>AES-256 已加密</span>`;
      media.appendChild(cover);
    } else {
      mountThumb(media, item.thumb, (domain[0] || '签').toUpperCase(), hue);
    }
    if (item.secret) {
      const badge = el('span', 'zk-secret-badge');
      badge.innerHTML = `${svg('lock')}加密`;
      media.appendChild(badge);
    }
    const actions = el('div', 'zk-card-actions');
    addItemActions(actions, item);
    media.appendChild(actions);
    card.appendChild(media);

    const body = el('div', 'zk-card-body');
    body.appendChild(el('div', 'zk-card-title', item.locked ? '加密内容' : (item.title || '（无标题）')));

    const meta = el('div', 'zk-card-meta');
    const dom = el('div', 'zk-card-domain');
    if (item.locked) {
      dom.textContent = '解锁后可见';
    } else {
      const fav = el('span', 'zk-fav', (domain[0] || '签').toUpperCase());
      fav.style.setProperty('--h', String(hashHue(domain)));
      dom.appendChild(fav);
      dom.appendChild(document.createTextNode(domain || '未知来源'));
    }
    meta.appendChild(dom);
    meta.appendChild(el('span', '', relativeTime(item.createdAt)));
    body.appendChild(meta);

    const tags = el('div', 'zk-card-tags');
    if (item.locked) tags.appendChild(el('span', 'zk-tag is-more', '已加密'));
    else addTagChips(tags, item.tags, 2);
    body.appendChild(tags);
    card.appendChild(body);

    card.addEventListener('click', (e) => { if (e.target.closest('.zk-mini')) return; openItem(item); });
    card.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); openItem(item); }
    });
    return card;
  }

  function buildRow(item) {
    const row = el('div', 'zk-row' + (item.secret ? ' is-secret' : '') + (item.locked ? ' is-locked' : ''));
    row.tabIndex = 0;
    row.draggable = true;
    row.dataset.item = item.id;
    row.setAttribute('role', 'button');
    const domain = domainOf(item.url);
    const hue = hashHue(item.secret ? (item.id || 'secret') : (domain || item.title || ''));

    const thumb = el('div', 'zk-row-thumb');
    if (item.locked) {
      const cover = el('div', 'zk-lock-cover');
      cover.innerHTML = `${svg('lock')}<span></span>`;
      thumb.appendChild(cover);
    } else {
      mountThumb(thumb, item.thumb, (domain[0] || '签').toUpperCase(), hue);
    }
    if (item.secret) {
      const badge = el('span', 'zk-secret-badge');
      badge.innerHTML = svg('lock');
      thumb.appendChild(badge);
    }
    row.appendChild(thumb);

    const main = el('div', 'zk-row-main');
    main.appendChild(el('div', 'zk-row-title', item.locked ? '加密内容' : (item.title || '（无标题）')));
    main.appendChild(el('div', 'zk-row-sub', item.locked ? '已加密 · 解锁后可见' : `${domain || '未知来源'} · ${relativeTime(item.createdAt)}`));
    const tags = el('div', 'zk-row-tags');
    if (item.locked) tags.appendChild(el('span', 'zk-tag is-more', '已加密'));
    else addTagChips(tags, item.tags, 2);
    main.appendChild(tags);
    row.appendChild(main);

    const actions = el('div', 'zk-row-actions');
    addItemActions(actions, item);
    row.appendChild(actions);

    row.addEventListener('click', (e) => { if (e.target.closest('.zk-mini')) return; openItem(item); });
    row.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); openItem(item); }
    });
    return row;
  }

  function buildItemsWrap(items) {
    const wrap = el('div', state.settings.viewMode === 'list' ? 'zk-rows' : 'zk-grid');
    for (const it of items) wrap.appendChild(state.settings.viewMode === 'list' ? buildRow(it) : buildCard(it));
    return wrap;
  }

  function sectionNode(tag, items, thumbUrl) {
    const sec = el('section', 'zk-section');
    const head = el('div', 'zk-section-head');
    head.innerHTML = `<span class="zk-sec-title"></span><span class="zk-sec-count"></span><span class="zk-sec-line"></span>`;
    if (thumbUrl) {
      const img = document.createElement('img');
      img.className = 'zk-sec-thumb';
      img.alt = '';
      img.decoding = 'async';
      img.addEventListener('error', () => img.remove(), { once: true });
      img.src = thumbUrl;
      head.insertBefore(img, head.firstChild);
    }
    head.querySelector('.zk-sec-title').textContent = tag;
    head.querySelector('.zk-sec-count').textContent = String(items.length);
    sec.appendChild(head);
    sec.appendChild(buildItemsWrap(items));
    return sec;
  }

  function emptyState(kind) {
    const map = {
      empty: { icon: 'bookmark', title: '还没有收藏', desc: '点击上方「收藏」保存当前页面；敏感页面用「加密收藏」放进加密分组。' },
      group: { icon: 'folder', title: '这个分组还是空的', desc: '收藏时在分组下拉里选择它，或编辑已有收藏移动到这个分组。' },
      search: { icon: 'search', title: '没有匹配的收藏', desc: '换个关键词试试；锁定状态下加密内容不参与搜索。' },
      tag: { icon: 'sparkles', title: '该标签下暂无收藏', desc: '切换其他标签或选择「全部」查看。' }
    };
    const cfg = map[kind] || map.empty;
    const box = el('div', 'zk-empty');
    const icon = el('div', 'zk-empty-icon');
    icon.innerHTML = svg(cfg.icon, 26);
    box.appendChild(icon);
    box.appendChild(el('div', 'zk-empty-title', cfg.title));
    box.appendChild(el('div', 'zk-empty-desc', cfg.desc));
    return box;
  }

  function chip(tag, label, count, active, thumbUrl) {
    const b = el('button', 'zk-chip' + (active ? ' is-active' : ''));
    b.type = 'button';
    b.dataset.tag = tag;
    if (thumbUrl) {
      // 自定义标签芯片：前置小缩略图；页面 CSP 拦截时静默移除，不影响筛选
      const img = document.createElement('img');
      img.className = 'zk-chip-thumb';
      img.alt = '';
      img.decoding = 'async';
      img.addEventListener('error', () => img.remove(), { once: true });
      img.src = thumbUrl;
      b.appendChild(img);
      b.title = '自定义标签 · 点击筛选';
    }
    b.appendChild(el('span', '', label));
    b.appendChild(el('span', 'zk-chip-count', String(count)));
    return b;
  }

  function renderTagbarAndList() {
    const groupFilter = state.filterGroup;
    const base = state.items.filter((i) => groupFilter === 'all' || i.groupId === groupFilter);
    const q = state.query.trim().toLowerCase();
    const matches = (i) => {
      if (!q) return true;
      if (i.locked) return false;
      return `${i.title || ''} ${i.url || ''} ${(i.tags || []).join(' ')}`.toLowerCase().includes(q);
    };

    const normalMatched = base.filter((i) => !i.secret && matches(i));
    const lockedEnc = !state.session || !state.session.unlocked;
    // 0.13.0：加密分组默认隐藏——锁定时不渲染加密分区，解锁后才显示
    const encGroups = lockedEnc ? [] : state.groups.filter((g) => g.encrypted && (groupFilter === 'all' || g.id === groupFilter));
    const encMatchedCount = encGroups.reduce((n, g) => n + base.filter((i) => i.groupId === g.id && matches(i)).length, 0);

    const tagCounts = new Map();
    for (const i of normalMatched) {
      for (const t of (i.tags || [])) tagCounts.set(t, (tagCounts.get(t) || 0) + 1);
    }
    if (state.filterTag !== 'all' && !tagCounts.has(state.filterTag)) state.filterTag = 'all';

    // 自定义标签实体（按名字大小写不敏感索引）：命中的芯片/分区标题前置缩略图
    const customTags = new Map();
    for (const t of state.tags || []) customTags.set(tagKey(t.name), t);
    const thumbFor = (tag) => {
      const ct = customTags.get(tagKey(tag));
      return (ct && typeof ct.thumb === 'string' && ct.thumb.indexOf('data:image/') === 0) ? ct.thumb : '';
    };

    // 顶部标签栏（普通内容按标签分区，加密分组单独成区）
    tagbar.innerHTML = '';
    if (normalMatched.length) {
      tagbar.appendChild(chip('all', '全部', normalMatched.length, state.filterTag === 'all'));
      const sorted = [...tagCounts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'zh-CN'));
      for (const [tag, count] of sorted) tagbar.appendChild(chip(tag, tag, count, state.filterTag === tag, thumbFor(tag)));
    }

    listEl.innerHTML = '';
    const frag = document.createDocumentFragment();

    // 加密分组（仅解锁后渲染）：每组独立成区；锁定时整组隐藏，不渲染任何占位
    for (const g of encGroups) {
      const gItems = base.filter((i) => i.groupId === g.id && matches(i)).sort(compareManualItems);
      if (q && !gItems.length) continue;
      const sec = el('section', 'zk-section');
      const head = el('div', 'zk-section-head is-vault');
      head.innerHTML = `${svg('lock')}<span class="zk-sec-title">${esc(g.name)}</span><span class="zk-sec-count">${gItems.length}</span><span class="zk-sec-line"></span><span class="zk-sec-meta">加密分组</span>`;
      sec.appendChild(head);
      if (gItems.length) sec.appendChild(buildItemsWrap(gItems));
      frag.appendChild(sec);
    }

    // 普通内容
    if (!base.length) {
      frag.appendChild(emptyState(groupFilter === 'all' ? 'empty' : 'group'));
    } else if (!normalMatched.length && !encMatchedCount) {
      if (q) frag.appendChild(emptyState('search'));
      else if (state.filterTag !== 'all') frag.appendChild(emptyState('tag'));
    } else if (normalMatched.length) {
      if (state.filterTag !== 'all') {
        const items = normalMatched
          .filter((i) => (i.tags || []).includes(state.filterTag))
          .sort(compareManualItems);
        frag.appendChild(sectionNode(state.filterTag, items, thumbFor(state.filterTag)));
      } else {
        // 组内按主标签分区（tags[0] 为域名标签或首个内容标签）
        const sections = new Map();
        for (const i of normalMatched) {
          const t = (i.tags && i.tags[0]) || '未分类';
          if (!sections.has(t)) sections.set(t, []);
          sections.get(t).push(i);
        }
        const ordered = [...sections.entries()].sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0], 'zh-CN'));
        for (const [tag, items] of ordered) frag.appendChild(sectionNode(tag, items.slice().sort(compareManualItems)));
      }
    }
    listEl.appendChild(frag);
  }

  function updateLockFooter() {
    const s = state.session || {};
    footRight.innerHTML = '';
    if (!s.hasMaster) {
      footRight.innerHTML = `${svg('shield')}<span>加密未启用</span>`;
      footRight.title = '在设置中启用主密码后，可创建加密分组';
      return;
    }
    if (!s.unlocked) {
      footRight.innerHTML = `${svg('lock')}<span class="is-amber">加密已锁定</span>`;
      footRight.title = '点击右上角「已锁定」输入主密码解锁';
      return;
    }
    const remain = Math.max(0, (s.expiresAt || 0) - Date.now());
    const mm = Math.floor(remain / 60000);
    const ss = Math.floor((remain % 60000) / 1000);
    footRight.innerHTML = `${svg('shield')}<span class="is-emerald">已解锁 · ${mm}:${String(ss).padStart(2, '0')} 后自动锁定</span>`;
    footRight.title = `${s.autoLockMinutes || 5} 分钟无操作自动锁定（AES-256-GCM）`;
  }

  function renderIncognito() {
    const on = !!state.incognito;
    if (incogBadge) incogBadge.hidden = !on;
    if (incogNote) incogNote.hidden = !on;
  }

  // -------------------------------------------------------------------------
  // 打赏（0.13.5 新增；0.13.6 三等级徽标 · 自动确认 · 自动返回）
  // 无服务端：打赏确认是用户自主声明，本地记录身份（settings.tip）
  // -------------------------------------------------------------------------
  function renderTipper() {
    const tip = state.settings && state.settings.tip;
    // 0.14.3：打赏隐藏期间，即使历史上有 settings.tip 也不显示徽标与入口
    if (!TIP_ENABLED) {
      tipperBadge.hidden = true;
      if (tipBtn) tipBtn.hidden = true;
      return;
    }
    tipperBadge.hidden = !tip;
    if (tip) {
      // 0.13.6：徽标按打赏等级显示 emoji + 等级名（后援团 / 超级助力 / 榜一大佬）
      tipperBadge.innerHTML = `${tip.emoji || '💛'} ${tip.tier || '支持者'}`;
      tipperBadge.title = `感谢你的「${tip.tier || '打赏'}」支持（支付宝）· 等级徽标仅向支持者展示`;
    }
    if (tipBtn) tipBtn.title = tip ? '感谢你的支持（可再次打赏）' : '打赏支持开发者';
  }

  function openTipView() {
    if (!TIP_ENABLED) return;
    cancelAutoClose();
    clearTipTimers();
    state.tipChannel = 'alipay';
    renderTipTiers();
    tipView.hidden = false;
    try { tipBack.focus(); } catch (e) { /* ignore */ }
  }

  function closeTipView() {
    clearTipTimers();
    tipView.hidden = true;
    tipBody.innerHTML = '';
  }

  // 0.13.7：清理打赏自动返回定时器（打开、关闭、确认、换档时都要清）
  function clearTipTimers() {
    if (state.tipAutoClose) { clearTimeout(state.tipAutoClose); state.tipAutoClose = null; }
  }

  function renderTipTiers() {
    const prev = (state.settings && state.settings.tip) || null;
    tipBody.innerHTML = `
      <div class="zk-tip-intro"><b>上上签</b>由 CrazyDev 独立开发与维护，免费、无广告、数据只留在你自己的设备上。如果它帮到了你，欢迎打赏一杯咖啡——每一份支持都是持续开发与更新的动力。</div>
      ${prev ? '<div class="zk-tip-intro">感谢你之前的「' + (prev.emoji || '') + ' ' + (prev.tier || '') + '」支持。可以再次打赏，也可直接继续使用。</div>' : ''}
      <div class="zk-tip-tiers"></div>
      <div class="zk-tip-pay" id="zkTipPay" hidden></div>
      <div class="zk-tip-note">打赏完全自愿，不影响任何功能；款项直接进入开发者的个人支付宝。用支付宝扫码完成支付后，填入账单详情里「订单号」的后 4 位即可点亮你的专属等级徽标：🤝 后援团 / 🚀 超级助力 / 👑 榜一大佬。</div>
      <div class="zk-tip-feedback">遇到问题或有建议？<a id="zkFeedbackIssue" href="https://github.com/__GH_USER__/shangshangqian/issues/new/choose" target="_blank" rel="noopener">到 GitHub 提 Issue</a> · <a id="zkFeedbackRepo" href="https://github.com/__GH_USER__/shangshangqian" target="_blank" rel="noopener">开源仓库</a></div>`;
    const wrap = tipBody.querySelector('.zk-tip-tiers');
    for (const t of TIP_TIERS) {
      const b = el('button', 'zk-tier' + (t.hot ? ' is-hot' : ''));
      b.type = 'button';
      b.innerHTML = `${t.hot ? '<span class="zk-tip-hot-tag">最多人选</span>' : ''}
        <span class="zk-tier-emoji">${t.emoji}</span>
        <span class="zk-tier-name">${t.tier}</span>
        <span class="zk-tier-price"></span>
        <span class="zk-tier-desc">${t.desc}</span>`;
      b.querySelector('.zk-tier-price').innerHTML = `¥${t.cny}<small>≈$${t.usd}</small>`;
      b.addEventListener('click', () => selectTipTier(t, b));
      wrap.appendChild(b);
    }
  }

  function selectTipTier(tier, btn) {
    clearTipTimers(); // 0.13.7：换档位时重置遗留定时器
    state.tipSelected = tier;
    state.tipChannel = 'alipay';
    for (const n of tipBody.querySelectorAll('.zk-tier')) n.classList.toggle('is-selected', n === btn);
    const pay = tipBody.querySelector('#zkTipPay');
    pay.hidden = false;
    // 0.13.8：去掉 PayPal 与支付方式二选一——只保留支付宝收款码，选档位后直接展示
    pay.innerHTML = `
      <div class="zk-tip-pay-title">${tier.emoji}「${tier.tier}」· 打赏 ¥${tier.cny}（≈$${tier.usd}）</div>
      <div class="zk-tip-alipay-box" id="zkTipAlipayBox"></div>`;
    showTipAlipay();
    try { pay.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); } catch (e) { /* ignore */ }
  }

  function showTipAlipay() {
    state.tipChannel = 'alipay';
    const box = tipBody.querySelector('#zkTipAlipayBox');
    box.hidden = false;
    const account = TIP_CONFIG.alipayAccount;
    const hasAccount = String(account).indexOf('TODO') !== 0;
    const cny = (state.tipSelected && state.tipSelected.cny) || '';
    let html = '';
    if (hasAccount) {
      html += `<div>打开支付宝 → 转账，金额 <b>¥${cny}</b>。开发者支付宝账号如下（转账请附言任意备注）：</div>
        <div class="zk-tip-alipay-row"><code></code><button class="zk-btn zk-btn-ghost zk-btn-sm" id="zkTipCopyBtn" type="button">${svg('copy', 12)} 复制</button></div>`;
    } else {
      // 0.13.8：只展示收款码（qr.alipay.com 链接桌面打开会跳下载页，已去掉按钮）
      html += `<div>打开支付宝 → 扫一扫，扫下面的收款码打赏 <b>¥${cny}</b>（金额随意，心意到就行）：</div>`;
    }
    html += `<img class="zk-tip-alipay-qr" id="zkTipAlipayQr" alt="支付宝收款码" hidden>`;
    box.innerHTML = html;
    if (hasAccount) {
      box.querySelector('code').textContent = account;
      box.querySelector('#zkTipCopyBtn').addEventListener('click', async () => {
        try { await navigator.clipboard.writeText(account); toast('已复制支付宝账号', 'ok'); }
        catch (e) { toast('复制失败，请手动选中复制', 'error'); }
      });
    }
    const qr = box.querySelector('#zkTipAlipayQr');
    qr.addEventListener('load', () => { qr.hidden = false; }, { once: true });
    qr.addEventListener('error', () => { qr.hidden = true; }, { once: true });
    qr.src = chrome.runtime.getURL('icons/tip-alipay.png');
    renderTipVerify();
  }

  // 0.13.7：轻凭证确认——账单「订单号」后 4 位自证（无服务端校验，防「没打赏也点亮徽标」）；
  // 0.14.2：支付宝账单详情里没有「交易号」字样，实际显示的是「订单号」（28 位，即支付宝交易号），
  //   文案同步改为「订单号」；并支持直接粘贴完整订单号，自动取末 8 位保存（便于开发者对账）。
  // 确认后仍全自动：写 settings.tip → 点亮徽标 → 感谢页 → 自动返回主界面
  function renderTipVerify() {
    const pay = tipBody.querySelector('#zkTipPay');
    if (!pay || pay.querySelector('#zkTipVerify')) return;
    const tier = state.tipSelected || TIP_TIERS[1];
    const v = el('div', 'zk-tip-verify');
    v.id = 'zkTipVerify';
    v.innerHTML = `
      <div class="zk-tip-verify-title">${svg('heart', 13)} 完成支付后，点亮「${tier.emoji} ${tier.tier}」徽标</div>
      <div class="zk-tip-verify-row">
        <input class="zk-tip-proof" id="zkTipProof" maxlength="40" placeholder="订单号后 4 位（可粘贴完整订单号）" autocomplete="off" inputmode="numeric">
        <button class="zk-btn zk-btn-primary zk-btn-sm" id="zkTipVerifyBtn" type="button">确认并点亮</button>
      </div>
      <div class="zk-tip-verify-note">订单号在「支付宝 → 我的 → 账单 → 该笔账单详情」里查看：付款方看到的「订单号」就是支付宝交易号（28 位数字）。徽标仅向支持者展示，填订单号后 4 位作自证即可；直接粘贴完整订单号也行，只会取末几位保存。</div>`;
    pay.appendChild(v);
    const input = v.querySelector('#zkTipProof');
    const submit = () => verifyTipProof(input);
    v.querySelector('#zkTipVerifyBtn').addEventListener('click', submit);
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); submit(); } });
    try { v.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); } catch (e) { /* ignore */ }
  }

  function verifyTipProof(input) {
    const raw = String(input.value || '').replace(/\s+/g, '');
    if (!/^[A-Za-z0-9]{4,32}$/.test(raw)) {
      toast('请填写账单详情里「订单号」的后 4 位（数字或字母）', 'error');
      try { input.focus(); } catch (e) { /* ignore */ }
      return;
    }
    // 0.14.2：粘贴完整订单号（28 位）时只保留末 8 位；填 4–8 位则原样保存
    confirmTipDone(raw.length > 8 ? raw.slice(-8) : raw);
  }

  async function confirmTipDone(proof) {
    const tier = state.tipSelected || TIP_TIERS[1];
    clearTipTimers();
    try {
      const r = await send({ type: 'ZANGKE_SET_TIP', tierId: tier.id, tier: tier.tier, emoji: tier.emoji, proof: proof || '', channel: 'alipay' });
      if (!r || !r.ok) { toast((r && r.error) || '操作失败，请重试', 'error'); return; }
      state.settings = { ...(state.settings || {}), tip: (r.settings && r.settings.tip) || { at: Date.now(), tierId: tier.id, tier: tier.tier, emoji: tier.emoji, proof: proof || '', channel: 'alipay' } };
      renderTipper();
      renderFooter();
      renderTipThanks(tier);
      // 0.13.6：感谢页展示后自动返回主界面
      state.tipAutoClose = setTimeout(() => { state.tipAutoClose = null; closeTipView(); }, TIP_AUTO_CLOSE_DELAY);
    } catch (e) {
      toast('操作失败，请重试', 'error');
    }
  }

  function renderTipThanks(tier) {
    tipBody.innerHTML = `
      <div class="zk-tip-thanks">
        <div class="zk-tip-thanks-heart">${tier.emoji || '💛'}</div>
        <div class="zk-tip-thanks-title">感谢你的「${tier.tier}」支持！</div>
        <div class="zk-tip-thanks-text">你的打赏已收到，主界面的「${tier.emoji} ${tier.tier}」徽标已自动点亮——这是你的专属身份标识。上上签会继续打磨、持续更新。</div>
        <div class="zk-tip-thanks-sign">—— CrazyDev</div>
        <button class="zk-btn zk-btn-primary" id="zkTipThanksBtn" type="button">返回主界面</button>
        <div class="zk-tip-thanks-auto">${Math.round(TIP_AUTO_CLOSE_DELAY / 1000)} 秒后自动返回主界面</div>
      </div>`;
    tipBody.querySelector('#zkTipThanksBtn').addEventListener('click', closeTipView);
  }

  function renderFooter() {
    const total = state.items.length;
    const dir = (state.settings && state.settings.externalDir) || {};
    let syncText = '仅本地';
    let dotCls = 'is-local';
    if (dir.enabled) {
      if (state.settings.pendingSync) { syncText = '待同步'; dotCls = 'is-warn'; }
      else { syncText = dir.autoSync ? 'NAS 已同步' : '已同步'; dotCls = 'is-ok'; }
    }
    footLeft.innerHTML = '';
    const dot = el('span', 'zk-dot ' + (state.incognito ? 'is-local' : dotCls));
    footLeft.appendChild(dot);
    if (state.incognito) {
      footLeft.appendChild(document.createTextNode(`无痕 ${total} 条 · 关闭后清除`));
      footLeft.title = '无痕模式：数据与普通窗口隔离，只保存在内存中，关闭无痕窗口后自动清除，也不会写入普通收藏或 NAS 同步';
    } else {
      footLeft.appendChild(document.createTextNode(`本地 ${total} 条 · ${syncText}`));
      footLeft.title = dir.enabled
        ? `外部目录：${dir.name || '未命名'}${state.settings.lastSyncAt ? ' · 上次同步 ' + formatClock(state.settings.lastSyncAt) : ' · 尚未同步'}`
        : '数据始终保留在浏览器本地（IndexedDB），离线可用';
    }
    updateLockFooter();
  }

  function renderAll() {
    renderIncognito();
    renderLockPill();
    renderCapture();
    renderSelects();
    renderTagbarAndList();
    renderSide();
    renderFooter();
    renderTipper();
  }

  function applyState(res) {
    if (!res || !res.ok) return;
    if (typeof res.incognito === 'boolean') state.incognito = res.incognito;
    state.items = Array.isArray(res.items) ? res.items : [];
    state.groups = Array.isArray(res.groups) ? res.groups : [];
    state.tags = Array.isArray(res.tags) ? res.tags : [];
    state.settings = res.settings || {};
    state.session = res.session || {};
    state.stats = res.stats || {};
    const gids = new Set(state.groups.map((g) => g.id));

    const sg = state.settings.currentGroupId;
    state.filterGroup = sg === 'all' || gids.has(sg) ? sg : 'all';
    const cg = state.settings.collectGroupId;
    state.collectGroup = gids.has(cg) ? cg : 'default';
    applySideWidth(state.settings.sideWidth, false);
    renderAll();
  }

  function applySideWidth(value, persist = false) {
    const maxW = Math.max(100, Math.min(320, (panel.clientWidth || 584) - 240));
    const w = Math.max(100, Math.min(maxW, Math.round(Number(value) || 146)));
    state.sideWidth = w;
    panel.style.setProperty('--zk-side-w', w + 'px');
    resizer.setAttribute('aria-valuenow', String(w));
    if (persist) send({ type: 'ZANGKE_UPDATE_SETTINGS', patch: { sideWidth: w } }).catch(() => {});
  }

  async function refreshState() {
    try {
      const res = await send({ type: 'ZANGKE_GET_STATE' });
      if (res && res.ok) applyState(res);
    } catch (e) { /* 后台暂时不可用 */ }
  }

  // -------------------------------------------------------------------------
  // 提示 / 弹窗
  // -------------------------------------------------------------------------
  function toast(text, type = 'info') {
    clearTimeout(state.toastTimer);
    toastEl.hidden = false;
    toastEl.className = 'zk-toast' + (type === 'error' ? ' is-error' : type === 'ok' ? ' is-ok' : '');
    toastEl.innerHTML = `${svg(type === 'error' ? 'alert' : 'check')}<span></span>`;
    toastEl.querySelector('span').textContent = text;
    void toastEl.offsetWidth;
    toastEl.classList.add('is-show');
    state.toastTimer = setTimeout(() => {
      toastEl.classList.remove('is-show');
      setTimeout(() => { if (!toastEl.classList.contains('is-show')) toastEl.hidden = true; }, 260);
    }, 2400);
  }

  function closeModal() {
    state.modal = null;
    state.pendingSecret = false;
    modalLayer.hidden = true;
    modalLayer.innerHTML = '';
  }

  function openModal(type, html, mount) {
    state.modal = type;
    cancelAutoClose();
    modalLayer.hidden = false;
    modalLayer.innerHTML = html;
    if (mount) mount(modalLayer);
  }

  function modalError(layer, message) {
    const err = layer.querySelector('#zkModalError');
    if (err) { err.textContent = message; err.classList.add('is-show'); }
    const modal = layer.querySelector('.zk-modal');
    if (modal) {
      modal.classList.remove('zk-shake');
      void modal.offsetWidth;
      modal.classList.add('zk-shake');
    }
  }

  function modalBusy(layer, busy, label) {
    const ok = layer.querySelector('#zkModalOk');
    if (!ok) return;
    if (busy) {
      ok.dataset.label = ok.innerHTML;
      ok.disabled = true;
      ok.textContent = label || '处理中…';
    } else {
      ok.disabled = false;
      if (ok.dataset.label) { ok.innerHTML = ok.dataset.label; delete ok.dataset.label; }
    }
  }

  const MODAL_FOOT = `<div class="zk-modal-actions"><button class="zk-btn zk-btn-ghost" id="zkModalCancel" type="button">取消</button><button class="zk-btn zk-btn-primary" id="zkModalOk" type="button"></button></div>`;

  function openSetupModal() {
    openModal('setup', `
      <div class="zk-modal" role="dialog" aria-modal="true" aria-label="设置主密码">
        <div class="zk-modal-head">
          <div class="zk-modal-icon is-amber">${svg('key')}</div>
          <div>
            <div class="zk-modal-title">设置主密码</div>
            <div class="zk-modal-desc">用于加密敏感收藏。密码不会上传、不会明文保存，忘记后无法恢复。</div>
          </div>
        </div>
        <div class="zk-modal-body">
          <div class="zk-field"><label class="zk-label" for="zkPw1">主密码</label><input class="zk-input" id="zkPw1" type="password" autocomplete="new-password" placeholder="至少 8 位"></div>
          <div class="zk-strength" id="zkPwStrength" data-score="0"><i></i><i></i><i></i><i></i></div>
          <div class="zk-field"><label class="zk-label" for="zkPw2">确认主密码</label><input class="zk-input" id="zkPw2" type="password" autocomplete="new-password" placeholder="再输入一次"></div>
          <div class="zk-hint">${svg('shield')}<span>AES-256-GCM 加密 · PBKDF2-SHA256 600,000 次派生 · 5 分钟无操作自动锁定</span></div>
          <div class="zk-error" id="zkModalError"></div>
        </div>
        ${MODAL_FOOT}
      </div>
    `, (layer) => {
      const pw1 = layer.querySelector('#zkPw1');
      const pw2 = layer.querySelector('#zkPw2');
      const strength = layer.querySelector('#zkPwStrength');
      const ok = layer.querySelector('#zkModalOk');
      const cancel = layer.querySelector('#zkModalCancel');
      ok.innerHTML = `${svg('lock')} 启用加密`;
      pw1.addEventListener('input', () => { strength.dataset.score = String(pwScore(pw1.value)); });
      cancel.addEventListener('click', closeModal);
      const submit = async () => {
        const a = pw1.value;
        const b = pw2.value;
        if (a.length < 8) { modalError(layer, '密码至少需要 8 位'); pw1.focus(); return; }
        if (a !== b) { modalError(layer, '两次输入的密码不一致'); pw2.focus(); return; }
        modalBusy(layer, true, '正在启用…');
        try {
          const r = await send({ type: 'ZANGKE_SETUP_MASTER', password: a });
          if (!r || !r.ok) { modalError(layer, (r && r.error) || '设置失败'); modalBusy(layer, false); return; }
          await afterUnlockSuccess('加密已启用');
        } catch (e) {
          modalError(layer, (e && e.message) || '设置失败');
          modalBusy(layer, false);
        }
      };
      ok.addEventListener('click', submit);
      pw2.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); submit(); } });
      pw1.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); pw2.focus(); } });
      setTimeout(() => { try { pw1.focus(); } catch {} }, 30);
    });
  }

  function openUnlockModal() {
    const mins = (state.session && state.session.autoLockMinutes) || 5;
    openModal('unlock', `
      <div class="zk-modal" role="dialog" aria-modal="true" aria-label="解锁加密分组">
        <div class="zk-modal-head">
          <div class="zk-modal-icon is-amber">${svg('lock')}</div>
          <div>
            <div class="zk-modal-title">解锁加密分组</div>
            <div class="zk-modal-desc">输入主密码查看加密收藏。连续 ${mins} 分钟无操作会自动重新锁定。</div>
          </div>
        </div>
        <div class="zk-modal-body">
          <div class="zk-field"><label class="zk-label" for="zkUnlockPw">主密码</label><input class="zk-input" id="zkUnlockPw" type="password" autocomplete="current-password" placeholder="输入主密码"></div>
          <div class="zk-hint">${svg('shield')}<span>密文使用 AES-256-GCM；会话密钥只保存在本次浏览器会话的内存中。</span></div>
          <div class="zk-error" id="zkModalError"></div>
        </div>
        ${MODAL_FOOT}
      </div>
    `, (layer) => {
      const pw = layer.querySelector('#zkUnlockPw');
      const ok = layer.querySelector('#zkModalOk');
      const cancel = layer.querySelector('#zkModalCancel');
      ok.innerHTML = `${svg('unlock')} 解锁`;
      cancel.addEventListener('click', closeModal);
      const submit = async () => {
        if (!pw.value) { modalError(layer, '请输入主密码'); return; }
        modalBusy(layer, true, '正在解锁…');
        try {
          const r = await send({ type: 'ZANGKE_UNLOCK', password: pw.value });
          if (!r || !r.ok) {
            modalError(layer, (r && r.error) || '解锁失败');
            modalBusy(layer, false);
            pw.value = '';
            pw.focus();
            return;
          }
          await afterUnlockSuccess('已解锁');
        } catch (e) {
          modalError(layer, (e && e.message) || '解锁失败');
          modalBusy(layer, false);
        }
      };
      ok.addEventListener('click', submit);
      pw.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); submit(); } });
      setTimeout(() => { try { pw.focus(); } catch {} }, 30);
    });
  }

  async function afterUnlockSuccess(message) {
    const proceed = state.pendingSecret;
    const pendingGroup = state.pendingGroup;
    const pendingEncToggle = state.pendingEncToggle;
    state.pendingSecret = false;
    state.pendingGroup = null;
    state.pendingEncToggle = null;
    closeModal();
    await refreshState();
    if (message) toast(message, 'ok');
    if (pendingGroup) {
      const r = await send({ type: 'ZANGKE_ADD_GROUP', name: pendingGroup.name, encrypted: pendingGroup.encrypted, parentId: pendingGroup.parentId || null });
      if (r && r.ok) {
        if (pendingGroup.parentId) state.collapsedGroups.delete(pendingGroup.parentId);
        applyState(r.state);
        const upd = await send({
          type: 'ZANGKE_UPDATE_SETTINGS',
          patch: pendingGroup.target === 'view' ? { currentGroupId: r.group.id } : { collectGroupId: r.group.id }
        });
        if (upd && upd.ok && upd.state) applyState(upd.state);
        toast(`已创建加密分组「${pendingGroup.name}」`, 'ok');
      } else if (r && r.error) toast(r.error, 'error');
    }
    if (pendingEncToggle) {
      await applyGroupEncryption(pendingEncToggle.id, pendingEncToggle.encrypted);
    }
    if (proceed) await saveItem(true);
  }

  async function applyGroupEncryption(id, encrypted) {
    try {
      const r = await send({ type: 'ZANGKE_SET_GROUP_ENCRYPTION', id, encrypted });
      if (r && r.ok) {
        applyState(r.state);
        toast(encrypted ? '已设为加密分组，组内内容已加密' : '已取消分组加密，组内内容已解密', 'ok');
      } else if (r && r.code === 'LOCKED') {
        state.pendingEncToggle = { id, encrypted };
        openUnlockModal();
      } else if (r && r.code === 'NO_MASTER') {
        state.pendingEncToggle = { id, encrypted };
        openSetupModal();
      } else {
        toast((r && r.error) || '操作失败', 'error');
      }
    } catch (e) {
      toast('操作失败：' + ((e && e.message) || '未知错误'), 'error');
    }
  }

  function openEditModal(item) {
    const groupOpts = flattenGroupNodes(state.groups)
      .map(({ group: g, depth }) => `<option value="${esc(g.id)}"${g.id === item.groupId ? ' selected' : ''}>${esc(`${depth ? '　'.repeat(depth) : ''}${g.encrypted ? g.name + ' · 加密' : g.name}`)}</option>`)
      .join('');
    const tagsStr = (item.tags || []).join(', ');
    const customTags = (state.tags || []).filter((t) => t && t.name);
    const pickField = customTags.length ? `
          <div class="zk-field"><label class="zk-label">自定义标签</label><div class="zk-pick-wrap" id="zkEditTagPick"></div></div>` : '';
    openModal('edit', `
      <div class="zk-modal" role="dialog" aria-modal="true" aria-label="编辑收藏">
        <div class="zk-modal-head">
          <div class="zk-modal-icon">${svg('edit')}</div>
          <div>
            <div class="zk-modal-title">编辑收藏</div>
            <div class="zk-modal-desc">${item.secret ? '加密条目保存时会用当前会话密钥重新加密。' : '修改标题、标签或所属分组。'}</div>
          </div>
        </div>
        <div class="zk-modal-body">
          <div class="zk-field"><label class="zk-label" for="zkEditTitle">标题</label><input class="zk-input" id="zkEditTitle" type="text" maxlength="300" value="${esc(item.title || '')}"></div>
          <div class="zk-field"><label class="zk-label" for="zkEditTags">标签</label><input class="zk-input" id="zkEditTags" type="text" placeholder="用逗号分隔" value="${esc(tagsStr)}"></div>
          ${pickField}
          <div class="zk-field"><label class="zk-label" for="zkEditGroup">分组</label><select class="zk-select" id="zkEditGroup" style="height:36px;width:100%;">${groupOpts}</select></div>
          <div class="zk-hint">${svg('sparkles')}<span>标签用逗号分隔；第一个标签决定它在分组内“按标签整理”时的分区位置。${customTags.length ? '点击下方自定义标签可快速添加/移除。' : ''}</span></div>
          <div class="zk-error" id="zkModalError"></div>
        </div>
        ${MODAL_FOOT}
      </div>
    `, (layer) => {
      const titleInput = layer.querySelector('#zkEditTitle');
      const tagsInput = layer.querySelector('#zkEditTags');
      const groupSel = layer.querySelector('#zkEditGroup');
      const ok = layer.querySelector('#zkModalOk');
      const cancel = layer.querySelector('#zkModalCancel');
      ok.innerHTML = `${svg('check')} 保存修改`;
      cancel.addEventListener('click', closeModal);

      // 自定义标签选择器：点击切换，直接读写标签输入框（提交时仍走 splitTags）
      const pickEl = layer.querySelector('#zkEditTagPick');
      if (pickEl) {
        const renderPick = () => {
          const cur = new Set(splitTags(tagsInput.value).map(tagKey));
          for (const btn of pickEl.querySelectorAll('.zk-pick')) {
            btn.classList.toggle('is-on', cur.has(tagKey(btn.dataset.tag)));
          }
        };
        for (const t of customTags) {
          const btn = el('button', 'zk-pick');
          btn.type = 'button';
          btn.dataset.tag = t.name;
          if (typeof t.thumb === 'string' && t.thumb.indexOf('data:image/') === 0) {
            const img = document.createElement('img');
            img.className = 'zk-pick-thumb';
            img.alt = '';
            img.decoding = 'async';
            img.addEventListener('error', () => img.remove(), { once: true });
            img.src = t.thumb;
            btn.appendChild(img);
          }
          btn.appendChild(el('span', '', t.name));
          btn.addEventListener('click', () => {
            const parts = splitTags(tagsInput.value);
            const idx = parts.findIndex((p) => tagKey(p) === tagKey(t.name));
            if (idx >= 0) {
              parts.splice(idx, 1);
            } else {
              if (parts.length >= 6) { toast('标签最多 6 个', 'error'); return; }
              parts.push(t.name);
            }
            tagsInput.value = parts.join(', ');
            renderPick();
          });
          pickEl.appendChild(btn);
        }
        renderPick();
      }

      const submit = async () => {
        modalBusy(layer, true, '正在保存…');
        try {
          const r = await send({
            type: 'ZANGKE_UPDATE_ITEM',
            id: item.id,
            patch: { title: titleInput.value, tags: splitTags(tagsInput.value), groupId: groupSel.value }
          });
          if (!r || !r.ok) {
            modalError(layer, (r && r.error) || '保存失败');
            modalBusy(layer, false);
            if (r && r.code === 'LOCKED') { closeModal(); openUnlockModal(); }
            return;
          }
          closeModal();
          applyState(r.state);
          toast('已保存', 'ok');
        } catch (e) {
          modalError(layer, (e && e.message) || '保存失败');
          modalBusy(layer, false);
        }
      };
      ok.addEventListener('click', submit);
      titleInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); submit(); } });
      setTimeout(() => { try { titleInput.focus(); titleInput.select(); } catch {} }, 30);
    });
  }

  function openDeleteModal(item) {
    const label = item.locked ? '加密内容' : (item.title || '这条收藏');
    openModal('confirm', `
      <div class="zk-modal" role="dialog" aria-modal="true" aria-label="删除收藏">
        <div class="zk-modal-head">
          <div class="zk-modal-icon is-rose">${svg('trash')}</div>
          <div>
            <div class="zk-modal-title">删除这条收藏？</div>
            <div class="zk-modal-desc">“${esc(label)}”${item.secret ? ' 是一条加密收藏，' : ''}删除后无法恢复。</div>
          </div>
        </div>
        <div class="zk-error is-show" id="zkModalError"></div>
        ${MODAL_FOOT}
      </div>
    `, (layer) => {
      const ok = layer.querySelector('#zkModalOk');
      const cancel = layer.querySelector('#zkModalCancel');
      const err = layer.querySelector('#zkModalError');
      if (err) err.classList.remove('is-show');
      ok.innerHTML = `${svg('trash')} 删除`;
      ok.classList.remove('zk-btn-primary');
      ok.classList.add('zk-btn-danger');
      cancel.addEventListener('click', closeModal);
      const submit = async () => {
        modalBusy(layer, true, '正在删除…');
        try {
          const r = await send({ type: 'ZANGKE_DELETE_ITEM', id: item.id });
          if (!r || !r.ok) { modalError(layer, (r && r.error) || '删除失败'); modalBusy(layer, false); return; }
          closeModal();
          applyState(r.state);
          toast('已删除', 'ok');
        } catch (e) {
          modalError(layer, (e && e.message) || '删除失败');
          modalBusy(layer, false);
        }
      };
      ok.addEventListener('click', submit);
      setTimeout(() => { try { cancel.focus(); } catch {} }, 30);
    });
  }

  function openNewGroupModal(target, parentId = null) {
    const parent = parentId ? state.groups.find((g) => g.id === parentId) : null;
    const isChild = !!parent;
    const parentEnc = !!(parent && parent.encrypted);
    openModal('group', `
      <div class="zk-modal" role="dialog" aria-modal="true" aria-label="${isChild ? '新建下级分组' : '新建分组'}">
        <div class="zk-modal-head">
          <div class="zk-modal-icon">${svg('folder')}</div>
          <div>
            <div class="zk-modal-title">${isChild ? '新建下级分组' : '新建分组'}</div>
            <div class="zk-modal-desc">${isChild ? `上级分组：${esc(parent.name)}。` : ''}${target === 'view' ? '创建后切换到新分组查看。' : '创建后作为当前收藏的目标分组。'}</div>
          </div>
        </div>
        <div class="zk-modal-body">
          <div class="zk-field"><label class="zk-label" for="zkGroupName">分组名称</label><input class="zk-input" id="zkGroupName" type="text" maxlength="20" placeholder="例如：稍后阅读、工作、灵感"></div>
          <label class="zk-check-row" for="zkGroupEnc"><input id="zkGroupEnc" type="checkbox"${parentEnc ? ' checked disabled' : ''}>${svg('lock', 13)}<span>${parentEnc ? '加密分组（上级为加密分组，自动继承）' : '加密分组（组内所有页面自动加密保存）'}</span></label>
          <div class="zk-error" id="zkModalError"></div>
        </div>
        ${MODAL_FOOT}
      </div>
    `, (layer) => {
      const input = layer.querySelector('#zkGroupName');
      const encBox = layer.querySelector('#zkGroupEnc');
      const ok = layer.querySelector('#zkModalOk');
      const cancel = layer.querySelector('#zkModalCancel');
      ok.innerHTML = `${svg('plus')} 创建分组`;
      cancel.addEventListener('click', closeModal);
      const submit = async () => {
        const name = input.value.trim();
        if (!name) { modalError(layer, '请输入分组名称'); input.focus(); return; }
        modalBusy(layer, true, '正在创建…');
        try {
          const wantEnc = parentEnc ? true : !!(encBox && encBox.checked);
          const r = await send({ type: 'ZANGKE_ADD_GROUP', name, encrypted: wantEnc, parentId: parent ? parent.id : null });
          if (r && r.ok === false && r.code === 'NO_MASTER') {
            modalBusy(layer, false);
            closeModal();
            state.pendingSecret = false;
            state.pendingGroup = { name, target, encrypted: true, parentId: parent ? parent.id : null };
            openSetupModal();
            return;
          }
          if (!r || !r.ok) { modalError(layer, (r && r.error) || '创建失败'); modalBusy(layer, false); return; }
          const gid = r.group.id;
          closeModal();
          if (parent) state.collapsedGroups.delete(parent.id);
          applyState(r.state);
          const upd = await send({
            type: 'ZANGKE_UPDATE_SETTINGS',
            patch: target === 'view' ? { currentGroupId: gid } : { collectGroupId: gid }
          });
          if (upd && upd.ok && upd.state) applyState(upd.state);
          toast(`已创建${wantEnc ? '加密' : ''}${isChild ? '下级' : ''}分组「${name}」`, 'ok');
        } catch (e) {
          modalError(layer, (e && e.message) || '创建失败');
          modalBusy(layer, false);
        }
      };
      ok.addEventListener('click', submit);
      input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); submit(); } });
      setTimeout(() => { try { input.focus(); } catch {} }, 30);
    });
  }

  // -------------------------------------------------------------------------
  // 收藏
  // -------------------------------------------------------------------------
  function setSaving(on) {
    saveBtn.disabled = on;
    saveSecretBtn.disabled = on;
  }

  // -------------------------------------------------------------------------
  // 封面图：优先使用页面封面/文章首图，读不到时退回页面截图
  // -------------------------------------------------------------------------
  // 图标类来源（站点 logo / favicon / 方形徽标）：接近正方且尺寸不大，
  // 直接按 16:9 裁切会被放大到占满整个图框，需要单独处理。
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
  function iconToThumbCanvas(bmp) {
    const W = 400;
    const H = 225;
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    try { ctx.filter = 'blur(28px) saturate(1.05)'; } catch (e) { /* 老环境忽略 */ }
    const ratio = W / H;
    let cw = bmp.width;
    let ch = cw / ratio;
    if (ch < bmp.height) { ch = bmp.height; cw = ch * ratio; }
    ctx.drawImage(bmp, (W - cw) / 2, (H - ch) / 2, cw, ch);
    ctx.filter = 'none';
    ctx.fillStyle = 'rgba(5, 8, 22, 0.42)';
    ctx.fillRect(0, 0, W, H);
    const maxW = Math.round(W * 0.86);
    const maxH = Math.round(H * 0.8);
    const k = Math.min(maxW / bmp.width, maxH / bmp.height);
    const iw = Math.max(1, Math.round(bmp.width * k));
    const ih = Math.max(1, Math.round(bmp.height * k));
    ctx.drawImage(bmp, Math.round((W - iw) / 2), Math.round((H - ih) / 2), iw, ih);
    let out = '';
    try { out = canvas.toDataURL('image/webp', 0.72); } catch (e) { out = ''; }
    if (!out || out.indexOf('data:image/webp') !== 0) {
      try { out = canvas.toDataURL('image/jpeg', 0.78); } catch (e) { out = ''; }
    }
    return out && out.indexOf('data:image/') === 0 ? out : null;
  }

  function drawBitmapToThumb(bmp) {
    const W = 400;
    const H = 225;
    const ratio = W / H;
    let cw = bmp.width;
    let ch = Math.round(cw / ratio);
    if (ch > bmp.height) {
      ch = bmp.height;
      cw = Math.round(ch * ratio);
    }
    const sx = Math.round((bmp.width - cw) / 2);
    const sy = Math.round((bmp.height - ch) * 0.4);
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(bmp, sx, sy, cw, ch, 0, 0, W, H);
    let out = '';
    try { out = canvas.toDataURL('image/webp', 0.72); } catch (e) { out = ''; }
    if (!out || out.indexOf('data:image/webp') !== 0) {
      try { out = canvas.toDataURL('image/jpeg', 0.78); } catch (e) { out = ''; }
    }
    return out && out.indexOf('data:image/') === 0 ? out : null;
  }

  // 在页面上下文里下载并裁剪封面图（同源图片、开放 CORS 的 CDN 可直接读取）
  async function fetchCoverInPage(url, timeoutMs = 3500) {
    if (!url) return null;
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      let blob;
      if (/^data:image\//i.test(url)) {
        blob = await (await fetch(url)).blob();
      } else {
        const res = await fetch(url, { credentials: 'omit', referrerPolicy: 'no-referrer', signal: ctrl.signal });
        if (!res || !res.ok) return null;
        blob = await res.blob();
      }
      if (!blob || blob.size < 256 || blob.size > 20 * 1024 * 1024) return null;
      const type = String(blob.type || '').toLowerCase();
      if (type.includes('svg') || type.includes('html') || type.includes('text/')) return null;
      const bmp = await createImageBitmap(blob);
      try {
        if (!bmp || bmp.width < 48 || bmp.height < 48) return null;
        if (isIconBitmap(bmp)) {
          const iconThumb = iconToThumbCanvas(bmp);
          return iconThumb ? { thumb: iconThumb, icon: true } : null;
        }
        const thumb = drawBitmapToThumb(bmp);
        return thumb ? { thumb, icon: false } : null;
      } finally {
        if (typeof bmp.close === 'function') bmp.close();
      }
    } catch (e) {
      return null;
    } finally {
      clearTimeout(timer);
    }
  }

  // 后台下载（不受页面 CSP 限制；有主机权限时也不受 CORS 限制）
  async function fetchCoverViaBackground(url) {
    try {
      const r = await send({ type: 'ZANGKE_FETCH_COVER', url });
      if (r && r.ok && typeof r.thumb === 'string' && r.thumb.indexOf('data:image/') === 0) {
        return { thumb: r.thumb, icon: !!r.icon };
      }
    } catch (e) { /* ignore */ }
    return null;
  }

  function startCoverResolve() {
    const seq = ++state.coverSeq;
    state.thumb = null;
    state.thumbSource = '';
    const info = state.pageInfo || {};
    const covers = Array.isArray(info.covers) ? info.covers : (info.cover ? [{ url: info.cover }] : []);
    const rect = info.coverRect;
    if (!covers.length && !rect) { state.coverPromise = null; return; }
    const deadline = Date.now() + 7000;
    const p = (async () => {
      for (const c of covers.slice(0, 4)) {
        if (state.coverSeq !== seq || Date.now() > deadline) return null;
        const url = typeof c === 'string' ? c : (c && c.url);
        if (!url) continue;
        let got = await fetchCoverViaBackground(url);
        if (!got && state.coverSeq === seq && Date.now() < deadline) got = await fetchCoverInPage(url);
        if (got && got.thumb && state.coverSeq === seq) {
          state.thumb = got.thumb;
          state.thumbSource = got.icon ? 'cover-icon' : 'cover';
          if (state.open) renderCapture();
          return state.thumb;
        }
      }
      if (state.coverSeq !== seq) return null;
      // 封面图跨域读取失败：若封面元素在视口内，直接从截图里裁出该区域
      if (rect && rect.w >= 120 && rect.h >= 70) {
        const cropped = await captureFresh(rect);
        if (cropped && state.coverSeq === seq) {
          state.thumb = cropped;
          state.thumbSource = 'cover-crop';
          if (state.open) renderCapture();
          return cropped;
        }
      }
      return null;
    })().catch(() => null);
    state.coverPromise = p;
    p.then(() => { if (state.coverPromise === p) state.coverPromise = null; });
  }

  async function captureFresh(rect) {
    if (state.captureBusy) return null;
    state.captureBusy = true;
    host.style.visibility = 'hidden';
    await sleep(110);
    let shot = null;
    try {
      const info = state.pageInfo || {};
      const r = await send({ type: 'ZANGKE_CAPTURE', rect: rect || null, viewport: info.viewport || null });
      if (r && r.ok && r.shot) shot = r.shot;
    } catch (e) { /* ignore */ }
    await sleep(30);
    host.style.visibility = 'visible';
    state.captureBusy = false;
    return shot;
  }

  async function saveItem(secret) {
    if (state.busy) return;
    if (!state.pageInfo || !state.pageInfo.url) { toast('无法读取当前页面信息', 'error'); return; }
    if (secret) {
      if (!state.session || !state.session.hasMaster) { state.pendingSecret = true; openSetupModal(); return; }
      if (!state.session.unlocked) { state.pendingSecret = true; openUnlockModal(); return; }
    }
    state.busy = true;
    setSaving(true);
    try {
      // 页面可能发生 SPA 跳转，收藏前刷新一次页面信息
      const fresh = extractPageInfoLocal();
      if (fresh.url && fresh.url !== state.pageInfo.url) {
        state.pageInfo = fresh;
        state.shot = null;
        state.shotDirty = true;
        state.suggestedTags = [];
        renderCapture();
        refreshSuggestedTags();
        startCoverResolve();
      }

      // 若封面图仍在解析中，稍等片刻（最多 4 秒），拿到封面图就不再依赖截图
      if (state.coverPromise) {
        try { await Promise.race([state.coverPromise, sleep(4000)]); } catch (e) { /* ignore */ }
      }
      let shot = state.shot;
      if (!state.thumb && (state.shotDirty || !shot)) {
        const s = await captureFresh();
        if (s) { shot = s; state.shot = s; state.shotDirty = false; }
      }
      const thumb = state.thumb || shot;

      const res = await send({
        type: 'ZANGKE_ADD',
        payload: {
          url: state.pageInfo.url,
          title: state.pageInfo.title,
          description: state.pageInfo.description,
          siteName: state.pageInfo.siteName,
          thumb,
          groupId: state.collectGroup || 'default',
          secret: !!secret
        }
      });
      if (res && res.ok) {
        applyState(res.state);
        if (secret) toast(res.updated ? '已更新加密收藏' : '已加密收藏到加密分组', 'ok');
        else toast(res.updated ? '已更新收藏' : '已收藏', 'ok');
      } else if (res && res.code === 'LOCKED') {
        state.pendingSecret = true;
        openUnlockModal();
      } else {
        toast((res && res.error) || '收藏失败', 'error');
      }
    } catch (e) {
      toast('收藏失败：' + ((e && e.message) || '未知错误'), 'error');
    } finally {
      state.busy = false;
      setSaving(false);
    }
  }

  let tagSeq = 0;
  async function refreshSuggestedTags() {
    const seq = ++tagSeq;
    const info = state.pageInfo || {};
    if (!info.url) { state.suggestedTags = []; renderCaptureTags(); return; }
    try {
      const r = await send({
        type: 'ZANGKE_SUGGEST_TAGS',
        url: info.url, title: info.title || '', description: info.description || '', siteName: info.siteName || ''
      });
      if (seq === tagSeq && r && r.ok) {
        state.suggestedTags = r.tags || [];
        renderCaptureTags();
      }
    } catch (e) { /* ignore */ }
  }

  // -------------------------------------------------------------------------
  // 活动心跳 / 自动锁定倒计时
  // -------------------------------------------------------------------------
  async function sendTouch(force = false) {
    if (!state.open || !state.session || !state.session.unlocked) return;
    const now = Date.now();
    if (!force && now - state.touchAt < 4000) return;
    state.touchAt = now;
    try {
      const r = await send({ type: 'ZANGKE_TOUCH' });
      if (r && r.expiresAt && state.session && state.session.unlocked) {
        state.session.expiresAt = r.expiresAt;
        updateLockFooter();
      } else if (r && r.expiresAt === 0 && state.session && state.session.unlocked) {
        await handleLocked();
      }
    } catch (e) { /* ignore */ }
  }

  function startCountdown() {
    stopCountdown();
    state.countdownTimer = setInterval(tickCountdown, 1000);
  }

  function stopCountdown() {
    if (state.countdownTimer) { clearInterval(state.countdownTimer); state.countdownTimer = null; }
  }

  let expiryRefreshing = false;
  async function tickCountdown() {
    if (!state.open) return;
    const s = state.session || {};
    if (!s.hasMaster || !s.unlocked) return;
    if ((s.expiresAt || 0) - Date.now() > 0) { updateLockFooter(); return; }
    if (expiryRefreshing) return;
    expiryRefreshing = true;
    // 到点立即在本地遮蔽加密内容，再向后台确认（后台会清除会话密钥）
    state.items = state.items.map((i) => i.secret
      ? { ...i, locked: true, title: '加密内容', url: '', description: '', tags: [], thumb: null }
      : i);
    state.session = { ...s, unlocked: false, expiresAt: 0 };
    renderAll();
    try {
      const res = await send({ type: 'ZANGKE_GET_STATE' });
      if (res && res.ok) applyState(res);
    } catch (e) { /* ignore */ }
    expiryRefreshing = false;
  }

  async function handleLocked() {
    const was = !!(state.session && state.session.unlocked);
    if (state.modal === 'edit' || state.modal === 'confirm' || state.modal === 'group') closeModal();
    await refreshState();
    if (was && state.open) toast('已自动锁定', 'ok');
  }

  // -------------------------------------------------------------------------
  // 抽屉开关 / 热区
  // -------------------------------------------------------------------------
  function openDrawer() {
    state.open = true;
    host.style.visibility = 'visible';
    root.dataset.open = 'false';
    renderIncognito();
    renderLockPill();
    renderCapture();
    renderSide();
    renderFooter();
    renderTipper();
    void panel.offsetWidth;
    requestAnimationFrame(() => { if (state.open) root.dataset.open = 'true'; });
    attachDocListeners();
    startCountdown();
    try { panel.focus({ preventScroll: true }); } catch (e) {}
    refreshState().then(() => {
      if (state.open) sendTouch(true);
    });
    refreshSuggestedTags();
  }

  function closeDrawer() {
    if (!state.open) return;
    state.open = false;
    root.dataset.open = 'false';
    detachDocListeners();
    stopCountdown();
    cancelAutoClose();
    closeModal();
    if (!tipView.hidden) closeTipView();
    clearTimeout(state.closeTimerHide);
    state.closeTimerHide = setTimeout(() => { if (!state.open) host.style.visibility = 'hidden'; }, 380);
  }

  function handleToggle(msg) {
    if (state.open) { closeDrawer(); return; }
    clearTimeout(state.closeTimerHide);
    if (msg && msg.pageInfo && msg.pageInfo.url) state.pageInfo = msg.pageInfo;
    else state.pageInfo = extractPageInfoLocal();
    if (msg && typeof msg.shot === 'string') state.shot = msg.shot;
    if (msg && typeof msg.incognito === 'boolean') state.incognito = msg.incognito;
    state.shotDirty = false;
    state.thumb = null;
    state.thumbSource = '';
    state.query = '';
    state.filterTag = 'all';
    state.suggestedTags = [];
    state.pendingSecret = false;
    searchInput.value = '';
    searchClear.hidden = true;
    closeModal();
    openDrawer();
    startCoverResolve();
  }

  function scheduleAutoClose() {
    if (state.modal || state.closeTimerAuto) return;
    state.closeTimerAuto = setTimeout(() => {
      state.closeTimerAuto = null;
      if (!state.open || state.modal) return;
      closeDrawer();
    }, 420);
  }

  function cancelAutoClose() {
    if (state.closeTimerAuto) { clearTimeout(state.closeTimerAuto); state.closeTimerAuto = null; }
  }

  function onDocMouseMove(e) {
    if (!state.open) return;
    if (state.modal) { cancelAutoClose(); return; }
    const rect = panel.getBoundingClientRect();
    // 热区 = 画布宽度 × 1.2（向页面内侧多留 20% 缓冲），避免鼠标轻微移出就收起
    const heatLeft = rect.left - rect.width * 0.2;
    if (e.clientX >= heatLeft) cancelAutoClose();
    else scheduleAutoClose();
  }

  function onDocMouseLeave(e) {
    if (!state.open || state.modal) return;
    if (e.relatedTarget) return;
    scheduleAutoClose();
  }

  function onPageScroll(e) {
    if (!state.open) return;
    const t = e.target;
    if (t === document || t === document.documentElement || t === document.body) state.shotDirty = true;
  }

  function onDocKeyDown(e) {
    if (!state.open) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      if (state.modal) closeModal();
      else if (!tipView.hidden) closeTipView();
      else closeDrawer();
    }
  }

  function attachDocListeners() {
    document.addEventListener('mousemove', onDocMouseMove, true);
    document.documentElement.addEventListener('mouseleave', onDocMouseLeave);
    document.addEventListener('keydown', onDocKeyDown, true);
    window.addEventListener('scroll', onPageScroll, true);
  }

  function detachDocListeners() {
    document.removeEventListener('mousemove', onDocMouseMove, true);
    document.documentElement.removeEventListener('mouseleave', onDocMouseLeave);
    document.removeEventListener('keydown', onDocKeyDown, true);
    window.removeEventListener('scroll', onPageScroll, true);
  }

  // -------------------------------------------------------------------------
  // 事件绑定
  // -------------------------------------------------------------------------
  // 阻止抽屉内交互事件冒泡到宿主页面（避免触发页面快捷键/菜单/拖拽）
  ['click', 'mousedown', 'mouseup', 'pointerdown', 'pointerup', 'dblclick', 'contextmenu', 'wheel', 'touchstart', 'touchmove'].forEach((type) => {
    panel.addEventListener(type, (e) => { e.stopPropagation(); }, { passive: true });
  });
  panel.addEventListener('keyup', (e) => { e.stopPropagation(); });
  panel.addEventListener('keypress', (e) => { e.stopPropagation(); });
  panel.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { e.stopPropagation(); return; }
    e.stopPropagation();
    if (state.modal) return;
    if (!tipView.hidden) return;
    if (e.key === 'Enter' && !e.isComposing) {
      const active = shadow.activeElement || panel;
      const tag = active && active.tagName ? active.tagName.toLowerCase() : '';
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || tag === 'button') return;
      e.preventDefault();
      saveItem(false);
    }
  });
  panel.addEventListener('pointermove', () => { sendTouch(false); });
  panel.addEventListener('click', () => { sendTouch(false); });

  // 分隔条拖拽：调整左侧分组栏与右侧内容区的宽度
  let resizing = false;
  resizer.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.preventDefault();
    resizing = true;
    panel.classList.add('is-resizing');
    try { resizer.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
  });
  resizer.addEventListener('pointermove', (e) => {
    if (!resizing) return;
    const left = panel.getBoundingClientRect().left;
    applySideWidth(e.clientX - left, false);
  });
  const endResize = (e) => {
    if (!resizing) return;
    resizing = false;
    panel.classList.remove('is-resizing');
    try { resizer.releasePointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    applySideWidth(state.sideWidth, true);
  };
  resizer.addEventListener('pointerup', endResize);
  resizer.addEventListener('pointercancel', endResize);
  resizer.addEventListener('keydown', (e) => {
    const step = e.shiftKey ? 32 : 12;
    if (e.key === 'ArrowLeft') { e.preventDefault(); applySideWidth(state.sideWidth - step, true); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); applySideWidth(state.sideWidth + step, true); }
    else if (e.key === 'Home') { e.preventDefault(); applySideWidth(146, true); }
  });

  closeBtn.addEventListener('click', closeDrawer);
  settingsBtn.addEventListener('click', async () => {
    try { await send({ type: 'ZANGKE_OPEN_OPTIONS' }); } catch (e) {}
    closeDrawer();
  });

  if (tipBtn) tipBtn.addEventListener('click', openTipView);
  tipBack.addEventListener('click', closeTipView);

  lockPill.addEventListener('click', async () => {
    const s = state.session || {};
    if (!s.hasMaster) { state.pendingSecret = false; openSetupModal(); return; }
    if (s.unlocked) {
      try {
        const r = await send({ type: 'ZANGKE_LOCK' });
        if (r && r.ok) { applyState(r.state); toast('已锁定', 'ok'); }
      } catch (e) {}
    } else {
      state.pendingSecret = false;
      openUnlockModal();
    }
  });

  saveBtn.addEventListener('click', () => saveItem(false));
  saveSecretBtn.addEventListener('click', () => saveItem(true));

  sideList.addEventListener('click', (e) => {
    const addChildBtn = e.target.closest('[data-add-child]');
    if (addChildBtn) {
      const g = state.groups.find((x) => x.id === addChildBtn.dataset.addChild);
      if (g) { state.collapsedGroups.delete(g.id); openNewGroupModal('view', g.id); }
      return;
    }
    const encBtn = e.target.closest('.zk-side-enc');
    if (encBtn) {
      const g = state.groups.find((x) => x.id === encBtn.dataset.encGroup);
      if (g) applyGroupEncryption(g.id, !g.encrypted);
      return;
    }
    const caret = e.target.closest('.zk-side-caret');
    if (caret) {
      const gid = caret.dataset.caret;
      if (state.collapsedGroups.has(gid)) state.collapsedGroups.delete(gid);
      else state.collapsedGroups.add(gid);
      renderSide();
      return;
    }
    const pageBtn = e.target.closest('.zk-side-page');
    if (pageBtn) {
      const it = state.items.find((x) => x.id === pageBtn.dataset.item);
      if (it) openItem(it);
      return;
    }
    const item = e.target.closest('.zk-side-item');
    if (item) {
      selectGroup(item.dataset.group, 'all');
      const g = state.groups.find((x) => x.id === item.dataset.group);
      if (g && g.encrypted && !state.session.unlocked) {
        state.pendingSecret = false;
        openUnlockModal();
      }
    }
  });

  // 侧栏与主列表拖拽（0.15.0 分组；0.15.5 增加收藏条目）：
  // 分组：拖到分组行中间 / 该分组的展开区域 → 成为下级；拖到行上 / 下边缘 → 同级排序；拖到空白处 → 移到顶层末尾。
  // 收藏条目（侧栏页面行、主列表卡片 / 列表行）：拖到同组条目上 / 下半部分 → 组内排序；
  //   拖到其它分组行或分组区域 → 移动到该分组；拖到其它分组的条目上 → 移动到该分组并按落点插入。
  let drag = null; // { kind: 'group', id } | { kind: 'item', id, groupId }
  let drop = null; // { kind:'group', id, mode } | { kind:'root' } | { kind:'item', id, mode } | { kind:'into-group', id }
  const dropAllowed = (targetId) => {
    if (!drag || drag.kind !== 'group' || !targetId || targetId === drag.id) return false;
    return !groupDescendantIdsOf(state.groups, drag.id).has(targetId);
  };
  const groupRowOf = (wrap) => {
    if (!wrap || !wrap.dataset.group || wrap.dataset.group === 'all') return null;
    return wrap.querySelector(':scope > .zk-side-grow > .zk-side-item[data-drag-group]');
  };
  const clearDropMarks = () => {
    sideList.classList.remove('is-drop-root');
    sideList.querySelectorAll('.is-drop-before, .is-drop-after, .is-drop-into')
      .forEach((n) => n.classList.remove('is-drop-before', 'is-drop-after', 'is-drop-into'));
    listEl.querySelectorAll('.is-drop-before, .is-drop-after, .is-drop-into')
      .forEach((n) => n.classList.remove('is-drop-before', 'is-drop-after', 'is-drop-into'));
    drop = null;
  };
  const endDrag = () => {
    clearDropMarks();
    sideList.classList.remove('is-dragging');
    sideList.querySelectorAll('.is-dragging').forEach((n) => n.classList.remove('is-dragging'));
    listEl.querySelectorAll('.is-dragging').forEach((n) => n.classList.remove('is-dragging'));
    drag = null;
  };
  const beginItemDrag = (e, item, node) => {
    drag = { kind: 'item', id: item.id, groupId: item.groupId };
    try { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', 'zangke-item:' + item.id); } catch (err) { /* ignore */ }
    node.classList.add('is-dragging');
    sideList.classList.add('is-dragging');
  };
  const inferItemDrop = (e) => {
    const t = e.target;
    if (!t || !t.closest) return null;
    const page = t.closest('.zk-side-page');
    if (page && page.dataset.item) {
      const r = page.getBoundingClientRect();
      const ratio = r.height > 0 ? (e.clientY - r.top) / r.height : 0.5;
      return { kind: 'item', id: page.dataset.item, mode: ratio < 0.5 ? 'before' : 'after' };
    }
    const card = t.closest('.zk-card, .zk-row');
    if (card && card.dataset.item) {
      const r = card.getBoundingClientRect();
      const isRow = card.classList.contains('zk-row');
      const after = isRow ? (e.clientY > r.top + r.height / 2) : (e.clientX > r.left + r.width / 2);
      return { kind: 'item', id: card.dataset.item, mode: after ? 'after' : 'before' };
    }
    const gbtn = t.closest('[data-drag-group]');
    if (gbtn && gbtn.dataset.dragGroup) return { kind: 'into-group', id: gbtn.dataset.dragGroup };
    const gw = t.closest('.zk-side-group');
    if (gw && gw.dataset.group && gw.dataset.group !== 'all') return { kind: 'into-group', id: gw.dataset.group };
    return null;
  };
  const itemDropToast = (gid) => {
    const g = state.groups.find((x) => x.id === gid);
    toast(`已移动到「${g ? g.name : '分组'}」`, 'ok');
  };
  const handleItemDrop = async (cur, d) => {
    if (!cur || cur.kind !== 'item' || !d) return;
    const item = state.items.find((x) => x.id === cur.id);
    if (!item) return;
    if (d.kind === 'into-group') {
      if (!d.id || d.id === item.groupId) return;
      if (!state.groups.some((g) => g.id === d.id)) return;
      const res = await send({ type: 'ZANGKE_MOVE_ITEMS', ids: [item.id], groupId: d.id });
      if (res && res.ok) {
        if (res.state) applyState(res.state);
        itemDropToast(d.id);
      } else {
        toast((res && res.error) || '移动失败', 'error');
      }
      return;
    }
    if (d.kind === 'item') {
      const target = state.items.find((x) => x.id === d.id);
      if (!target || target.id === item.id) return;
      const gid = target.groupId;
      const seq = state.items.filter((x) => x.groupId === gid).sort(compareManualItems).map((x) => x.id);
      const rest = seq.filter((id) => id !== item.id);
      let at = rest.indexOf(target.id);
      if (at < 0) at = rest.length - 1;
      if (d.mode === 'after') at += 1;
      at = Math.max(0, Math.min(at, rest.length));
      rest.splice(at, 0, item.id);
      if (item.groupId === gid) {
        if (rest.join('|') === seq.join('|')) return;
        const res = await send({ type: 'ZANGKE_REORDER_ITEMS', groupId: gid, orderedIds: rest });
        if (res && res.ok) {
          if (res.state) applyState(res.state);
          const g = state.groups.find((x) => x.id === gid);
          toast(`已调整「${g ? g.name : '分组'}」内的顺序`, 'ok');
        } else {
          toast((res && res.error) || '排序失败', 'error');
        }
        return;
      }
      // 跨组：先移动到目标分组（移入后暂排最前），再按落点顺序写入 order
      const mv = await send({ type: 'ZANGKE_MOVE_ITEMS', ids: [item.id], groupId: gid });
      if (!mv || !mv.ok) { toast((mv && mv.error) || '移动失败', 'error'); return; }
      const rr = await send({ type: 'ZANGKE_REORDER_ITEMS', groupId: gid, orderedIds: rest });
      if (rr && rr.ok) { if (rr.state) applyState(rr.state); }
      else if (mv.state) applyState(mv.state);
      itemDropToast(gid);
    }
  };

  sideList.addEventListener('dragstart', (e) => {
    const page = e.target.closest('.zk-side-page');
    if (page) {
      const it = state.items.find((x) => x.id === page.dataset.item);
      if (!it) return;
      beginItemDrag(e, it, page);
      return;
    }
    const btn = e.target.closest('[data-drag-group]');
    if (!btn) return;
    drag = { kind: 'group', id: btn.dataset.dragGroup };
    try { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', drag.id); } catch (err) { /* ignore */ }
    btn.classList.add('is-dragging');
    sideList.classList.add('is-dragging');
  });
  sideList.addEventListener('dragend', endDrag);
  // 进入新的落点元素时先允许放置，dragover 才会及时触发（否则进入某行后要等浏览器下一次轮询）
  sideList.addEventListener('dragenter', (e) => {
    if (drag && e.target.closest && e.target.closest('.zk-side-list')) e.preventDefault();
  });
  sideList.addEventListener('dragover', (e) => {
    if (!drag) return;
    if (!e.target.closest('.zk-side-list')) return;
    e.preventDefault();
    try { e.dataTransfer.dropEffect = 'move'; } catch (err) { /* ignore */ }
    if (drag.kind === 'item') {
      const page = e.target.closest('.zk-side-page');
      if (page) {
        const tid = page.dataset.item;
        if (!tid || tid === drag.id) { if (drop) clearDropMarks(); return; }
        const r = page.getBoundingClientRect();
        const ratio = r.height > 0 ? (e.clientY - r.top) / r.height : 0.5;
        const mode = ratio < 0.5 ? 'before' : 'after';
        if (drop && drop.kind === 'item' && drop.id === tid && drop.mode === mode) return;
        clearDropMarks();
        drop = { kind: 'item', id: tid, mode };
        page.classList.add('is-drop-' + mode);
        return;
      }
      const gbtn = e.target.closest('[data-drag-group]');
      if (gbtn) {
        const gid = gbtn.dataset.dragGroup;
        if (gid && gid !== drag.groupId) {
          if (drop && drop.kind === 'into-group' && drop.id === gid) return;
          clearDropMarks();
          drop = { kind: 'into-group', id: gid };
          gbtn.classList.add('is-drop-into');
        } else if (drop) clearDropMarks();
        return;
      }
      const gw = e.target.closest('.zk-side-group');
      if (gw) {
        const gid = gw.dataset.group;
        if (gid && gid !== drag.groupId) {
          if (drop && drop.kind === 'into-group' && drop.id === gid) return;
          clearDropMarks();
          drop = { kind: 'into-group', id: gid };
          const row = groupRowOf(gw);
          if (row) row.classList.add('is-drop-into');
        } else if (drop) clearDropMarks();
        return;
      }
      if (drop) clearDropMarks();
      return;
    }
    // 分组拖拽
    const target = e.target.closest('[data-drag-group]');
    if (target) {
      const tid = target.dataset.dragGroup;
      // 落在分组行上但不允许（自身 / 自己的子孙）：不高亮、不响应；不能当成空白区处理
      if (!dropAllowed(tid)) { if (drop) clearDropMarks(); return; }
      const r = target.getBoundingClientRect();
      const ratio = r.height > 0 ? (e.clientY - r.top) / r.height : 0.5;
      const mode = ratio < 0.28 ? 'before' : ratio > 0.72 ? 'after' : 'into';
      if (drop && drop.kind === 'group' && drop.id === tid && drop.mode === mode) return;
      clearDropMarks();
      drop = { kind: 'group', id: tid, mode };
      target.classList.add('is-drop-' + mode);
      return;
    }
    // 分组区域（展开的收藏列表 / 子分组区域）→ 成为该分组的下级
    const gw = e.target.closest('.zk-side-group');
    if (gw && gw.dataset.group && gw.dataset.group !== 'all') {
      const tid = gw.dataset.group;
      if (dropAllowed(tid)) {
        if (drop && drop.kind === 'group' && drop.id === tid && drop.mode === 'into') return;
        clearDropMarks();
        drop = { kind: 'group', id: tid, mode: 'into' };
        const row = groupRowOf(gw);
        if (row) row.classList.add('is-drop-into');
      } else if (drop) clearDropMarks();
      return;
    }
    // 空白处 / 「全部收藏」→ 移到顶层末尾
    if (drop && drop.kind === 'root') return;
    clearDropMarks();
    drop = { kind: 'root' };
    sideList.classList.add('is-drop-root');
  });
  sideList.addEventListener('dragleave', (e) => {
    if (e.target.closest('.zk-side-list') && !sideList.contains(e.relatedTarget)) {
      sideList.classList.remove('is-drop-root');
      if (drop && drop.kind === 'root') drop = null;
    }
  });
  sideList.addEventListener('drop', async (e) => {
    if (!drag) return;
    e.preventDefault();
    const cur = drag;
    const d = drop;
    const rawRow = e.target.closest('[data-drag-group]');
    // 分组拖到自身 / 自己的子孙行上：不处理（也不当作空白移到顶层）
    if (cur.kind === 'group' && rawRow && !dropAllowed(rawRow.dataset.dragGroup)) {
      endDrag();
      return;
    }
    clearDropMarks();
    sideList.classList.remove('is-dragging');
    drag = null;
    if (cur.kind === 'item') {
      await handleItemDrop(cur, d || inferItemDrop(e));
      return;
    }
    // ---- 分组拖拽 ----
    let target = rawRow;
    if (!target) {
      const gw = e.target.closest('.zk-side-group');
      if (gw) target = groupRowOf(gw);
    }
    const targetId = target ? target.dataset.dragGroup : '';
    if (target && targetId && targetId !== cur.id && groupDescendantIdsOf(state.groups, cur.id).has(targetId)) return;
    let info = d && d.kind === 'group' ? { id: d.id, mode: d.mode } : null;
    // 兜底：dragover 未记录时按落点位置与目标推断
    if (!info && target) {
      const onRow = rawRow === target;
      if (!onRow) info = { id: targetId, mode: 'into' };
      else {
        const r = target.getBoundingClientRect();
        const ratio = r.height > 0 ? (e.clientY - r.top) / r.height : 0.5;
        info = { id: targetId, mode: ratio < 0.28 ? 'before' : ratio > 0.72 ? 'after' : 'into' };
      }
    }
    let payload;
    if (!target || !info) {
      payload = { id: cur.id, parentId: null };
    } else {
      if (info.mode === 'into') {
        payload = { id: cur.id, parentId: info.id };
      } else {
        const tg = state.groups.find((g) => g.id === info.id);
        if (!tg) return;
        payload = { id: cur.id, parentId: tg.parentId || null };
        if (info.mode === 'before') payload.beforeId = info.id;
        else payload.afterId = info.id;
      }
    }
    if (payload.parentId) state.collapsedGroups.delete(payload.parentId);
    try {
      const r = await send({ type: 'ZANGKE_MOVE_GROUP', ...payload });
      if (r && r.ok && r.state) applyState(r.state);
      else if (r && r.error) toast(r.error, 'error');
      else if (r && r.state) applyState(r.state);
    } catch (err) { console.error('[上上签] move group failed', err); }
  });

  // 主列表（卡片 / 列表行）拖拽：同组条目之间可拖动排序；拖到左侧分组行 / 分组区域可移动到该分组
  listEl.addEventListener('dragstart', (e) => {
    if (e.target.closest('.zk-mini')) { e.preventDefault(); return; }
    const node = e.target.closest('.zk-card, .zk-row');
    if (!node) return;
    const it = state.items.find((x) => x.id === node.dataset.item);
    if (!it) return;
    beginItemDrag(e, it, node);
  });
  listEl.addEventListener('dragend', endDrag);
  listEl.addEventListener('dragenter', (e) => {
    if (drag && drag.kind === 'item' && e.target.closest && e.target.closest('.zk-card, .zk-row')) e.preventDefault();
  });
  listEl.addEventListener('dragover', (e) => {
    if (!drag || drag.kind !== 'item') return;
    const target = e.target.closest('.zk-card, .zk-row');
    if (!target) return;
    const tid = target.dataset.item;
    if (!tid || tid === drag.id) { if (drop) clearDropMarks(); return; }
    const tItem = state.items.find((x) => x.id === tid);
    if (!tItem || tItem.groupId !== drag.groupId) { if (drop) clearDropMarks(); return; }
    e.preventDefault();
    try { e.dataTransfer.dropEffect = 'move'; } catch (err) { /* ignore */ }
    const r = target.getBoundingClientRect();
    const isRow = target.classList.contains('zk-row');
    const after = isRow ? (e.clientY > r.top + r.height / 2) : (e.clientX > r.left + r.width / 2);
    const mode = after ? 'after' : 'before';
    if (drop && drop.kind === 'item' && drop.id === tid && drop.mode === mode) return;
    clearDropMarks();
    drop = { kind: 'item', id: tid, mode };
    target.classList.add('is-drop-' + mode);
  });
  listEl.addEventListener('drop', async (e) => {
    if (!drag || drag.kind !== 'item') return;
    e.preventDefault();
    const cur = drag;
    const d = drop || inferItemDrop(e);
    clearDropMarks();
    listEl.querySelectorAll('.is-dragging').forEach((n) => n.classList.remove('is-dragging'));
    sideList.classList.remove('is-dragging');
    drag = null;
    await handleItemDrop(cur, d);
  });

  sideAddBtn.addEventListener('click', () => openNewGroupModal('view'));

  collectGroupSel.addEventListener('change', () => {
    const v = collectGroupSel.value;
    if (v === '__new__') { collectGroupSel.value = state.collectGroup; openNewGroupModal('collect'); return; }
    state.collectGroup = v;
    state.settings.collectGroupId = v;
    send({ type: 'ZANGKE_UPDATE_SETTINGS', patch: { collectGroupId: v } }).catch(() => {});
  });

  viewSeg.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-view]');
    if (!btn) return;
    const mode = btn.dataset.view === 'list' ? 'list' : 'card';
    if (state.settings.viewMode === mode) return;
    state.settings.viewMode = mode;
    renderSelects();
    renderTagbarAndList();
    send({ type: 'ZANGKE_UPDATE_SETTINGS', patch: { viewMode: mode } }).catch(() => {});
  });

  searchInput.addEventListener('input', () => {
    state.query = searchInput.value;
    searchClear.hidden = !state.query;
    renderTagbarAndList();
    renderSide();
  });
  searchClear.addEventListener('click', () => {
    searchInput.value = '';
    state.query = '';
    searchClear.hidden = true;
    renderTagbarAndList();
    renderSide();
    try { searchInput.focus(); } catch (e) {}
  });

  tagbar.addEventListener('click', (e) => {
    const c = e.target.closest('.zk-chip');
    if (!c) return;
    state.filterTag = c.dataset.tag || 'all';
    renderTagbarAndList();
    renderSide();
  });

  modalLayer.addEventListener('mousedown', (e) => {
    if (e.target === modalLayer) closeModal();
  });

  // -------------------------------------------------------------------------
  // 后台消息
  // -------------------------------------------------------------------------
  chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    if (!msg || typeof msg.type !== 'string') return;
    if (msg.type === 'ZANGKE_DATA_CHANGED') {
      // 0.15.0：管理界面或其它标签页改动了分组 / 收藏，抽屉打开时即时刷新（分组树双向同步）
      if (state.open) {
        clearTimeout(state.dataSyncTimer);
        state.dataSyncTimer = setTimeout(() => { if (state.open) refreshState().catch(() => {}); }, 60);
      }
      sendResponse({ ok: true });
      return;
    }
    if (msg.type === 'ZANGKE_PING') {
      sendResponse({ alive: true, open: state.open });
      return;
    }
    if (msg.type === 'ZANGKE_TOGGLE') {
      try { handleToggle(msg); } catch (e) { console.error('[上上签] toggle failed', e); }
      sendResponse({ ok: true });
      return;
    }
    if (msg.type === 'ZANGKE_LOCKED') {
      handleLocked().catch(() => {});
      sendResponse({ ok: true });
      return;
    }
  });

  // 挂载（放在 documentElement 上，减少页面 stacking context 影响）
  (document.documentElement || document.body).appendChild(host);
})();
