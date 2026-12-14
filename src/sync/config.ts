/**
 * Optional account sync: settings that live in the main bundle. Nothing here talks to the network.
 * The Supabase client is in ./engine.ts, which is only imported once an auth cookie is present.
 */
export const SUPABASE_URL = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim() ?? ''
export const SUPABASE_PUBLISHABLE_KEY = (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined)?.trim() ?? ''

/** False when the build has no Supabase settings: then the sync UI is hidden and the app is local-only. */
export const SYNC_CONFIGURED = /^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/.test(SUPABASE_URL) && SUPABASE_PUBLISHABLE_KEY.length > 0

export const APP = 'vibeboard'
export const AUTH_ORIGIN = 'https://auth.praneeth-rdy.com'
export const ACCOUNT_URL = `${AUTH_ORIGIN}/account`
export const PRIVACY_URL = `${AUTH_ORIGIN}/privacy`

export const signInUrl = (href = location.href) => `${AUTH_ORIGIN}/?return=${encodeURIComponent(href)}`

/** supabase-js names its session cookie `sb-<project ref>-auth-token`, split into `.0`, `.1`… when large. */
export const AUTH_COOKIE = SYNC_CONFIGURED ? `sb-${new URL(SUPABASE_URL).hostname.split('.')[0]}-auth-token` : ''

/** True when the shared auth cookie is present. Reads document.cookie only: no request. */
export function hasAuthCookie(cookie: string = typeof document === 'undefined' ? '' : document.cookie): boolean {
  if (!AUTH_COOKIE) return false
  return cookie.split(';').some((part) => {
    const name = part.split('=')[0].trim()
    return name === AUTH_COOKIE || name === `${AUTH_COOKIE}.0`
  })
}

/** The session cookie is shared across *.praneeth-rdy.com; elsewhere (localhost) it stays on the host. */
export const cookieDomain = (hostname = location.hostname) =>
  hostname === 'praneeth-rdy.com' || hostname.endsWith('.praneeth-rdy.com') ? '.praneeth-rdy.com' : undefined
