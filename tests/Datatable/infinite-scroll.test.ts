import {
	type FakeObserver, stubIntersectionObserver
} from '../support/observer'
import {
	type RecordedCall, createClient
} from '../support/client'
import {
	afterEach, describe, expect, it
} from 'vitest'
import {
	createRoute, flush
} from '../support/datatable'
import { nextTick } from 'vue'
import useDatatable from '../../src/datatable'

interface Row {
	id: number
	name: string
}

/** An endpoint holding `total` rows and answering `size` of them per page. */
function endpoint(total: number, size = 1) {
	return async (call: RecordedCall) => {
		const page = Number(new URL(call.route, 'http://host').searchParams.get('page') ?? 1)
		const start = (page - 1) * size
		const count = Math.max(0, Math.min(size, total - start))

		return {
			data: {
				data: Array.from({ length: count }, (row, index) => ({
					id: start + index + 1,
					name: `row ${start + index + 1}`
				})),
				meta: { total }
			}
		}
	}
}

let observer: FakeObserver

afterEach(() => {
	observer?.restore()
})

/** A table with infinite scroll on, its first page loaded, and its sentinel in the document. */
async function scrolling(responder = endpoint(3)) {
	observer = stubIntersectionObserver()

	const {
		route, queries
	} = createRoute()
	const { client } = createClient(responder)
	const dt = useDatatable<Row>(route, { infiniteScroll: true }, 'id', { client })

	await flush()

	dt.loadMoreTrigger.value = { sentinel: true } as any
	await nextTick()

	return {
		dt,
		queries
	}
}

describe('turning infinite scroll on', () => {
	it('watches the element the list ends with', async () => {
		const { dt } = await scrolling()

		expect(observer.watching()).toEqual([ dt.loadMoreTrigger.value ])
	})

	it('is a setting rather than something to ask the server about', async () => {
		const { queries } = await scrolling()

		expect(queries[0]).not.toHaveProperty('infiniteScroll')
	})

	it('watches nothing at all when it is off', async () => {
		observer = stubIntersectionObserver()

		const { route } = createRoute()
		const { client } = createClient(endpoint(3))
		const dt = useDatatable<Row>(route, {}, 'id', { client })

		await flush()

		dt.loadMoreTrigger.value = { sentinel: true } as any
		await nextTick()

		expect(observer.created()).toBe(0)
	})
})

describe('reaching the end of the list', () => {
	it('asks for the next page and adds it to the rows already there', async () => {
		const {
			dt, queries
		} = await scrolling(endpoint(2))

		observer.intersect()
		await flush()

		expect(queries[1].page).toBe(2)
		expect(dt.dtData.value.map(row => row.id)).toEqual([
			1, 2
		])
	})

	it('says it is adding rather than replacing while the page is on its way', async () => {
		let answer: (value: any) => void = () => {}
		const { dt } = await scrolling(async call => {
			if (new URL(call.route, 'http://host').searchParams.get('page') === '1') {
				return endpoint(3)(call)
			}

			return new Promise(resolve => {
				answer = resolve
			})
		})

		observer.intersect()

		expect(dt.dtLoading.value).toBe(true)
		expect(dt.dtAppending.value).toBe(true)

		answer({
			data: {
				data: [],
				meta: { total: 3 }
			}
		})
		await flush()

		expect(dt.dtAppending.value).toBe(false)
	})

	it('keeps going while the end of the list is still on screen', async () => {
		const {
			dt, queries
		} = await scrolling(endpoint(3))

		// One arrival of the sentinel, and the observer will not report another without the
		// element moving — but a page a row long leaves it exactly where it was.
		observer.intersect()
		await flush()

		expect(queries.map(query => query.page)).toEqual([
			1, 2, 3
		])
		expect(dt.dtData.value).toHaveLength(3)
		expect(dt.dtHasMore.value).toBe(false)
	})

	it('stops once the list is complete, however often the sentinel is reported', async () => {
		const { queries } = await scrolling(endpoint(1))

		observer.intersect()
		await flush()
		observer.intersect()
		await flush()

		expect(queries).toHaveLength(1)
	})

	it('asks for one page at a time, not one per report', async () => {
		let pending = 0
		const { queries } = await scrolling(async call => {
			if (new URL(call.route, 'http://host').searchParams.get('page') === '1') {
				return endpoint(9)(call)
			}

			pending += 1

			return new Promise(() => {})
		})

		observer.intersect()
		observer.intersect()
		observer.intersect()

		expect(pending).toBe(1)
		expect(queries).toHaveLength(2)
	})
})

