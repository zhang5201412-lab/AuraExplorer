import { Monitor, Image, Wrench, Star, HardDrive } from 'lucide-react'

/** 左侧栏（M1 为静态占位，M2 接入真实盘符列表） */
export function Sidebar() {
  return (
    <aside className="flex w-56 shrink-0 flex-col gap-1 border-r border-aura-border bg-aura-bg px-2 py-2">
      <SidebarSection title="快速访问">
        <SidebarItem icon={<Star size={15} />} label="常驻标签" />
        <SidebarItem icon={<Monitor size={15} />} label="此电脑" active />
      </SidebarSection>

      <SidebarSection title="效率工具">
        <SidebarItem icon={<Image size={15} />} label="一键图片拼图" disabled />
        <SidebarItem icon={<Wrench size={15} />} label="工具箱" disabled />
      </SidebarSection>

      <SidebarSection title="设备">
        <div className="rounded-fluent px-2.5 py-2 text-[12px] text-aura-text-3">
          M2 接入盘符列表
        </div>
        <div className="flex items-center gap-2 px-2.5 py-1 text-[12px] text-aura-text-3">
          <HardDrive size={13} />
          <span>—</span>
        </div>
      </SidebarSection>
    </aside>
  )
}

function SidebarSection({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="mb-1">
      <div className="px-2.5 py-1.5 text-[11px] font-medium uppercase tracking-wide text-aura-text-3">
        {title}
      </div>
      <div className="flex flex-col gap-0.5">{children}</div>
    </div>
  )
}

function SidebarItem({
  icon,
  label,
  active = false,
  disabled = false,
}: {
  icon: React.ReactNode
  label: string
  active?: boolean
  disabled?: boolean
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      className={[
        'flex h-8 items-center gap-2.5 rounded-fluent px-2.5 text-left text-[12.5px] fluent-transition',
        active
          ? 'bg-aura-active font-medium text-aura-text'
          : 'text-aura-text-2 hover:bg-aura-hover',
        disabled ? 'cursor-default opacity-45' : 'cursor-pointer',
      ].join(' ')}
    >
      <span className={active ? 'text-aura-accent' : 'text-aura-text-2'}>{icon}</span>
      <span className="truncate">{label}</span>
    </button>
  )
}

export default Sidebar