/**
 * 开发模式编排：
 *  1. esbuild 编译主进程 + preload（watch）
 *  2. 启动 Vite dev server
 *  3. 端口就绪后启动 Electron，注入 AURA_DEV_SERVER_URL
 *  4. 退出时清理全部子进程
 */
import { createServer } from 'vite'
import { spawn } from 'node:child_process'
import path from 'node:path'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'

const require = createRequire(import.meta.url)
const __dirname = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(__dirname, '..')

process.env.NODE_ENV = 'development'

async function buildMain() {
  const { build } = await import('esbuild')
  const shared = {
    bundle: true,
    platform: 'node',
    target: 'node20',
    format: 'cjs',
    sourcemap: false,
    external: ['electron'],
    logLevel: 'warning',
  }
  await Promise.all([
    build({
      ...shared,
      entryPoints: [path.join(root, 'electron/main.ts')],
      outfile: path.join(root, 'dist-electron/main.js'),
    }),
    build({
      ...shared,
      entryPoints: [path.join(root, 'electron/preload.ts')],
      outfile: path.join(root, 'dist-electron/preload.js'),
    }),
    build({
      ...shared,
      entryPoints: [path.join(root, 'electron/workers/transfer-worker.ts')],
      outfile: path.join(root, 'dist-electron/transfer-worker.js'),
    }),
  ])
  console.log('[dev] 主进程构建完成')
}

/** 监听主进程源码变更，增量重编译并提示重启 */
async function watchMain() {
  const { context } = await import('esbuild')
  const shared = {
    bundle: true,
    platform: 'node',
    target: 'node20',
    format: 'cjs',
    sourcemap: false,
    external: ['electron'],
    logLevel: 'silent',
    plugins: [
      {
        name: 'notify-rebuild',
        setup(b) {
          b.onEnd((result) => {
            if (result.errors.length) {
              console.error('[dev] 主进程编译失败：', result.errors[0]?.text)
            } else {
              console.log('[dev] 主进程已重编译，请手动重启 Electron 生效')
            }
          })
        },
      },
    ],
  }
  const entries: [string, string][] = [
    ['main', 'main'],
    ['preload', 'preload'],
    ['workers/transfer-worker', 'transfer-worker'],
  ]
  for (const [entry, out] of entries) {
    const ctx = await context({
      ...shared,
      entryPoints: [path.join(root, 'electron', `${entry}.ts`)],
      outfile: path.join(root, 'dist-electron', `${out}.js`),
    })
    await ctx.watch()
  }
}

let electronProc = null

function startElectron(url) {
  const electronBin = require('electron')
  // 某些宿主/CI 环境会注入 ELECTRON_RUN_AS_NODE=1，
  // 这会让 electron 以纯 Node 运行，require('electron') 只返回路径字符串，
  // 导致 app/BrowserWindow 全部 undefined。启动前必须剔除。
  const env = { ...process.env, AURA_DEV_SERVER_URL: url }
  delete env.ELECTRON_RUN_AS_NODE

  electronProc = spawn(electronBin, ['.'], {
    cwd: root,
    stdio: 'inherit',
    env,
  })
  electronProc.on('close', (code) => {
    console.log(`[dev] Electron 已退出（code=${code}），正在关闭开发服务…`)
    void shutdown(0)
  })
}

function shutdown(code = 0) {
  if (electronProc && !electronProc.killed) {
    electronProc.kill()
  }
  process.exit(code)
}

async function main() {
  await buildMain()
  void watchMain()

  let server
  try {
    server = await createServer({
      configFile: path.join(root, 'vite.config.ts'),
      root,
    })
    await server.listen()
  } catch (err) {
    const msg = String(err?.message ?? err)
    if (/EADDRINUSE|already in use/i.test(msg)) {
      console.error(
        '[dev] 端口 5273 已被占用。请先关闭已在运行的 `npm run dev` 实例，或执行：\n' +
          '      PowerShell: Get-NetTCPConnection -LocalPort 5273 | ForEach-Object { Stop-Process -Id $_.OwningProcess -Force }',
      )
    } else {
      console.error('[dev] Vite 启动失败：', msg)
    }
    await server?.close().catch(() => {})
    shutdown(1)
    return
  }

  // Vite 在 Windows 上默认只监听 ::1（IPv6 回环），Electron 用 localhost 可能解析到
  // 127.0.0.1 而连不上。显式使用 Vite 实际监听的地址。
  const resolved = server.resolvedUrls?.local ?? []
  const url = resolved.find((u) => u.includes('[::1]')) ?? resolved[0] ?? 'http://localhost:5273/'
  console.log(`[dev] Vite dev server: ${url}`)
  console.log('[dev] 正在启动 Electron…')

  startElectron(url)

  for (const sig of ['SIGINT', 'SIGTERM']) {
    process.on(sig, () => {
      void server.close().finally(() => shutdown(0))
    })
  }
}

main().catch((err) => {
  console.error('[dev] 启动失败：', err)
  shutdown(1)
})