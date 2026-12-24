# 安装与启动

此版本优先支持原生 Windows。使用这份定制源码，从上游重新下载的版本可能没有相同功能。建议在受信任的桌面环境使用 Chrome 或 Edge。

## 使用 Windows EXE

发布目录会提供两个文件。

- `Triad-Studio-*-Setup-x64.exe` 是安装版，会创建桌面和开始菜单快捷方式。
- `Triad-Studio-*-Portable-x64.exe` 是便携版，解压或复制后直接运行。

EXE 自带桌面运行时，不要求额外安装 Node.js。agy、Clidex 和官方 Codex CLI 仍需单独安装并登录。首次启动会检测三个 CLI，缺少某个 CLI 时可以继续使用其他模型，并可从向导打开 PowerShell 完成本机登录。

关闭桌面窗口会停止本地服务并退出应用。项目流程仍保存在项目目录的 `.triad/workflow.json`，Clidex 继续读取本机 `clidex init` 配置。

## 准备工具

- 从 [Node.js 官网](https://nodejs.org/en/download) 安装 24.x，重新打开 PowerShell。确认 `node -v`、`npm -v` 和 `npx -v` 正常。
- 安装 [Antigravity CLI](https://antigravity.google/docs/getting-started/?tab=cli)。单独检查 `agy` 命令。需要登录时运行 `agy login`，用 `agy models` 确认账号有可用的 Gemini 模型。
- 按 [Codex CLI 文档](https://developers.openai.com/codex/cli/) 安装官方工具。用 `codex login status` 查看状态，需要时运行 `codex login`。
- 从 [Clidex](https://dash.clidex.dev/) 获取 Windows CLI。首次使用运行 `clidex init`，已有配置时用 `clidex status` 核对状态。Claude 在统一聊天框内走 ACP，无需另开终端。

工作台只运行在本机。模型请求和额度查询仍需要相应服务的网络连接与账号权限。不要把登录凭据填进项目文件或聊天框。

## 启动与停止

双击源码根目录的 `start.cmd`。首次缺少依赖或构建文件时，脚本会安装或构建。服务和网页就绪后自动打开默认浏览器。重复启动会复用正在运行的工作台。保留启动窗口，关闭网页不会停止服务。

也可以在含 `package.json` 的目录中执行下列命令。源码或依赖更新后，先停止旧实例再重新构建。

```powershell
npm ci
npm run doctor
npm run build
.\start.cmd
```

打开 [本地工作台](http://127.0.0.1:4325/)，在右上角设置中核对三个模型和默认权限。检测脚本只检查本地命令和版本。实际可用性还取决于登录、网络和额度。

停止前先结束任务。双击同目录的 `stop.cmd` 可关闭该目录启动的空闲实例，也可在原窗口按 Ctrl+C。更换了端口时，需在相同的端口设置下运行停止脚本。

接下来可以试试[第一条对话](usage.md)。
