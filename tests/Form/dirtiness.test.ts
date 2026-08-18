import {
	describe, expect, it
} from 'vitest'
import {
	effect, nextTick
} from 'vue'
import useForm, { Form } from '../../src/form'
import { createClient } from '../support/client'

/**
 * Dirtiness is a deep comparison between the baseline and the live fields, and it is read on
 * every re-render through `isDirty`. Anything the comparison gets wrong is therefore not a
 * once-per-submit problem: it is wrong continuously, either pinning a button that should be
 * live or leaving one enabled over changes nobody can save.
 */
describe('a field that points back at itself', () => {
	const circular = () => {
		const node: Record<string, unknown> = { name: 'root' }

		// A shape a component tree produces on its own: a child holding a reference to its
		// parent. Nothing rejects it on the way in, so the comparison has to survive it.
		node.self = node

		return node
	}

	it('does not blow the stack when dirtiness is read', () => {
		const { client } = createClient()
		const form = useForm({ node: circular() }, { client })

		expect(form.isDirty).toBe(false)
	})

	it('still notices a change beside the cycle', () => {
		const { client } = createClient()
		const form = useForm({ node: circular() }, { client })

		form.node.name = 'renamed'

		expect(form.isDirty).toBe(true)
	})

	it('survives a cycle that closes through two objects', () => {
		const { client } = createClient()
		const left: Record<string, unknown> = { side: 'left' }
		const right: Record<string, unknown> = { side: 'right' }

		left.other = right
		right.other = left

		const form = useForm({ left }, { client })

		expect(form.isDirty).toBe(false)
	})
})

describe('a NaN field', () => {
	it('is not dirty while nobody has touched it', () => {
		const { client } = createClient()
		const form = useForm({ score: NaN }, { client })

		expect(form.isDirty).toBe(false)
	})

	it('is not dirty when nested inside an object field', () => {
		const { client } = createClient()
		const form = useForm({ bounds: { min: NaN } }, { client })

		expect(form.isDirty).toBe(false)
	})

	it('reads as dirty once it holds a number', () => {
		const { client } = createClient()
		const form = useForm({ score: NaN }, { client })

		form.score = 0

		expect(form.isDirty).toBe(true)
	})
})

/**
 * A `Date` carries its value where the structural walk cannot see it — it has no own enumerable
 * keys — so a comparison that only asks whether *both* sides are dates falls through to that walk
 * and finds two empty key lists, which is how a date and a bare object come to read as equal.
 */
describe('a date against something that is not one', () => {
	it('is dirty once the date is replaced by a plain object', () => {
		const { client } = createClient()
		const form = useForm({ when: new Date('2020-01-02') }, { client })

		form.when = {} as unknown as Date

		expect(form.isDirty).toBe(true)
	})

	it('is dirty once a plain object is replaced by a date', () => {
		const { client } = createClient()
		const form = useForm({ when: {} }, { client })

		form.when = new Date('2020-01-02') as unknown as object

		expect(form.isDirty).toBe(true)
	})
})

describe('an array against an object', () => {
	it('does not mistake an object with index keys for the array it replaced', () => {
		const { client } = createClient()
		const form = useForm({ tags: [ 'a' ] }, { client })

		form.tags = { 0: 'a' } as unknown as string[]

		expect(form.isDirty).toBe(true)
	})

	it('does not mistake an array for the object it replaced', () => {
		const { client } = createClient()
		const form = useForm({ tags: { 0: 'a' } }, { client })

		form.tags = [ 'a' ] as unknown as { 0: string }

		expect(form.isDirty).toBe(true)
	})

	it('still compares two arrays by their contents', () => {
		const { client } = createClient()
		const form = useForm({
			tags: [
				'a', 'b'
			]
		}, { client })

		form.tags = [
			'a', 'b'
		]
		expect(form.isDirty).toBe(false)

		form.tags = [
			'b', 'a'
		]
		expect(form.isDirty).toBe(true)
	})
})

/**
 * `isDirty` is only as live as the dependencies the comparison happens to read. A watcher on it
 * has to see the write itself — not the next unrelated render — or a button bound to it stays
 * wrong until something else disturbs the component. When dirtiness appears to lag behind an
 * input, this is the half to rule out first: it means the write reached the field, and the delay
 * is in whatever performed it.
 */
