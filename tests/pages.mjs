// E2E 测试用的模拟网页（通过 Playwright 路由返回，URL 保持真实域名以验证自动标签）
const baseCss = `
*{box-sizing:border-box} html,body{margin:0;padding:0}
body{font-family:-apple-system,BlinkMacSystemFont,"PingFang SC","Hiragino Sans GB","Microsoft YaHei",sans-serif;background:#0f172a;color:#e2e8f0;overflow-x:hidden}
a{color:inherit;text-decoration:none}
.topbar{height:64px;display:flex;align-items:center;gap:18px;padding:0 32px;background:#0b1220;border-bottom:1px solid rgba(255,255,255,.08);position:relative;z-index:2}
.brand{font-weight:800;font-size:22px;letter-spacing:.02em}
.nav{display:flex;gap:18px;font-size:14px;color:#94a3b8}
.spacer{flex:1}
.avatar{width:34px;height:34px;border-radius:50%;background:linear-gradient(135deg,#818cf8,#f472b6)}
.wrap{max-width:1180px;margin:0 auto;padding:0 32px}
.hero{padding:34px 0 22px;display:flex;gap:28px;align-items:flex-start}
.hero-main{flex:1;min-width:0}
.kicker{font-size:12px;font-weight:700;letter-spacing:.12em;text-transform:uppercase;color:#a5b4fc;margin-bottom:10px}
h1{font-size:34px;line-height:1.25;margin:0 0 14px;letter-spacing:-.01em;color:#f8fafc}
.meta{font-size:13px;color:#94a3b8;display:flex;gap:16px;flex-wrap:wrap;margin-bottom:16px}
.desc{font-size:15px;line-height:1.75;color:#cbd5e1;max-width:760px;margin:0}
.cover{width:380px;height:214px;border-radius:16px;flex:none;position:relative;overflow:hidden;box-shadow:0 24px 60px rgba(0,0,0,.45);border:1px solid rgba(255,255,255,.14)}
.cover:after{content:"";position:absolute;inset:0;background:radial-gradient(120% 90% at 20% 0%,rgba(255,255,255,.28),transparent 55%)}
.cover .play{position:absolute;left:50%;top:50%;width:58px;height:58px;margin:-29px 0 0 -29px;border-radius:50%;background:rgba(2,6,23,.55);border:1px solid rgba(255,255,255,.35);display:flex;align-items:center;justify-content:center;font-size:20px;color:#fff;z-index:2}
.cards{display:grid;grid-template-columns:repeat(3,1fr);gap:18px;padding:8px 0 40px}
.card{border-radius:14px;background:#111c33;border:1px solid rgba(255,255,255,.08);overflow:hidden}
.card .thumb{height:118px}
.card .body{padding:12px 14px 14px}
.card .t{font-size:14px;font-weight:650;line-height:1.45;color:#e2e8f0;margin:0 0 6px}
.card .s{font-size:12px;color:#64748b;margin:0}
.tag{display:inline-block;font-size:11px;font-weight:700;padding:3px 9px;border-radius:999px;background:rgba(99,102,241,.16);color:#c7d2fe;margin-right:6px}
`;

