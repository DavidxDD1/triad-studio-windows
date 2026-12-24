# 安全与隐私 · Security

当前维护主分支。请仅在受信任的个人电脑和项目目录中运行工作台。服务绑定本机 127.0.0.1，检查 Host 和 Origin，但没有登录机制。本机进程可能访问 API。不要开放端口、反向代理或隧道。发布官网只使用 site-dist 静态文件。

模型、项目内指令和工具输出可能不可靠。对陌生项目先隔离检查。默认工作台启用 Gemini、Claude 和 Codex 自动执行，Codex 完全访问会放宽边界。CLI 的账号与工具策略独立生效。工作目录、附件、日志和各 CLI 的数据都可能含隐私，详见[权限与数据](docs/privacy.md)。

## 私下报告

仓库启用 GitHub Private Vulnerability Reporting 后，请在 Security 页面使用 Report a vulnerability。若未启用，只在公开渠道请求维护者提供私下联系方式，切勿公开漏洞细节。提供受影响版本、操作系统、影响范围和最小脱敏复现。不要提交凭据、原始日志、屏幕录制或真实项目内容。

Only the main branch is maintained. Use GitHub's private vulnerability reporting when enabled. Otherwise ask the maintainer for a private channel without disclosing details. Include a version, environment and sanitized reproduction. Never attach account data or private workspace records.
