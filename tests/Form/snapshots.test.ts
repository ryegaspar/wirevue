import {
	describe, expect, it
} from 'vitest'
import { createClient } from '../support/client'
import useForm from '../../src/form'

/**
 * Every field the form holds exists in three places — the defaults, the dirtiness baseline and
 * the live value — and each has to be its own copy. Where two of them share an object, editing
 * the field silently edits what it is being compared against, and the form stops being able to
 * tell that anything changed.
 */
describe('field copies are independent', () => {
	it('does not write through to the object the caller passed in', () => {
		const { client } = createClient()
		const fields = { tags: [ 'a' ] }
		const form = useForm(fields, { client })

		form.tags.push('b')

		expect(fields.tags).toEqual([ 'a' ])
	})

	it('restores an array field that was mutated in place', () => {
		const { client } = createClient()
		const form = useForm({ tags: [ 'a' ] }, { client })

		form.tags.push('b')
		expect(form.is_dirty).toBe(true)

		form.reset()

		expect(form.tags).toEqual([ 'a' ])
		expect(form.is_dirty).toBe(false)
	})

	it('still tracks dirtiness after a reset', () => {
		const { client } = createClient()
		const form = useForm({ tags: [ 'a' ] }, { client })

		form.tags.push('b')
		form.reset()
		form.tags.push('c')

		expect(form.is_dirty).toBe(true)
	})

	it('keeps the defaults intact across repeated reset cycles', () => {
		const { client } = createClient()
		const form = useForm({ profile: { name: 'Ada' } }, { client })

		for (let round = 0; round < 3; round++) {
			form.profile.name = 'Grace'
			form.reset()
		}

		expect(form.profile).toEqual({ name: 'Ada' })
	})

	it('notices a change nested inside an object field', () => {
		const { client } = createClient()
		const form = useForm({ profile: { name: 'Ada' } }, { client })

		expect(form.is_dirty).toBe(false)

		form.profile.name = 'Grace'

		expect(form.is_dirty).toBe(true)
	})
})

describe('values a JSON round trip cannot carry', () => {
	it('does not report an untouched Date field as dirty', () => {
		const { client } = createClient()
		const form = useForm({ startsAt: new Date('2026-01-01T00:00:00Z') }, { client })

		expect(form.is_dirty).toBe(false)
	})

	it('keeps the baseline a real Date, not its string form', () => {
		const { client } = createClient()
		const form = useForm({ startsAt: new Date('2026-01-01T00:00:00Z') }, { client })

		expect(form.initialData.startsAt).toBeInstanceOf(Date)
	})

	it('sees a Date field change', () => {
		const { client } = createClient()
		const form = useForm({ startsAt: new Date('2026-01-01T00:00:00Z') }, { client })

		form.startsAt = new Date('2026-06-01T00:00:00Z')

		expect(form.is_dirty).toBe(true)
	})

	it('settles a Date field back to clean after a successful submit', async () => {
		const { client } = createClient()
		const form = useForm({ startsAt: new Date('2026-01-01T00:00:00Z') }, { client })

		form.startsAt = new Date('2026-06-01T00:00:00Z')
		await form.post('/bookings').promise

		expect(form.is_dirty).toBe(false)
	})
})

describe('a submit that throws before it is sent', () => {
	const unserialisable = () => {
		const {
			client, calls
		} = createClient()
		const form = useForm({ payload: {} as unknown }, { client })

		// No structured-clone representation, so building the request body throws where the
		// call site can see it rather than at the far end of a promise.
		form.payload = () => {}

		return {
			form,
			calls
		}
	}

	it('releases processing instead of stranding it', () => {
		const { form } = unserialisable()

		expect(() => form.post('/bookings')).toThrow()
		expect(form.processing).toBe(false)
	})

	it('leaves the form able to submit again', async () => {
		const {
			form, calls
		} = unserialisable()

		expect(() => form.post('/bookings')).toThrow()

		form.payload = { ok: true }
		await form.post('/bookings').promise

		expect(calls).toHaveLength(1)
	})
})
