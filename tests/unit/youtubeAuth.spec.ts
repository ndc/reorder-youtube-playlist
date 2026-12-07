import { describe, it, expect, beforeEach, vi } from 'vitest'

type Auth = typeof import('../../src/lib/youtubeAuth')
type ClientConfig = {
    callback: (resp: Record<string, unknown>) => void
    error_callback: (err: { type: string }) => void
}

const SCOPES = ['https://www.googleapis.com/auth/youtube']
const flush = () => new Promise((r) => setTimeout(r, 0))

/** Stands in for Google Identity Services: records requests, lets a test answer them. */
function installFakeGis() {
    let config: ClientConfig | undefined
    const requestAccessToken = vi.fn()
    window.google = {
        accounts: {
            oauth2: {
                initTokenClient: vi.fn((c: ClientConfig) => {
                    config = c
                    return { requestAccessToken }
                }),
            },
        },
    } as unknown as Window['google']
    return {
        requestAccessToken,
        grant: (token = 'tok-1', expiresIn = 3600) =>
            config!.callback({ access_token: token, expires_in: expiresIn, scope: SCOPES[0] }),
        oauthError: () => config!.callback({ error: 'access_denied' }),
        popupError: (type: string) => config!.error_callback({ type }),
    }
}

let auth: Auth
let gis: ReturnType<typeof installFakeGis>
beforeEach(async () => {
    localStorage.clear()
    gis = installFakeGis()
    vi.resetModules() // fresh module state (token client, in-flight request) per test
    auth = await import('../../src/lib/youtubeAuth')
})

describe('getAccessToken', () => {
    it('asks for consent only the first time (empty prompt) and caches the token', async () => {
        const first = auth.getAccessToken(SCOPES)
        await flush()
        expect(gis.requestAccessToken).toHaveBeenCalledWith({ prompt: '' })
        gis.grant('tok-1')
        await expect(first).resolves.toBe('tok-1')

        await expect(auth.getAccessToken(SCOPES)).resolves.toBe('tok-1')
        expect(gis.requestAccessToken).toHaveBeenCalledTimes(1)
    })

    it('shares one request between concurrent callers', async () => {
        const a = auth.getAccessToken(SCOPES)
        const b = auth.getAccessToken(SCOPES)
        await flush()
        expect(gis.requestAccessToken).toHaveBeenCalledTimes(1)
        gis.grant('tok-1')
        await expect(Promise.all([a, b])).resolves.toEqual(['tok-1', 'tok-1'])
    })

    it('requests a new token once the stored one has expired', async () => {
        localStorage.setItem(
            'ytp.google.token',
            JSON.stringify({ accessToken: 'old', expiresAt: Date.now() + 30_000, scope: '' })
        )
        const p = auth.getAccessToken(SCOPES) // within the 60s skew window, so treated as expired
        await flush()
        expect(gis.requestAccessToken).toHaveBeenCalledTimes(1)
        gis.grant('new')
        await expect(p).resolves.toBe('new')
    })

    it('rejects straight away when the popup is closed or blocked, then can retry', async () => {
        const closed = auth.getAccessToken(SCOPES)
        await flush()
        gis.popupError('popup_closed')
        await expect(closed).rejects.toThrow('sign-in-cancelled')

        const blocked = auth.getAccessToken(SCOPES)
        await flush()
        gis.popupError('popup_failed_to_open')
        await expect(blocked).rejects.toThrow('popup-blocked')

        const retry = auth.getAccessToken(SCOPES)
        await flush()
        gis.grant('tok-2')
        await expect(retry).resolves.toBe('tok-2')
        expect(gis.requestAccessToken).toHaveBeenCalledTimes(3)
    })

    it('rejects with permission-denied when Google returns an OAuth error', async () => {
        const p = auth.getAccessToken(SCOPES)
        await flush()
        vi.spyOn(console, 'error').mockImplementation(() => {})
        gis.oauthError()
        await expect(p).rejects.toThrow('permission-denied')
    })
})

describe('signOut', () => {
    it('forgets the token, and signing back in still skips the consent screen', async () => {
        const p = auth.getAccessToken(SCOPES)
        await flush()
        gis.grant('tok-1')
        await p

        auth.signOut()
        expect(localStorage.getItem('ytp.google.token')).toBeNull()

        const again = auth.getAccessToken(SCOPES)
        await flush()
        expect(gis.requestAccessToken).toHaveBeenLastCalledWith({ prompt: '' })
        gis.grant('tok-2')
        await expect(again).resolves.toBe('tok-2')
    })
})
