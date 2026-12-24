# 故障排查

## 页面出现 Failed to fetch 或正在重连

双击 `start.cmd`，使用它打开的本地网址。直接打开 dist 下的 HTML 文件无法连接本地 API。访问[服务状态](http://127.0.0.1:4325/api/health)，核对服务名 triad-studio 和版本 2。工作台会自动重连。断网期间保留当前页面可保留草稿，整页刷新可能丢失未发送内容。

如果端口被其他程序或旧版本占用，先确认原服务的用途。也可以在 PowerShell 换一个端口。

```powershell
$env:PORT = "4335"
.\start.cmd
```

代码更新后，在旧服务空闲时关闭它，在源码目录运行 `npm run build` 再启动。服务意外退出后，未完成的任务会标记为中断。核对文件和命令结果后可从原对话继续。

## 模型不可用或响应慢

在启动工作台的 PowerShell 里检查可执行文件、账号和模型列表。

```powershell
npm run doctor
Get-Command agy, codex, clidex
agy models
agy usage
codex login status
clidex status
```

若找不到命令，重新打开终端或用 `AGY_BIN`、`CODEX_BIN`、`CLIDEX_BIN` 指向对应的可执行文件。Clidex ACP 还需要可用的 Node.js、npm 和 npx。更新登录后，在设置中刷新可用模型。候选列表可能来自缓存，需以账号实际授权为准。

- Gemini 用官方 agy。确认命令行能访问服务。浏览器代理和命令行网络设置可能不同，按当地要求及服务条款配置网络。
- Claude 返回 refusal 或连接失败时，本轮会保留进度并标记为未完成。核对具体请求、账号状态和服务响应。
- 官方 Codex 遇到连接重试时，展开「Codex 连接」查看进展。某些网络上会先多次尝试 WebSocket，再回退 HTTPS。请避免在重试中重复提交。
- 额度显示横线代表查询中或暂无数据。检查对应账号后再点刷新。Codex 额度需要本机有带限额采样的近期会话。

## 项目配置或语音异常

若提示配置损坏，先备份再检查 `.triad/workflow.json` 的 JSON 语法、版本、启用步骤和目录权限。工作台会保留损坏的文件。文件夹选择器不可用时可输入已有目录的完整路径。

语音输入需浏览器和系统授权。没有离线转写环境时，使用支持语音识别的浏览器或直接输入文字。详见[第一条对话](usage.md)。
