const GIS_SRC = 'https://accounts.google.com/gsi/client'
// Public OAuth Client ID for Google Identity Services used in the browser.
// This is a public identifier (safe to expose in frontend bundles).
const GOOGLE_OAUTH_CLIENT_ID =
    '97231016307-dhbt66p60bd6s63loj6vsoat9pm299i6.apps.googleusercontent.com'

let gisLoaded: Promise<void> | null = null
// Minimal types for the parts of Google Identity Services (GIS) used here.
type TokenResponse = {
    access_token?: string
    expires_in?: number | string
    scope?: string
    error?: string
}
type TokenClient = { requestAccessToken(overrides?: { prompt?: string }): void }
type GisOAuth2 = {
    initTokenClient(config: {
        client_id: string
        scope: string
        callback: (resp: TokenResponse) => void
    }): TokenClient
    revoke(token: string, done: () => void): void
}
declare global {
    interface Window {
        google?: { accounts: { oauth2: GisOAuth2 } }
    }
}

function gisOAuth2(): GisOAuth2 {
    const oauth2 = window.google?.accounts?.oauth2
    if (!oauth2) throw new Error('GIS load failed')
    return oauth2
}

let tokenClient: TokenClient | null = null
let accessToken: string | null = null
const TOKEN_STORAGE_KEY = 'ytp.google.token'

type StoredToken = {
    accessToken: string
    expiresAt: number // epoch ms
    scope: string // space-separated scopes granted
}

function loadStoredToken(): string | null {
    try {
        const raw = localStorage.getItem(TOKEN_STORAGE_KEY)
        if (!raw) return null
        const data = JSON.parse(raw) as StoredToken
        if (!data?.accessToken || !data?.expiresAt) return null
        const now = Date.now()
        // 60s clock skew to reduce edge 401s
        if (now < data.expiresAt - 60_000) {
            accessToken = data.accessToken
            return accessToken
        }
    } catch {}
    return null
}

function storeToken(token: string, expiresInSec: number, scope: string) {
    accessToken = token
    const expiresAt = Date.now() + Math.max(1, expiresInSec) * 1000
    const data: StoredToken = { accessToken: token, expiresAt, scope }
    try {
        localStorage.setItem(TOKEN_STORAGE_KEY, JSON.stringify(data))
    } catch {}
}

function loadGis(): Promise<void> {
    if (gisLoaded) return gisLoaded
    gisLoaded = new Promise<void>((resolve, reject) => {
        const s = document.createElement('script')
        s.src = GIS_SRC
        s.async = true
        s.defer = true
        s.onload = () => resolve()
        s.onerror = () => reject(new Error('GIS load failed'))
        document.head.appendChild(s)
    })
    return gisLoaded
}

export async function getAccessToken(scopes: string[]): Promise<string> {
    const clientId = GOOGLE_OAUTH_CLIENT_ID
    if (!clientId) throw new Error('permission-denied')
    // try load cached token first
    const cached = loadStoredToken()
    if (cached) return cached
    await loadGis()
    if (!tokenClient) {
        tokenClient = gisOAuth2().initTokenClient({
            client_id: clientId,
            scope: scopes.join(' '),
            callback: (resp) => {
                if (resp.error) {
                    console.error(resp)
                    return
                }
                // Persist token and expiry when received
                if (!resp.access_token) return
                const token = resp.access_token
                const expiresIn = Number(resp.expires_in ?? 3600)
                const scope = resp.scope || scopes.join(' ')
                storeToken(token, expiresIn, scope)
            },
        })
    }
    if (!accessToken) {
        tokenClient.requestAccessToken({ prompt: 'consent' })
        // Poll briefly for token; GIS uses callback
        const start = Date.now()
        while (!accessToken) {
            await new Promise((r) => setTimeout(r, 50))
            if (Date.now() - start > 20000) throw new Error('permission-denied')
        }
    }
    return accessToken
}

export function clearAccessToken() {
    accessToken = null
    try {
        localStorage.removeItem(TOKEN_STORAGE_KEY)
    } catch {}
}

export async function revokeAccess(): Promise<void> {
    await loadGis()
    const oauth2 = window.google?.accounts?.oauth2
    const token = accessToken || loadStoredToken()
    if (token && oauth2?.revoke) {
        await new Promise<void>((resolve) => {
            try {
                oauth2.revoke(token, () => resolve())
            } catch {
                resolve()
            }
        })
    }
    clearAccessToken()
}
