# 参与贡献

先阅读[安装指南](docs/install.md)和[安全说明](SECURITY.md)。修改界面时沿用 src/ui 的设计变量、图标、键盘操作、减少动态效果设置和四个语言区域。请同时检查深色和浅色。官网内容在 site，文档正文统一维护在 docs 中。

## 本地开发

使用 Node.js 24。开发时先运行 `npm ci`。终端一执行 `npm run dev:server`，终端二执行 `npm run dev:web`，打开 http://127.0.0.1:5175/ 。后端变更需要重启。开发服务仍会使用本机账户和项目，请勿在非信任目录运行。只开发官网时使用 `npm run site`，编辑后重新构建。

## 提交前

```sh
npx playwright install chromium
npm run typecheck
npm run build
npm test
npm run build:site
npm run release:check
```

测试使用临时目录与模拟命令行，无需账号。新增调度路径时覆盖失败、权限和续接任务。切勿把真实项目、个人路径、凭据或原始运行记录作为测试样本。提交说明应包含变更动机、用户可见差异和验证方法。涉及安全的内容请私下报告。提交原创代码即同意按项目 MIT 许可分发相应贡献。
