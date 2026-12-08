import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  server: {
    host: '0.0.0.0',
    port: 5174,
    allowedHosts: true,
    proxy: {
      '/api': {
        target: 'https://campus-update-api-production-182508374043.us-east1.run.app',
        changeOrigin: true,
      },
    },
  },
})
