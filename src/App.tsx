import TitleBar from './components/TitleBar'
import Sidebar from './components/Sidebar'
import CommandBar from './components/CommandBar'
import WelcomePane from './components/WelcomePane'

/**
 * 应用壳：Win11 Fluent 浅色三区布局
 * 顶部标签栏 / 左侧栏 / 主内容区（含命令栏）
 */
export default function App() {
  return (
    <div className="flex h-full w-full flex-col overflow-hidden bg-aura-bg">
      <TitleBar />
      <div className="flex min-h-0 flex-1">
        <Sidebar />
        <main className="flex min-w-0 flex-1 flex-col">
          <CommandBar />
          <WelcomePane />
        </main>
      </div>
    </div>
  )
}