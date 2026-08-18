import {
	createClient, httpError
} from '../support/client'
import {
	createRoute, flush, page
} from '../support/datatable'
import {
	describe, expect, it
} from 'vitest'
import useDatatable, { RequestError } from '../../src/datatable'

interface Row {
	id: number
	name: string
}

const rows = [
	{
		id: 1,
		name: 'Ada'
	}
]

/** A client whose requests are answered by hand, in whatever order a test wants them. */
function deferred() {
	const settlers: { resolve: (value: any) => void, reject: (reason: unknown) => void }[] = []
	const { client } = createClient(() => new Promise((resolve, reject) => {
		settlers.push({
			resolve,
			reject
		})
	}))

	return {
		client,
		settlers
	}
}

describe('a load that fails', () => {
	it('says why, so an empty table and a failed one are not the same thing', async () => {
		const { route } = createRoute()
		const { client } = createClient(async () => {
			throw httpError(500, { message: 'Server error.' })
		})

		const dt = useDatatable<Row>(route, {}, 'id', { client })

		await flush()

		// The rows are empty either way, and without this a table has nothing to tell the
		// reader apart from an empty state asserting there are no records — which nothing has
		// established, because the request that would have established it never came back.
		expect(dt.dtData.value).toEqual([])
		expect(dt.dtError.value).toBeInstanceOf(RequestError)
		expect(dt.dtError.value?.status).toBe(500)
		expect(dt.dtError.value?.message).toBe('Server error.')
	})

	it('reports a request that never reached the server without a status', async () => {
		const { route } = createRoute()
		const { client } = createClient(async () => {
			throw new Error('Network Error')
		})

		const dt = useDatatable<Row>(route, {}, 'id', { client })

		await flush()

		expect(dt.dtError.value?.status).toBe(0)
		expect(dt.dtError.value?.data).toEqual({})
		expect(dt.dtError.value?.response).toBeUndefined()
		expect(dt.dtError.value?.message).toBe('Network Error')
	})

	it('hands over the error itself rather than a stand-in for it', async () => {
		const { route } = createRoute()
		const thrown = httpError(503, {})
		const { client } = createClient(async () => {
			throw thrown
		})

		const dt = useDatatable<Row>(route, {}, 'id', { client })

		await flush()

		// A reactive wrapper around the error would compare unequal to the rejection it was
		// built from, so a call site matching one against something it kept would find no
		// match — and any write Vue warns about would be a write to an error nobody shares.
		expect(dt.dtError.value?.cause).toBe(thrown)
	})

	it('keeps the rows it already had, and reports the failure beside them', async () => {
		const { route } = createRoute()
		let fail = false
		const { client } = createClient(async () => {
			if (fail) throw httpError(500, { message: 'Server error.' })

			return page(rows)
		})

		const dt = useDatatable<Row>(route, {}, 'id', { client })

		await flush()

		fail = true
		await dt.loadData(true)

		expect(dt.dtData.value).toEqual(rows)
		expect(dt.dtError.value?.status).toBe(500)
		expect(dt.dtLoading.value).toBe(false)
	})
})

describe('the failure a table is holding', () => {
	it('is cleared while the next attempt is still in flight', async () => {
		const { route } = createRoute()
		const {
			client, settlers
		} = deferred()

		const dt = useDatatable<Row>(route, {}, 'id', { client })

		settlers[0].reject(httpError(500, {}))
		await flush()

		expect(dt.dtError.value).not.toBeNull()

		dt.loadData()
		await flush()

		// Held until the attempt after it finished, an error would have a call site showing a
		// failure and a spinner at once, over rows that may be about to be replaced.
		expect(dt.dtError.value).toBeNull()
		expect(dt.dtLoading.value).toBe(true)
	})

	it('is gone once a load succeeds', async () => {
		const { route } = createRoute()
		let fail = true
		const { client } = createClient(async () => {
			if (fail) throw httpError(500, {})

			return page(rows)
		})

		const dt = useDatatable<Row>(route, {}, 'id', { client })

		await flush()

		expect(dt.dtError.value).not.toBeNull()

		fail = false
		await dt.loadData()

		expect(dt.dtError.value).toBeNull()
		expect(dt.dtData.value).toEqual(rows)
	})
})

describe('a superseded load that fails', () => {
	it('is not reported, since it describes a query that is not on screen', async () => {
		const { route } = createRoute()
		const {
			client, settlers
		} = deferred()

		const dt = useDatatable<Row>(route, {}, 'id', { client })

		dt.loadData()

		// The newest answer lands first, then the failure of the one it superseded.
		settlers[1].resolve(page(rows))
		await flush()
		settlers[0].reject(httpError(500, { message: 'Server error.' }))
		await flush()

		expect(dt.dtData.value).toEqual(rows)
		expect(dt.dtError.value).toBeNull()
	})
})
