import {
	createClient, httpError
} from '../support/client'
import {
	describe, expect, it
} from 'vitest'
import {
	effect, nextTick
} from 'vue'
import useForm, { Errors } from '../../src/form'

/**
 * Laravel sends each field an array of messages, but the same shape is not guaranteed by
 * everything that answers a request: a hand-rolled error response, or a package that formats
 * its own, may send one message per field as a plain string. Indexing straight into it takes
 * the first character, which renders under the input as a single letter.
 */
describe('recording a field error', () => {
	it('takes the whole message when a field carries a plain string', () => {
		const errors = new Errors()

		errors.record({ email: 'The email is invalid.' })

		expect(errors.get('email')).toBe('The email is invalid.')
	})

	it('takes the first message when a field carries an array', () => {
		const errors = new Errors()

		errors.record({
			email: [
				'The email is invalid.', 'The email is already taken.'
			]
		})

		expect(errors.get('email')).toBe('The email is invalid.')
	})

	it('handles both shapes arriving in the same bag', () => {
		const errors = new Errors()

		errors.record({
			email: 'The email is invalid.',
			name: [ 'The name is required.' ]
		})

		expect(errors.all()).toEqual({
			email: 'The email is invalid.',
			name: 'The name is required.'
		})
	})

	it('does not claim a field is at fault when its messages are empty', () => {
		const errors = new Errors()

		errors.record({ email: [] })

		expect(errors.get('email')).toBeUndefined()
		expect(errors.any()).toBe(false)
	})

	it('surfaces a string message through the form that recorded it', async () => {
		const { client } = createClient(async () => {
			throw httpError(422, { errors: { email: 'The email is invalid.' } })
		})
		const form = useForm({ email: 'nope' }, { client })

		await form.post('/users').onValidation(() => {}).promise.catch(() => {})

		expect(form.errors.email).toBe('The email is invalid.')
	})
})

/**
 * The messages a template reads are the messages, and there is nothing kept beside them. A
 * second copy answers the same question differently the moment anything writes a message
 * without going through `record()` — leaving a message rendering under an input while `any()`
 * reports the form is fine, or the reverse.
 */
describe('a message written straight onto errors', () => {
	it('counts as a recorded failure', () => {
		const form = useForm({ email: '' })

		form.errors.email = 'Pick another.'

		expect(form.errors.any()).toBe(true)
	})

	it('is enumerated with the rest', () => {
		const form = useForm({
			email: '',
			name: ''
		})

		form.errors.record({ name: [ 'The name is required.' ] })
		form.errors.email = 'Pick another.'

		expect(form.errors.all()).toEqual({
			name: 'The name is required.',
			email: 'Pick another.'
		})
	})

	it('is read back by get', () => {
		const form = useForm({ email: '' })

		form.errors.email = 'Pick another.'

		expect(form.errors.get('email')).toBe('Pick another.')
	})

	it('is discarded by clear, along with everything else', () => {
		const form = useForm({ email: '' })

		form.errors.email = 'Pick another.'
		form.errors.clear()

		expect(form.errors.email).toBeUndefined()
		expect(form.errors.any()).toBe(false)
		expect(form.errors.all()).toEqual({})
	})
})

/**
 * `any()` counts the properties rather than reading one, and a property being added is a
 * different notification from a property changing. A summary bound to it — an error banner, a
 * disabled Save — has to re-run when the first message lands and again when it is cleared, or
 * it states the opposite of what the inputs beneath it are showing.
 */
describe('a watcher on any()', () => {
	it('re-runs when a message is recorded and when it is cleared', async () => {
		const form = useForm({ email: '' })

		const seen: boolean[] = []

		effect(() => {
			seen.push(form.errors.any())
		})

		form.errors.record({ email: [ 'The email is invalid.' ] })

		await nextTick()

		form.errors.clear()

		await nextTick()

		expect(seen).toEqual([
			false, true, false
		])
	})
})
