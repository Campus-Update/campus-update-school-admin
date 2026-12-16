// Generates dist/_redirects so the deployed site proxies /api/* to the API
// that belongs to ITS environment.
//
// main    -> production API   (cusuperadmin.divacatech.com)
// develop and staging/* -> staging API
//
// Netlify sets BRANCH at build time, so one file works on both branches.
// Override with API_ORIGIN (e.g. in the Netlify UI) if ever needed.
//
// Usage: node scripts/netlify-redirects.mjs [--spa]
//   --spa also appends the single-page-app fallback.
import { writeFileSync, mkdirSync } from 'node:fs'

const ORIGINS = {
  production: 'https://campus-update-api-production-182508374043.us-east1.run.app',
  staging: 'https://campus-update-api-staging-182508374043.us-east1.run.app',
}

const branch = process.env.BRANCH || process.env.VITE_BRANCH || 'main'
const isStagingBranch = branch === 'develop' || branch === 'staging' || branch.startsWith('staging/')
const environment = (process.env.API_ENV || (isStagingBranch ? 'staging' : 'production')).toLowerCase()
const origin = process.env.API_ORIGIN || ORIGINS[environment]

if (!origin) {
  console.error(`[redirects] unknown API environment: "${environment}"`)
  process.exit(1)
}

// Order matters: the API proxy must come before any SPA catch-all.
const lines = [`/api/*  ${origin}/api/:splat  200`]
if (process.argv.includes('--spa')) lines.push('/*  /index.html  200')

mkdirSync('dist', { recursive: true })
writeFileSync('dist/_redirects', lines.join('\n') + '\n')
console.log(`[redirects] branch=${branch} env=${environment} -> ${origin}`)