function shell({ title, siteName, desc, accent, brand, nav, body, extraHead = '' }) {
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title}</title>
<meta name="description" content="${desc}">
<meta property="og:title" content="${title}">
<meta property="og:description" content="${desc}">
<meta property="og:site_name" content="${siteName}">
${extraHead}
<style>${baseCss}
:root{--accent:${accent}}
.brand{color:${accent}}
.kicker{color:${accent}}
.tag{background:color-mix(in srgb, ${accent} 18%, transparent);color:${accent}}
</style></head><body>
<div class="topbar"><div class="brand">${brand}</div><div class="nav">${nav}</div><div class="spacer"></div><div class="avatar"></div></div>
${body}
</body></html>`;
}

export const bilibiliHtml = shell({
  title: 'AI 教程：从零构建你的第一个大模型应用_哔哩哔哩_bilibili',
  siteName: '哔哩哔哩',
  desc: '手把手带你用 Python 构建大模型应用，涵盖 Prompt、RAG 与 Agent 实战，附完整代码与数据集。',
  accent: '#fb7299',
  brand: 'bilibili',
  nav: '<span>首页</span><span>番剧</span><span>直播</span><span>游戏中心</span><span>会员购</span>',
  body: `<div class="wrap">
    <div class="hero">
      <div class="hero-main">
        <div class="kicker">知识 · 人工智能</div>
        <h1>AI 教程：从零构建你的第一个大模型应用</h1>
        <div class="meta"><span>UP主：藏客实验室</span><span>128.6 万播放</span><span>3.2 万弹幕</span><span>2026-12-18</span></div>
        <p class="desc">手把手带你用 Python 构建大模型应用，涵盖 Prompt、RAG 与 Agent 实战，附完整代码与数据集。适合有基础编程经验、想快速上手 AI 应用开发的同学。</p>
        <div style="margin-top:18px"><span class="tag">bilibili</span><span class="tag">AI</span><span class="tag">教程</span><span class="tag">编程</span></div>
      </div>
      <div class="cover" style="background:linear-gradient(135deg,#fb7299 0%,#7c3aed 48%,#00aeec 100%)"><div class="play">▶</div></div>
    </div>
    <div class="cards">
      <div class="card"><div class="thumb" style="background:linear-gradient(135deg,#f472b6,#7c3aed)"></div><div class="body"><p class="t">01 · Prompt 工程：让模型听懂人话</p><p class="s">藏客实验室 · 12:40</p></div></div>
      <div class="card"><div class="thumb" style="background:linear-gradient(135deg,#38bdf8,#6366f1)"></div><div class="body"><p class="t">02 · RAG 实战：接入你自己的知识库</p><p class="s">藏客实验室 · 18:22</p></div></div>
      <div class="card"><div class="thumb" style="background:linear-gradient(135deg,#f59e0b,#fb7185)"></div><div class="body"><p class="t">03 · Agent 工作流：让 AI 自己调用工具</p><p class="s">藏客实验室 · 21:05</p></div></div>
    </div>
  </div>`
});

export const githubHtml = shell({
  title: 'zangke/web-clipper: 藏客 · 网页收藏抽屉',
  siteName: 'GitHub',
  desc: 'AES-256 encrypted bookmark drawer extension with auto tags, 16:9 thumbnails and NAS directory sync.',
  accent: '#3fb950',
  brand: 'GitHub',
  nav: '<span>Product</span><span>Solutions</span><span>Resources</span><span>Open Source</span>',
  body: `<div class="wrap">
    <div class="hero">
      <div class="hero-main">
        <div class="kicker">Public · Repository</div>
        <h1>zangke / web-clipper</h1>
        <div class="meta"><span>★ 12.8k stars</span><span>⑂ 1.2k forks</span><span>TypeScript / JavaScript</span><span>MIT License</span></div>
        <p class="desc">藏客是一个本地优先的浏览器收藏抽屉：点击图标收藏当前页面，自动抓取 16:9 缩略图、按网址与标题生成标签；敏感内容使用 AES-256-GCM 独立加密，并支持同步到 NAS 共享目录。</p>
        <div style="margin-top:18px"><span class="tag">GitHub</span><span class="tag">编程</span><span class="tag">工具</span></div>
      </div>
      <div class="cover" style="background:linear-gradient(135deg,#0d1117 0%,#1f6feb 55%,#3fb950 100%)"><div class="play">⌘</div></div>
    </div>
    <div class="cards">
      <div class="card"><div class="thumb" style="background:linear-gradient(135deg,#1f6feb,#0d1117)"></div><div class="body"><p class="t">README.md · 功能与安装</p><p class="s">Manifest V3 · Chrome 116+</p></div></div>
      <div class="card"><div class="thumb" style="background:linear-gradient(135deg,#3fb950,#0d1117)"></div><div class="body"><p class="t">lib/crypto.js · AES-256-GCM</p><p class="s">PBKDF2-SHA256 · 600,000 iterations</p></div></div>
      <div class="card"><div class="thumb" style="background:linear-gradient(135deg,#8b5cf6,#0d1117)"></div><div class="body"><p class="t">lib/tags.js · 自动标签规则</p><p class="s">bilibili / GitHub / 教程 / AI</p></div></div>
    </div>
  </div>`
});

export const zhihuHtml = shell({
  title: '2026 年最值得关注的 10 个 AI 工具评测 - 知乎',
  siteName: '知乎',
  desc: '从写作、编程到设计，实测 10 款热门 AI 工具，告诉你哪些真的能提升效率。',
  accent: '#056de8',
  brand: '知乎',
  nav: '<span>首页</span><span>直答</span><span>想法</span><span>关注</span><span>消息</span>',
  body: `<div class="wrap">
    <div class="hero">
      <div class="hero-main">
        <div class="kicker">科技 · 评测</div>
        <h1>2026 年最值得关注的 10 个 AI 工具评测</h1>
        <div class="meta"><span>藏客君</span><span>2,486 赞同</span><span>318 评论</span><span>12 小时前</span></div>
        <p class="desc">从写作、编程到设计，实测 10 款热门 AI 工具，告诉你哪些真的能提升效率。本文包含详细的评测维度、价格对比与真实工作流演示。</p>
        <div style="margin-top:18px"><span class="tag">知乎</span><span class="tag">AI</span><span class="tag">评测</span><span class="tag">工具</span></div>
      </div>
      <div class="cover" style="background:linear-gradient(135deg,#056de8 0%,#1e3a8a 55%,#0ea5e9 100%)"><div class="play">知</div></div>
    </div>
    <div class="cards">
      <div class="card"><div class="thumb" style="background:linear-gradient(135deg,#056de8,#1e293b)"></div><div class="body"><p class="t">一、写作与知识管理工具</p><p class="s">评分 9.2 / 10</p></div></div>
      <div class="card"><div class="thumb" style="background:linear-gradient(135deg,#0ea5e9,#1e293b)"></div><div class="body"><p class="t">二、编程与代码助手</p><p class="s">评分 8.8 / 10</p></div></div>
      <div class="card"><div class="thumb" style="background:linear-gradient(135deg,#6366f1,#1e293b)"></div><div class="body"><p class="t">三、设计与多模态工具</p><p class="s">评分 8.5 / 10</p></div></div>
    </div>
  </div>`
});

export const sspaiHtml = shell({
  title: '高效收藏指南：用藏客把网页收进 NAS - 少数派',
  siteName: '少数派',
  desc: '把网页收藏、缩略图与加密保险箱放进同一个抽屉，并同步到局域网 NAS 的实践。',
  accent: '#d71a1b',
  brand: '少数派',
  nav: '<span>首页</span><span>效率</span><span>应用</span><span>创作</span><span>社区</span>',
  body: `<div class="wrap">
    <div class="hero">
      <div class="hero-main">
        <div class="kicker">效率 · 工具</div>
        <h1>高效收藏指南：用藏客把网页收进 NAS</h1>
        <div class="meta"><span>作者：藏客实验室</span><span>2026-12-26</span><span>阅读 3.6 万</span></div>
        <p class="desc">把网页收藏、缩略图与加密保险箱放进同一个抽屉，并同步到局域网 NAS 的实践。本文介绍目录授权、同步守护标签页与离线可用的本地副本设计。</p>
        <div style="margin-top:18px"><span class="tag">少数派</span><span class="tag">工具</span><span class="tag">教程</span></div>
      </div>
      <div class="cover" style="background:linear-gradient(135deg,#d71a1b 0%,#7f1d1d 55%,#f59e0b 100%)"><div class="play">少</div></div>
    </div>
    <div class="cards">
      <div class="card"><div class="thumb" style="background:linear-gradient(135deg,#d71a1b,#1e293b)"></div><div class="body"><p class="t">为什么不用浏览器自带书签？</p><p class="s">本地优先与可迁移性</p></div></div>
      <div class="card"><div class="thumb" style="background:linear-gradient(135deg,#f59e0b,#1e293b)"></div><div class="body"><p class="t">NAS 目录结构与共享策略</p><p class="s">zangke.json + thumbs/</p></div></div>
      <div class="card"><div class="thumb" style="background:linear-gradient(135deg,#fb7185,#1e293b)"></div><div class="body"><p class="t">加密保险箱与自动锁定</p><p class="s">5 分钟无操作锁定</p></div></div>
    </div>
  </div>`
});

export const secretHtml = shell({
  title: '机密：2026 年产品路线图与收购计划',
  siteName: 'Internal Docs',
  desc: '仅限内部查阅：Q3 路线图、预算分配与潜在收购标的。',
  accent: '#f59e0b',
  brand: 'Internal',
  nav: '<span>Documents</span><span>Roadmap</span><span>Finance</span>',
  body: `<div class="wrap">
    <div class="hero">
      <div class="hero-main">
        <div class="kicker">Confidential · Internal Only</div>
        <h1>机密：2026 年产品路线图与收购计划</h1>
        <div class="meta"><span>仅限内部查阅</span><span>文档编号 ZK-2026-001</span><span>禁止外传</span></div>
        <p class="desc">Q3 路线图、预算分配与潜在收购标的。包含未公开的定价策略与合作伙伴名单，请勿分享到外部网络。</p>
        <div style="margin-top:18px"><span class="tag">Internal Docs</span><span class="tag">财经</span></div>
      </div>
      <div class="cover" style="background:linear-gradient(135deg,#78350f 0%,#b45309 50%,#1c1917 100%)"><div class="play">🔒</div></div>
    </div>
    <div class="cards">
      <div class="card"><div class="thumb" style="background:linear-gradient(135deg,#b45309,#1c1917)"></div><div class="body"><p class="t">Q3 产品路线图（机密）</p><p class="s">仅限管理层</p></div></div>
      <div class="card"><div class="thumb" style="background:linear-gradient(135deg,#92400e,#1c1917)"></div><div class="body"><p class="t">收购标的名单</p><p class="s">法务已审阅</p></div></div>
      <div class="card"><div class="thumb" style="background:linear-gradient(135deg,#78350f,#1c1917)"></div><div class="body"><p class="t">预算与定价策略</p><p class="s">财务模型 v4</p></div></div>
    </div>
  </div>`
});

export const cspHtml = shell({
  title: 'CSP 严格页面：AI 教程与图片策略测试',
  siteName: 'Example',
  desc: '页面通过 CSP img-src self 禁止 data: 图片，用于验证藏客缩略图自动回退到 canvas 渲染。',
  accent: '#22d3ee',
  brand: 'Example',
  nav: '<span>Docs</span><span>Security</span><span>Blog</span>',
  extraHead: `<meta http-equiv="Content-Security-Policy" content="img-src 'self'">`,
  body: `<div class="wrap">
    <div class="hero">
      <div class="hero-main">
        <div class="kicker">Security · CSP</div>
        <h1>CSP 严格页面：AI 教程与图片策略测试</h1>
        <div class="meta"><span>example.com</span><span>img-src 'self'</span></div>
        <p class="desc">这个页面的 CSP 禁止 data: 图片，用于验证藏客在严格 CSP 下仍能显示缩略图（自动回退到 canvas 渲染），不会出现破图。</p>
        <div style="margin-top:18px"><span class="tag">Example</span><span class="tag">AI</span><span class="tag">教程</span></div>
      </div>
      <div class="cover" style="background:linear-gradient(135deg,#22d3ee 0%,#0e7490 55%,#0f172a 100%)"><div class="play">CSP</div></div>
    </div>
    <div class="cards">
      <div class="card"><div class="thumb" style="background:linear-gradient(135deg,#22d3ee,#0f172a)"></div><div class="body"><p class="t">严格 CSP 下的扩展 UI</p><p class="s">Shadow DOM + adoptedStyleSheets</p></div></div>
      <div class="card"><div class="thumb" style="background:linear-gradient(135deg,#0ea5e9,#0f172a)"></div><div class="body"><p class="t">data: 图片被拦截时的回退</p><p class="s">createImageBitmap → canvas</p></div></div>
      <div class="card"><div class="thumb" style="background:linear-gradient(135deg,#6366f1,#0f172a)"></div><div class="body"><p class="t">样式隔离</p><p class="s">不影响宿主页面</p></div></div>
    </div>
  </div>`
});

// ---------------------------------------------------------------------------
// 标题提取 / 封面图测试页
// ---------------------------------------------------------------------------
export const youtubeHtml = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>开源AI图片模型！这5款值得推荐，一键本地部署，永久免费使用！ - YouTube</title>
<meta property="og:title" content="YouTube">
<meta property="og:site_name" content="YouTube">
<meta name="description" content="开源 AI 图片模型推荐与本地部署教程，涵盖海报设计、文字生成、图片编辑。">
<meta property="og:image" content="https://i.ytimg.com/vi/TEST12345/hqdefault.jpg">
<style>${baseCss}
body{background:#0f0f0f}
.yt-player{margin:18px 32px;width:640px;height:360px;border-radius:12px;background:linear-gradient(135deg,#1f2937,#111827)}
</style></head><body>
<div class="topbar" style="background:#0f0f0f"><div class="brand" style="color:#fff">YouTube</div><div class="nav"><span>首页</span><span>Shorts</span><span>订阅内容</span></div></div>
<div class="wrap">
  <div class="yt-player"></div>
  <ytd-watch-metadata>
    <h1 style="padding:0 32px"><yt-formatted-string>开源AI图片模型！这5款值得推荐，一键本地部署，永久免费使用！</yt-formatted-string></h1>
  </ytd-watch-metadata>
  <p class="desc" style="padding:0 32px">开源 AI 图片模型推荐与本地部署教程。</p>
</div>
</body></html>`;

