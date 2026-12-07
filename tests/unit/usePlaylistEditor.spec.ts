import { describe, it, expect, vi } from 'vitest'
import { usePlaylistEditor, type EditorFacade } from '../../src/composables/usePlaylistEditor'
import { applyMoveTo, applyRemoveSelected, setSelection } from '../../src/services/stateService'
import type { VideoItem } from '../../src/models/types'

const item = (id: string, i: number): VideoItem => ({
    id,
    title: id.toUpperCase(),
    channel: 'C',
    duration: null,
    dateAdded: '2025-01-01',
    dateUploaded: null,
    originalIndex: i,
})

/** In-memory playlist that records calls; `fail` makes the named operation throw once. */
function fakeFacade(ids: string[]) {
    let order = ids.slice()
    const fail: { op?: 'deleteItems' | 'applyReorder' } = {}
    const facade = {
        loadPlaylist: vi.fn(async (pid: string) => ({
            playlist: {
                id: pid,
                title: 'P',
                privacyStatus: 'private' as const,
                itemCount: order.length,
            },
            items: order.map(item),
        })),
        applyReorder: vi.fn(async (_pid: string, next: string[]) => {
            if (fail.op === 'applyReorder') {
                fail.op = undefined
                throw new Error('transient-error')
            }
            order = next.slice()
            return { success: true }
        }),
        deleteItems: vi.fn(async (_pid: string, drop: string[]) => {
            if (fail.op === 'deleteItems') {
                fail.op = undefined
                throw new Error('transient-error')
            }
            order = order.filter((id) => !drop.includes(id))
        }),
    } satisfies EditorFacade
    return { facade, fail, order: () => order }
}

const ids = (e: ReturnType<typeof usePlaylistEditor>) => e.state.value.items.map((i) => i.id)

async function loaded(playlist = ['a', 'b', 'c']) {
    const fake = fakeFacade(playlist)
    const editor = usePlaylistEditor(fake.facade)
    await editor.load('P')
    return { ...fake, editor }
}

describe('usePlaylistEditor', () => {
    it('loads a playlist clean, with the first item selected', async () => {
        const { editor } = await loaded()
        expect(ids(editor)).toEqual(['a', 'b', 'c'])
        expect(editor.state.value.selectionIndex).toBe(0)
        expect(editor.state.value.dirty).toBe(false)
        expect(editor.loading.value).toBe(false)
    })

    it('selects nothing when the playlist is empty', async () => {
        const { editor } = await loaded([])
        expect(editor.state.value.selectionIndex).toBeNull()
    })

    it('undoes the most recent edit only', async () => {
        const { editor } = await loaded()
        editor.edit((s) => applyMoveTo(s, 2)) // a to bottom
        editor.edit((s) => applyMoveTo(s, 0)) // and back to top
        expect(editor.undo()).toBe(true)
        expect(ids(editor)).toEqual(['b', 'c', 'a'])
        expect(editor.canUndo.value).toBe(false)
        expect(editor.undo()).toBe(false)
    })

    it('does not record undo for no-op edits or selection changes', async () => {
        const { editor } = await loaded()
        editor.edit((s) => s)
        editor.update((s) => setSelection(s, 2))
        expect(editor.canUndo.value).toBe(false)
    })

    it('clears undo when another playlist is loaded', async () => {
        const { editor } = await loaded()
        editor.edit((s) => applyMoveTo(s, 2))
        await editor.load('P')
        expect(editor.canUndo.value).toBe(false)
    })

    it('sorts by the current rules and keeps the selection on the same item', async () => {
        const { editor } = await loaded(['b', 'c', 'a'])
        editor.update((s) => ({
            ...setSelection(s, 1), // 'c'
            sortRules: [{ field: 'title', direction: 'asc', precedence: 1 }],
        }))
        editor.sort()
        expect(ids(editor)).toEqual(['a', 'b', 'c'])
        expect(editor.state.value.selectionIndex).toBe(2)
        expect(editor.state.value.dirty).toBe(true)
    })

    it('stages deletions until apply', async () => {
        const { editor, facade } = await loaded()
        editor.update((s) => setSelection(s, 1))
        editor.edit(applyRemoveSelected)
        expect(editor.pendingDeleteIds.value).toEqual(['b'])
        expect(facade.deleteItems).not.toHaveBeenCalled()
    })

    it('applies a reorder and reloads clean', async () => {
        const { editor, facade, order } = await loaded()
        editor.edit((s) => applyMoveTo(s, 2))
        await editor.apply()
        expect(facade.applyReorder).toHaveBeenCalledWith('P', ['b', 'c', 'a'])
        expect(order()).toEqual(['b', 'c', 'a'])
        expect(editor.state.value.dirty).toBe(false)
        expect(editor.canUndo.value).toBe(false)
        expect(editor.applying.value).toBe(false)
    })

    it('skips the reorder call when only deletions were made', async () => {
        const { editor, facade, order } = await loaded()
        editor.edit(applyRemoveSelected) // removes 'a'
        await editor.apply()
        expect(facade.deleteItems).toHaveBeenCalledWith('P', ['a'])
        expect(facade.applyReorder).not.toHaveBeenCalled()
        expect(order()).toEqual(['b', 'c'])
        expect(editor.pendingDeleteIds.value).toEqual([])
    })

    it('does nothing when there are no changes', async () => {
        const { editor, facade } = await loaded()
        await editor.apply()
        expect(facade.applyReorder).not.toHaveBeenCalled()
        expect(facade.loadPlaylist).toHaveBeenCalledTimes(1)
    })

    it('on retry after a failed reorder, does not delete again', async () => {
        const { editor, facade, fail, order } = await loaded()
        editor.edit(applyRemoveSelected) // removes 'a'
        editor.edit((s) => applyMoveTo(s, 1)) // b <-> c
        fail.op = 'applyReorder'
        await expect(editor.apply()).rejects.toThrow('transient-error')
        expect(editor.state.value.dirty).toBe(true)
        expect(editor.applying.value).toBe(false)

        await editor.apply()
        expect(facade.deleteItems).toHaveBeenCalledTimes(1)
        expect(order()).toEqual(['c', 'b'])
        expect(editor.state.value.dirty).toBe(false)
    })

    it('keeps deletions staged when deleting fails', async () => {
        const { editor, fail } = await loaded()
        editor.edit(applyRemoveSelected)
        fail.op = 'deleteItems'
        await expect(editor.apply()).rejects.toThrow('transient-error')
        expect(editor.pendingDeleteIds.value).toEqual(['a'])
    })

    it('reset forgets the playlist but keeps sort rules', async () => {
        const { editor } = await loaded()
        const rules = [{ field: 'title' as const, direction: 'asc' as const, precedence: 1 }]
        editor.update((s) => ({ ...s, sortRules: rules }))
        editor.edit(applyRemoveSelected)
        editor.reset()
        expect(ids(editor)).toEqual([])
        expect(editor.pendingDeleteIds.value).toEqual([])
        expect(editor.canUndo.value).toBe(false)
        expect(editor.state.value.sortRules).toEqual(rules)
    })
})
