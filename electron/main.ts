import { app, BrowserWindow, shell } from 'electron'
import path from 'node:path'
import { registerAppHandlers } from './ipc-main/app-handlers'
import { registerFsHandlers } from './ipc-main/fs-handlers'
import { registerStoreHandlers } from './ipc-main/store-handlers'

/** 开发模式下由 scripts/dev.mjs 注入 Vite dev server 地址 */
const DEV_SERVER_URL = process.env.AURA_DEV_SERVER_URL
const isDev = !!DEV_SERVER_URL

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
    width: 1100,
    height: 720,
    minWidth: 900,
    minHeight: 600,
    show: false,
    // Win11 Fluent 浅色底，避免加载瞬间白屏闪烁
    backgroundColor: '#f3f3f3',
    // 自绘标题栏：M1 保留系统边框便于拖拽调试，M2 切换 frame:false
    frame: true,
    title: 'AuraExplorer',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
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
  // 仅用于自动化验证「窗口能否正常弹出且渲染无报错」，生产运行不受影响。
  const capturePath = process.env.AURA_CAPTURE
  if (capturePath) {
    mainWindow.webContents.once('did-finish-load', () => {
      setTimeout(async () => {
        try {
          const img = await mainWindow!.webContents.capturePage()
          const { writeFileSync } = await import('node:fs')
          writeFileSync(capturePath, img.toPNG())
          console.log(`[capture] 截图已保存：${capturePath} ${JSON.stringify(img.getSize())}`)
        } catch (err) {
          console.error('[capture] 截图失败：', err)
        }
        app.exit(0)
      }, 2500)
    })
  }
}

// 单实例锁：避免重复启动多个窗口
const gotLock = app.requestSingleInstanceLock()
if (!gotLock) {
  app.quit()
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore()
      mainWindow.focus()
    }
  })

  void app.whenReady().then(() => {
    registerAppHandlers(app.getVersion())
    registerFsHandlers()
    registerStoreHandlers()
    createMainWindow()

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createMainWindow()
    })
  })

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit()
  })
}