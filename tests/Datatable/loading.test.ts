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

describe('the opening load', () => {
	it('asks for the first page as soon as the table exists', async () => {
		const {
			route, queries
		} = createRoute()
		const { client } = createClient(async () => page([
			{
				id: 1,
				name: 'Ada'
			}
		]))

		const dt = useDatatable<Record_>(route, {}, 'id', { client })

		await flush()

		expect(queries).toHaveLength(1)
		expect(dt.dtData.value).toEqual([
			{
				id: 1,
				name: 'Ada'
			}
		])
		expect(dt.dtTotalRecords.value).toBe(1)
		expect(dt.dtLoading.value).toBe(false)
	})

	it('sends the page size and page number alongside the caller-supplied parameters', async () => {
		const {
			route, queries
		} = createRoute()
		const { client } = createClient(async () => page([]))

		useDatatable<Record_>(route, { sort: '-created_at' }, 'id', { client })

		await flush()

		expect(queries[0]).toEqual({
			per_page: 25,
			page: 1,
			sort: '-created_at'
		})
	})

	it('raises the loading flag until the answer arrives', async () => {
		const { route } = createRoute()
		let answer: (value: any) => void = () => {}
		const { client } = createClient(() => new Promise(resolve => {
			answer = resolve
		}))

		const dt = useDatatable<Record_>(route, {}, 'id', { client })

		expect(dt.dtLoading.value).toBe(true)

		answer(page([]))
		await flush()

		expect(dt.dtLoading.value).toBe(false)
	})
})

describe('a seeded first page', () => {
	const seeded = {
		initial: {
			data: [
				{
					id: 7,
					name: 'Grace'
				}
			],
			total: 40,
			per_page: 10
		}
	}

	it('starts populated without asking the server for what it was already given', async () => {
		const {
			route, queries
		} = createRoute()
		const { client } = createClient(async () => page([]))

		const dt = useDatatable<Record_>(route, seeded, 'id', { client })

		await flush()

		expect(queries).toHaveLength(0)
		expect(dt.dtData.value).toEqual(seeded.initial.data)
		expect(dt.dtTotalRecords.value).toBe(40)
	})

	it('carries the size the server rendered into the next request', async () => {
		const {
			route, queries
		} = createRoute()
		const { client } = createClient(async () => page([]))

		const dt = useDatatable<Record_>(route, seeded, 'id', { client })

		expect(dt.dtNumRows.value).toBe(10)

		dt.loadData()
		await flush()

		expect(queries[0].per_page).toBe(10)
	})

	it('never reaches the query string', async () => {
		const {
			route, queries
		} = createRoute()
		const { client } = createClient(async () => page([]))

		const dt = useDatatable<Record_>(route, seeded, 'id', { client })

		dt.loadData()
		await flush()

		expect(queries[0]).not.toHaveProperty('initial')
	})
})

describe('the response envelope', () => {
	it('keeps whatever the endpoint sent beside data, meta and links', async () => {
		const { route } = createRoute()
		const { client } = createClient(async () => page([], 0, { totals: { balance: 12 } }))

		const dt = useDatatable<Record_>(route, {}, 'id', { client })

		await flush()

		expect(dt.dtExtra.value).toEqual({ totals: { balance: 12 } })
	})

	it('reports no total at all for an endpoint that does not paginate', async () => {
		const { route } = createRoute()
		const { client } = createClient(async () => ({
			data: {
				data: [
					{
						id: 1,
						name: 'Ada'
					}
				]
			}
		}))

		const dt = useDatatable<Record_>(route, {}, 'id', { client })

		await flush()

		// Null rather than undefined: a pager handed undefined divides by it and shows a page
		// count of NaN, where nothing at all leaves it with a total it can recognise as absent.
		expect(dt.dtTotalRecords.value).toBeNull()
		// And the rows still land — reading through the missing envelope would throw before
		// them, which leaves the same empty total behind and looks like the same answer.
		expect(dt.dtData.value).toEqual([
			{
				id: 1,
				name: 'Ada'
			}
		])
	})
})

describe('a load that fails', () => {
	it('leaves the rows alone and stops reporting itself as loading', async () => {
		const { route } = createRoute()
		let fail = false
		const { client } = createClient(async () => {
			if (fail) throw new Error('Network Error')

			return page([
				{
					id: 1,
					name: 'Ada'
				}
			])
		})

		const dt = useDatatable<Record_>(route, {}, 'id', { client })

		await flush()

		fail = true
		dt.loadData()
		await flush()

		expect(dt.dtData.value).toEqual([
			{
				id: 1,
				name: 'Ada'
			}
		])
		expect(dt.dtLoading.value).toBe(false)
	})

	it('answers that it did not land, rather than rejecting', async () => {
		const { route } = createRoute()
		const { client } = createClient(async () => {
			throw new Error('Network Error')
		})

		const dt = useDatatable<Record_>(route, {
			initial: {
				data: [],
				total: 0,
				per_page: 25
			}
		}, 'id', { client })

		// A rejection here reaches no call site — most of them drop the promise — so it would
		// only ever surface as an unhandled rejection somewhere else in the application. The
		// answer is a value instead, which is what lets a caller undo what it did to ask.
		await expect(dt.loadData()).resolves.toBe(false)
	})
})

describe('two loads in flight at once', () => {
	const inOrderOfAnswer = () => {
		const answers: ((value: any) => void)[] = []
		const { client } = createClient(() => new Promise(resolve => {
			answers.push(resolve)
		}))

		return {
			client,
			answers
		}
	}

	it('shows the newest request, whichever one the server answers first', async () => {
		const { route } = createRoute()
		const {
			client, answers
		} = inOrderOfAnswer()

		const dt = useDatatable<Record_>(route, {}, 'id', { client })

		dt.loadData()

		// The newest answer lands first, then the one it superseded.
		answers[1](page([
			{
				id: 2,
				name: 'newest'
			}
		]))
		await flush()
		answers[0](page([
			{
				id: 1,
				name: 'stale'
			}
		]))
		await flush()

		expect(dt.dtData.value).toEqual([
			{
				id: 2,
				name: 'newest'
			}
		])
	})

	it('does not let the superseded answer say loading is over', async () => {
		const { route } = createRoute()
		const {
			client, answers
		} = inOrderOfAnswer()

		const dt = useDatatable<Record_>(route, {}, 'id', { client })

		dt.loadData()

		answers[0](page([]))
		await flush()

		expect(dt.dtLoading.value).toBe(true)

		answers[1](page([]))
		await flush()

		expect(dt.dtLoading.value).toBe(false)
	})
})
