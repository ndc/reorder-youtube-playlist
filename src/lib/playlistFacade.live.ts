import type { Playlist, VideoItem } from '../models/types'
import { getAccessToken, clearAccessToken } from './youtubeAuth'
import { parseISODuration } from './isoDuration'
import { planMoves } from '../services/reorderService'
type FetchOptions = { retry401?: boolean; retries?: number; signal?: AbortSignal }
async function ytFetch(path: string, init: RequestInit = {}, options: FetchOptions = {}) {
    const { retry401 = true, retries = 2, signal } = options
    let attempts = 0
    let lastErr: any
    while (attempts <= retries) {
        attempts++
        const token = await getAccessToken(['https://www.googleapis.com/auth/youtube'])
        const resp = await fetch(`https://www.googleapis.com/youtube/v3${path}`, {
            ...init,
            headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${token}`,
                ...(init.headers || {}),
            },
            signal,
        })
        if (resp.ok) {
            // DELETE returns 204 No Content
            return resp.status === 204 ? null : resp.json()
        }
        const status = resp.status
        let reason = ''
        try {
            const text = await resp.text()
            const err = JSON.parse(text)
            reason = err?.error?.errors?.[0]?.reason ?? ''
        } catch {}
        if (status === 401) {
            if (retry401) {
                clearAccessToken()
                continue
            }
            throw new Error('permission-denied')
        }
        if (status === 403 && /quota/i.test(reason)) throw new Error('quota-exceeded')
        if (status === 404 || status === 409 || status === 412)
            throw new Error('precondition-failed')
        if (status === 429 || (status >= 500 && status < 600)) {
            lastErr = new Error('transient-error')
            // simple exponential backoff
            const delay = Math.min(1000 * attempts, 3000)
            await new Promise((r) => setTimeout(r, delay))
            continue
        }
        throw new Error('transient-error')
    }
    throw lastErr ?? new Error('transient-error')
}

async function fetchPlaylistMeta(playlistId: string): Promise<Playlist> {
    const data = await ytFetch(
        `/playlists?part=snippet,status,contentDetails&id=${encodeURIComponent(playlistId)}`
    )
    const item = data.items?.[0]
    if (!item) throw new Error('permission-denied')
    return {
        id: item.id,
        title: item.snippet?.title ?? 'Playlist',
        privacyStatus: item.status?.privacyStatus ?? 'private',
        itemCount: item.contentDetails?.itemCount ?? 0,
    }
}

async function listMinePlaylists(): Promise<Playlist[]> {
    let pageToken = ''
    const out: Playlist[] = []
    do {
        const q = new URLSearchParams({
            part: 'snippet,status,contentDetails',
            mine: 'true',
            maxResults: '50',
        })
        if (pageToken) q.set('pageToken', pageToken)
        const data = await ytFetch(`/playlists?${q.toString()}`)
        for (const it of data.items ?? []) {
            out.push({
                id: it.id as string,
                title: (it.snippet?.title as string) ?? 'Playlist',
                privacyStatus: (it.status?.privacyStatus as 'public' | 'private') ?? 'private',
                itemCount: (it.contentDetails?.itemCount as number) ?? 0,
            })
        }
        pageToken = data.nextPageToken ?? ''
    } while (pageToken)
    return out
}

type PlaylistItemLite = {
    id: string
    videoId: string
    title: string
    channel: string
    dateAdded: string
    /** Video's original publish date; absent for deleted/private videos */
    dateUploaded: string | null
}

async function fetchAllPlaylistItems(playlistId: string): Promise<PlaylistItemLite[]> {
    let pageToken = ''
    const items: PlaylistItemLite[] = []
    do {
        const q = new URLSearchParams({
            part: 'snippet,contentDetails',
            maxResults: '50',
            playlistId,
        })
        if (pageToken) q.set('pageToken', pageToken)
        const data = await ytFetch(`/playlistItems?${q.toString()}`)
        for (const it of data.items ?? []) {
            const id = it.id as string
            const videoId = it.contentDetails?.videoId as string
            const title = it.snippet?.title as string
            const channel = (it.snippet?.videoOwnerChannelTitle as string) || ''
            // playlistItem snippet.publishedAt = when the item was added to the playlist
            const dateAdded = it.snippet?.publishedAt as string
            const dateUploaded = (it.contentDetails?.videoPublishedAt as string) || null
            items.push({ id, videoId, title, channel, dateAdded, dateUploaded })
        }
        pageToken = data.nextPageToken ?? ''
    } while (pageToken)
    return items
}

/**
 * Fetch durations (seconds) for the given video ids via videos.list, 50 ids per request
 * (1 quota unit each). Not called on load to avoid the extra API requests; kept for future use.
 */
export async function fetchDurations(videoIds: string[]): Promise<Map<string, number | null>> {
    const out = new Map<string, number | null>()
    const unique = [...new Set(videoIds.filter(Boolean))]
    for (let i = 0; i < unique.length; i += 50) {
        const q = new URLSearchParams({
            part: 'contentDetails',
            id: unique.slice(i, i + 50).join(','),
            maxResults: '50',
        })
        const data = await ytFetch(`/videos?${q.toString()}`)
        for (const v of data?.items ?? []) {
            out.set(v.id as string, parseISODuration(v.contentDetails?.duration))
        }
    }
    // Deleted/private videos are omitted from the response and stay unset (treated as null)
    return out
}

export const livePlaylistFacade = {
    async listUserPlaylists(): Promise<Playlist[]> {
        // Ensure we have permission; token acquisition handled inside ytFetch
        await getAccessToken(['https://www.googleapis.com/auth/youtube'])
        const lists = await listMinePlaylists()
        return lists
    },
    async loadPlaylist(playlistId: string): Promise<{ playlist: Playlist; items: VideoItem[] }> {
        const [meta, pItems] = await Promise.all([
            fetchPlaylistMeta(playlistId),
            fetchAllPlaylistItems(playlistId),
        ])
        const items: VideoItem[] = pItems.map((p, i) => ({
            id: p.id, // playlistItemId for reordering
            title: p.title,
            channel: p.channel,
            duration: null, // not fetched; see fetchDurations
            dateAdded: p.dateAdded,
            dateUploaded: p.dateUploaded,
            originalIndex: i,
        }))
        return { playlist: { ...meta, itemCount: items.length }, items }
    },
    async applyReorder(
        playlistId: string,
        newOrder: string[]
    ): Promise<{ success: boolean; message?: string }> {
        // Re-read the live order right before writing: it is the precondition check (the playlist
        // must hold exactly the ids we are reordering) and the starting point for the move plan.
        // Because the plan is computed from the live order, a retry after a partial failure only
        // sends the moves that are still needed.
        const current = await fetchAllPlaylistItems(playlistId)
        const byId = new Map(current.map((ci) => [ci.id, ci]))
        if (newOrder.length !== current.length || newOrder.some((id) => !byId.has(id))) {
            throw new Error('precondition-failed')
        }
        // Each update costs 50 quota units, so only move the items that need it (n - LIS moves).
        // No If-Match header: every move shifts other items' positions, so etags read above go
        // stale after the first update and would make later updates fail mid-way.
        const moves = planMoves(
            current.map((ci) => ci.id),
            newOrder
        )
        for (const { id, position } of moves) {
            const ci = byId.get(id)!
            const body = {
                id: ci.id,
                snippet: {
                    playlistId,
                    position,
                    resourceId: { kind: 'youtube#video', videoId: ci.videoId },
                },
            }
            await ytFetch(`/playlistItems?part=snippet`, {
                method: 'PUT',
                body: JSON.stringify(body),
            })
        }
        return { success: true, message: 'Applied' }
    },
    async deleteItems(_playlistId: string, ids: string[]): Promise<void> {
        // playlistItems.delete removes the entry from the playlist (not the video itself).
        for (const id of ids) {
            await ytFetch(`/playlistItems?id=${encodeURIComponent(id)}`, { method: 'DELETE' })
        }
    },
}
