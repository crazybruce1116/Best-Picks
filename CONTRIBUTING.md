# 参与贡献（Contributing）

感谢你愿意帮助上上签变得更好！无论是提 Bug、提建议、改文档还是提代码，都欢迎。

## 提意见 / 报 Bug

- 功能建议、使用问题：直接开 [Issue](https://github.com/__GH_USER__/shangshangqian/issues/new/choose)，选择对应模板；
- 提交前请先搜索是否已有相同 Issue；
- 报 Bug 时请附上：Chrome 版本、扩展版本（设置页「关于」可见）、复现步骤、期望结果与实际结果，有截图更好；
- 安全漏洞请走 [SECURITY.md](SECURITY.md) 中的私下渠道，不要公开提交。

## 本地开发

本扩展零构建、零依赖，源码即产物：

```bash
git clone https://github.com/__GH_USER__/shangshangqian.git
cd shangshangqian
```

1. 打开 Chrome → `chrome://extensions` → 开启「开发者模式」→「加载已解压的扩展程序」→ 选择 `zangke/` 目录；
2. 修改代码后，在扩展卡片上点「重新加载」即可生效。

## 运行测试

测试脚本依赖 Playwright 与本机 Chrome/Chromium（首次需 `npx playwright install chromium`，脚本内已固定 npx 缓存路径，如路径不同请按 `tests/*.mjs` 顶部说明调整）：

```bash
node tests/unit.mjs        # 纯函数单元测试（13 组）
node tests/e2e.mjs         # 端到端测试（101 项，输出截图到 assets/screenshots/）
node tests/incognito.mjs   # 无痕模式隔离测试（21 项）
```

提交 PR 前请确保三组测试全部通过。

## 提 PR

1. Fork 本仓库并从 `main` 切出分支；
2. 保持改动聚焦，一个 PR 解决一件事；
3. 新功能 / 修复 Bug 请同步补测试（`tests/e2e.mjs` 或 `tests/unit.mjs`）；
4. 涉及界面的改动请附截图；
5. 提交信息建议使用 `feat:` / `fix:` / `docs:` / `test:` 前缀。

## 许可证

本项目基于 [MIT License](LICENSE) 开源。你提交的贡献将按同一许可证授权。
