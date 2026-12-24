import { spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { resolveAgyBin, resolveClidexBin, resolveCodexBin } from '../runtime/scripts/cli.mjs'
import { join } from 'node:path'

const agyWindows = process.platform === 'win32' ? join(process.env.LOCALAPPDATA || '', 'Programs', 'antigravity', 'Antigravity.exe') : ''
const checks = [
  ['Node.js 24+', +process.versions.node.split('.')[0] >= 24, process.version],
  ['npm ci', existsSync('node_modules/vite/package.json'), '构建依赖'],
  ['调度脚本', ['agents','quota-check','claude-advisor','codex-dispatch','codex-exec-shim','tri-body-telemetry']
    .every(name => existsSync(new URL('../runtime/scripts/' + name + '.mjs',import.meta.url))), 'runtime/scripts']
]
const commands = [['agy',resolveAgyBin()],['codex',resolveCodexBin()],['clidex',resolveClidexBin()]]
for (const [name, bin] of commands) {
  const nodeScript = /\.[cm]?js$/i.test(bin)
  const result = spawnSync(nodeScript ? process.execPath : bin, nodeScript ? [bin, '--version'] : ['--version'], {
    windowsHide: true, timeout: 5000, encoding: 'utf8', shell: process.platform === 'win32' && /\.(cmd|bat)$/i.test(bin)
  })
  const detail = result.status === 0 ? (result.stdout || result.stderr).split('\n')[0] : name === 'agy' && agyWindows && existsSync(agyWindows)
    ? '已安装 Antigravity 桌面端，但未找到 agy CLI，请按 CLI 指南单独安装'
    : '未找到可用命令，请参阅 docs/install.md'
  checks.push([name, result.status === 0, detail])
}
for (const [name, ok, detail] of checks) console.log(ok ? '✓' : '✗', name, detail)
if (process.platform !== 'darwin' && process.platform !== 'win32') console.log('提示：当前平台没有原生文件夹选择器，请输入完整路径。')
console.log('仅检查本地环境。请用 agy models、codex login status 和 clidex status 确认账户与模型权限。')
if (checks.some(([,ok]) => !ok)) process.exitCode = 1
