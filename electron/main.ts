import { app, BrowserWindow, shell } from 'electron'
import path from 'node:path'
import { registerAppHandlers } from './ipc-main/app-handlers'
import { registerCollageHandlers } from './ipc-main/collage-handlers'
import { registerFsHandlers } from './ipc-main/fs-handlers'
import { registerPinnedHandlers } from './ipc-main/pinned-handlers'
import { registerStoreHandlers } from './ipc-main/store-handlers'
import { registerToolboxHandlers } from './ipc-main/toolbox-handlers'
import { registerFileSchemePrivileged, registerFileProtocol } from './services/file-protocol'
import { cancelAllTransfers } from './services/transfer-service'
import { clearThumbnailQueue } from './services/thumb-service'

/** 开发模式下由 scripts/dev.mjs 注入 Vite dev server 地址 */
const DEV_SERVER_URL = process.env.AURA_DEV_SERVER_URL
const isDev = !!DEV_SERVER_URL

// 启动追踪（仅 AURA_TRACE=1 时写文件）：打包版无控制台，用于诊断启动失败
const TRACE_FILE = process.env.AURA_TRACE
function trace(msg: string): void {
  if (!TRACE_FILE) return
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const fs = require('node:fs') as typeof import('node:fs')
    fs.appendFileSync(TRACE_FILE, `${new Date().toISOString()} ${msg}\n`)
  } catch {
    /* 追踪失败不影响主流程 */
  }
}
trace(`boot start dev=${isDev} version=${app.getVersion()} exe=${process.execPath}`)

// 自定义图片协议必须早于 app ready 注册为特权 scheme
registerFileSchemePrivileged()
trace('scheme registered')

/**
 * GPU 兜底策略
 * 现象：远程桌面 / 虚拟机 / 受限沙箱会话中，Chromium GPU 进程反复崩溃
 * （gpu_process_host.cc exit_code=5 → FATAL: GPU process isn't usable），
 * 直接导致窗口创建失败、进程退出。
 * 对策：显式设置 AURA_DISABLE_GPU=1，或在 RDP 会话中自动降级为软件渲染。
 * 桌面真机（Win11 本机）默认保留硬件加速，Canvas 拼图性能更佳。
 */
const isRemoteSession = (process.env.SESSIONNAME ?? '').toUpperCase().startsWith('RDP')
const disableGpu = process.env.AURA_DISABLE_GPU === '1' || isRemoteSession

if (disableGpu) {
  app.disableHardwareAcceleration()
  // 将 GPU 放入主进程内运行，规避独立 GPU 进程在受限会话中启动失败
  app.commandLine.appendSwitch('in-process-gpu')
}

/**
 * 受限环境兼容开关（默认关闭，保持安全基线）
 * 部分 CI / 容器 / 受控桌面环境禁止 Chromium 启动渲染沙箱子进程，
 * 表现为 file:// 与 http:// 全部 ERR_FAILED(-2)，仅 data: URL 可用。
 * 仅在显式设置 AURA_NO_SANDBOX=1 时降级；正常 Win11 桌面无需开启。
 */
if (process.env.AURA_NO_SANDBOX === '1') {
  app.commandLine.appendSwitch('no-sandbox')
  app.commandLine.appendSwitch('disable-gpu-sandbox')
}

let mainWindow: BrowserWindow | null = null

function createMainWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1180,
    height: 760,
    minWidth: 960,
    minHeight: 620,
    show: false,
    // Win11 Fluent 浅色底，避免加载瞬间白屏闪烁
    backgroundColor: '#f3f3f3',
    // M2：无边框自绘标题栏，圆角由 Windows 11 DWM 自动处理
    frame: false,
    // Win11 原生窗口控制按钮叠加在自绘标题栏右侧
    titleBarStyle: 'hidden',
    titleBarOverlay: false,
    // 保留系统阴影与圆角
    roundedCorners: true,
    hasShadow: true,
    title: 'AuraExplorer',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  })

  // 关闭 Chromium 窗口级视觉缩放（Ctrl+滚轮只缩放图标，不缩放整个界面）
  mainWindow.webContents.setVisualZoomLevelLimits(1, 1).catch(() => {
    /* 旧版 Electron 不支持时忽略 */
  })

  mainWindow.once('ready-to-show', () => {
    mainWindow?.show()
  })

  // 禁止渲染进程自行开新窗口，外链交给系统浏览器
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('http://') || url.startsWith('https://')) {
      void shell.openExternal(url)
    }
    return { action: 'deny' }
  })

  if (isDev) {
    void mainWindow.loadURL(DEV_SERVER_URL as string)
    // 默认不自动弹 DevTools，需要时设置 AURA_OPEN_DEVTOOLS=1
    if (process.env.AURA_OPEN_DEVTOOLS === '1') {
      mainWindow.webContents.openDevTools({ mode: 'detach' })
    }
  } else {
    void mainWindow.loadFile(path.join(__dirname, '../dist/index.html'))
  }

  mainWindow.on('closed', () => {
    mainWindow = null
  })

  // 开发自检钩子：AURA_CAPTURE=<output.png> 时在页面就绪后截图并退出。
  // AURA_CAPTURE_DELAY 可延长等待（毫秒），用于等待异步目录读取完成。
  // AURA_CAPTURE_SCRIPT=<file.js> 可先注入一段脚本做交互验证（如切视图/多选）。
  // 仅用于自动化验证「窗口能否正常弹出且渲染无报错」，生产运行不受影响。
  const capturePath = process.env.AURA_CAPTURE
  if (capturePath) {
    // AURA_DIAG=1 时把渲染进程 console 报错与失败请求打到主进程 stdout，
    // 便于定位"页面能显示但资源加载失败"这类静默问题。
    if (process.env.AURA_DIAG === '1') {
      mainWindow.webContents.on('console-message', (_e, level, message, line, sourceId) => {
        if (level >= 2) console.log(`[diag:console:${level}] ${message} @${sourceId}:${line}`)
      })
      mainWindow.webContents.session.webRequest.onErrorOccurred({ urls: ['*://*/*'] }, (details) => {
        console.log(`[diag:req-fail] ${details.error} ${details.url.slice(0, 140)}`)
      })
    }

    mainWindow.webContents.once('did-finish-load', () => {
      const delay = Number(process.env.AURA_CAPTURE_DELAY ?? '2500')
      setTimeout(async () => {
        try {
          const scriptPath = process.env.AURA_CAPTURE_SCRIPT
          if (scriptPath) {
            const { readFileSync } = await import('node:fs')
            const code = readFileSync(scriptPath, 'utf8')
            const probe = await mainWindow!.webContents.executeJavaScript(code)
            console.log(`[capture] 脚本探测结果：${JSON.stringify(probe)}`)
          }
          const img = await mainWindow!.webContents.capturePage()
          const { writeFileSync } = await import('node:fs')
          writeFileSync(capturePath, img.toPNG())
          console.log(`[capture] 截图已保存：${capturePath} ${JSON.stringify(img.getSize())}`)
        } catch (err) {
          console.error('[capture] 截图失败：', err)
        }
        app.exit(0)
      }, Number.isFinite(delay) ? delay : 2500)
    })
  }
}

// 单实例锁：避免重复启动多个窗口
const gotLock = app.requestSingleInstanceLock()
trace(`singleInstanceLock=${gotLock}`)
if (!gotLock) {
  trace('no lock → quit')
  app.quit()
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore()
      mainWindow.focus()
    }
  })

  void app.whenReady().then(() => {
    trace('app ready')
    registerFileProtocol()
    registerAppHandlers(app.getVersion())
    registerFsHandlers()
    registerStoreHandlers()
    registerPinnedHandlers()
    registerCollageHandlers()
    registerToolboxHandlers()
    trace('handlers registered')
    createMainWindow()
    trace('window created')

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createMainWindow()
    })
  })

  // 退出流程加固（v1.4.1 / BUG-033）
  // 目标：关闭窗口后进程必须真正结束，绝不留下后台 worker / 定时器 / 子进程残留，
  // 否则安装程序会检测到「主程序仍在运行」而无法覆盖安装。
  let shuttingDown = false

  app.on('before-quit', (event) => {
    if (shuttingDown) return
    shuttingDown = true
    event.preventDefault()
    trace('before-quit → shutdown')

    // 硬超时兜底：任何后台任务卡住都不能阻止进程退出
    const watchdog = setTimeout(() => {
      trace('shutdown watchdog fired → force exit')
      app.exit(0)
    }, 1500)
    if (typeof watchdog.unref === 'function') watchdog.unref()

    // 1) 立即作废缩略图队列（排队任务不再触碰 Shell）
    clearThumbnailQueue()
    // 2) 通知传输 worker 清理残缺目标后终止线程
    void cancelAllTransfers()
      .catch(() => undefined)
      .then(() => {
        clearTimeout(watchdog)
        trace('shutdown complete → exit')
        app.exit(0)
      })
  })

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit()
  })
}