import { computed, ref } from 'vue'
import type { AppState } from '../models/types'
import type { playlistFacade } from '../lib/playlistFacade'
import { initialState } from '../services/stateService'
import { stableMultiSort } from '../services/sortService'

/** The facade operations the editor needs; tests pass a fake. */
export type EditorFacade = Pick<
    typeof playlistFacade,
    'loadPlaylist' | 'applyReorder' | 'deleteItems'
>

type Snapshot = Pick<AppState, 'items' | 'selectionIndex' | 'dirty'>

/**
 * The working copy of one playlist: edits, single-level undo, staged deletions, and pushing the
 * result back through the facade. UI concerns (messages, confirms, focus) stay in the component.
 *
 * `load` and `apply` throw the facade's errors (e.g. 'precondition-failed'); callers report them.
 */
export function usePlaylistEditor(facade: EditorFacade) {
    const state = ref<AppState>(initialState())
    /** Item ids as last loaded from (or applied to) the playlist. */
    const loadedIds = ref<string[]>([])
    const snapshot = ref<Snapshot | null>(null)
    const loading = ref(false)
    const applying = ref(false)

    /** Loaded items missing from the working list: removed on the next apply. */
    const pendingDeleteIds = computed(() => {
        const present = new Set(state.value.items.map((i) => i.id))
        return loadedIds.value.filter((id) => !present.has(id))
    })
    const canUndo = computed(() => snapshot.value != null)

    /** Change state without recording undo (selection, sort-rule edits). */
    function update(fn: (s: AppState) => AppState) {
        state.value = fn(state.value)
    }

    /** Apply an undoable edit. A transform that returns the same state is a no-op. */
    function edit(fn: (s: AppState) => AppState) {
        const before = state.value
        const after = fn(before)
        if (after === before) return
        snapshot.value = {
            items: before.items,
            selectionIndex: before.selectionIndex,
            dirty: before.dirty,
        }
        state.value = after
    }

    /** Sort the working list by the current rules, keeping the selected item selected. */
    function sort() {
        if (!state.value.sortRules.length) return
        edit((s) => {
            const sorted = stableMultiSort(s.items, s.sortRules)
            const selectedId = s.selectionIndex != null ? s.items[s.selectionIndex].id : null
            return {
                ...s,
                items: sorted,
                dirty: true,
                selectionIndex: selectedId ? sorted.findIndex((i) => i.id === selectedId) : null,
            }
        })
    }

    /** Revert the most recent edit. Returns false if there was nothing to undo. */
    function undo(): boolean {
        const snap = snapshot.value
        if (!snap) return false
        state.value = { ...state.value, ...snap }
        snapshot.value = null
        return true
    }

    async function load(playlistId: string) {
        loading.value = true
        try {
            const { items } = await facade.loadPlaylist(playlistId)
            loadedIds.value = items.map((i) => i.id)
            state.value = {
                ...state.value,
                selectedPlaylistId: playlistId,
                items,
                selectionIndex: items.length ? 0 : null,
                dirty: false,
            }
            // Undo must not restore another playlist's (or a stale) list
            snapshot.value = null
        } finally {
            loading.value = false
        }
    }

    /**
     * Push staged deletions, then the new order, then reload. Safe to call again after a failure:
     * completed deletions are recorded, so a retry doesn't repeat them.
     */
    async function apply() {
        const pid = state.value.selectedPlaylistId
        if (!pid || !state.value.dirty) return
        applying.value = true
        try {
            const deleting = pendingDeleteIds.value
            if (deleting.length) {
                await facade.deleteItems(pid, deleting)
                const gone = new Set(deleting)
                loadedIds.value = loadedIds.value.filter((id) => !gone.has(id))
            }
            // Skip the (quota-expensive) reorder if only deletions were made
            const order = state.value.items.map((i) => i.id)
            const unchanged =
                order.length === loadedIds.value.length &&
                order.every((id, i) => id === loadedIds.value[i])
            if (!unchanged) {
                const res = await facade.applyReorder(pid, order)
                if (!res.success) throw new Error(res.message ?? 'Apply failed')
            }
            const { items } = await facade.loadPlaylist(pid)
            loadedIds.value = items.map((i) => i.id)
            const sel = state.value.selectionIndex
            state.value = {
                ...state.value,
                items,
                selectionIndex:
                    sel == null || !items.length ? null : Math.min(sel, items.length - 1),
                dirty: false,
                lastAppliedAt: new Date().toISOString(),
            }
            snapshot.value = null
        } finally {
            applying.value = false
        }
    }

    /** Forget the loaded playlist (e.g. on sign-out). Sort rules are kept. */
    function reset() {
        state.value = {
            ...state.value,
            selectedPlaylistId: null,
            items: [],
            selectionIndex: null,
            dirty: false,
        }
        loadedIds.value = []
        snapshot.value = null
    }

    return {
        state,
        pendingDeleteIds,
        canUndo,
        loading,
        applying,
        update,
        edit,
        sort,
        undo,
        load,
        apply,
        reset,
    }
}