describe('a page that comes back empty', () => {
	it('ends the list whatever the total claims', async () => {
		const {
			dt, queries
		} = await scrolling(async call => {
			const page = new URL(call.route, 'http://host').searchParams.get('page')

			return {
				data: {
					// The count was taken by an earlier query, and a row has gone since: the
					// total can never be reached, so a table that trusted it would ask for the
					// page after this one, and the one after that, without stopping.
					data: page === '1' ? [
						{
							id: 1,
							name: 'row 1'
						}
					] : [],
					meta: { total: 50 }
				}
			}
		})

		observer.intersect()
		await flush()

		expect(dt.dtHasMore.value).toBe(false)
		expect(queries).toHaveLength(2)
	})
})

describe('a page that never arrives', () => {
	const failing = () => {
		let fail = false
		const responder = async (call: RecordedCall) => {
			if (fail) throw new Error('Network Error')

			return endpoint(9)(call)
		}

		return {
			responder,
			breakIt: () => {
				fail = true
			},
			mendIt: () => {
				fail = false
			}
		}
	}

	it('puts the page number back so the rows in between are not skipped', async () => {
		const {
			responder, breakIt, mendIt
		} = failing()
		const {
			dt, queries
		} = await scrolling(responder)

		breakIt()
		observer.intersect()
		await flush()

		expect(dt.dtData.value).toHaveLength(1)

		mendIt()
		await dt.loadMore()

		// Page two again, rather than page three with page two's rows missing from a list that
		// has no way to notice a gap in the middle of itself.
		expect(queries[2].page).toBe(2)
		expect(dt.dtData.value.map(row => row.id)).toEqual([
			1, 2
		])
	})

	it('stops asking rather than retrying as fast as the flag clears', async () => {
		const {
			responder, breakIt
		} = failing()
		const { queries } = await scrolling(responder)

		breakIt()
		observer.intersect()
		await flush()

		expect(queries).toHaveLength(2)
	})

	it('tries again when the reader scrolls away and comes back', async () => {
		const {
			responder, breakIt, mendIt
		} = failing()
		const { queries } = await scrolling(responder)

		breakIt()
		observer.intersect()
		await flush()

		mendIt()
		observer.intersect(false)
		observer.intersect()
		await flush()

		expect(queries.length).toBeGreaterThan(2)
	})
})

describe('a sentinel that is rebuilt', () => {
	it('is watched in place of the element it replaced', async () => {
		const { dt } = await scrolling()

		// The element sits behind a condition on there being more to load, so it is destroyed
		// and built again every time the list completes and then grows. An observer left on the
		// first one watches a node that has left the document, and the list quietly stops.
		const replacement = { sentinel: 'second' } as any

		dt.loadMoreTrigger.value = replacement
		await nextTick()

		expect(observer.created()).toBe(2)
		expect(observer.watching()).toEqual([ replacement ])
	})
})

describe('a seeded page holding everything there is', () => {
	it('has nothing left to load', async () => {
		observer = stubIntersectionObserver()

		const { route } = createRoute()
		const { client } = createClient(endpoint(2))
		const dt = useDatatable<Row>(route, {
			infiniteScroll: true,
			initial: {
				data: [
					{
						id: 1,
						name: 'row 1'
					}
				],
				total: 1,
				per_page: 25
			}
		}, 'id', { client })

		await flush()

		expect(dt.dtHasMore.value).toBe(false)
	})
})
