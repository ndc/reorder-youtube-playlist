export function moveByDelta(
    order: string[],
    index: number,
    delta: number
): { order: string[]; to: number } {
    const to = Math.max(0, Math.min(order.length - 1, index + delta))
    if (to === index) return { order: order.slice(), to }
    const copy = order.slice()
    const [id] = copy.splice(index, 1)
    copy.splice(to, 0, id)
    return { order: copy, to }
}

export function moveToPosition(order: string[], from: number, to: number): string[] {
    const bounded = Math.max(0, Math.min(order.length - 1, to))
    if (bounded === from) return order.slice()
    const copy = order.slice()
    const [id] = copy.splice(from, 1)
    copy.splice(bounded, 0, id)
    return copy
}

export type PositionUpdate = { id: string; position: number }

/**
 * Plan the fewest single-item moves that turn `current` into `target` (same ids, any order).
 *
 * Each update means "move `id` so it ends up at index `position`", applied in sequence — the
 * semantics of YouTube's playlistItems.update with snippet.position. Items on a longest
 * increasing subsequence (by current index) already sit in the right relative order and stay put;
 * every other item is moved once, directly after its predecessor in `target`.
 * So the number of updates is `n - LIS`, which is the minimum.
 */
export function planMoves(current: string[], target: string[]): PositionUpdate[] {
    const currentIndex = new Map(current.map((id, i) => [id, i]))
    const stable = longestIncreasingRun(target.map((id) => currentIndex.get(id)!)).map(
        (i) => target[i]
    )
    const keep = new Set(stable)

    const sim = current.slice()
    const updates: PositionUpdate[] = []
    for (let i = 0; i < target.length; i++) {
        const id = target[i]
        if (keep.has(id)) continue
        sim.splice(sim.indexOf(id), 1)
        const position = i === 0 ? 0 : sim.indexOf(target[i - 1]) + 1
        sim.splice(position, 0, id)
        updates.push({ id, position })
    }
    return updates
}

/** Indices (into `values`) of one longest strictly increasing subsequence. O(n log n). */
function longestIncreasingRun(values: number[]): number[] {
    const tails: number[] = [] // tails[k] = index of the smallest tail of a run of length k+1
    const prev: number[] = new Array(values.length).fill(-1)
    for (let i = 0; i < values.length; i++) {
        let lo = 0
        let hi = tails.length
        while (lo < hi) {
            const mid = (lo + hi) >> 1
            if (values[tails[mid]] < values[i]) lo = mid + 1
            else hi = mid
        }
        if (lo > 0) prev[i] = tails[lo - 1]
        tails[lo] = i
    }
    const out: number[] = []
    for (let i = tails.length ? tails[tails.length - 1] : -1; i !== -1; i = prev[i]) out.push(i)
    return out.reverse()
}
