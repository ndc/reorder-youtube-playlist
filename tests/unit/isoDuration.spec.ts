import { describe, it, expect } from 'vitest'
import { parseISODuration } from '../../src/lib/isoDuration'

describe('parseISODuration', () => {
    it('parses hours, minutes, seconds', () => {
        expect(parseISODuration('PT1H2M3S')).toBe(3723)
        expect(parseISODuration('PT4M13S')).toBe(253)
        expect(parseISODuration('PT45S')).toBe(45)
        expect(parseISODuration('PT2H')).toBe(7200)
    })
    it('parses days and weeks', () => {
        expect(parseISODuration('P1DT1S')).toBe(86401)
        expect(parseISODuration('P1W')).toBe(604800)
    })
    it('treats live/upcoming P0D as 0', () => {
        expect(parseISODuration('P0D')).toBe(0)
    })
    it('returns null for missing or invalid input', () => {
        expect(parseISODuration(undefined)).toBeNull()
        expect(parseISODuration('')).toBeNull()
        expect(parseISODuration('garbage')).toBeNull()
    })
})
