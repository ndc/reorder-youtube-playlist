import { describe, it, expect } from 'vitest'
import {
  applyMoveItem,
  applyRemoveSelected,
  initialState,
  setSortRules,
} from '../../src/services/stateService'
import type { AppState } from '../../src/models/types'

function stateWith(ids: string[], selectionIndex: number | null = null): AppState {
  return {
    ...initialState(),
    items: ids.map((id) => ({ id, title: id }) as any),
    selectionIndex,
  }
}

const order = (s: AppState) => s.items.map((i) => i.id)

describe('applyMoveItem', () => {
  it('moves an item down and selects it', () => {
    const out = applyMoveItem(stateWith(['a', 'b', 'c', 'd'], 3), 0, 2)
    expect(order(out)).toEqual(['b', 'c', 'a', 'd'])
    expect(out.selectionIndex).toBe(2)
    expect(out.dirty).toBe(true)
  })

  it('moves an item up and selects it', () => {
    const out = applyMoveItem(stateWith(['a', 'b', 'c', 'd']), 3, 1)
    expect(order(out)).toEqual(['a', 'd', 'b', 'c'])
    expect(out.selectionIndex).toBe(1)
  })

  it('clamps the target to the list bounds', () => {
    const out = applyMoveItem(stateWith(['a', 'b', 'c']), 0, 99)
    expect(order(out)).toEqual(['b', 'c', 'a'])
    expect(out.selectionIndex).toBe(2)
  })

  it('ignores an out-of-range source index', () => {
    const s = stateWith(['a', 'b'])
    expect(applyMoveItem(s, 5, 0)).toBe(s)
  })
})

describe('applyRemoveSelected', () => {
  it('removes the selected item and selects the next one', () => {
    const out = applyRemoveSelected(stateWith(['a', 'b', 'c'], 1))
    expect(order(out)).toEqual(['a', 'c'])
    expect(out.selectionIndex).toBe(1)
    expect(out.dirty).toBe(true)
  })

  it('selects the new last item when removing the last one', () => {
    const out = applyRemoveSelected(stateWith(['a', 'b', 'c'], 2))
    expect(order(out)).toEqual(['a', 'b'])
    expect(out.selectionIndex).toBe(1)
  })

  it('clears selection when the list becomes empty', () => {
    const out = applyRemoveSelected(stateWith(['a'], 0))
    expect(order(out)).toEqual([])
    expect(out.selectionIndex).toBeNull()
  })

  it('does nothing without a selection', () => {
    const s = stateWith(['a', 'b'])
    expect(applyRemoveSelected(s)).toBe(s)
  })
})

describe('setSortRules', () => {
  it('stores rules without marking the list dirty', () => {
    const rules = [{ field: 'title', direction: 'asc', precedence: 1 }] as const
    const out = setSortRules(stateWith(['a', 'b']), [...rules])
    expect(out.sortRules).toEqual(rules)
    expect(out.dirty).toBe(false)
  })

  it('keeps an existing dirty flag', () => {
    const out = setSortRules({ ...stateWith(['a']), dirty: true }, [])
    expect(out.dirty).toBe(true)
  })
})
