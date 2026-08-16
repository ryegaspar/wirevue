import {
	createClient, httpError
} from '../support/client'
import {
	describe, expect, it, vi
} from 'vitest'
import useForm from '../../src/Form'

/**
 * Characterisation tests: they pin the behaviour callers depend on today, so that later
 * changes have something to fall foul of. Known-broken behaviour is deliberately not asserted
 * here — each fix brings its own failing-first test instead.
 */
describe('submitting', () => {
	it('sends the fields on the injected client', async () => {
		const {
			client, calls
		} = createClient()
		const form = useForm({
			name: 'Ada',
			email: 'ada@example.com'
		}, { client })

		await form.post('/users').promise

		expect(calls).toHaveLength(1)
		expect(calls[0].action).toBe('post')
		expect(calls[0].route).toBe('/users')
		expect(calls[0].payload).toEqual({
			name: 'Ada',
			email: 'ada@example.com'
		})
	})

	it('merges dataOverrides over the fields', async () => {
		const {
			client, calls
		} = createClient()
		const form = useForm({ name: 'Ada' }, { client })

		await form.post('/users', { dataOverrides: { name: 'Grace' } }).promise

		expect(calls[0].payload).toEqual({ name: 'Grace' })
	})

	it('resolves onSuccess with the response body', async () => {
		const { client } = createClient(async () => ({ data: { id: 7 } }))
		const form = useForm({ name: 'Ada' }, { client })
		const onSuccess = vi.fn()

		await form.post('/users').onSuccess(onSuccess).promise

		expect(onSuccess).toHaveBeenCalledWith({ id: 7 })
	})

	it('holds processing for the duration of the request', async () => {
		const { client } = createClient()
		const form = useForm({ name: 'Ada' }, { client })

		const request = form.post('/users')
		expect(form.processing).toBe(true)

		await request.promise
		expect(form.processing).toBe(false)
	})

	it('drops a submit made while one is in flight', async () => {
		const {
			client, calls
		} = createClient()
		const form = useForm({ name: 'Ada' }, { client })

		const first = form.post('/users')
		form.post('/users')

		await first.promise

		expect(calls).toHaveLength(1)
	})
})

describe('validation failures', () => {
	it('records 422 field errors and routes to onValidation', async () => {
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

		expect(form.errors.email).toBe('The email is invalid.')
		expect(onValidation).toHaveBeenCalledOnce()
		expect(onFailure).not.toHaveBeenCalled()
	})

	it('treats a 422 without field errors as a failure, not a validation error', async () => {
		const { client } = createClient(async () => {
			throw httpError(422, { message: 'That booking is already taken.' })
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

	it('clears recorded errors on the next submit', async () => {
		let fail = true
		const { client } = createClient(async () => {
			if (fail) {
				throw httpError(422, { errors: { email: [ 'The email is invalid.' ] } })
			}

			return { data: {} }
		})
		const form = useForm({ email: 'nope' }, { client })

		await form.post('/users').onValidation(() => {}).promise.catch(() => {})
		expect(form.errors.email).toBe('The email is invalid.')

		fail = false
		await form.post('/users').promise

		expect(form.errors.email).toBeUndefined()
	})
})

describe('failures', () => {
	it('carries status 0 for a request that never reached the server', async () => {
		const { client } = createClient(async () => {
			throw new Error('Network down')
		})
		const form = useForm({ name: 'Ada' }, { client })
		const onFailure = vi.fn()

		await form.post('/users').onFailure(onFailure).promise.catch(() => {})

		expect(onFailure).toHaveBeenCalledOnce()
		expect(onFailure.mock.calls[0][0]).toMatchObject({
			status: 0,
			isValidation: false,
			message: 'Network down'
		})
	})

	it('runs onFinally for every outcome', async () => {
		const { client } = createClient(async () => {
			throw httpError(500, {})
		})
		const form = useForm({ name: 'Ada' }, { client })
		const onFinally = vi.fn()

		await form.post('/users')
			.onFailure(() => {})
			.onFinally(onFinally)
			.promise
			.catch(() => {})

		expect(onFinally).toHaveBeenCalledOnce()
	})
})

describe('dirtiness', () => {
	it('reports a changed scalar field as dirty', () => {
		const { client } = createClient()
		const form = useForm({ name: 'Ada' }, { client })

		expect(form.is_dirty).toBe(false)

		form.name = 'Grace'

		expect(form.is_dirty).toBe(true)
	})

	it('takes the submitted values as the new baseline after success', async () => {
		const { client } = createClient()
		const form = useForm({ name: 'Ada' }, { client })

		form.name = 'Grace'
		await form.post('/users').promise

		expect(form.is_dirty).toBe(false)
		expect(form.name).toBe('Grace')
	})

	it('restores the defaults when resetAfterSuccess is set', async () => {
		const { client } = createClient()
		const form = useForm({ name: 'Ada' }, { client })

		form.name = 'Grace'
		await form.post('/users', { resetAfterSuccess: true }).promise

		expect(form.name).toBe('Ada')
		expect(form.is_dirty).toBe(false)
	})
})
