// https://nuxt.com/docs/api/configuration/nuxt-config
const isProd = process.env.NODE_ENV === 'production'

const badmintonCsp = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "font-src 'self'",
  "connect-src 'self'",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'none'"
].join('; ')

export default defineNuxtConfig({
  compatibilityDate: '2025-07-15',
  devtools: { enabled: true },
  css: ['~/assets/css/main.css'],
  routeRules: {
    '/badminton': {
      prerender: true,
      headers: {
        'X-Robots-Tag': 'noindex, nofollow',
        ...(isProd ? { 'Content-Security-Policy': badmintonCsp } : {})
      }
    },
    '/badminton/sw.js': {
      headers: {
        'Service-Worker-Allowed': '/badminton',
        'Cache-Control': 'no-cache, must-revalidate',
        'X-Robots-Tag': 'noindex, nofollow'
      }
    },
    '/badminton/manifest.webmanifest': {
      headers: {
        'Content-Type': 'application/manifest+json; charset=utf-8',
        'X-Robots-Tag': 'noindex, nofollow'
      }
    }
  },
  app: {
    head: {
      htmlAttrs: { lang: 'en' },
      title: 'Jisu Lee — Senior Full Stack Software Engineer',
      meta: [
        { charset: 'utf-8' },
        { name: 'viewport', content: 'width=device-width, initial-scale=1' },
        { name: 'description', content: 'Professional CV and Portfolio of Jisu Lee, Senior Full Stack & Software Engineer specializing in Vue, Nuxt, TypeScript, Node.js, and Cloud Architecture.' },
        { name: 'theme-color', content: '#0a0d14' },
        // Nothing to see here. (Or is there? See the devtools console.)
        { name: 'cv-build', content: 'Skx7ZW5jMGRpbmdfMXNfbjB0X2VuY3J5cHRpMG59' }
      ],
      link: [
        { rel: 'icon', type: 'image/svg+xml', href: '/favicon.svg' }
      ]
    }
  }
})
