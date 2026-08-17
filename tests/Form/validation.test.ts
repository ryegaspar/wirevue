import {
	createClient, httpError
} from '../support/client'
import {
	describe, expect, it, vi
} from 'vitest'
import useForm from '../../src/form'

/**
 * A 422 routes to `onValidation` only when it carries field errors to record. One that does
 * not — an empty bag, or something that is not a bag at all — has nothing to render against an
 * input, so routing it there produces a submit that fails silently: no field is marked, and the
 * handler that would have shown the message was never called.
 */
describe('a 422 with nothing to record', () => {
	const emptyBag = async () => {
		throw httpError(422, {
			message: 'The given data was invalid.',
			errors: {}
		})
	}

	it('routes to onFailure rather than onValidation', async () => {
		const { client } = createClient(emptyBag)
		const form = useForm({ email: 'ada@example.com' }, { client })
		const onValidation = vi.fn()
		const onFailure = vi.fn()

		await form.post('/users')
			.onValidation(onValidation)
			.onFailure(onFailure)
			.promise
			.catch(() => {})

		expect(onFailure).toHaveBeenCalledOnce()
		expect(onValidation).not.toHaveBeenCalled()
	})

	it('carries the response message, so the caller has something to show', async () => {
		const { client } = createClient(emptyBag)
		const form = useForm({ email: 'ada@example.com' }, { client })
		const onFailure = vi.fn()

		await form.post('/users').onFailure(onFailure).promise.catch(() => {})

		expect(onFailure.mock.calls[0][0]).toMatchObject({
			status: 422,
			isValidation: false,
			message: 'The given data was invalid.'
		})
	})

	it('marks no field as being at fault', async () => {
		const { client } = createClient(emptyBag)
		const form = useForm({ email: 'ada@example.com' }, { client })

		await form.post('/users').onFailure(() => {}).promise.catch(() => {})

		expect(form.errors.any()).toBe(false)
		expect(form.errors.email).toBeUndefined()
	})

	it('treats an errors key that is not a bag of fields as a failure', async () => {
		const { client } = createClient(async () => {
			throw httpError(422, {
				message: 'Rejected.',
				errors: 'not a bag'
			})
		})
		const form = useForm({ email: 'ada@example.com' }, { client })
		const onValidation = vi.fn()
		const onFailure = vi.fn()

		await form.post('/users')
			.onValidation(onValidation)
			.onFailure(onFailure)
			.promise
			.catch(() => {})

		expect(onFailure).toHaveBeenCalledOnce()
		expect(onValidation).not.toHaveBeenCalled()
	})

	it('treats a bag whose every field carries no message as a failure', async () => {
		const { client } = createClient(async () => {
			throw httpError(422, {
				message: 'The given data was invalid.',
				errors: { email: [] }
			})
		})
		const form = useForm({ email: 'ada@example.com' }, { client })
		const onValidation = vi.fn()
		const onFailure = vi.fn()

		await form.post('/users')
			.onValidation(onValidation)
			.onFailure(onFailure)
			.promise
			.catch(() => {})

		expect(onFailure).toHaveBeenCalledOnce()
		expect(onValidation).not.toHaveBeenCalled()
		expect(onFailure.mock.calls[0][0]).toMatchObject({
			status: 422,
			isValidation: false,
			message: 'The given data was invalid.'
		})
		expect(form.errors.any()).toBe(false)
	})

	it('still routes a bag to onValidation when one of its fields has a message', async () => {
		const { client } = createClient(async () => {
			throw httpError(422, {
				errors: {
					email: [],
					name: [ 'The name is required.' ]
				}
			})
		})
		const form = useForm({
			email: 'ada@example.com',
			name: ''
		}, { client })
		const onValidation = vi.fn()
		const onFailure = vi.fn()

		await form.post('/users')
			.onValidation(onValidation)
			.onFailure(onFailure)
			.promise
			.catch(() => {})

		expect(onValidation).toHaveBeenCalledOnce()
		expect(onFailure).not.toHaveBeenCalled()
		expect(form.errors.name).toBe('The name is required.')
		expect(form.errors.email).toBeUndefined()
	})

	it('still routes a populated bag to onValidation', async () => {
		const { client } = createClient(async () => {
			throw httpError(422, { errors: { email: [ 'The email is invalid.' ] } })
		})
		const form = useForm({ email: 'nope' }, { client })
		const onValidation = vi.fn()
		const onFailure = vi.fn()

		await form.post('/users')
			.onValidation(onValidation)
			.onFailure(onFailure)
			.promise
			.catch(() => {})

		expect(onValidation).toHaveBeenCalledOnce()
		expect(onFailure).not.toHaveBeenCalled()
		expect(form.errors.email).toBe('The email is invalid.')
	})
})
