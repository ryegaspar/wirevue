import {
	describe, expect, it
} from 'vitest'
import {
	effect, nextTick
} from 'vue'
import { createClient } from '../support/client'
import useForm from '../../src/Form'

/**
 * Dirtiness is a deep comparison between the baseline and the live fields, and it is read on
 * every re-render through `is_dirty`. Anything the comparison gets wrong is therefore not a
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

		expect(form.is_dirty).toBe(false)
	})

	it('still notices a change beside the cycle', () => {
		const { client } = createClient()
		const form = useForm({ node: circular() }, { client })

		form.node.name = 'renamed'

		expect(form.is_dirty).toBe(true)
	})

	it('survives a cycle that closes through two objects', () => {
		const { client } = createClient()
		const left: Record<string, unknown> = { side: 'left' }
		const right: Record<string, unknown> = { side: 'right' }

		left.other = right
		right.other = left

		const form = useForm({ left }, { client })

		expect(form.is_dirty).toBe(false)
	})
})

describe('a NaN field', () => {
	it('is not dirty while nobody has touched it', () => {
		const { client } = createClient()
		const form = useForm({ score: NaN }, { client })

		expect(form.is_dirty).toBe(false)
	})

	it('is not dirty when nested inside an object field', () => {
		const { client } = createClient()
		const form = useForm({ bounds: { min: NaN } }, { client })

		expect(form.is_dirty).toBe(false)
	})

	it('reads as dirty once it holds a number', () => {
		const { client } = createClient()
		const form = useForm({ score: NaN }, { client })

		form.score = 0

		expect(form.is_dirty).toBe(true)
	})
})

describe('an array against an object', () => {
	it('does not mistake an object with index keys for the array it replaced', () => {
		const { client } = createClient()
		const form = useForm({ tags: [ 'a' ] }, { client })

		form.tags = { 0: 'a' } as unknown as string[]

		expect(form.is_dirty).toBe(true)
	})

	it('does not mistake an array for the object it replaced', () => {
		const { client } = createClient()
		const form = useForm({ tags: { 0: 'a' } }, { client })

		form.tags = [ 'a' ] as unknown as { 0: string }

		expect(form.is_dirty).toBe(true)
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
		expect(form.is_dirty).toBe(false)

		form.tags = [
			'b', 'a'
		]
		expect(form.is_dirty).toBe(true)
	})
})

/**
 * `is_dirty` is a plain getter, so it is only as live as the dependencies the comparison
 * happens to read. A watcher on it has to re-run on the write itself — not on the next
 * unrelated render — or a button bound to it stays wrong until something else disturbs the
 * component. When dirtiness appears to lag behind an input, this is the half to rule out
 * first: it means the write reached the field, and the delay is in whatever performed it.
 */
describe('dirtiness tracks the write, not the render', () => {
	it('re-runs a watcher on every write to a field', async () => {
		const { client } = createClient()
		const form = useForm({
			name: '',
			icon: ''
		}, { client })

		const seen: boolean[] = []

		effect(() => {
			seen.push(form.is_dirty)
		})

		for (const value of [
			'a', 'ab', 'abc'
		]) {
			form.name = value

			await nextTick()
		}

		expect(seen).toEqual([
			false, true, true, true
		])
	})

	it('re-runs a watcher on a write nested inside a field', async () => {
		const { client } = createClient()
		const form = useForm({ profile: { name: '' } }, { client })

		const seen: boolean[] = []

		effect(() => {
			seen.push(form.is_dirty)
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
			seen.push(form.is_dirty)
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
