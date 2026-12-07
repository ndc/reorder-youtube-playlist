/**
 * Parse a YouTube ISO 8601 duration (e.g. "PT1H2M3S", "P1DT2H", "P0D") into seconds.
 * Returns null for missing or unparseable values.
 */
export function parseISODuration(value: string | null | undefined): number | null {
    if (!value) return null
    const m = /^P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(value)
    if (!m) return null
    const [, w, d, h, min, s] = m.map((x) => (x ? Number(x) : 0))
    return (((w * 7 + d) * 24 + h) * 60 + min) * 60 + s
}
