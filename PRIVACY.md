# 上上签 隐私政策（Privacy Policy）

**生效日期：2026-12-31 · 适用版本：上上签 Chrome 扩展 0.14.0 及以上**

上上签（以下简称「本扩展」）是一款本地优先的网页收藏抽屉。我们（开发者 CrazyDev）把「不收集、不上传、不追踪」作为产品设计的第一原则。本政策说明本扩展会处理哪些数据、数据存放在哪里、以及你如何控制它们。

---

## 一句话总结

**本扩展没有开发者服务器，没有账号系统，没有统计、广告或崩溃上报 SDK。你的收藏数据只保存在你自己的浏览器本地（以及你主动指定的 NAS / 本地目录），开发者接触不到、也收不到任何用户数据。**

---

## 1. 我们收集的数据

**我们不收集任何用户数据。** 具体而言：

- 不收集个人身份信息（姓名、邮箱、手机号、账号等）；
- 不收集浏览历史、收藏内容、标签、分组、缩略图；
- 不收集设备标识、IP 地址、位置信息；
- 不使用 Cookie、不植入追踪器、不接入任何第三方分析或广告服务；
- 扩展内「打赏」功能仅在本机记录你选择的档位与自填的凭证，不会上传到任何服务器。

## 2. 数据存放在哪里

| 数据 | 存储位置 | 说明 |
|---|---|---|
| 收藏条目（标题、网址、描述、标签、缩略图、分组） | 浏览器本地 IndexedDB（扩展专属存储） | 不上传；加密分组的标题 / 网址 / 描述 / 标签 / 缩略图以 AES-256-GCM 密文存储 |
| 扩展设置（视图、分组、自动锁定时间、主密码验证材料、外部目录配置等） | `chrome.storage.local`（无痕实例为 `chrome.storage.session`） | 主密码不落盘，仅保存 PBKDF2-SHA256（600,000 次迭代）派生的验证密文；解锁后的会话密钥仅存于 `chrome.storage.session` 内存区 |
| NAS / 外部目录同步副本 | 由你在「存储与同步」中通过浏览器文件选择器**亲自指定**的本地目录或挂载盘 | 结构为 `zangke.json` + `thumbs/`；仅写入你选择的目录，不经过任何云端 |
| 导出文件（JSON / 书签） | 由你主动选择保存位置 | 完全由你掌控 |
| 无痕会话数据 | 仅内存 | 关闭无痕窗口后自动清除，不写入普通收藏与 NAS 同步 |
| 打赏记录（档位、时间、自填的交易号后几位） | `chrome.storage.local` | 仅本机，用于点亮等级徽标与开发者对账参考 |

## 3. 本扩展何时会访问网络

本扩展**不会**向开发者或任何第三方服务器发送数据；仅在以下**由你触发**的场景访问网络，且只访问你正在收藏 / 导入的那个网址本身：

> 自 0.14.5 起，以下第 1 条的外链封面图与第 2 条的书签 / 链接导入补全属于**可选的「联网补全」**功能：**默认关闭、默认不发起任何请求**，只有你在设置页「导入导出 → 联网补全」主动授权（`optional_host_permissions`：`http://*/*`、`https://*/*`）后才会执行，并可随时关闭。

1. **收藏当前网页**：为提取标题、描述、封面图，扩展会读取当前页面的元信息（`<title>`、`og:image` 等）；若已开启联网补全且需从页面外链下载封面图，后台会向该图片地址发起一次请求（`credentials: 'omit'`、`referrerPolicy: 'no-referrer'`，不带 Cookie、不带来源页）。
2. **导入浏览器书签 / 批量导入链接**（需已开启联网补全）：为补全标题与封面图，会逐条请求你导入的目标网址（同样不带 Cookie、不带 Referer）。
3. **打赏**：收款二维码图片内置于扩展包中；打赏时由你用支付宝 App 扫码完成，扩展本身不向支付宝或任何服务器发送数据。

以上请求的目标均为**你自己收藏 / 导入的网页或图片地址**，不经过开发者，也不用于任何统计或画像。

## 4. 权限与用途