export const jsonLdHtml = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">
<title>首页</title>
<meta name="description" content="JSON-LD 结构化数据页面">
<script type="application/ld+json">{"@context":"https://schema.org","@type":"NewsArticle","headline":"JSON-LD 标题：结构化数据里的文章标题","image":["https://cdn.example.org/cover-red.png"],"description":"通过 JSON-LD 提取标题与封面图。"}</script>
<style>${baseCss}</style></head><body>
<div class="wrap" style="padding:40px 32px">
  <div class="kicker">JSON-LD</div>
  <p class="desc">页面没有 og:title，也没有 h1，标题与封面图只存在于 JSON-LD 结构化数据中。</p>
</div>
</body></html>`;

export const firstImageHtml = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">
<title>Loading...</title>
<meta name="description" content="懒加载文章首图与 h1 标题测试。">
<style>${baseCss}</style></head><body>
<div class="wrap" style="padding:24px 32px">
  <h1>懒加载文章首图：没有 og:image 时使用正文首图</h1>
  <article>
    <img data-src="https://cdn.example.org/cover-purple.png" width="480" height="270" alt="首图">
    <p class="desc">正文段落：页面只有懒加载的正文首图，没有 og:image。</p>
  </article>
</div>
</body></html>`;

export const noCorsHtml = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">
<title>跨域封面图不可读取时的截图裁剪测试 - Example</title>
<meta name="description" content="封面图在页面中可见但无法通过脚本读取，验证从截图裁剪封面区域。">
<meta property="og:image" content="https://nocors.example.org/cover-magenta.png">
<style>${baseCss}
.shot-cover{display:block;margin:24px 32px;width:480px;height:270px;object-fit:cover}
</style></head><body>
<div class="topbar"><div class="brand">Example</div><div class="nav"><span>Docs</span></div></div>
<div class="wrap">
  <img class="shot-cover" src="https://nocors.example.org/cover-magenta.png" width="480" height="270" alt="封面">
  <h1 style="margin:16px 32px">跨域封面图不可读取时的截图裁剪</h1>
