import { NextResponse } from 'next/server'

export const dynamic = 'force-dynamic'

/** המניפסט של מערכת השקעות — אותו כמו /crm-manifest.webmanifest, עם השם שלה (CRM_BRAND) במקום "הר-אל" (דן 30/11) */
export function GET() {
  const invest = process.env.CRM_EDITION === 'invest'
  const name = invest ? (process.env.CRM_BRAND || '').trim() || 'הר-אל השקעות' : 'הר-אל CRM'
  return NextResponse.json({
    name, short_name: invest ? name : 'הר-אל', lang: 'he', dir: 'rtl', start_url: '/crm', scope: '/', display: 'standalone',
    background_color: '#071D26', theme_color: '#071D26',
    icons: [{ src: '/crm-icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' }, { src: '/crm-icon-192.png', sizes: '192x192', type: 'image/png' }, { src: '/crm-icon-512.png', sizes: '512x512', type: 'image/png' }],
  }, { headers: { 'content-type': 'application/manifest+json; charset=utf-8', 'cache-control': 'public, max-age=3600' } })
}
