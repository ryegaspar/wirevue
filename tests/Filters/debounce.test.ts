import {
	afterEach, beforeEach, describe, expect, it, vi
} from 'vitest'
import { createTable } from '../support/filters'
import { nextTick } from 'vue'
import useFilters from '../../src/filters'

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

/** A write, and the pre-flush watcher it wakes, without letting any timer run. */
async function write(mutate: () => void): Promise<void> {
	mutate()

	await nextTick()
}

describe('debouncing a field', () => {
	it('waits before reloading', async () => {
		const {
			dt, changes
		} = createTable()

		const filters = useFilters(dt, {
			search: {
				default: '',
				debounce: 500
			}
		})

		await write(() => {
			filters.values.search = 'kim'
		})

		expect(changes).toEqual([])

		vi.advanceTimersByTime(500)

		expect(changes).toEqual([ { search: 'kim' } ])
	})

	it('answers where the typing stopped, not once per keystroke', async () => {
		const {
			dt, changes
		} = createTable()

		const filters = useFilters(dt, {
			search: {
				default: '',
				debounce: 500
			}
		})

		for (const value of [
			'k', 'ki', 'kim'
		]) {
			await write(() => {
				filters.values.search = value
			})
			vi.advanceTimersByTime(200)
		}

		expect(changes).toEqual([])

		vi.advanceTimersByTime(500)

		expect(changes).toEqual([ { search: 'kim' } ])
	})

	it('reloads immediately for a field with no debounce', async () => {
		const {
			dt, changes
		} = createTable()

		const filters = useFilters(dt, { status: { default: '' } })

		await write(() => {
			filters.values.status = 'active'
		})

		expect(changes).toEqual([ { status: 'active' } ])
	})

	it('keeps a timer per field, so one filter\'s wait does not cancel another\'s', async () => {
		const {
			dt, changes
		} = createTable()

		const filters = useFilters(dt, {
			search: {
				default: '',
				debounce: 500
			},
			reference: {
				default: '',
				debounce: 300
			}
		})

		await write(() => {
			filters.values.search = 'kim'
		})
		await write(() => {
			filters.values.reference = 'A1'
		})

		vi.advanceTimersByTime(300)

		expect(changes).toEqual([
			{
				search: 'kim',
				reference: 'A1'
			}
		])

		vi.advanceTimersByTime(200)

		// Both fired: the shorter wait did not swallow the longer one.
		expect(changes).toHaveLength(2)
	})
})

describe('a value changed in place', () => {
	it('reloads when a control mutates its array rather than replacing it', async () => {
		const {
			dt, changes
		} = createTable()

		const filters = useFilters(dt, { ids: { default: [] as number[] } })

		await write(() => {
			filters.values.ids.push(7)
		})

		// A mutation that raised no reload would leave the table showing rows for a query the
		// controls no longer describe, until some unrelated filter moved.
		expect(changes).toEqual([ { ids: [ 7 ] } ])
	})
})