</div>
</body></html>`;

// GitHub 仓库页：og:image / twitter:image 是 owner 头像与自动生成的仓库卡片（都是干扰项），
// 真正的内容图是 README 正文里的第一张大图（其后还有一张更大的图，验证按文档顺序取首图）。
export const githubRepoHtml = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">
<title>GitHub - DavidHDev/react-bits: Animated React components for websites people remember.</title>
<meta property="og:title" content="DavidHDev/react-bits: The largest open-source library of animated components">
<meta property="og:site_name" content="GitHub">
<meta property="og:image" content="https://repository-images.githubusercontent.com/838695230/158ba734">
<meta name="twitter:image" content="https://avatars.githubusercontent.com/u/123456?v=4">
<meta name="description" content="Animated React components for websites people remember. 220+ free animated components and backgrounds for React.">
<style>${baseCss}
.gh-top{display:flex;align-items:center;gap:10px;padding:12px 24px;border-bottom:1px solid #d0d7de;background:#f6f8fa}
.gh-avatar{width:32px;height:32px;border-radius:50%}
.gh-repo{display:flex;gap:20px;padding:16px 24px}
.gh-files{width:200px;font-size:13px;color:#57606a}
.gh-files div{padding:4px 0;border-bottom:1px solid #eaeef2}
.markdown-body{flex:1;max-width:720px;color:#1f2328}
.markdown-body img{max-width:100%;height:auto;display:block;margin:12px 0}
</style></head><body style="background:#fff;color:#1f2328">
<div class="gh-top"><span class="gh-avatar" style="display:inline-block;background:#8250df"></span><strong>DavidHDev / react-bits</strong></div>
<div class="gh-repo">
  <div class="gh-files"><div>README.md</div><div>package.json</div><div>src</div><div>public</div></div>
  <article class="markdown-body">
    <p><img src="https://img.shields.io/badge/stars-55k-blue" width="240" height="28" alt="stars"></p>
    <p><img src="https://github.com/DavidHDev/react-bits/raw/main/src/assets/logos/reactbits-gh-black.svg" width="420" height="84" alt="React Bits logo"></p>
    <p><img src="https://cdn.example.org/cover-orange.png" width="480" height="270" alt="React Bits 首图"></p>
    <h2>What's inside</h2>
    <p><img src="https://cdn.example.org/cover-red.png" width="800" height="450" alt="更大的第二张图"></p>
  </article>
</div>
</body></html>`;

