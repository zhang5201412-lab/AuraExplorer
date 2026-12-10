import { useEffect, useState } from 'react'
import { Sparkles, CheckCircle2, Cpu, HardDrive } from 'lucide-react'

interface EnvInfo {
  electron: string
  chrome: string
  node: string
  userDataPath: string
  version: string
}

/** 冷启动成功占位主内容区。M2 替换为真实文件列表。 */
export function WelcomePane() {
  const [info, setInfo] = useState<EnvInfo | null>(null)

  useEffect(() => {
    let alive = true
    void window.aura.app.getInfo().then((res) => {
      if (!alive || !res.ok) return
      setInfo({
        electron: res.data.electron,
        chrome: res.data.chrome,
        node: res.data.node,
        userDataPath: res.data.userDataPath,
        version: res.data.version,
      })
    })
    return () => {
      alive = false
    }
  }, [])

  return (
    <div className="flex flex-1 items-center justify-center overflow-auto bg-aura-surface p-8">
      <div className="w-full max-w-2xl">
        {/* 主标题卡片 */}
        <div className="rounded-fluent-lg border border-aura-border bg-white p-8 shadow-fluent">
          <div className="mb-5 flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-aura-accent text-white shadow-fluent">
              <Sparkles size={22} strokeWidth={2} />
            </div>
            <div>
              <h1 className="text-[22px] font-semibold leading-tight tracking-tight text-aura-text">
                AuraExplorer 初始化成功
              </h1>
              <p className="mt-0.5 text-[12.5px] text-aura-text-2">
                颜值与效率拉满的下一代桌面资源管理器
              </p>
            </div>
          </div>

          <div className="mb-6 flex items-start gap-2.5 rounded-fluent border border-emerald-200 bg-emerald-50 px-3.5 py-3">
            <CheckCircle2 size={16} className="mt-px shrink-0 text-emerald-600" />
            <p className="text-[12.5px] leading-relaxed text-emerald-900">
              M1 冷启动里程碑已完成：Electron 主进程、安全 preload 桥、IPC 服务层与 React
              渲染进程均已就绪，桌面窗口正常渲染。
            </p>
          </div>

          {/* 环境信息 */}
          <div className="grid grid-cols-2 gap-3">
            <InfoCard
              icon={<Cpu size={14} />}
              label="运行环境"
              value={info ? `Electron ${info.electron} · Chromium ${info.chrome}` : '读取中…'}
            />
            <InfoCard
              icon={<HardDrive size={14} />}
              label="数据目录"
              value={info ? info.userDataPath : '读取中…'}
              mono
            />
          </div>

          <div className="mt-6 border-t border-aura-border pt-4">
            <p className="mb-2 text-[11px] font-medium uppercase tracking-wide text-aura-text-3">
              接下来
            </p>
            <ul className="space-y-1.5 text-[12.5px] text-aura-text-2">
              <li>· M2 — Win11 界面与基础浏览（盘符、目录、面包屑、增删改查）</li>
              <li>· M3 — 自定义常驻文件夹标签</li>
              <li>· M4 — 一键文件夹图片拼图（Canvas 引擎）</li>
              <li>· M5 — 效率工具箱与打包发布</li>
            </ul>
          </div>
        </div>

        <p className="mt-4 text-center text-[11.5px] text-aura-text-3">
          v{info?.version ?? '0.1.0'} · 独立应用，不修改 Windows 系统进程
        </p>
      </div>
    </div>
  )
}

function InfoCard({
  icon,
  label,
  value,
  mono = false,
}: {
  icon: React.ReactNode
  label: string
  value: string
  mono?: boolean
}) {
  return (
    <div className="rounded-fluent border border-aura-border bg-aura-bg px-3 py-2.5">
      <div className="mb-1 flex items-center gap-1.5 text-[11px] text-aura-text-3">
        {icon}
        <span>{label}</span>
      </div>
      <p
        className={[
          'break-all text-[11.5px] leading-snug text-aura-text-2',
          mono ? 'font-mono' : '',
        ].join(' ')}
      >
        {value}
      </p>
    </div>
  )
}

export default WelcomePane