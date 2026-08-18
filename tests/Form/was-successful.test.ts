import {
	createClient, httpError
} from '../support/client'
import {
	describe, expect, it
} from 'vitest'
import {
	effect, nextTick
} from 'vue'
import useForm from '../../src/form'

/** A client whose response the test releases by hand, so a submit can be held in flight. */
function heldClient() {
	let release!: () => void

	const held = new Promise<void>(resolve => {
		release = resolve
	})

	const {
		client, calls
	} = createClient(async () => {
		await held

		return { data: {} }
	})

	return {
		client,
		calls,
		release
	}
}

/**
 * Whether the last submit succeeded, as a value a template can bind to. `onSuccess` is the place
 * to *act* on a success; this is the place to render one, which a handler cannot do without a
 * call site keeping the same flag by hand beside every submit it writes.
 */
describe('wasSuccessful', () => {
	it('is false before anything has been submitted', () => {
		const { client } = createClient()
		const form = useForm({ name: 'Ada' }, { client })

		expect(form.wasSuccessful).toBe(false)
	})

	it('is true once a submit has succeeded', async () => {
		const { client } = createClient()
		const form = useForm({ name: 'Ada' }, { client })

		await form.post('/users').promise

		expect(form.wasSuccessful).toBe(true)
	})

	it('is false after a validation failure', async () => {
		const { client } = createClient(async () => {
			throw httpError(422, { errors: { name: [ 'Required.' ] } })
		})
		const form = useForm({ name: 'Ada' }, { client })

		await form.post('/users').promise.catch(() => {})

		expect(form.wasSuccessful).toBe(false)
	})

	it('is false again after a submit that failed', async () => {
		let fail = false

		const { client } = createClient(async () => {
			if (fail) {
				throw httpError(500)
			}

			return { data: {} }
		})
		const form = useForm({ name: 'Ada' }, { client })

		await form.post('/users').promise

		fail = true

		await form.post('/users').promise.catch(() => {})

		expect(form.wasSuccessful).toBe(false)
	})

	it('clears as the next submit starts rather than when it lands', async () => {
		const {
			client, release
		} = heldClient()
		const form = useForm({ name: 'Ada' }, { client })

		const first = form.post('/users')

		release()

		await first.promise

		expect(form.wasSuccessful).toBe(true)

		const second = form.post('/users')

		// Read before the response can land: a badge bound to this has to come down when the
		// user submits again, not a round trip later while the form claims the last answer.
		expect(form.wasSuccessful).toBe(false)

		await second.promise

		expect(form.wasSuccessful).toBe(true)
	})

	it('is set even when the submit reset the form on its way out', async () => {
		const { client } = createClient()
		const form = useForm({ name: 'Ada' }, { client })

		form.name = 'Grace'

		await form.post('/users', { resetAfterSuccess: true }).promise

		expect(form.name).toBe('Ada')
		expect(form.wasSuccessful).toBe(true)
	})

	it('is cleared by reset', async () => {
		const { client } = createClient()
		const form = useForm({ name: 'Ada' }, { client })

		await form.post('/users').promise

		form.reset()

		expect(form.wasSuccessful).toBe(false)
	})

	it('is not set while the submit is still in flight', async () => {
		const {
			client, release
		} = heldClient()
		const form = useForm({ name: 'Ada' }, { client })

		const request = form.post('/users')

		expect(form.processing).toBe(true)
		expect(form.wasSuccessful).toBe(false)

		release()

		await request.promise

		expect(form.wasSuccessful).toBe(true)
	})

	it('re-runs an effect when it changes', async () => {
		const { client } = createClient()
		const form = useForm({ name: 'Ada' }, { client })
		const seen: boolean[] = []

		effect(() => {
			seen.push(form.wasSuccessful)
		})

		await form.post('/users').promise
		await nextTick()

		expect(seen).toEqual([
			false, true
		])
	})
})
