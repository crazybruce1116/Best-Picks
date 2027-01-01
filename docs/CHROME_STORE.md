# Chrome 网上应用店提审材料与合规审计

> 适用版本：**上上签 0.15.5**（`zangke/manifest.json`）· 审计日期：2026-12-31

本文档包含两部分：**① Manifest V3 与政策合规审计结果**（自查结论与已处理项）；**② 提审表单逐项填写参考**（可直接复制粘贴的英文理由与文案）。提审前按最后一节 checklist 过一遍即可。

---

## 一、合规审计结果（MV3 + Chrome Web Store 政策）

### 1. Manifest V3 技术项

| 检查项 | 结果 | 说明 |
|---|---|---|
| `manifest_version` | ✅ 3 | 无 MV2 残留字段（无 `browser_action` / `background.page` / `web_accessible_resources` 数组旧写法） |
| 后台脚本 | ✅ Service Worker | `"background": { "service_worker": "background.js", "type": "module" }`，无常驻后台页 |
| 权限声明 | ✅ 8 项，均有实际用途 | 见下方权限表；**未申请** `<all_urls>` 主机权限、`cookies`、`history`、`webRequest`、`downloads`、`management`、`nativeMessaging` |
| 主机权限 | ✅ 无 `host_permissions`；`optional_host_permissions` 仅 `http://*/*`、`https://*/*`（默认不授予） | 通过 `activeTab` + 用户点击工具栏图标后 `chrome.scripting.executeScript` 注入，不常驻读取所有站点；联网补全为可选权限，用户需在设置页「导入导出 → 联网补全」主动授权后才会抓取（可随时关闭） |
| 内容脚本 | ✅ 无静态 `content_scripts` | 按需注入（`scripting`），不在每个页面自动运行 |
| 远程代码 | ✅ 无 | 无 CDN 脚本、无 `import()` 远程模块、无 `eval` / `new Function` / `setTimeout("string")` |
| CSP | ✅ 默认 MV3 CSP | 未放宽 `content_security_policy`；页面无内联 `<script>`、无内联事件处理器（`onclick=` 等）；HTML 仅引用本地 `options.css` / `options.js` / `fallback.js` |
| 外部资源 | ✅ 无 | 无外部字体 / 样式 / 图片 CDN；品牌图标与收款码均打包在 `zangke/icons/` |
| `web_accessible_resources` | ✅ 最小化 | 仅 `icons/icon128.png`、`icons/tip-alipay.png` 两张图片（供页面内 Shadow DOM 加载） |
| 图标 | ✅ 16 / 32 / 48 / 128 | 另有 `icons/icon.svg` 源文件 |
| `action` | ✅ 有默认标题与图标 | 点击触发 `chrome.action.onClicked`，无弹窗 |
| `minimum_chrome_version` | ✅ 116 | 使用 `chrome.runtime.getContexts` 等 API 的下限 |
| `incognito` | ✅ `split` | 无痕实例独立进程与内存存储；需在商店「隐私权规范」中说明 |
| 描述长度 | ✅ ≤132 字符 | `上上签 · 网页收藏抽屉：AES-256 加密、自动缩略图、智能标签、自定义标签、分组整理、NAS 目录同步，支持无痕模式。` |
| 数据收集 | ✅ 不收集 | 无开发者服务器、无统计 / 广告 / 崩溃 SDK；数据仅本地 IndexedDB + `chrome.storage` + 用户自选 NAS 目录 |
| 第三方代码 | ✅ 无 | 零运行时依赖，全部为自有源码；`lib/` 为纯函数模块 |
| 打包 | ✅ 源码即产物 | `zip -r zangke-<版本>.zip .`（`zangke/` 根目录即 manifest 所在），无构建步骤、无 source map |

### 2. 权限逐项核对

