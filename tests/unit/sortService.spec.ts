import { describe, it, expect } from 'vitest'
import { stableMultiSort } from '../../src/services/sortService'
import type { SortRule, VideoItem } from '../../src/models/types'

describe('stableMultiSort', () => {
    it('sorts by channel asc then title asc, unknowns last', () => {
        const items: VideoItem[] = [
            {
                id: '1',
                title: 'B',
                channel: 'Z',
                duration: 10,
                dateAdded: '2025-01-01',
                dateUploaded: '2024-01-01',
            },
            {
                id: '2',
                title: 'A',
                channel: 'Z',
                duration: 10,
                dateAdded: '2025-01-01',
                dateUploaded: '2024-01-01',
            },
            {
                id: '3',
                title: 'C',
                channel: 'A',
                duration: null,
                dateAdded: '2025-01-01',
                dateUploaded: null,
            },
        ]
        const rules: SortRule[] = [
            { field: 'channel', direction: 'asc', precedence: 1 },
            { field: 'title', direction: 'asc', precedence: 2 },
        ]
        const out = stableMultiSort(items, rules)
        expect(out.map((i) => i.id)).toEqual(['3', '2', '1'])
    })

    const mk = (id: string, over: Partial<VideoItem> = {}): VideoItem => ({
        id,
        title: id,
        channel: 'C',
        duration: 10,
        dateAdded: '2025-01-01T00:00:00Z',
        dateUploaded: '2024-01-01T00:00:00Z',
        ...over,
    })

    it('keeps unknown durations last when sorting descending', () => {
        const items = [
            mk('a', { duration: null }),
            mk('b', { duration: 5 }),
            mk('c', { duration: 50 }),
        ]
        const out = stableMultiSort(items, [
            { field: 'duration', direction: 'desc', precedence: 1 },
        ])
        expect(out.map((i) => i.id)).toEqual(['c', 'b', 'a'])
    })

    it('keeps unknown upload dates and empty channels last in both directions', () => {
        const items = [
            mk('a', { dateUploaded: null, channel: '' }),
            mk('b', { dateUploaded: '2020-05-01T00:00:00Z', channel: 'B' }),
            mk('c', { dateUploaded: '2023-05-01T00:00:00Z', channel: 'A' }),
        ]
        const up = (dir: 'asc' | 'desc') =>
            stableMultiSort(items, [{ field: 'dateUploaded', direction: dir, precedence: 1 }]).map(
                (i) => i.id
            )
        expect(up('asc')).toEqual(['b', 'c', 'a'])
        expect(up('desc')).toEqual(['c', 'b', 'a'])
        const ch = stableMultiSort(items, [{ field: 'channel', direction: 'desc', precedence: 1 }])
        expect(ch.map((i) => i.id)).toEqual(['b', 'c', 'a'])
    })

    it('sorts dateAdded chronologically and honours precedence regardless of array order', () => {
        const items = [
            mk('a', { dateAdded: '2025-03-01T10:00:00Z', channel: 'X' }),
            mk('b', { dateAdded: '2025-01-01T10:00:00Z', channel: 'Y' }),
            mk('c', { dateAdded: '2025-02-01T10:00:00Z', channel: 'X' }),
        ]
        const rules: SortRule[] = [
            { field: 'dateAdded', direction: 'asc', precedence: 2 },
            { field: 'channel', direction: 'asc', precedence: 1 },
        ]
        const snapshot = JSON.stringify(rules)
        expect(stableMultiSort(items, rules).map((i) => i.id)).toEqual(['c', 'a', 'b'])
        expect(JSON.stringify(rules)).toBe(snapshot) // caller's rules not mutated
    })
})
