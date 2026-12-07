const GIS_SRC = 'https://accounts.google.com/gsi/client'
// Public OAuth Client ID for Google Identity Services used in the browser.
// This is a public identifier (safe to expose in frontend bundles).
const GOOGLE_OAUTH_CLIENT_ID =
    '97231016307-dhbt66p60bd6s63loj6vsoat9pm299i6.apps.googleusercontent.com'

// Minimal types for the parts of Google Identity Services (GIS) used here.
type TokenResponse = {
    access_token?: string
    expires_in?: number | string
    scope?: string
    error?: string
}
type GisError = { type: 'popup_failed_to_open' | 'popup_closed' | 'unknown' }
type TokenClient = { requestAccessToken(overrides?: { prompt?: string }): void }
type GisOAuth2 = {
    initTokenClient(config: {
        client_id: string
        scope: string
        callback: (resp: TokenResponse) => void
        error_callback?: (err: GisError) => void
    }): TokenClient
}
declare global {
    interface Window {
        google?: { accounts: { oauth2: GisOAuth2 } }
    }
}

const TOKEN_STORAGE_KEY = 'ytp.google.token'
// Fallback in case GIS reports neither a token nor an error (e.g. the user leaves the popup open).
const REQUEST_TIMEOUT_MS = 5 * 60_000

type StoredToken = {
    accessToken: string
    expiresAt: number // epoch ms
    scope: string // space-separated scopes granted
}

let gisLoaded: Promise<void> | null = null
let tokenClient: TokenClient | null = null
/** The in-flight token request, shared by every caller that needs a token meanwhile. */
let pending: Promise<string> | null = null
/** Settles `pending`; GIS reports results through the token client's callbacks. */
let settle: { resolve(token: string): void; reject(err: Error): void } | null = null

function loadStoredToken(): string | null {
    try {
        const raw = localStorage.getItem(TOKEN_STORAGE_KEY)
        if (!raw) return null
        const data = JSON.parse(raw) as StoredToken
        if (!data?.accessToken || !data?.expiresAt) return null
        // 60s clock skew to reduce edge 401s
        if (Date.now() < data.expiresAt - 60_000) return data.accessToken
    } catch {}
    return null
}

function storeToken(token: string, expiresInSec: number, scope: string) {
    const expiresAt = Date.now() + Math.max(1, expiresInSec) * 1000
    const data: StoredToken = { accessToken: token, expiresAt, scope }
    try {
        localStorage.setItem(TOKEN_STORAGE_KEY, JSON.stringify(data))
    } catch {}
}

function loadGis(): Promise<void> {
    if (window.google?.accounts?.oauth2) return Promise.resolve()
    if (gisLoaded) return gisLoaded
    gisLoaded = new Promise<void>((resolve, reject) => {
        const s = document.createElement('script')
        s.src = GIS_SRC
        s.async = true
        s.defer = true
        s.onload = () => resolve()
        s.onerror = () => {
            gisLoaded = null // allow a later retry
            reject(new Error('GIS load failed'))
        }
        document.head.appendChild(s)
    })
    return gisLoaded
}

/**
 * Start loading the Google sign-in script ahead of time, so a later sign-in click can open its
 * popup straight away (browsers block popups that open too long after the click).
 */
export function preloadGis(): void {
    loadGis().catch(() => {})
}

function getTokenClient(scopes: string[]): TokenClient {
    if (tokenClient) return tokenClient
    const oauth2 = window.google?.accounts?.oauth2
    if (!oauth2) throw new Error('GIS load failed')
    tokenClient = oauth2.initTokenClient({
        client_id: GOOGLE_OAUTH_CLIENT_ID,
        scope: scopes.join(' '),
        callback: (resp) => {
            if (resp.error || !resp.access_token) {
                console.error('Google sign-in error', resp)
                settle?.reject(new Error('permission-denied'))
                return
            }
            storeToken(
                resp.access_token,
                Number(resp.expires_in ?? 3600),
                resp.scope || scopes.join(' ')
            )
            settle?.resolve(resp.access_token)
        },
        error_callback: (err) => {
            settle?.reject(
                new Error(
                    err.type === 'popup_failed_to_open' ? 'popup-blocked' : 'sign-in-cancelled'
                )
            )
        },
    })
    return tokenClient
}

async function requestToken(scopes: string[]): Promise<string> {
    await loadGis()
    const client = getTokenClient(scopes)
    return new Promise<string>((resolve, reject) => {
        const timer = setTimeout(
            () => settle?.reject(new Error('sign-in-cancelled')),
            REQUEST_TIMEOUT_MS
        )
        settle = {
            resolve: (token) => {
                clearTimeout(timer)
                settle = null
                resolve(token)
            },
            reject: (err) => {
                clearTimeout(timer)
                settle = null
                reject(err)
            },
        }
        // Empty prompt: Google asks for consent only the first time; afterwards a new token is
        // issued without the consent screen.
        client.requestAccessToken({ prompt: '' })
    })
}

/**
 * Return a valid access token: the cached one if it hasn't expired, otherwise a new one from
 * Google. Concurrent callers share a single request, so at most one popup opens.
 *
 * Rejects with 'popup-blocked', 'sign-in-cancelled', 'permission-denied' or 'GIS load failed'.
 */
export function getAccessToken(scopes: string[]): Promise<string> {
    const cached = loadStoredToken()
    if (cached) return Promise.resolve(cached)
    if (!pending) pending = requestToken(scopes).finally(() => (pending = null))
    return pending
}

export function clearAccessToken() {
    try {
        localStorage.removeItem(TOKEN_STORAGE_KEY)
    } catch {}
}

/**
 * Sign out of this app: forget the stored token. The user's grant to the app is kept, so signing
 * back in doesn't show the consent screen again. To remove the grant entirely, the user can
 * disconnect the app at https://myaccount.google.com/permissions.
 */
export function signOut() {
    clearAccessToken()
}
