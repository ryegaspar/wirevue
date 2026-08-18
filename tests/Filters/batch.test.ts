import {
	afterEach, describe, expect, it, vi
} from 'vitest'
import { createTable } from '../support/filters'
import { nextTick } from 'vue'
import useFilters from '../../src/filters'

afterEach(() => vi.useRealTimers())

describe('reset', () => {
	it('puts every filter back and reloads once', async () => {
		const {
			dt, changes
		} = createTable()

		const filters = useFilters(dt, {
			search: { default: '' },
			status: { default: 'active' },
			ids: { default: [] as number[] }
		})

		filters.values.search = 'kim'
		filters.values.status = 'archived'
		filters.values.ids = [ 7 ]
		await nextTick()
		changes.length = 0

		await filters.reset()

		expect(filters.values.search).toBe('')
		expect(filters.values.status).toBe('active')
		// One request carrying every default, rather than one per filter — each of the others
		// would be a query for a half-reset form.
		expect(changes).toEqual([
			{
				search: null,
				status: 'active',
				ids: null
			}
		])
	})

	it('cancels a debounce still counting down', async () => {
		vi.useFakeTimers()

		const {
			dt, changes
		} = createTable()

		const filters = useFilters(dt, {
			search: {
				default: '',
				debounce: 500
			}
		})

		filters.values.search = 'kim'
		await nextTick()

		await filters.reset()

		expect(changes).toEqual([ { search: null } ])

		vi.advanceTimersByTime(500)

		// The armed keystroke must not land after the reset: it would be a second request for a
		// page already asked for, built from whatever the field holds by then.
		expect(changes).toEqual([ { search: null } ])
	})
})

describe('set', () => {
	it('writes several values as one reload', async () => {
		const {
			dt, changes
		} = createTable()

		const filters = useFilters(dt, {
			search: { default: '' },
			status: { default: '' }
		})

		await filters.set({
			search: 'kim',
			status: 'active'
		})

		expect(changes).toEqual([
			{
				search: 'kim',
				status: 'active'
			}
		])
	})

	it('reloads at once even where the field is debounced', async () => {
		vi.useFakeTimers()

		const {
			dt, changes
		} = createTable()

		const filters = useFilters(dt, {
			search: {
				default: '',
				debounce: 500
			}
		})

		await filters.set({ search: 'kim' })

		// A value a call site set is not a value being typed: there is nothing to wait for.
		expect(changes).toEqual([ { search: 'kim' } ])

		vi.advanceTimersByTime(500)

		expect(changes).toHaveLength(1)
	})

	it('leaves the filters working when the values it is given cannot be written', async () => {
		const {
			dt, changes
		} = createTable()

		const filters = useFilters(dt, { search: { default: '' } })

		Object.defineProperty(filters.values, 'search', {
			configurable: true,
			get: () => '',
			set() {
				throw new Error('read only')
			}
		})

		await expect(filters.set({ search: 'kim' })).rejects.toThrow('read only')

		Object.defineProperty(filters.values, 'search', {
			configurable: true,
			writable: true,
			value: ''
		})

		filters.values.search = 'kim'
		await nextTick()

		// A guard left raised by the failure would be silent and permanent: every later change
		// would update the controls and never reload the table.
		expect(changes).toEqual([ { search: 'kim' } ])
	})
})
