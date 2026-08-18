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
	status?: string
}

const rows = () => [
	{
		id: 1,
		name: 'Ada'
	}, {
		id: 2,
		name: 'Grace'
	}
]

/** A loaded table, which is the state every row edit below starts from. */
async function table() {
	const { route } = createRoute()
	const { client } = createClient(async () => page(rows()))
	const dt = useDatatable<Record_>(route, {}, 'id', { client })

	await flush()

	return dt
}

describe('editing a row in place', () => {
	it('merges the new fields over the old ones', async () => {
		const dt = await table()

		dt.changeRowAt(1, { status: 'approved' })

		expect(dt.dtData.value[1]).toEqual({
			id: 2,
			name: 'Grace',
			status: 'approved'
		})
	})

	it('ignores an index that no longer holds a row', async () => {
		const dt = await table()

		// The index was taken before something else removed the row, or before a reload
		// returned a shorter page. Writing past the end appends a row made of the patch alone.
		dt.changeRowAt(9, { status: 'approved' })

		expect(dt.dtData.value).toHaveLength(2)
	})
})

describe('adding and removing rows', () => {
	it('inserts at the position given', async () => {
		const dt = await table()

		dt.insertRowAt(0, {
			id: 3,
			name: 'Katherine'
		})

		expect(dt.dtData.value.map(row => row.id)).toEqual([
			3, 1, 2
		])
	})

	it('removes the row at the index given', async () => {
		const dt = await table()

		dt.removeRowAt(0)

		expect(dt.dtData.value.map(row => row.id)).toEqual([ 2 ])
	})
})

describe('the fields beside the page', () => {
	it('merges into what the last response carried', async () => {
		const { route } = createRoute()
		const { client } = createClient(async () => page(rows(), 2, {
			totals: {
				balance: 10,
				pending: 3
			}
		}))
		const dt = useDatatable<Record_>(route, {}, 'id', { client })

		await flush()

		dt.updateExtra({ totals: { balance: 12 } })

		expect(dt.dtExtra.value).toEqual({ totals: { balance: 12 } })
	})
})
