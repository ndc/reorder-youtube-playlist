import { describe, it, expect, beforeEach, vi } from 'vitest'

// Under vitest the facade module selects the in-memory fixture. Its store is module state, so
// re-import it fresh for each test.
let facade: typeof import('../../src/lib/playlistFacade')
beforeEach(async () => {
    vi.resetModules()
    facade = await import('../../src/lib/playlistFacade')
})

const ids = async () => (await facade.playlistFacade.loadPlaylist('TEST')).items.map((i) => i.id)

describe('fixture playlistFacade', () => {
    it('runs in fixture mode under tests', () => {
        expect(facade.playlistMode).toBe('fixture')
    })

    it('lists and loads the fixture playlist', async () => {
        const lists = await facade.playlistFacade.listUserPlaylists()
        expect(lists.map((p) => p.id)).toEqual(['TEST'])
        const { playlist, items } = await facade.playlistFacade.loadPlaylist('TEST')
        expect(playlist.itemCount).toBe(3)
        expect(items.map((i) => i.id)).toEqual(['a', 'b', 'c'])
    })

    it('rejects unknown playlists', async () => {
        await expect(facade.playlistFacade.loadPlaylist('NOPE')).rejects.toThrow(
            'permission-denied'
        )
    })

    it('applies a new order', async () => {
        const res = await facade.playlistFacade.applyReorder('TEST', ['c', 'a', 'b'])
        expect(res.success).toBe(true)
        expect(await ids()).toEqual(['c', 'a', 'b'])
    })

    it('rejects an order that is not a permutation of the playlist', async () => {
        await expect(facade.playlistFacade.applyReorder('TEST', ['a', 'b'])).rejects.toThrow(
            'precondition-failed'
        )
        await expect(facade.playlistFacade.applyReorder('TEST', ['a', 'b', 'x'])).rejects.toThrow(
            'precondition-failed'
        )
        expect(await ids()).toEqual(['a', 'b', 'c'])
    })

    it('deletes items, and rejects unknown ids', async () => {
        await facade.playlistFacade.deleteItems('TEST', ['b'])
        expect(await ids()).toEqual(['a', 'c'])
        await expect(facade.playlistFacade.deleteItems('TEST', ['b'])).rejects.toThrow(
            'precondition-failed'
        )
    })
})
