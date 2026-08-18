import {
	createRoute, flush, page
} from '../support/datatable'
import {
	describe, expect, it
} from 'vitest'
import { createClient } from '../support/client'
import { nextTick } from 'vue'
import useDatatable from '../../src/datatable'
import useFilters from '../../src/filters'

/**
 * A real table rather than a double, which is what proves the two modules fit: filters ask for
 * nothing that a datatable does not already offer, and neither module imports the other.
 */
async function table() {
	const {
		route, queries, urls
	} = createRoute()
	const { client } = createClient(async () => page([]))
	const dt = useDatatable(route, {}, 'id', { client })

	await flush()
	queries.length = 0
	urls.length = 0

	return {
		dt,
		queries,
		urls
	}
}

describe('driving a datatable', () => {
	it('writes the defaults into the parameters without fetching', async () => {
		const {
			dt, queries
		} = await table()

		useFilters(dt, {
			search: { default: 'kim' },
			status: {
				default: 'all',
				transform: (value: string) => (value === 'all' ? null : value)
			}
		})

		expect(dt.dtParams['filter[search]']).toBe('kim')
		expect(dt.dtParams['filter[status]']).toBeNull()
		expect(queries).toEqual([])
	})

	it('sends a changed filter as a namespaced parameter', async () => {
		const {
			dt, queries, urls
		} = await table()

		const filters = useFilters(dt, { search: { default: '' } })

		filters.values.search = 'kim'
		await nextTick()
		await flush()

		expect(queries[0]).toMatchObject({ 'filter[search]': 'kim' })
		expect(urls[0]).toContain('filter%5Bsearch%5D=kim')
	})

	it('drops a cleared filter from the query rather than sending it empty', async () => {
		const {
			dt, queries, urls
		} = await table()

		const filters = useFilters(dt, { search: { default: 'kim' } })

		filters.values.search = ''
		await nextTick()
		await flush()

		expect(queries[0]['filter[search]']).toBeNull()
		expect(urls[0]).not.toContain('filter%5Bsearch%5D')
	})

	it('sends the table back to the first page', async () => {
		const {
			dt, queries
		} = await table()

		dt.change({
			first: 50,
			rows: 25
		})
		await flush()
		queries.length = 0

		const filters = useFilters(dt, { search: { default: '' } })

		filters.values.search = 'kim'
		await nextTick()
		await flush()

		// The row that was at offset 50 is not the same row once the filtering changed, and the
		// page it was on can be past the end of a result set that just got shorter.
		expect(queries[0]).toMatchObject({ page: 1 })
	})

	it('keeps a value that is an object with a value key intact', async () => {
		const {
			dt, queries
		} = await table()

		const filters = useFilters(dt, { range: { default: null as { value: number } | null } })

		filters.values.range = { value: 5 }
		await nextTick()
		await flush()

		// Sent bare, a table unwrapping its own filter model would send the 5 inside instead.
		expect(queries[0]['filter[range]']).toEqual({ value: 5 })
	})
})
