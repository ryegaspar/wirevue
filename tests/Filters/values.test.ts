import {
	describe, expect, it
} from 'vitest'
import { createTable } from '../support/filters'
import { nextTick } from 'vue'
import useFilters from '../../src/filters'

describe('seeding', () => {
	it('writes every default to the table before anything changes', () => {
		const {
			dt, seeded, changes
		} = createTable()

		useFilters(dt, {
			search: { default: 'kim' },
			status: { default: 'active' }
		})

		expect(seeded).toEqual([
			{
				search: 'kim',
				status: 'active'
			}
		])
		// Seeding must not fetch: the table loads once on mount, and a reload here would be a
		// second request for the page it is already asking for.
		expect(changes).toEqual([])
	})

	it('seeds a default that transforms to nothing as null', () => {
		const {
			dt, seeded
		} = createTable()

		useFilters(dt, {
			status: {
				default: 'all',
				transform: (value: string) => (value === 'all' ? null : value)
			}
		})

		expect(seeded[0]).toEqual({ status: null })
	})

	it('wraps each value the way a table\'s own filter model wraps one', () => {
		const {
			dt, raw
		} = createTable()

		useFilters(dt, { search: { default: 'kim' } })

		expect(raw[0]).toEqual({ search: { value: 'kim' } })
	})
})

describe('changing a value', () => {
	it('reloads the table with the value that changed', async () => {
		const {
			dt, changes
		} = createTable()

		const filters = useFilters(dt, { search: { default: '' } })

		filters.values.search = 'kim'
		await nextTick()

		expect(changes).toEqual([ { search: 'kim' } ])
	})

	it('carries every key on every reload, so a cleared filter is dropped rather than left', async () => {
		const {
			dt, changes
		} = createTable()

		const filters = useFilters(dt, {
			search: { default: 'kim' },
			status: { default: 'active' }
		})

		filters.values.search = ''
		await nextTick()

		expect(changes[0]).toEqual({
			search: null,
			status: 'active'
		})
	})

	it('sends what the transform returns rather than what the control holds', async () => {
		const {
			dt, changes
		} = createTable()

		const filters = useFilters(dt, {
			date: {
				default: [] as string[],
				transform: (range: string[]) => (range.length ? range.join(',') : null)
			}
		})

		filters.values.date = [
			'2026-01-01', '2026-01-31'
		]
		await nextTick()

		expect(changes[0]).toEqual({ date: '2026-01-01,2026-01-31' })
	})

	it.each([
		[
			'an empty string', ''
		],
		[
			'null', null
		],
		[
			'undefined', undefined
		],
		[
			'an empty array', []
		]
	])('treats %s as inactive', async (_name, value) => {
		const {
			dt, changes
		} = createTable()

		const filters = useFilters(dt, { search: { default: 'kim' as unknown } })

		filters.values.search = value
		await nextTick()

		expect(changes[0]).toEqual({ search: null })
	})

	it('keeps a value that is falsy but not empty', async () => {
		const {
			dt, changes
		} = createTable()

		const filters = useFilters(dt, { balance: { default: null as number | null } })

		filters.values.balance = 0
		await nextTick()

		// A zero is a filter a reader chose, not an absent one — dropping it would quietly widen
		// the query to every row.
		expect(changes[0]).toEqual({ balance: 0 })
	})
})

describe('what is active', () => {
	it('counts only the filters carrying a value', () => {
		const { dt } = createTable()

		const filters = useFilters(dt, {
			search: { default: 'kim' },
			status: {
				default: 'all',
				transform: (value: string) => (value === 'all' ? null : value)
			},
			ids: { default: [] as number[] }
		})

		expect(filters.activeCount).toBe(1)
		expect(filters.isActive('search')).toBe(true)
		expect(filters.isActive('status')).toBe(false)
		expect(filters.isActive('ids')).toBe(false)
	})

	it('answers again once a value changes', async () => {
		const { dt } = createTable()

		const filters = useFilters(dt, { search: { default: '' } })

		expect(filters.activeCount).toBe(0)

		filters.values.search = 'kim'
		await nextTick()

		expect(filters.activeCount).toBe(1)
	})
})
