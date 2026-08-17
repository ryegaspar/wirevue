import {
	afterEach, describe, expect, it, vi
} from 'vitest'
import {
	createClient, httpError
} from '../support/client'
import { setFormErrorHandler } from '../../src/form/reporting'
import useForm from '../../src/form'

/** Resolves once every pending microtask has run. */
const nextTask = () => new Promise<void>(resolve => setTimeout(resolve))

afterEach(() => {
	// The handler is module state, so a test that installs one and leaves it there decides the
	// behaviour of every test that runs after it.
	setFormErrorHandler(null)

	vi.restoreAllMocks()
})

/**
 * Faults the package would otherwise only write to the console — a failure nobody attached a
 * handler to, and a handler that threw — are offered to the host first, so they can reach
 * whatever the application reports errors with rather than a console someone has to be
 * watching.
 */
describe('the error handler', () => {
	it('receives a failure that no onFailure handler is watching', async () => {
		const handled = vi.fn()
		const logged = vi.spyOn(console, 'error').mockImplementation(() => {})

		setFormErrorHandler(handled)

		const { client } = createClient(async () => {
			throw httpError(500)
		})
		const form = useForm({ name: 'Ada' }, { client })

		await form.post('/users').promise.catch(() => {})
		await nextTask()

		expect(handled).toHaveBeenCalledOnce()
		expect(handled.mock.calls[0][0]).toMatchObject({
			kind: 'unwatched-failure',
			cause: expect.objectContaining({ status: 500 })
		})

		// The point of installing one is to decide where these go, so the package stops
		// deciding for the host the moment it has an answer.
		expect(logged).not.toHaveBeenCalled()
	})

	it('receives the error a chained handler threw', async () => {
		const handled = vi.fn()
		const blewUp = new Error('handler blew up')

		vi.spyOn(console, 'error').mockImplementation(() => {})
		setFormErrorHandler(handled)

		const { client } = createClient()
		const form = useForm({ name: 'Ada' }, { client })

		await form.post('/users')
			.onSuccess(() => {
				throw blewUp
			})
			.promise

		await nextTask()

		expect(handled).toHaveBeenCalledOnce()
		expect(handled.mock.calls[0][0]).toMatchObject({
			kind: 'handler-threw',
			cause: blewUp
		})
	})

	it('is not told about a submit that was dropped for one already in flight', async () => {
		const handled = vi.fn()

		setFormErrorHandler(handled)

		const { client } = createClient()
		const form = useForm({ name: 'Ada' }, { client })

		form.post('/users')

		await form.post('/users').promise.catch(() => {})
		await nextTask()

		expect(handled).not.toHaveBeenCalled()
	})

	it('can be uninstalled, which puts the reports back on the console', async () => {
		const handled = vi.fn()
		const logged = vi.spyOn(console, 'error').mockImplementation(() => {})

		setFormErrorHandler(handled)
		setFormErrorHandler(null)

		const { client } = createClient(async () => {
			throw httpError(500)
		})
		const form = useForm({ name: 'Ada' }, { client })

		await form.post('/users').promise.catch(() => {})
		await nextTask()

		expect(handled).not.toHaveBeenCalled()
		expect(logged).toHaveBeenCalled()
	})

	it('silences the console when it is installed to do nothing', async () => {
		const logged = vi.spyOn(console, 'error').mockImplementation(() => {})

		setFormErrorHandler(() => {})

		const { client } = createClient(async () => {
			throw httpError(500)
		})
		const form = useForm({ name: 'Ada' }, { client })

		await form.post('/users').promise.catch(() => {})
		await nextTask()

		expect(logged).not.toHaveBeenCalled()
	})

	/**
	 * The handler is host code and can fail like any other. It runs from a `catch` reached by
	 * a promise callback nobody holds, so a throw escaping it would surface as an unhandled
	 * rejection naming this package, and the fault it was called about would be gone.
	 */
	it('cannot take down the report it was called about by throwing', async () => {
		const blewUp = new Error('handler blew up')
		const logged = vi.spyOn(console, 'error').mockImplementation(() => {})

		setFormErrorHandler(() => {
			throw new Error('the error handler itself is broken')
		})

		const { client } = createClient()
		const form = useForm({ name: 'Ada' }, { client })
		const onFinally = vi.fn()

		await form.post('/users')
			.onSuccess(() => {
				throw blewUp
			})
			.onFinally(onFinally)
			.promise

		await nextTask()

		expect(logged).toHaveBeenCalledWith(expect.any(String), blewUp)
		expect(onFinally).toHaveBeenCalledOnce()
	})
})
