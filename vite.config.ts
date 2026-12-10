import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import path from 'node:path'

// 渲染进程构建配置。base 使用相对路径，便于 Electron file:// 加载。
export default defineConfig({
  base: './',
  plugins: [react()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, 'src'),
    },
  },
  server: {
    // 必须显式绑定 IPv4 回环：Windows 下 Vite 默认可能只监听 ::1，
    // 而 Electron / 代理环境下 localhost 解析到 127.0.0.1 会 ERR_CONNECTION_REFUSED。
    host: '127.0.0.1',
    port: 5273,
    strictPort: true,
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    sourcemap: false,
  },
})