| 权限 | 用途 |
|---|---|
| `activeTab` | 在你点击工具栏图标时，读取当前标签页信息并注入收藏抽屉 |
| `tabs` | 读取标签页的网址 / 标题以展示与收藏；向已注入的抽屉发送消息；打开设置页 / 同步守护页 |
| `scripting` | 将收藏抽屉与页面信息提取脚本注入当前页面 |
| `storage` / `unlimitedStorage` | 保存扩展设置与大量缩略图的本地存储 |
| `alarms` | 自动锁定计时与定时同步提醒 |
| `system.display` | 在无法注入抽屉的页面（如 `chrome://`）把提示窗口定位到屏幕右侧 |
| `bookmarks` | 仅在你主动点击「导出 / 导入浏览器书签」时读写书签 |
| `optional_host_permissions`（`http://*/*`、`https://*/*`，可选） | 联网补全：仅在你在设置页「导入导出 → 联网补全」主动授权后，才用于抓取导入网址的标题 / 封面图与标签缩略图远程图片链接；**默认不授予**，可随时关闭 |

本扩展**不默认申请**任何主机权限（不授予 `host_permissions`，联网补全为可选权限，需用户主动授权），也不申请 `cookies`、`history`、`webRequest`、`downloads` 等权限，不会在未经你操作的情况下注入页面。

## 5. 数据共享与出售

**我们不出售、不出租、不共享你的任何数据。** 由于本扩展不向开发者回传数据，也就不存在「把数据交给第三方」的环节。你主动导出的文件、同步到你自己的 NAS / 目录的数据，完全由你自行保管。

本扩展符合 Chrome 网上应用店的 **Limited Use（有限使用）** 要求：所处理的数据仅用于提供收藏抽屉这一单一用途，不用于广告、不用于画像、不向第三方出售。

## 6. 数据安全

- 加密分组采用 **AES-256-GCM**，每条数据独立随机 IV；
- 主密钥由主密码经 **PBKDF2-SHA256（600,000 次迭代 + 随机盐）** 派生，主密码本身不保存；
- 忘记主密码时可凭离线恢复码重置（恢复码仅以密文形式本地保存，不存储明文、不上传）；
- 请自行妥善保管主密码与恢复码；因丢失二者导致的加密数据无法恢复，开发者无法帮你找回。

## 7. 你的权利与数据删除

- **查看 / 导出**：设置页「导入导出」可随时导出全部数据为标准 JSON；
- **删除**：设置页可清空收藏与标签；卸载扩展或清除扩展数据将删除全部本地数据（含 IndexedDB 与 `chrome.storage`）；
- **NAS 副本**：删除你指定的同步目录中的 `zangke.json` 与 `thumbs/` 即可；
- 由于开发者从未持有你的数据，无需也无法代你执行「删除服务器数据」。

## 8. 儿童隐私

本扩展不面向 13 岁以下儿童，也不会有意收集儿童信息（事实上不收集任何人的信息）。

## 9. 第三方内容

你收藏的网页内容版权归原网站或原作者所有；本扩展仅在你本机保存标题、网址与缩略图供个人收藏使用。打赏收款由支付宝提供，扫码后跳转至支付宝 App 完成，适用支付宝自身的隐私政策。

## 10. 政策变更

本政策随扩展版本更新；重大变更会在 [GitHub 仓库](https://github.com/__GH_USER__/shangshangqian) 的 `PRIVACY.md` 提交记录与版本说明中注明。继续使用新版本即视为接受更新后的政策。

## 11. 联系方式

有任何隐私相关疑问或建议，请通过以下任一方式联系开发者：

- GitHub Issues：<https://github.com/__GH_USER__/shangshangqian/issues>
- GitHub 仓库：<https://github.com/__GH_USER__/shangshangqian>

---

## English Summary (for Chrome Web Store reviewers)

**上上签 (ShangShangQian)** is a local-first web bookmark drawer Chrome extension. It has **no developer server, no account system, and no analytics, ads, or crash-reporting SDK**.

- **No data collection**: The extension does not collect, transmit, sell, or share any personal data, browsing history, or saved content. All bookmarks, tags, groups, and thumbnails stay in the browser's local IndexedDB. Settings live in `chrome.storage.local`.
- **Network access only on user action**: When you save or import a page, the extension fetches that page (and its cover image) with `credentials: 'omit'` and `referrerPolicy: 'no-referrer'` to extract the title and thumbnail. Nothing is sent to the developer.
- **Encryption**: Encrypted groups use AES-256-GCM with per-item random IVs; the master key is derived from your password via PBKDF2-SHA256 (600,000 iterations). The password itself is never stored.
- **Permissions**: `activeTab`, `tabs`, `scripting`, `storage`, `unlimitedStorage`, `alarms`, `system.display`, `bookmarks` — each used strictly for the bookmark-drawer single purpose. No `<all_urls>` host permission, no cookies/history/webRequest.
- **Limited Use**: Data handling is limited to the extension's single purpose; no advertising, profiling, or third-party transfer.
- **Contact**: <https://github.com/__GH_USER__/shangshangqian/issues>