| 权限 | 代码中的使用点 | 是否必需 | 提审理由（英文，见下节） |
|---|---|---|---|
| `activeTab` | 点击工具栏图标后获取当前标签页并注入抽屉 | 必需 | 核心：仅在用户点击时访问当前页 |
| `tabs` | `tabs.query` 读取标签页 URL / 标题、`tabs.sendMessage` 与已注入抽屉通信、`tabs.create` 打开设置页 / 同步守护页 | 必需 | 展示与收藏当前页需要 URL / 标题 |
| `scripting` | `scripting.executeScript` 注入 `lib/extract.js`、`content.js` | 必需 | 注入收藏抽屉与页面信息提取脚本 |
| `storage` | `chrome.storage.local`（设置、会话） | 必需 | 保存设置 |
| `unlimitedStorage` | IndexedDB 存缩略图（400×225 WebP）与标签缩略图 | 必需 | 收藏数量多时缩略图占用超过默认配额 |
| `alarms` | 自动锁定计时、定时同步 | 必需 | 5 分钟无操作自动锁定等 |
| `system.display` | 无法注入页面时，把提示窗口定位到屏幕右侧 | 必需 | 计算屏幕宽度与窗口位置 |
| `bookmarks` | 仅在用户点击「导出 / 导入浏览器书签」时调用 `chrome.bookmarks.*` | 必需（功能项） | 浏览器收藏夹双向同步 |

### 3. 可能被审核问到的点（已准备解释）

1. **为什么需要 `tabs` 而不是只用 `activeTab`？** 抽屉要在页面内展示当前页的网址 / 标题并打开设置页、同步守护页；`tabs` 只用于读取标签页元数据与发消息，不读取页面内容（页面内容读取依赖 `activeTab` 授权后的注入）。
2. **后台 `fetch` 抓取用户收藏的 URL 算不算远程代码？** 不算。抓取的是**用户主动收藏 / 导入的那个网页或封面图**，只解析 HTML 元信息与图片，不执行任何远程脚本；`credentials: 'omit'`、`referrerPolicy: 'no-referrer'`，不带 Cookie 与来源页。这属于「处理用户指定的网页数据」，不是远程代码。
3. **打赏二维码 / 个人支付宝收款算不算付费功能？** 不算。全部功能免费、无任何功能锁定；打赏是纯自愿捐赠，二维码是打包在扩展内的静态图片，点击档位只是展示图片 + 本地记录徽标，支付在支付宝 App 内完成，扩展不处理任何支付信息。
4. **`incognito: split` 的用途？** 无痕窗口使用独立的扩展进程与内存存储，与普通窗口数据隔离，关闭即清除；不向普通收藏与 NAS 写入任何无痕数据。
5. **为什么没有隐私政策托管站点？** 隐私政策以 `PRIVACY.md` 形式随仓库公开托管在 GitHub，链接稳定可公开访问（见下节 URL）。
6. **`version_name` 字段**：仅用于展示友好版本号（`0.15.5`），Chrome 允许。

### 4. 已处理 / 需注意的事项

- ✅ 0.14.0 已把设置页「关于」中的「闭源 · 保留所有权利」改为 **MIT 开源声明** + `LICENSE` 链接 + 隐私政策链接；
- ✅ 已新增 `PRIVACY.md`、`SECURITY.md`、`CONTRIBUTING.md`、`.github/ISSUE_TEMPLATE`（Bug / 功能建议），插件内两处反馈入口指向 GitHub Issues；
- ⚠️ **发布前必须替换**：`zangke/content.js` 中 `TIP_CONFIG.alipayAccount` 当前为 `TODO-你的支付宝账号`（不填则只展示收款码，不影响功能）；`content.js` / `options.html` 中的 GitHub 链接需为真实仓库地址（本仓库已统一为 `https://github.com/__GH_USER__/shangshangqian`）；
- ⚠️ 仓库内 `tests/` 依赖 Playwright，不随扩展包发布（`zangke/` 目录才是扩展本体），提审上传 zip 时只打包 `zangke/` 内容；
- ℹ️ 隐私政策中提到的「NAS / 外部目录同步」使用 File System Access API，需要用户主动在设置页授权目录；审核时可在描述中说明。

