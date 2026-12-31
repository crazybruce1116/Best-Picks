// 上上签 · 页面信息与封面图提取（自包含脚本，可直接被 chrome.scripting.executeScript 注入页面）
// 通过 globalThis.__zangkeExtractPageInfo() 调用；content.js 与本文件注入在同一隔离世界。
(() => {
  'use strict';

  const MAX_TITLE = 300;
  const MAX_DESC = 500;
  const MAX_COVERS = 5;

  const norm = (s) => String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
  const clip = (s, n) => norm(s).slice(0, n);

  // 不能代表具体内容的“泛化标题”：站点名 / 默认首页 / 验证页等
  const GENERIC_TITLES = new Set([
    'youtube', 'youtube - 首页', 'instagram', 'tiktok', 'twitter', 'x', 'x (formerly twitter)', 'facebook', 'github', 'google', 'baidu', '百度',
    '微博', '新浪微博', 'weibo', '知乎', '小红书', '抖音', '抖音精选', 'bilibili', '哔哩哔哩', '微信', '微信公众平台', '豆瓣', '贴吧',
    '首页', 'home', 'loading', 'loading...', 'untitled', '无标题', 'new tab', '新标签页', 'about:blank',
    '安全验证', '安全验证 - 知乎', 'just a moment...', 'attention required! | cloudflare', 'access denied', '403 forbidden', '404', '404 not found',
    '页面不存在', '找不到页面', '出错了', 'error', 'redirecting...', 'weibo.com'
  ]);

  // 已知站点的标题后缀（document.title / og:title 常带）
  const SITE_SUFFIXES = [
    ['youtube.com', [' - YouTube', ' - YouTube Music']],
    ['youtu.be', [' - YouTube']],
    ['bilibili.com', ['_哔哩哔哩_bilibili', '_哔哩哔哩', ' - 哔哩哔哩', '哔哩哔哩_bilibili']],
    ['b23.tv', ['_哔哩哔哩_bilibili', '_哔哩哔哩', ' - 哔哩哔哩']],
    ['zhihu.com', [' - 知乎', ' - 知乎专栏']],
    ['weibo.com', [' - 微博']],
    ['weibo.cn', [' - 微博']],
    ['xiaohongshu.com', [' - 小红书 - 你的生活指南', ' - 小红书 - 你的生活兴趣社区', ' - 小红书']],
    ['douyin.com', [' - 抖音精选', ' - 抖音']],
    ['github.com', [' · GitHub', ' - GitHub']],
    ['sspai.com', [' - 少数派']],
    ['twitter.com', [' / X', ' / Twitter']],
    ['x.com', [' / X']],
    ['instagram.com', [' • Instagram photos and videos', ' • Instagram', ' - Instagram']],
    ['tiktok.com', [' | TikTok', ' - TikTok']],
    ['mp.weixin.qq.com', [' - 微信公众平台', '微信公众平台']],
    ['juejin.cn', [' - 掘金']],
    ['csdn.net', [' - CSDN博客', ' - CSDN 博客', '-CSDN博客']],
    ['cnblogs.com', [' - 博客园']],
    ['douban.com', [' - 豆瓣']]
  ];

  // 各站点更可靠的内容标题节点（SPA 站点里 og:title / <title> 可能是旧值或站点名）
  const SITE_TITLE_SELECTORS = [
    [/youtube\.com$|youtu\.be$|youtube-nocookie\.com$/, ['ytd-watch-metadata h1 yt-formatted-string', '#title h1 yt-formatted-string', 'h1.ytd-watch-metadata', 'yt-formatted-string.ytd-watch-metadata', 'h1.title yt-formatted-string']],
    [/bilibili\.com$|b23\.tv$/, ['h1.video-title', 'h1[title]', '.video-title']],
    [/zhihu\.com$/, ['h1.QuestionHeader-title', '.QuestionHeader-title', '.Post-Title']],
    [/mp\.weixin\.qq\.com$/, ['#activity-name', '.rich_media_title']],
    [/xiaohongshu\.com$/, ['#detail-title', '.note-content .title', '.note-content #detail-title']],
    [/douyin\.com$/, ['[data-e2e="detail-video-info"] h1', '[data-e2e="video-desc"]']],
    [/weibo\.com$|weibo\.cn$/, ['.detail_wbtext_1LvGn']],
    [/twitter\.com$|x\.com$/, ['[data-testid="tweetText"]']]
  ];

  const CONTENT_TYPES = new Set([
    'article', 'newsarticle', 'blogposting', 'reportagenewsarticle', 'scholarlyarticle', 'techarticle',
    'socialmediaposting', 'liveblogposting', 'review', 'recipe', 'product', 'course', 'videoobject',
    'movie', 'tvseries', 'episode', 'musicvideo', 'howto', 'qapage'
  ]);

  const BAD_COVER_RE = /[/_.-](1x1|pixel|spacer|blank|transparent|tracking|beacon)([/_.-]|$)|doubleclick|googlesyndication|googleadservices|scorecardresearch|adservice/i;
  const BAD_IMG_RE = /[/_.-](sprite|spacer|blank|pixel|tracking|beacon|1x1|transparent|placeholder|loading|loader|logo|icon|favicon|avatar|emoji|emoticon|qrcode|qr-code|badge|button|arrow)([/_.-]|$)/i;
  // 头像 / 资料图 / 站点自动生成的社交卡片不是内容封面：
  // GitHub 仓库页的 og:image 往往是 owner 头像（avatars.githubusercontent.com）或自动生成的仓库卡片
  // （repository-images.githubusercontent.com），其他平台同理（X / YouTube / Gravatar / Facebook / Instagram）。
  const AVATAR_COVER_RE = /avatars?\d*\.githubusercontent\.com\/|repository-images\.githubusercontent\.com\/|github\.com\/identicons\/|twimg\.com\/profile_images\/|\/profile_images\/|gravatar\.com\/avatar|yt3\.(ggpht|googleusercontent)\.com\/|fbcdn\.net\/[^/]*\/t1\.0-1\/|cdninstagram\.com\/[^/]*\/profile/i;
  const MEDIA_EXT_RE = /\.(mp4|webm|mov|m4v|m3u8|mp3|m4a|ogg|wav|pdf|zip|rar|apk|exe)(\?|#|$)/i;

  function resolveUrl(raw, base) {
    let u = String(raw == null ? '' : raw).trim();
    if (!u) return '';
    u = u.replace(/^["']+|["']+$/g, '').trim();
    if (!u) return '';
    if (/^data:/i.test(u)) return /^data:image\/(png|jpe?g|webp|gif|avif|bmp);/i.test(u) ? u : '';
    if (/^(javascript|about|blob|mailto|tel|file):/i.test(u)) return '';
    try {
      const abs = new URL(u, base || location.href);
      if (abs.protocol !== 'http:' && abs.protocol !== 'https:') return '';
      if (MEDIA_EXT_RE.test(abs.pathname)) return '';
      return abs.href;
    } catch (e) {
      return '';
    }
  }

  function hostSuffixList(fullHost) {
    const out = [];
    for (const [suffix, list] of SITE_SUFFIXES) {
      if (fullHost === suffix || fullHost.endsWith('.' + suffix)) out.push(...list);
    }
    return out;
  }

  function stripSuffix(rawTitle, fullHost, siteName) {
    let t = norm(rawTitle);
    if (!t) return '';
    const sufs = hostSuffixList(fullHost);
    if (siteName) {
      for (const sep of [' - ', ' | ', ' — ', ' · ', ' – ', '_']) sufs.push(sep + siteName);
    }
    sufs.sort((a, b) => b.length - a.length);
    for (const suf of sufs) {
      if (!suf) continue;
      if (t.toLowerCase().endsWith(suf.toLowerCase())) {
        const rest = t.slice(0, t.length - suf.length).trim();
        if (rest.length >= 2 && rest.length >= t.length * 0.2) { t = rest; break; }
      }
    }
    return t;
  }

  function isGenericTitle(raw, ctx) {
    const s = norm(raw);
    if (!s || s.length < 2) return true;
    const low = s.toLowerCase();
    if (GENERIC_TITLES.has(low)) return true;
    if (ctx.siteName && low === ctx.siteName.toLowerCase()) return true;
    if (ctx.host && (low === ctx.host || low === ctx.host.replace(/^www\./, ''))) return true;
    if (ctx.root && low === ctx.root) return true;
    if (/^[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(s)) return true;
    if (/^(安全验证|人机验证|验证码|访问受限|访问被拒绝|出错了|页面不存在|找不到页面|404\b|403\b|500\b|just a moment|attention required|access denied|redirecting)/i.test(s)) return true;
    if (/^(loading|加载中|正在加载|请稍候|please wait)/i.test(s)) return true;
    return false;
  }

  function parseJsonLd() {
    const nodes = [];
    let scripts = [];
    try { scripts = Array.from(document.querySelectorAll('script[type="application/ld+json"]')); } catch (e) { scripts = []; }
    const push = (x, depth) => {
      if (!x || depth > 5) return;
      if (Array.isArray(x)) { for (const v of x) push(v, depth + 1); return; }
      if (typeof x !== 'object') return;
      nodes.push(x);
      if (x['@graph']) push(x['@graph'], depth + 1);
      for (const k of ['mainEntity', 'mainEntityOfPage', 'itemListElement', 'hasPart']) {
        if (x[k]) push(x[k], depth + 1);
      }
    };
    for (const s of scripts) {
      const raw = String(s.textContent || '').trim();
      if (!raw) continue;
      try { push(JSON.parse(raw), 0); } catch (e) { /* 忽略非法 JSON-LD */ }
    }
    return nodes;
  }

  function nodeTypes(node) {
    const t = node && node['@type'];
    const arr = Array.isArray(t) ? t : (t ? [t] : []);
    return arr.map((x) => String(x || '').toLowerCase().replace(/^https?:\/\/schema\.org\//, '').replace(/^schema:/, ''));
  }

  function pushImages(val, out) {
    if (!val) return;
    if (typeof val === 'string') { out.push(val); return; }
    if (Array.isArray(val)) { for (const v of val) pushImages(v, out); return; }
    if (typeof val === 'object') {
      for (const k of ['url', 'contentUrl', 'thumbnailUrl', '@id']) {
        const v = val[k];
        if (typeof v === 'string' && (k !== '@id' || /^https?:/i.test(v))) out.push(v);
      }
    }
  }

  function pickSrcset(ss) {
    if (!ss) return '';
    let best = '', bestW = -1;
    for (const part of String(ss).split(',')) {
      const bits = part.trim().split(/\s+/);
      const u = bits[0];
      if (!u) continue;
      let w = 0;
      const m = /^(\d+(?:\.\d+)?)(w|x)$/.exec(bits[1] || '');
      if (m) w = m[2] === 'w' ? parseFloat(m[1]) : parseFloat(m[1]) * 1000;
      if (w > bestW) { bestW = w; best = u; }
    }
    return best;
  }

  function srcFromImg(img) {
    const out = [];
    const push = (v) => { if (v) out.push(String(v).trim()); };
    try { if (img.currentSrc) push(img.currentSrc); } catch (e) { /* ignore */ }
    push(img.getAttribute('src'));
    for (const a of ['data-src', 'data-original', 'data-lazy-src', 'data-lazyload', 'data-actualsrc', 'data-url', 'data-echo', 'data-img', 'data-original-src', 'data-high-res-src', 'data-src-large', 'data-canonical-src']) {
      push(img.getAttribute(a));
    }
    push(pickSrcset(img.getAttribute('srcset')));
    push(pickSrcset(img.getAttribute('data-srcset')));
    // <picture><source srcset="..."><img></picture>：图片还没加载时 currentSrc 为空，从 source 兜底
    try {
      const parent = img.parentElement;
      if (parent && parent.tagName === 'PICTURE') {
        for (const s of Array.from(parent.querySelectorAll('source'))) {
          push(pickSrcset(s.getAttribute('srcset') || s.getAttribute('data-srcset')));
        }
      }
    } catch (e) { /* ignore */ }
    return out;
  }

  // 元素渲染尺寸：懒加载图片可能还没真正渲染，退回到 width/height 属性与 img.width/height 估算
  function imgBoxSize(img) {
    let rect = { width: 0, height: 0 };
    try { rect = img.getBoundingClientRect(); } catch (e) { /* ignore */ }
    const nw = img.naturalWidth || 0;
    const nh = img.naturalHeight || 0;
    const attrW = parseFloat(img.getAttribute('width')) || 0;
    const attrH = parseFloat(img.getAttribute('height')) || 0;
    const propW = Number(img.width) || 0;
    const propH = Number(img.height) || 0;
    return {
      w: Math.max(rect.width, nw, attrW, propW),
      h: Math.max(rect.height, nh, attrH, propH),
      nw,
      nh,
      top: rect.top || 0
    };
  }

  function visibleRect(el) {
    if (!el) return null;
    let r;
    try { r = el.getBoundingClientRect(); } catch (e) { return null; }
    const vw = window.innerWidth || 0;
    const vh = window.innerHeight || 0;
    const x = Math.max(0, r.left);
    const y = Math.max(0, r.top);
    const right = Math.min(vw, r.right);
    const bottom = Math.min(vh, r.bottom);
    const w = right - x;
    const h = bottom - y;
    if (w < 120 || h < 70) return null;
    if (w < r.width * 0.6 || h < r.height * 0.6) return null;
    return { x: Math.round(x), y: Math.round(y), w: Math.round(w), h: Math.round(h) };
  }

  function domImageCandidates() {
    const sel = 'article img, main img, [role="main"] img, [itemprop="articleBody"] img, .article img, .article-content img, .post img, .post-content img, .entry-content img, .content img, #content img, .rich_media_content img, #js_content img, .Post-RichText img, .note-content img, .markdown-body img, figure img, .cover img, .hero img, img.cover, img.article-cover, img.post-image, img[class*="cover"], img[class*="hero"]';
    let els = [];
    try { els = Array.from(document.querySelectorAll(sel)); } catch (e) { els = []; }
    if (!els.length) {
      try { els = Array.from(document.querySelectorAll('body img')); } catch (e) { els = []; }
    }
    const out = [];
    const seen = new Set();
    for (const img of els) {
      if (seen.has(img)) continue;
      seen.add(img);
      try {
        if (img.closest('header, nav, footer, aside, [role="navigation"], [role="banner"], [role="contentinfo"]')) continue;
      } catch (e) { /* ignore */ }
      const box = imgBoxSize(img);
      const w = box.w;
      const h = box.h;
      const nw = box.nw;
      const nh = box.nh;
      if (w < 160 || h < 90) continue;
      if (w / h > 6) continue;
      if (nw && nh && nw / nh > 6) continue;
      let picked = '';
      for (const u of srcFromImg(img)) {
        const abs = resolveUrl(u);
        if (!abs) continue;
        if (/^data:image\/svg/i.test(abs)) continue;
        if (abs.startsWith('http') && BAD_IMG_RE.test(abs)) continue;
        if (abs.startsWith('http') && AVATAR_COVER_RE.test(abs)) continue;
        picked = abs;
        break;
      }
      if (!picked) continue;
      out.push({ el: img, url: picked, area: w * h, top: box.top });
    }
    out.sort((a, b) => b.area - a.area || a.top - b.top);
    return out;
  }

  // GitHub 等仓库页的 README 正文图片：按文档顺序（从上到下）取第一张像样的内容图，
  // 跳过徽章（shields.io 等）、头像、logo / 图标与过小的图片。
  const BADGE_HOST_RE = /(shields\.io|badgen\.net|badge\.fury\.io|codecov\.io|coveralls\.io|travis-ci\.|circleci\.com|github-readme-stats|streak-stats|visitor-badge|komarev\.com|hits\.seeyou\.farm|profile-views|star-history|contrib\.rocks|repobeats\.axiom\.co|opencollective\.com\/.*\/badge|img\.badges|badges\.)/i;

  function readmeImageCandidates() {
    const out = [];
    const seen = new Set();
    let els = [];
    for (const sel of ['article.markdown-body img', '.markdown-body img', '#readme img', '[data-testid="readme"] img', 'article[itemprop="text"] img']) {
      try { els.push(...Array.from(document.querySelectorAll(sel))); } catch (e) { /* ignore */ }
    }
    if (!els.length) return out;
    for (const img of els) {
      if (seen.has(img)) continue;
      seen.add(img);
      try {
        if (img.closest('header, nav, footer, aside')) continue;
      } catch (e) { /* ignore */ }
      const box = imgBoxSize(img);
      if (box.w < 200 || box.h < 100) continue;
      if (box.w / box.h > 6) continue;
      if (box.nw && box.nh && box.nw / box.nh > 6) continue;
      let picked = '';
      for (const u of srcFromImg(img)) {
        const abs = resolveUrl(u);
        if (!abs) continue;
        if (/^data:image\/svg/i.test(abs)) continue;
        if (abs.startsWith('http') && (BAD_IMG_RE.test(abs) || BADGE_HOST_RE.test(abs) || AVATAR_COVER_RE.test(abs))) continue;
        picked = abs;
        break;
      }
      // 内容图里的 SVG 基本是文字 logo / 图标，不适合当封面；仅当整页没有位图时才兜底
      if (!picked) continue;
      out.push({ el: img, url: picked, area: box.w * box.h, top: box.top, svg: /\.svgz?(\?|#|$)/i.test(picked) });
    }
    // 优先位图（按文档顺序），位图没有时才用 SVG
    const raster = out.filter((d) => !d.svg);
    if (raster.length) return raster;
    return out;
  }

  function youtubeVideoId(fullHost) {
    if (!/(^|\.)youtube\.com$|(^|\.)youtu\.be$|(^|\.)youtube-nocookie\.com$/.test(fullHost)) return '';
    try {
      const u = new URL(location.href);
      if (/(^|\.)youtu\.be$/.test(fullHost)) return u.pathname.slice(1).split('/')[0] || '';
      const v = u.searchParams.get('v');
      if (v) return v;
      const m = /^\/(?:shorts|embed|live|v)\/([A-Za-z0-9_-]{6,})/.exec(u.pathname);
      return m ? m[1] : '';
    } catch (e) {
      return '';
    }
  }

  function extract() {
    const fullHost = String(location.hostname || '').toLowerCase();
    const host = fullHost.replace(/^www\./, '');
    const root = host.split('.').slice(-2).join('.');

    // 读取 meta：兼容 property / name 两种写法，返回第一个非空值
    const meta = (...sels) => {
      for (const sel of sels) {
        let list = [];
        try { list = Array.from(document.querySelectorAll(sel)); } catch (e) { list = []; }
        for (const n of list) {
          const v = norm(n.getAttribute('content') || n.getAttribute('value') || '');
          if (v) return v;
        }
      }
      return '';
    };

    const siteName = clip(meta('meta[property="og:site_name"]', 'meta[name="og:site_name"]', 'meta[name="application-name"]', 'meta[name="apple-mobile-web-app-title"]'), 60);
    const ctx = { siteName, host: fullHost, root };

    const ldNodes = parseJsonLd();

    // ---------------- 标题候选 ----------------
    const titleCands = [];
    const addTitle = (raw, source, priority) => {
      let t = norm(raw);
      if (!t) return;
      t = stripSuffix(t, fullHost, siteName);
      t = clip(t, 400);
      if (!t) return;
      titleCands.push({ value: t, source, priority });
    };

    // 1) 站点特定节点（SPA 页面里最可靠）
    for (const [re, sels] of SITE_TITLE_SELECTORS) {
      if (!re.test(fullHost)) continue;
      if (/youtube/.test(re.source) && !/\/(watch|shorts|embed|live|v)\b/.test(location.pathname) && !/[?&]v=/.test(location.search)) continue;
      for (const sel of sels) {
        let el = null;
        try { el = document.querySelector(sel); } catch (e) { el = null; }
        if (!el) continue;
        const txt = norm(el.innerText || el.textContent || '');
        if (txt && txt.length >= 2) { addTitle(txt, 'site:' + sel, 96); break; }
      }
    }

    // 2) 语义化 meta
    addTitle(meta('meta[property="og:title"]', 'meta[name="og:title"]'), 'og:title', 84);
    addTitle(meta('meta[name="twitter:title"]', 'meta[property="twitter:title"]'), 'twitter:title', 80);
    addTitle(meta('meta[name="title"]'), 'meta:title', 78);
    addTitle(meta('meta[itemprop="headline"]'), 'meta:headline', 76);
    addTitle(meta('meta[itemprop="name"]'), 'meta:name', 72);

    // 3) JSON-LD
    for (const node of ldNodes) {
      if (typeof node.headline === 'string') addTitle(node.headline, 'json-ld:headline', 86);
      const types = nodeTypes(node);
      if (types.some((t) => CONTENT_TYPES.has(t)) && typeof node.name === 'string') addTitle(node.name, 'json-ld:name', 78);
    }

    // 4) document.title
    addTitle(document.title || '', 'document.title', 74);

    // 5) 页面 H1
    let h1s = [];
    try { h1s = Array.from(document.querySelectorAll('article h1, main h1, [role="main"] h1, h1, [role="heading"][aria-level="1"]')); } catch (e) { h1s = []; }
    for (const h of h1s) {
      const txt = norm(h.innerText || '');
      if (!txt || txt.length < 2 || txt.length > 200) continue;
      addTitle(txt, 'h1', 80);
      break;
    }

    titleCands.sort((a, b) => b.priority - a.priority);
    let bestTitle = titleCands.find((c) => !isGenericTitle(c.value, ctx));
    if (!bestTitle) bestTitle = titleCands.find((c) => c.value);
    const title = bestTitle ? clip(bestTitle.value, MAX_TITLE) : clip(siteName || host || location.href, MAX_TITLE);

    // ---------------- 描述 ----------------
    let description = meta('meta[name="description"]', 'meta[property="og:description"]', 'meta[name="twitter:description"]', 'meta[property="twitter:description"]');
    if (!description) {
      for (const node of ldNodes) {
        if (typeof node.description === 'string' && norm(node.description)) { description = norm(node.description); break; }
      }
    }
    if (!description) {
      let p = null;
      try { p = document.querySelector('article p, main p, [role="main"] p, .article p, .content p, .rich_media_content p'); } catch (e) { p = null; }
      if (p) description = norm(p.innerText || '').slice(0, 300);
    }
    description = clip(description, MAX_DESC);

    // ---------------- 封面图候选 ----------------
    const coverMap = new Map();
    let orderSeq = 0;
    const addCover = (raw, source, priority) => {
      const url = resolveUrl(raw);
      if (!url) return;
      if (url.startsWith('http') && BAD_COVER_RE.test(url)) return;
      if (url.startsWith('http') && AVATAR_COVER_RE.test(url)) return;
      const prev = coverMap.get(url);
      if (!prev || prev.priority < priority) {
        coverMap.set(url, { url, source, priority, order: prev ? prev.order : orderSeq++ });
      }
    };

    // 1) 站点特定：YouTube 由视频 ID 推导封面（比 og:image 更稳定）
    const ytId = youtubeVideoId(fullHost);
    if (ytId) {
      addCover('https://i.ytimg.com/vi/' + ytId + '/maxresdefault.jpg', 'youtube:maxres', 99);
      addCover('https://i.ytimg.com/vi/' + ytId + '/hq720.jpg', 'youtube:hq720', 97);
    }

    // 1.5) GitHub 仓库页：README 正文首图优先（og:image 往往是 owner 头像或自动生成的仓库卡片，已在上面过滤掉）
    let githubReadme = [];
    if (host === 'github.com' || host === 'gist.github.com') {
      githubReadme = readmeImageCandidates();
      githubReadme.slice(0, 3).forEach((d, i) => addCover(d.url, 'readme:' + (i + 1), 94 - i));
    }

    // 2) Open Graph / Twitter / 通用 meta
    addCover(meta('meta[property="og:image"]', 'meta[name="og:image"]'), 'og:image', 90);
    addCover(meta('meta[property="og:image:secure_url"]', 'meta[name="og:image:secure_url"]'), 'og:image', 89);
    addCover(meta('meta[property="og:image:url"]', 'meta[name="og:image:url"]'), 'og:image', 88);
    addCover(meta('meta[name="twitter:image"]', 'meta[property="twitter:image"]', 'meta[name="twitter:image:src"]', 'meta[property="twitter:image:src"]'), 'twitter:image', 84);
    addCover(meta('meta[itemprop="image"]', 'meta[name="image"]', 'meta[property="image"]'), 'meta:image', 76);
    addCover(meta('meta[name="thumbnail"]', 'meta[name="thumbnailUrl"]', 'meta[property="og:video:image"]'), 'meta:thumbnail', 72);
    try {
      const linkSrc = document.querySelector('link[rel="image_src"]');
      if (linkSrc) addCover(linkSrc.getAttribute('href'), 'link:image_src', 74);
    } catch (e) { /* ignore */ }

    // 3) JSON-LD
    for (const node of ldNodes) {
      const types = nodeTypes(node);
      const isContent = types.some((t) => CONTENT_TYPES.has(t));
      const prio = isContent ? 86 : 68;
      const imgs = [];
      for (const k of ['image', 'thumbnailUrl', 'primaryImageOfPage', 'picture']) pushImages(node[k], imgs);
      for (const u of imgs) addCover(u, 'json-ld', prio);
    }

    // 4) 视频封面
    try {
      for (const v of Array.from(document.querySelectorAll('video[poster]'))) addCover(v.getAttribute('poster'), 'video:poster', 80);
    } catch (e) { /* ignore */ }

    // 5) 预加载图片（YouTube 等会 preload 封面图）
    //    GitHub 等站点会 preload 自己的站点装饰图（platform-*.webp），有 README 内容图时不采用
    try {
      if (!githubReadme.length) {
        for (const l of Array.from(document.querySelectorAll('link[rel="preload"][as="image"]'))) {
          const href = l.getAttribute('href') || '';
          if (!href) continue;
          if (!/\.(jpe?g|png|webp|avif)(\?|#|$)/i.test(href) && !/^https?:/i.test(href)) continue;
          if (BAD_IMG_RE.test(href) || AVATAR_COVER_RE.test(href)) continue;
          if (/githubassets\.com\//i.test(href)) continue;
          addCover(href, 'preload', 64);
        }
      }
    } catch (e) { /* ignore */ }

    // 6) YouTube 低清兜底
    if (ytId) {
      addCover('https://i.ytimg.com/vi/' + ytId + '/mqdefault.jpg', 'youtube:mq', 60);
      addCover('https://i.ytimg.com/vi/' + ytId + '/hqdefault.jpg', 'youtube:hq', 58);
    }

    // 7) 正文首图 / 文章内较大图片
    const domImgs = domImageCandidates();
    domImgs.slice(0, 3).forEach((d, i) => addCover(d.url, 'img:' + (i + 1), 52 - i));

    const covers = Array.from(coverMap.values())
      .sort((a, b) => b.priority - a.priority || a.order - b.order)
      .slice(0, MAX_COVERS)
      .map((c) => ({ url: c.url, source: c.source }));

    // 若封面图跨域无法读取，可退而求其次从截图里裁出页面上的封面元素
    let coverRect = null;
    let coverRectUrl = '';
    const rectFrom = (el) => (el ? visibleRect(el) : null);
    if (domImgs.length) {
      const topUrl = covers.length ? covers[0].url : '';
      const match = domImgs.find((d) => d.url === topUrl)
        || domImgs.find((d) => covers.some((c) => c.url === d.url))
        || domImgs[0];
      const rect = match ? rectFrom(match.el) : null;
      if (rect) { coverRect = rect; coverRectUrl = match.url; }
    }
    // GitHub README 首图不在 domImgs 里（domImgs 只扫正文容器且按面积排序），单独再找一次
    if (!coverRect) {
      const topUrl = covers.length ? covers[0].url : '';
      const m = githubReadme.find((d) => d.url === topUrl) || githubReadme[0];
      const rect = m ? rectFrom(m.el) : null;
      if (rect) { coverRect = rect; coverRectUrl = m.url; }
    }

    let canonical = '';
    try {
      const c = document.querySelector('link[rel="canonical"]');
      if (c) canonical = c.href || '';
    } catch (e) { /* ignore */ }

    return {
      url: location.href,
      title,
      description,
      siteName,
      canonical,
      covers,
      cover: covers.length ? covers[0].url : '',
      coverRect,
      coverRectUrl,
      viewport: { w: window.innerWidth || 0, h: window.innerHeight || 0 },
      titleSource: bestTitle ? bestTitle.source : ''
    };
  }

  globalThis.__zangkeExtractPageInfo = extract;
})();
