import {
	createClient, httpError
} from '../support/client'
import {
	describe, expect, it
} from 'vitest'
import useForm, { FormError } from '../../src/form'

/** The `FormError` a submit rejected with, whichever outcome it routed to. */
async function errorFrom(reject: () => Promise<never>): Promise<FormError> {
	const { client } = createClient(reject)
	const form = useForm({ email: 'ada@example.com' }, { client })

	let caught: FormError | undefined

	await form.post('/users')
		.onFailure(error => {
			caught = error
		})
		.promise
		.catch(() => {})

	if (!caught) {
		throw new Error('the submit did not fail')
	}

	return caught
}

/**
 * Every rejection a submit produces is a `FormError`, and a call site is entitled to recognise
 * it as one. `instanceof` is the check they will reach for, so it has to hold however the
 * package was compiled on the way to them.
 */
describe('the error a failed submit rejects with', () => {
	it('is a FormError, and an Error', async () => {
		const error = await errorFrom(async () => {
			throw httpError(500, { message: 'Server error.' })
		})

		expect(error).toBeInstanceOf(FormError)
		expect(error).toBeInstanceOf(Error)
		expect(error.name).toBe('FormError')
	})

	it('carries the rejection it was built from as its cause', async () => {
		const original = httpError(500, { message: 'Server error.' })

		const error = await errorFrom(async () => {
			throw original
		})

		expect(error.cause).toBe(original)
	})

	it('carries the response, for anything the named fields do not cover', async () => {
		const error = await errorFrom(async () => {
			throw httpError(409, { message: 'Already booked.' })
		})

		expect(error.status).toBe(409)
		expect(error.message).toBe('Already booked.')
		expect(error.response).toMatchObject({
			status: 409,
			data: { message: 'Already booked.' }
		})
	})

	it('reports a request that never reached the server without a response', async () => {
		const error = await errorFrom(async () => {
			throw new Error('Network Error')
		})

		expect(error.status).toBe(0)
		expect(error.data).toEqual({})
		expect(error.response).toBeUndefined()
		expect(error.message).toBe('Network Error')
	})
})
