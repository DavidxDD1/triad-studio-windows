# 验证记录

以下检查在 Windows、Node.js 24.24.0 环境完成。测试使用隔离的临时目录和模拟 CLI，不会修改用户项目。

- `npm run typecheck` 通过。
- `npm run build` 通过。
- `npm test` 通过，33 项测试全部通过，包括 Opus 5.5 和 5.6 切换、保存后重新加载、ACP 版本匹配和不匹配时的拦截。
- `npm run doctor` 通过，检测到 agy 1.6.3、Codex CLI 0.180.0-alpha.5 和 Clidex 0.1.15。
- Playwright 预览验证了流程向导、桌面与窄屏布局、三项额度、重连后草稿保留、设置页和附件语音界面。
- 真实隔离项目验证了 Gemini → Claude → Codex → Gemini 的一轮协作。
- 真实隔离项目验证了 Gemini → Codex 在第二轮修复后的验收。
- Clidex ACP 的模型列表将 `opus` 标为 Opus 5.6，设置后确认模型为 `opus`、思考程度为 `high`。隔离工作台通过 `@Claude` 发出真实请求，返回 `TRIAD_OK`，任务记录为 `claude-opus-5-6`，无工具调用。
- `start.cmd`、重复启动和 `stop.cmd` 已在隔离端口验证。停止脚本只处理本目录启动的空闲实例。

真实服务仍受登录状态、网络、模型权限、服务商限制和额度影响。官方 Codex 在部分网络中可能先重试 WebSocket，再回退 HTTPS。浏览器真人麦克风未在本机实测，离线语音转写因本机没有 ffmpeg 和 whisper-cli 仍显示不可用。
