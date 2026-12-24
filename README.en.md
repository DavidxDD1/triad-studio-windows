# Triad Studio · Windows edition

[简体中文](README.md) · [Security](SECURITY.md) · [Contributing](CONTRIBUTING.md) · [MIT](LICENSE)

This local edition of [JaneEric/triad-studio](https://github.com/JaneEric/triad-studio) brings the official Gemini CLI (agy), Claude via Clidex ACP and the official Codex CLI into one chat.

Install Node.js 24 and sign in to the three command-line tools. Run `npm run doctor` after `npm ci`. Double-click `start.cmd` to build the app on first launch and open [the workspace](http://127.0.0.1:4325/). Finish or stop pending tasks before using `stop.cmd`.

Choose a trusted local folder. On first send, add steps to an empty workflow. Repeat, reorder or disable steps as needed. The last step verifies the result. Gemini can adjust the remaining steps within the enabled set. The default limit is three rounds and 30 minutes. Share `.triad/workflow.json` with your team if appropriate. Use `@Claude`, `@Codex` or `@Gemini` to address an enabled model directly.

All three agents can run commands and change files automatically by default. Full access may affect files outside the selected project. Back up your work, keep the service local, and review the [privacy notes](docs/privacy.md) before use. The interface includes Chinese workflow controls. This build targets native Windows.

Run `npm run typecheck`, `npx playwright install chromium` and `npm test` for local verification. The tests build the app and use simulated provider processes.
