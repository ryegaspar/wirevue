import {
	createRoute, flush, page
} from '../support/datatable'
import {
	describe, expect, it
} from 'vitest'
import { createClient } from '../support/client'
import useDatatable from '../../src/datatable'

interface Record_ {
	id: number
	name: string
}

/** A table that has finished its opening load, so the next query recorded is the one under test. */
async function table(args: Record<string, any> = {}) {
	const {
		route, queries, urls
	} = createRoute()
	const { client } = createClient(async () => page([]))
	const dt = useDatatable<Record_>(route, args, 'id', { client })

	await flush()
	queries.length = 0
	urls.length = 0

	return {
		dt,
		queries,
		urls
	}
}

describe('paging', () => {
	it('turns an offset and a page size into a page number', async () => {
		const {
			dt, queries
		} = await table()

		dt.change({
			first: 50,
			rows: 25
		})
		await flush()

		expect(queries[0]).toMatchObject({
			page: 3,
			per_page: 25
		})
	})

	it('follows a change of page size on the control that reads it back', async () => {
		const {
			dt, queries
		} = await table()

		dt.change({
			first: 0,
			rows: 50
		})
		await flush()

		expect(dt.dtNumRows.value).toBe(50)
		expect(queries[0].per_page).toBe(50)
	})
})

describe('sorting and filtering', () => {
	it('returns to the first page, because the row at an offset is no longer the same row', async () => {
		const {
			dt, queries
		} = await table()

		dt.change({
			first: 50,
			rows: 25
		})
		await flush()

		dt.change({ sortField: 'name' })
		await flush()

		expect(queries[1].page).toBe(1)
	})

	it('marks a descending sort the way the back end reads it', async () => {
		const {
			dt, queries
		} = await table()

		dt.change({
			sortField: 'name',
			sortOrder: -1
		})
		await flush()

		expect(queries[0].sort).toBe('-name')
	})

	it('leaves the sort as it was when the column sorts through a function', async () => {
		const {
			dt, queries
		} = await table({ sort: 'name' })

		// A function has no query-string form; sending one stringifies its source into the URL.
		dt.change({ sortField: (row: any) => row.name })
		await flush()

		expect(queries[0].sort).toBe('name')
	})

	it('takes a sort already written the way the back end wants it', async () => {
		const {
			dt, queries
		} = await table()

		dt.change({ sort: '-created_at' })
		await flush()

		expect(queries[0].sort).toBe('-created_at')
	})

	it('sends a filter under the name the back end reads', async () => {
		const {
			dt, queries
		} = await table()

		dt.change({ filters: { status: { value: 'pending' } } })
		await flush()

		expect(queries[0]['filter[status]']).toBe('pending')
	})

	it('takes a bare value as readily as a table filter model', async () => {
		const {
			dt, queries
		} = await table()

		dt.change({ filters: { status: 'pending' } })
		await flush()

		expect(queries[0]['filter[status]']).toBe('pending')
	})

	it('drops a filter cleared back to nothing rather than leaving it stale', async () => {
		const {
			dt, queries, urls
		} = await table()

		dt.change({ filters: { status: { value: 'pending' } } })
		await flush()

		dt.change({ filters: { status: { value: null } } })
		await flush()

		// The key stays in the parameters, set to null, which is what carries the clearing:
		// a filter simply left out is indistinguishable from one that was never set, and the
		// previous value would go on being sent.
		expect(queries[1]['filter[status]']).toBeNull()
		expect(urls[1]).not.toContain('filter%5Bstatus%5D')
	})
})

describe('seeding filters before the first load', () => {
	it('writes them into the parameters without asking for another page', async () => {
		const {
			route, queries
		} = createRoute()
		const { client } = createClient(async () => page([]))
		const dt = useDatatable<Record_>(route, {
			initial: {
				data: [],
				total: 0,
				per_page: 25
			}
		}, 'id', { client })

		dt.setFilters({ status: { value: 'pending' } })

		expect(queries).toHaveLength(0)

		dt.loadData()
		await flush()

		expect(queries[0]['filter[status]']).toBe('pending')
	})
})
