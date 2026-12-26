import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// --- API per environment -----------------------------------------------------
// main    -> production API   (cuschooladmin.divacatech.com)
// develop -> staging API      (staging Netlify site)
// Netlify sets BRANCH at build time; locally you get production unless you set
// API_ENV=staging (or BRANCH=develop).
const API_ORIGINS = {
  production: 'https://campus-update-api-production-182508374043.us-east1.run.app',
  staging: 'https://campus-update-api-staging-182508374043.us-east1.run.app',
}
const branch = process.env.BRANCH || process.env.VITE_BRANCH || 'main'
const apiEnv = (process.env.API_ENV || (branch === 'develop' ? 'staging' : 'production')).toLowerCase()
const apiTarget = process.env.API_ORIGIN || API_ORIGINS[apiEnv] || API_ORIGINS.production

const apiProxy = { '/api': { target: apiTarget, changeOrigin: true } }

export default defineConfig({
  plugins: [react()],
  server: {
    host: '0.0.0.0',
    port: 5174,
    allowedHosts: true,
    proxy: apiProxy,
  },
  preview: {
    host: '0.0.0.0',
    port: 4174,
    proxy: apiProxy,
  },
})