// 通用站点：og:image / twitter:image 指向作者头像（应被过滤），正文里才是真正的封面图
export const avatarOgHtml = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">
<title>作者文章：og:image 是头像时应改用正文首图</title>
<meta property="og:image" content="https://avatars.githubusercontent.com/u/999?v=4">
<meta name="twitter:image" content="https://pbs.twimg.com/profile_images/123/avatar.jpg">
<meta name="description" content="头像类 og:image 过滤测试。">
<style>${baseCss}</style></head><body>
<div class="wrap" style="padding:24px 32px">
  <h1>作者文章：og:image 是头像时应改用正文首图</h1>
  <article>
    <img src="https://cdn.example.org/cover-blue.png" width="480" height="270" alt="正文首图">
    <p class="desc">正文段落：页面把作者头像写进了 og:image 与 twitter:image。</p>
  </article>
</div>
</body></html>`;

// GitHub 仓库页：README 里没有任何图片，应回退到页面截图
export const githubNoImgHtml = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8">
<title>GitHub - foo/no-image-repo: 没有 README 图片的仓库</title>
<meta property="og:title" content="foo/no-image-repo: 没有 README 图片的仓库">
<meta property="og:site_name" content="GitHub">
<meta property="og:image" content="https://avatars.githubusercontent.com/u/424242?v=4">
<link rel="preload" as="image" href="https://github.githubassets.com/assets/platform-025c223913033b6d.webp">
<style>${baseCss}
.gh-repo{display:flex;gap:20px;padding:16px 24px}
.gh-files{width:200px;font-size:13px;color:#57606a}
.markdown-body{flex:1;color:#1f2328}
</style></head><body style="background:#fff;color:#1f2328">
<div class="gh-repo">
  <div class="gh-files"><div>README.md</div><div>index.js</div><div>LICENSE</div></div>
  <article class="markdown-body"><h1>no-image-repo</h1><p>这个仓库的 README 只有文字，没有图片。</p><p>第二段：应当回退到当前视口的页面截图。</p></article>
</div>
</body></html>`;
