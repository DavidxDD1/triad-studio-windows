# 维护者发布清单

## 在本地准备

1. 在干净的 Git 仓库里确认 `git status --short`、`git log --oneline` 与 `git remote -v`。确认仓库名称、版权署名、品牌和第三方许可。检查全部提交历史是否含私密信息。不要直接拖入个人工作目录。
2. 更新 package.json、package-lock.json 与 CHANGELOG.md。所有要发布的内容需先提交。官网源码 ZIP 来自 Git HEAD，静态页面来自工作树。
3. 按[贡献指南](../CONTRIBUTING.md)运行完整验证，另运行 `npm audit`。在新目录解压 site-dist/triad-studio.zip，按安装指南验证全新安装。
4. 做一次真实账号验收。确认权限与模型可用，在无敏感信息的空目录验证一次完整协作、一次停止和一次续接。真实调用可能收费。
5. 检查官网、文档和 ZIP，不要包含开发机配置、录屏、账号或者任务日志。核对 `cd site-dist && shasum -a 256 -c triad-studio.zip.sha256`。

## 获准公开后

1. 用 GitHub 创建空仓库，建议名为 triad-studio。仓库简介可用「A local workspace for Gemini, Claude and Codex.」主题可用 ai-agents、developer-tools、macos、typescript、react。确认目标所有者和可见性，再添加 origin 并推送 main。不要使用强制推送。
2. 启用漏洞私密报告和依赖安全提醒。运行 Verify，确认检查通过后再为 main 设置分支保护。通过 GitHub 网页创建对应版本的 tag 和 Release 草稿。写明所需 CLI、费用边界和已知限制，附件使用同一提交生成的 ZIP 与 SHA-256。
3. 在 Settings → Pages 选择 GitHub Actions。审核 github-pages 环境权限。在 Actions 手动运行 Publish static site，选择 main。仅发布 site-dist，包含公开源码下载。不要部署工作台服务器或 dist。
4. 发布后验证项目子路径下的首页、文档深链接、下载校验值与 GitHub 入口。本地构建链接到 [Triad Studio 仓库](https://github.com/JaneEric/triad-studio)，GitHub Actions 构建会自动链接到当前仓库。回滚可恢复上一个已核验的提交内容并手动重跑工作流。

所有发布动作独立于本地安装。仓库不包含自动推送、自动创建 Release 或推送即部署的脚本。
