import type { AppState, SortRule } from '../models/types'
import { moveByDelta, moveToPosition } from './reorderService'

export function initialState(): AppState {
    return {
        selectedPlaylistId: null,
        items: [],
        selectionIndex: null,
        sortRules: [],
        dirty: false,
        lastAppliedAt: null,
    }
}

export function setSelection(state: AppState, index: number | null): AppState {
    return { ...state, selectionIndex: index }
}

/** Move the selection (focus) by `delta`, clamped to the list. Does not reorder or mark dirty. */
export function moveSelectionBy(state: AppState, delta: number): AppState {
    if (!state.items.length) return state
    const from = state.selectionIndex ?? 0
    const to = Math.max(0, Math.min(state.items.length - 1, from + delta))
    return { ...state, selectionIndex: to }
}

export function applyMoveDelta(state: AppState, delta: number): AppState {
    if (state.selectionIndex == null) return state
    const ids = state.items.map((i) => i.id)
    const { order, to } = moveByDelta(ids, state.selectionIndex, delta)
    const reordered = order.map((id) => state.items.find((it) => it.id === id)!)
    return { ...state, items: reordered, selectionIndex: to, dirty: true }
}

export function applyMoveTo(state: AppState, to: number): AppState {
    if (state.selectionIndex == null) return state
    return applyMoveItem(state, state.selectionIndex, to)
}

/** Move the item at `from` to index `to` (clamped) and select it. Used by drag and drop. */
export function applyMoveItem(state: AppState, from: number, to: number): AppState {
    if (from < 0 || from >= state.items.length) return state
    const ids = state.items.map((i) => i.id)
    const order = moveToPosition(ids, from, to)
    const reordered = order.map((id) => state.items.find((it) => it.id === id)!)
    const newIndex = order.indexOf(ids[from])
    return { ...state, items: reordered, selectionIndex: newIndex, dirty: true }
}

/** Store the multi-sort rules. Editing rules doesn't reorder anything, so `dirty` is unchanged. */
export function setSortRules(state: AppState, rules: SortRule[]): AppState {
    return { ...state, sortRules: rules }
}

/** Remove the selected item from the working list (staged until Apply). Selects the next item. */
export function applyRemoveSelected(state: AppState): AppState {
    const i = state.selectionIndex
    if (i == null || i < 0 || i >= state.items.length) return state
    const items = state.items.filter((_, idx) => idx !== i)
    const selectionIndex = items.length ? Math.min(i, items.length - 1) : null
    return { ...state, items, selectionIndex, dirty: true }
}
