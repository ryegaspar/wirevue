import {
	afterEach, beforeEach, describe, expect, it, vi
} from 'vitest'
import {
	createRoute, flush, page
} from '../support/datatable'
import { createClient } from '../support/client'
import useDatatable from '../../src/datatable'

interface Record_ {
	id: number
	name: string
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

async function table() {
	const { route } = createRoute()
	const { client } = createClient(async () => page(rows()))
	const dt = useDatatable<Record_>(route, {}, 'id', { client })

	// The opening load runs on real timers, so it has to settle before they are replaced.
	await flush()

	vi.useFakeTimers()

	return dt
}

/**
 * Effects are class names and a timer, and the animations behind the names belong to the
 * consuming application's stylesheet. What this module owns is therefore only which names a row
 * carries and for how long — a class pulled off early cuts an animation short, and one never
 * pulled off leaves every row that was ever touched still marked.
 */
describe('a row that changed', () => {
	afterEach(() => {
		vi.useRealTimers()
	})

	it('is marked, and stops being marked once the animation has had its time', async () => {
		const dt = await table()

		dt.changeRowAt(0, { name: 'Ada L' })

		expect(dt.dtAnimatedRowClass(dt.dtData.value[0] as any)).toContain('row-glow')

		vi.advanceTimersByTime(2000)

		expect(dt.dtAnimatedRowClass(dt.dtData.value[0] as any)).not.toContain('row-glow')
	})

	it('is left unmarked when the call site asks for the edit without one', async () => {
		const dt = await table()

		dt.changeRowAt(0, { name: 'Ada L' }, false)

		expect(dt.rowEffectClass(dt.dtData.value[0] as any)).toEqual([])
	})

	it('marks a row inserted with an animation, and one inserted without it does not', async () => {
		const dt = await table()

		dt.insertRowAt(0, {
			id: 3,
			name: 'Katherine'
		}, true)
		dt.insertRowAt(3, {
			id: 4,
			name: 'Dorothy'
		})

		expect(dt.rowEffectClass(dt.dtData.value[0] as any)).toContain('row-glow')
		expect(dt.rowEffectClass(dt.dtData.value[3] as any)).toEqual([])
	})
})

describe('a row flashed by severity', () => {
	afterEach(() => {
		vi.useRealTimers()
	})

	it('carries the class for that severity and nothing else', async () => {
		const dt = await table()

		dt.flashRowAt(1, 'danger')

		expect(dt.rowEffectClass(dt.dtData.value[1] as any)).toEqual([ 'row-flash-danger' ])
		expect(dt.rowEffectClass(dt.dtData.value[0] as any)).toEqual([])
	})

	it('holds the class for as long as the call site asked for', async () => {
		const dt = await table()

		dt.flashRowAt(1, 'success', 1800)

		vi.advanceTimersByTime(700)

		expect(dt.rowEffectClass(dt.dtData.value[1] as any)).toContain('row-flash-success')

		vi.advanceTimersByTime(1100)

		expect(dt.rowEffectClass(dt.dtData.value[1] as any)).toEqual([])
	})
})

describe('a row removed with an animation', () => {
	afterEach(() => {
		vi.useRealTimers()
	})

	it('stays on screen, marked, until the animation has run', async () => {
		const dt = await table()

		dt.removeRowAtAnimated(0)

		expect(dt.dtData.value).toHaveLength(2)
		expect(dt.rowEffectClass(dt.dtData.value[0] as any)).toContain('row-removing')

		vi.advanceTimersByTime(380)

		expect(dt.dtData.value.map(row => row.id)).toEqual([ 2 ])
	})

	it('takes the row it was pointed at, not whatever moved into its place', async () => {
		const dt = await table()

		dt.removeRowAtAnimated(1)

		// A row arriving above the one on its way out shifts it down. The removal is scheduled
		// against the row itself, so the index going stale in the meantime costs nothing.
		dt.insertRowAt(0, {
			id: 3,
			name: 'Katherine'
		})

		vi.advanceTimersByTime(380)

		expect(dt.dtData.value.map(row => row.id)).toEqual([
			3, 1
		])
	})

	it('flashes first when asked, then goes', async () => {
		const dt = await table()

		dt.flashThenRemoveRowAt(0, 'success')

		expect(dt.rowEffectClass(dt.dtData.value[0] as any)).toEqual([ 'row-flash-success' ])

		vi.advanceTimersByTime(500)

		expect(dt.rowEffectClass(dt.dtData.value[0] as any)).toContain('row-removing')

		vi.advanceTimersByTime(380)

		expect(dt.dtData.value.map(row => row.id)).toEqual([ 2 ])
	})
})

describe('a row with no identity', () => {
	beforeEach(() => {
		vi.useFakeTimers()
	})

	afterEach(() => {
		vi.useRealTimers()
	})

	it('is left alone rather than keyed under undefined', async () => {
		const { route } = createRoute()
		const { client } = createClient(async () => page([ { name: 'Ada' } ]))
		const dt = useDatatable<Record_>(route, {}, 'id', { client })

		await vi.advanceTimersByTimeAsync(0)

		dt.flashRowAt(0, 'success')
		dt.removeRowAtAnimated(0)

		vi.advanceTimersByTime(1000)

		// Every such row shares the one key, so marking one would mark all of them, and
		// removing one would remove whichever the search found first.
		expect(dt.dtData.value).toHaveLength(1)
		expect(dt.rowEffectClass(dt.dtData.value[0] as any)).toEqual([])
	})
})
