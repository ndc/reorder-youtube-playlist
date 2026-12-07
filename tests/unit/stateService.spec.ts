import { describe, it, expect } from 'vitest'
import { applyMoveItem, initialState } from '../../src/services/stateService'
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
