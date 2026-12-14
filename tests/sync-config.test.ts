import { afterEach, describe, expect, it, vi } from 'vitest'

afterEach(() => {
  vi.unstubAllEnvs()
  vi.resetModules()
})

describe('sync config', () => {
  it('is hidden without Supabase settings and never sees a cookie', async () => {
    vi.stubEnv('VITE_SUPABASE_URL', '')
    vi.stubEnv('VITE_SUPABASE_PUBLISHABLE_KEY', '')
    const c = await import('../src/sync/config')
    expect(c.SYNC_CONFIGURED).toBe(false)
    expect(c.hasAuthCookie('sb-abc-auth-token=x')).toBe(false)
  })

  it('detects the shared auth cookie, whole or chunked, by the project ref', async () => {
    vi.stubEnv('VITE_SUPABASE_URL', 'https://hmvxrfhmjyzmqrkxyphv.supabase.co')
    vi.stubEnv('VITE_SUPABASE_PUBLISHABLE_KEY', 'sb_publishable_test')
    const c = await import('../src/sync/config')
    expect(c.SYNC_CONFIGURED).toBe(true)
    expect(c.AUTH_COOKIE).toBe('sb-hmvxrfhmjyzmqrkxyphv-auth-token')
    expect(c.hasAuthCookie('a=1; sb-hmvxrfhmjyzmqrkxyphv-auth-token=base64-xyz')).toBe(true)
    expect(c.hasAuthCookie('sb-hmvxrfhmjyzmqrkxyphv-auth-token.0=base64-a; sb-hmvxrfhmjyzmqrkxyphv-auth-token.1=b')).toBe(true)
    expect(c.hasAuthCookie('sb-other-auth-token=x; theme=dark')).toBe(false)
    expect(c.hasAuthCookie('')).toBe(false)
    expect(c.cookieDomain('vibeboard.praneeth-rdy.com')).toBe('.praneeth-rdy.com')
    expect(c.cookieDomain('localhost')).toBeUndefined()
    expect(c.signInUrl('https://vibeboard.praneeth-rdy.com/b/x')).toBe('https://auth.praneeth-rdy.com/?return=https%3A%2F%2Fvibeboard.praneeth-rdy.com%2Fb%2Fx')
  })
})