---

## 二、提审表单填写参考

### 1. 基本信息

| 字段 | 建议填写 |
|---|---|
| 名称 | 上上签 |
| 简短描述（≤132 字符） | `本地优先的网页收藏抽屉：AES-256 加密、自动缩略图、智能标签、NAS 同步、无痕模式，数据只留在你自己的设备上。` |
| 类别 | 生产力工具（Productivity） |
| 语言 | 中文（简体）；可补充英文描述 |
| 官网 / 支持链接 | `https://github.com/__GH_USER__/shangshangqian` |
| 隐私政策网址 | `https://github.com/__GH_USER__/shangshangqian/blob/main/PRIVACY.md` |

### 2. 单一用途说明（Single purpose）

> **中文**：上上签只有一个用途——把用户正在浏览的网页收藏到浏览器本地抽屉中，并提供分组、标签、搜索、加密与可选本地目录同步等整理功能。
>
> **English**: 上上签 has a single purpose: saving the web page the user is currently viewing into a local bookmark drawer inside the browser, with organization features (groups, tags, search), optional AES-256 encryption for private groups, and optional sync to a user-chosen local/NAS directory.

### 3. 权限理由（Permission justification，可直接粘贴）

- **activeTab**：`Required to read the current tab's URL/title and inject the bookmark drawer when the user clicks the extension's toolbar icon.`
- **tabs**：`Required to read the URL and title of the tab being saved, to send messages to the already-injected drawer, and to open the extension's own options / sync-guard pages. Tab metadata only; page content is accessed solely via activeTab after a user gesture.`
- **scripting**：`Required to inject the bookmark drawer UI (content.js) and the page metadata extractor (lib/extract.js) into the current tab after the user clicks the toolbar icon.`
- **storage**：`Required to persist extension settings (view mode, groups, auto-lock timer, encryption verifier).`
- **unlimitedStorage**：`Bookmarks store 16:9 WebP thumbnails (400x225) and custom tag thumbnails in IndexedDB; a large collection can exceed the default quota.`
- **alarms**：`Required for the auto-lock timer (lock encrypted groups after N minutes of inactivity) and scheduled sync reminders.`
- **system.display**：`Required to position the fallback notice window on the right side of the screen when the drawer cannot be injected into a restricted page (e.g. chrome:// pages).`
- **bookmarks**：`Only used when the user explicitly clicks "Export to bookmarks" or "Import from bookmarks" in the options page. Not accessed otherwise.`
- **optional_host_permissions（http://*/*, https://*/*，可选）**：`Optional, not granted by default. Only requested when the user explicitly clicks "Enable online enrichment" in the options page, to fetch the page title, description, cover image and remote tag-thumbnail URLs of links the user saves or imports. Can be revoked at any time; when not granted, the extension makes no network requests.`

### 4. 远程代码（Remote code）

- **是否使用远程代码**：**否**（No, I am not using remote code）。
- 说明：`All JavaScript is bundled inside the extension package. No CDN scripts, no eval/new Function, no remotely loaded modules. The only network requests are optional online enrichment — fetching pages the user explicitly saves/imports (to extract title/cover image) with credentials omitted — and are made only after the user grants the optional host permission in the options page (disabled by default).`

### 5. 隐私权规范（Privacy practices）

- **是否收集用户数据**：**否**（不向开发者或第三方传输任何数据；无开发者服务器）。
  - 若表单要求逐项勾选数据类别：全部不勾选；在「其他说明」中注明：
    `No data is collected or transmitted to the developer or any third party. Bookmarks, tags, groups and thumbnails are stored locally in the browser (IndexedDB / chrome.storage). When the user saves or imports a page, the extension fetches that page (and its cover image) directly from its origin with credentials omitted to extract the title and thumbnail; nothing is sent to the developer.`
