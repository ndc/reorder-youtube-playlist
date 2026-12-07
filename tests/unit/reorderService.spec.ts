import { describe, it, expect } from 'vitest'
import {
    moveByDelta,
    moveToPosition,
    planMoves,
    type PositionUpdate,
} from '../../src/services/reorderService'

describe('reorderService', () => {
    it('moveByDelta moves within bounds', () => {
        const { order, to } = moveByDelta(['a', 'b', 'c'], 1, 1)
        expect(order).toEqual(['a', 'c', 'b'])
        expect(to).toBe(2)
    })

    it('moveToPosition inserts at target', () => {
        const out = moveToPosition(['a', 'b', 'c'], 0, 2)
        expect(out).toEqual(['b', 'c', 'a'])
    })
})

/** Replays updates with YouTube's semantics: remove the item, reinsert it at `position`. */
function replay(start: string[], updates: PositionUpdate[]): string[] {
    const list = start.slice()
    for (const { id, position } of updates) {
        list.splice(list.indexOf(id), 1)
        list.splice(position, 0, id)
    }
    return list
}

/** Brute-force LIS length (O(n^2)) as an independent reference. */
function lisLength(values: number[]): number {
    const best = values.map(() => 1)
    for (let i = 0; i < values.length; i++)
        for (let j = 0; j < i; j++)
            if (values[j] < values[i]) best[i] = Math.max(best[i], best[j] + 1)
    return Math.max(0, ...best)
}

describe('planMoves', () => {
    const ids = ['a', 'b', 'c', 'd', 'e']

    it('needs no updates when the order is unchanged', () => {
        expect(planMoves(ids, ids)).toEqual([])
        expect(planMoves([], [])).toEqual([])
    })

    it('moves only the one item when an item goes from top to bottom', () => {
        const target = ['b', 'c', 'd', 'e', 'a']
        expect(planMoves(ids, target)).toEqual([{ id: 'a', position: 4 }])
    })

    it('moves only the one item when an item goes from bottom to top', () => {
        const target = ['e', 'a', 'b', 'c', 'd']
        expect(planMoves(ids, target)).toEqual([{ id: 'e', position: 0 }])
    })

    it('reverses a list with n - 1 updates', () => {
        const target = ids.slice().reverse()
        const updates = planMoves(ids, target)
        expect(updates).toHaveLength(ids.length - 1)
        expect(replay(ids, updates)).toEqual(target)
    })

    it('always reaches the target with the minimum number of updates (randomized)', () => {
        let seed = 42
        const rand = () => (seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31
        for (let run = 0; run < 300; run++) {
            const n = Math.floor(rand() * 30)
            const current = Array.from({ length: n }, (_, i) => `id${i}`)
            const target = current.slice()
            for (let i = n - 1; i > 0; i--) {
                const j = Math.floor(rand() * (i + 1))
                ;[target[i], target[j]] = [target[j], target[i]]
            }
            const updates = planMoves(current, target)
            expect(replay(current, updates)).toEqual(target)
            const indexOf = new Map(current.map((id, i) => [id, i]))
            expect(updates).toHaveLength(n - lisLength(target.map((id) => indexOf.get(id)!)))
        }
    })
})
