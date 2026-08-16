import {
	createClient, httpError
} from '../support/client'
import {
	describe, expect, it
} from 'vitest'
import Errors from '../../src/Errors'
import useForm from '../../src/Form'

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