- **有限使用（Limited Use）声明**：`Data handling is limited to the extension's single purpose. No advertising, no profiling, no sale or transfer of data to third parties.`
- **无痕模式（Incognito）说明**：`Split incognito mode is used to give incognito windows an isolated in-memory store that is cleared when the incognito window closes; incognito data is never written to normal storage or NAS sync.`
- **数据加密**：`Encrypted groups use AES-256-GCM with per-item random IVs; the master key is derived with PBKDF2-SHA256 (600,000 iterations). The password itself is never stored.`

### 6. 商店素材

| 素材 | 规格 | 文件 |
|---|---|---|
| 扩展图标 | 128×128 PNG | `zangke/icons/icon128.png` |
| 截图 1 · 抽屉 | 1280×800 | `assets/store/store-01-drawer.png` |
| 截图 2 · 打赏与收款码 | 1280×800 | `assets/store/store-02-tip.png` |
| 截图 3 · 设置概览 | 1280×800 | `assets/store/store-03-options-overview.png` |
| 截图 4 · 功能介绍 | 1280×800 | `assets/store/store-04-options-guide.png` |
| 截图 5 · 开源与反馈 | 1280×800 | `assets/store/store-05-options-feedback.png` |

> 商店要求截图 1280×800 或 640×400；以上 5 张均为 1280×800，可直接上传。

### 7. 详细描述（可直接粘贴）

```
上上签是一个只在你自己的浏览器与 NAS 之间流转的网页收藏抽屉。

点击工具栏图标，把当前网页连同 16:9 缩略图（优先取页面封面图 / 文章首图）、自动标签一起收进抽屉。

主要功能：
• 一键收藏当前网页：自动提取标题、描述、封面图与缩略图
• 卡片 / 列表视图切换、搜索、标签筛选、分组整理（可拖拽排序）
• 自定义标签：归入分类、添加缩略图、改名删除自动传播
• 分组级加密：AES-256-GCM（PBKDF2-SHA256 600,000 次迭代），主密码不落盘，支持自动锁定与离线恢复码
• NAS / 外部目录同步：写入 zangke.json + thumbs/，本地始终保留一份
• 浏览器收藏夹双向同步、批量导入链接（txt / csv / rtf）、JSON 导出导入
• 无痕模式：独立内存存储，关闭即清除

隐私承诺：不收集任何用户数据，无账号、无追踪、无广告、无第三方 SDK；数据只保存在你的浏览器本地与你主动指定的目录。

开源协议：MIT License（© 2026 CrazyDev）。
反馈与建议：https://github.com/__GH_USER__/shangshangqian/issues
```

---

## 三、提审前 Checklist

- [ ] `zangke/manifest.json` 的 `version` 与 `version_name` 已升到待发布版本（当前 `0.15.5`）
- [ ] 用 `zip -r zangke-0.14.0.zip .`（在 `zangke/` 目录内）重新打包，确认包根目录即 `manifest.json`
- [ ] `node tests/unit.mjs`、`node tests/e2e.mjs`、`node tests/incognito.mjs` 全部通过
- [ ] 确认 `content.js` / `options.html` 中的 GitHub 链接为真实仓库地址（`https://github.com/<你的用户名>/shangshangqian`）
- [ ] （可选）把 `TIP_CONFIG.alipayAccount` 替换为真实支付宝账号，或保持占位（仅展示收款码）
- [ ] 在 Chrome 加载 `zangke/` 实机过一遍：收藏 / 编辑 / 删除 / 加密分组 / 无痕 / 设置页关于与反馈链接
- [ ] 商店后台填写「单一用途」「权限理由」「远程代码：否」「隐私权规范」，粘贴上文英文内容
- [ ] 上传 `assets/store/` 下 5 张 1280×800 截图与 `zangke/icons/icon128.png`
- [ ] 填写隐私政策网址：`https://github.com/<你的用户名>/shangshangqian/blob/main/PRIVACY.md`
- [ ] 提交审核（通常 1–3 个工作日）
