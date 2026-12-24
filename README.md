# Triad Studio · Windows 协作版

[English](README.en.md) · [安装与启动](docs/install.md) · [第一条对话](docs/usage.md) · [权限与数据](docs/privacy.md) · [故障排查](docs/troubleshooting.md)

这是基于 [JaneEric/triad-studio](https://github.com/JaneEric/triad-studio) 的本地定制版。一个聊天框可以直接使用单个模型，也可以让多个模型在同一目录依次工作。每个项目自己决定顺序、参与模型和验收上限。

| 模型 | 本机入口 | 顶部显示 |
| --- | --- | --- |
| Gemini | 官方 Antigravity CLI，默认 Orchestrator (Neon) | agy 用量窗口 |
| Claude | Clidex ACP，复用本机初始化配置 | Clidex 可用美元余额 |
| Codex | 官方 Codex CLI | 官方本机会话的最近一次额度采样 |

## Windows 快速开始

1. 准备 Node.js 24 和已登录的 `agy`、`clidex`、`codex`。先看[安装指南](docs/install.md)。
2. 双击 `start.cmd`，等 [本地工作台](http://127.0.0.1:4325/) 自动打开。重复启动会连接已有实例。
3. 选「添加项目」，选择受信任的项目根目录或填写新项目名，输入消息。第一次发送前，从空流程逐步添加模型。建议先试 Gemini → Claude → Codex → Gemini，也可以只加一个模型。
4. 在已有对话下方点「编辑项目流程」。用输入框下拉菜单或在消息开头写 `@Claude` 即可单独对话。

默认最多 3 轮、30 分钟。最后一个步骤负责验收。流程保存在项目的 `.triad/workflow.json`，建议随项目提交。运行记录与账号配置不需要随项目分享。

**默认自动执行。** 三个模型都能改文件、运行命令。完全访问可能影响项目外文件。只在受信任的电脑和目录中使用，先备份重要内容。模型调用可能消耗额度。工作台绑定本机回环地址，禁止外网转发。详见[安全说明](SECURITY.md)。

## 开发与验证

在源码目录打开 PowerShell。首次运行浏览器测试需要安装 Chromium。

```powershell
npm ci
npm run doctor
npm run typecheck
npx playwright install chromium
npm test
```

`npm test` 构建工作台，使用隔离的测试目录和模拟模型进程。参见[验证记录](docs/verification.md)。`npm run dev:server` 与 `npm run dev:web` 分别启动开发服务。静态官网仍是上游版本的介绍和演示，工作台功能以本目录代码和文档为准。

[参与贡献](CONTRIBUTING.md) · [上游版本记录](CHANGELOG.md) · [MIT 许可证](LICENSE)
