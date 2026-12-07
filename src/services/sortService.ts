import type { SortField, SortRule, VideoItem } from '../models/types'

type SortValue = string | number | null

function valueOf(item: VideoItem, field: SortField): SortValue {
    switch (field) {
        case 'channel':
            // Deleted/private videos have no channel; treat as unknown
            return item.channel || null
        case 'title':
            return item.title
        case 'duration':
            return item.duration
        case 'dateAdded':
            return item.dateAdded || null
        case 'dateUploaded':
            return item.dateUploaded
    }
}

function compareValues(a: string | number, b: string | number): number {
    if (typeof a === 'number' && typeof b === 'number') return a - b
    // ISO 8601 timestamps from YouTube share one format, so string order is chronological
    return String(a).localeCompare(String(b), undefined, { sensitivity: 'accent', numeric: true })
}

/**
 * Stable multi-key sort. Rules are applied in precedence order; ties keep the current order.
 * Unknown values (null/empty) always sort last, regardless of direction.
 */
export function stableMultiSort(items: VideoItem[], rules: SortRule[]): VideoItem[] {
    const byIndex = new Map(items.map((it, idx) => [it.id, idx]))
    // Order rules once, without mutating the caller's array
    const ordered = [...rules].sort((r1, r2) => r1.precedence - r2.precedence)
    return [...items].sort((x, y) => {
        for (const rule of ordered) {
            const a = valueOf(x, rule.field)
            const b = valueOf(y, rule.field)
            if (a == null && b == null) continue
            if (a == null) return 1
            if (b == null) return -1
            const cmp = compareValues(a, b)
            if (cmp !== 0) return rule.direction === 'desc' ? -cmp : cmp
        }
        return byIndex.get(x.id)! - byIndex.get(y.id)!
    })
}
