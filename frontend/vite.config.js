import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

const backendTarget = process.env.ARK_BACKEND_URL || 'http://127.0.0.1:8000'
const backendRoutes = ['/resume', '/tracker', '/interview', '/discover', '/voice', '/api/metrics']

export default defineConfig({
  plugins: [react()],
  server: {
    proxy: Object.fromEntries(
      backendRoutes.map((route) => [
        route,
        { target: backendTarget, changeOrigin: true },
      ]),
    ),
  },
})