describe('dirtiness tracks the write, not the render', () => {
	it('re-runs a watcher on the write that changes the answer', async () => {
		const { client } = createClient()
		const form = useForm({
			name: '',
			icon: ''
		}, { client })

		const seen: boolean[] = []

		effect(() => {
			seen.push(form.isDirty)
		})

		for (const value of [
			'a', 'ab', 'abc'
		]) {
			form.name = value

			await nextTick()

			expect(form.isDirty).toBe(true)
		}

		// The writes after the first leave the answer where it already was, and a watcher is
		// not re-run for a value that did not move — which is what caching the answer buys
		// over recomputing it: the comparison is what changed, not what anyone can observe.
		expect(seen).toEqual([
			false, true
		])
	})

	it('re-runs a watcher on a write nested inside a field', async () => {
		const { client } = createClient()
		const form = useForm({ profile: { name: '' } }, { client })

		const seen: boolean[] = []

		effect(() => {
			seen.push(form.isDirty)
		})

		form.profile.name = 'a'

		await nextTick()

		expect(seen).toEqual([
			false, true
		])
	})

	it('goes back to clean on the write that restores the original value', async () => {
		const { client } = createClient()
		const form = useForm({ name: 'Ada' }, { client })

		const seen: boolean[] = []

		effect(() => {
			seen.push(form.isDirty)
		})

		form.name = 'Grace'
		await nextTick()

		form.name = 'Ada'
		await nextTick()

		expect(seen).toEqual([
			false, true, false
		])
	})
})

/**
 * The comparison walks every field, and `isDirty` is read on every re-render of every component
 * bound to it, so the answer is cached against the reactive values that produced it and computed
 * again only when one of them moves. A cache is worth no more than its invalidation: one that
 * fills and never empties freezes dirtiness at whatever it happened to be the first time anything
 * asked, which is a worse failure than the cost it was saving.
 */
describe('the dirtiness answer', () => {
	/**
	 * Counts the comparisons actually performed, by standing in front of the assembly of live
	 * values each one starts with. An own property shadows the method on the prototype, which is
	 * where the comparison reaches either way.
	 */
	const countComparisons = (form: { data(): unknown }) => {
		let count = 0
		const assemble = form.data.bind(form)

		form.data = () => {
			count++

			return assemble()
		}

		return () => count
	}

	it('is computed once while nothing has changed', () => {
		const { client } = createClient()
		const form = useForm({ name: 'Ada' }, { client })
		const comparisons = countComparisons(form)

		expect(form.isDirty).toBe(false)
		expect(form.isDirty).toBe(false)
		expect(form.isDirty).toBe(false)

		expect(comparisons()).toBe(1)
	})

	it('is computed again after a write to a field', () => {
		const { client } = createClient()
		const form = useForm({ name: 'Ada' }, { client })
		const comparisons = countComparisons(form)

		expect(form.isDirty).toBe(false)

		form.name = 'Grace'

		expect(form.isDirty).toBe(true)
		expect(comparisons()).toBe(2)
	})

	/**
	 * The one a cache built over the unwrapped instance would fail: a raw field read registers
	 * no dependency, so nothing beneath a field would ever invalidate it.
	 */
	it('is computed again after a write nested inside a field', () => {
		const { client } = createClient()
		const form = useForm({ profile: { name: 'Ada' } }, { client })

		expect(form.isDirty).toBe(false)

		form.profile.name = 'Grace'

		expect(form.isDirty).toBe(true)
	})

	it('follows the baseline a successful submit re-takes', async () => {
		const { client } = createClient()
		const form = useForm({ name: 'Ada' }, { client })

		form.name = 'Grace'

		expect(form.isDirty).toBe(true)

		await form.post('/people').promise

		expect(form.isDirty).toBe(false)
	})

	it('follows the baseline reset() restores', () => {
		const { client } = createClient()
		const form = useForm({ name: 'Ada' }, { client })

		form.name = 'Grace'

		expect(form.isDirty).toBe(true)

		form.reset()

		expect(form.isDirty).toBe(false)
	})

	/**
	 * A form built without `useForm` is not inside a reactive proxy, so there is nothing to
	 * invalidate a cache and no cache is installed: every read compares. Caching one of these
	 * against reads that notify nobody is exactly how dirtiness would freeze.
	 */
	it('is computed on every read of a form built without useForm', () => {
		const form = new Form({ name: 'Ada' }) as Form<{ name: string }> & { name: string }
		const comparisons = countComparisons(form)

		expect(form.isDirty).toBe(false)

		form.name = 'Grace'

		expect(form.isDirty).toBe(true)
		expect(comparisons()).toBe(2)
	})
})
