import os from 'node:os';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';


// 前端默认请求同源 /api。若前后端分开启动，可把 WUAN_API_TARGET 设为后端打印的地址，
// Vite 会把 /api 代理到该地址；未设置时不做代理（仓库不内嵌任何主机地址）。
const apiTarget = process.env.WUAN_API_TARGET;

// 本地联调可能通过本机主机名访问开发服务器（不写死任何回环地址或域名）：
// 允许当前主机名作为 Host，便于同一台机器上的浏览器/验证脚本连接。
const localHostNames = Array.from(new Set([os.hostname(), os.hostname().toLowerCase()]));

export default defineConfig({
  plugins: [react()],
  server: {
    port: Number(process.env.WUAN_WEB_PORT ?? 5173),
    strictPort: true,
    allowedHosts: localHostNames,
    proxy: apiTarget ? { '/api': { target: apiTarget, changeOrigin: true } } : undefined
  },
  build: { outDir: 'dist', emptyOutDir: true }
});
