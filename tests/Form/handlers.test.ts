import {
	describe, expect, it, vi
} from 'vitest'
import { createClient } from '../support/client'
import useForm from '../../src/Form'

/** Resolves once every pending microtask has run. */
const nextTask = () => new Promise<void>(resolve => setTimeout(resolve))

/**
 * `onFinally` is documented to run after the handler for the outcome. Handlers can be attached
 * at any point, including after the request has already come back, and the guarantee has to
 * hold for a chain that is still being written when that happens — otherwise the cleanup runs
 * against state the success handler has not set up yet.
 */
describe('handler ordering', () => {
	it('keeps the order for a chain written in one expression', async () => {
		const { client } = createClient()
		const form = useForm({ name: 'Ada' }, { client })
		const order: string[] = []

		await form.post('/users')
			.onFinally(() => order.push('finally'))
			.onSuccess(() => order.push('success'))
			.promise

		await nextTask()

		expect(order).toEqual([
			'success', 'finally'
		])
	})

	it('waits for a handler attached in the same block once already settled', async () => {
		const { client } = createClient()
		const form = useForm({ name: 'Ada' }, { client })
		const order: string[] = []

		const request = form.post('/users')

		await request.promise

		request.onFinally(() => order.push('finally'))
		request.onSuccess(() => order.push('success'))

		await nextTask()

		expect(order).toEqual([
			'success', 'finally'
		])
	})

	it('waits for a handler attached after an onFinally that was chained before the outcome', async () => {
		const { client } = createClient()
		const form = useForm({ name: 'Ada' }, { client })
		const order: string[] = []

		const request = form.post('/users').onFinally(() => order.push('finally'))

		await request.promise

		request.onSuccess(() => order.push('success'))

		await nextTask()

		expect(order).toEqual([
			'success', 'finally'
		])
	})

	it('runs onFinally even when no handler for the outcome is ever attached', async () => {
		const { client } = createClient()
		const form = useForm({ name: 'Ada' }, { client })
		const onFinally = vi.fn()

		await form.post('/users').onFinally(onFinally).promise

		await nextTask()

		expect(onFinally).toHaveBeenCalledOnce()
	})
})

/**
 * A handler that throws is a fault in call-site code, not in the request. It must not take the
 * rest of the chain down with it: an `onSuccess` that fails would otherwise skip the
 * `onFinally` that closes the dialog, leaving the interface stuck on a request that succeeded.
 */
describe('a handler that throws', () => {
	it('still runs the handlers queued behind it', async () => {
		const { client } = createClient()
		const form = useForm({ name: 'Ada' }, { client })
		const second = vi.fn()
		const onFinally = vi.fn()

		vi.spyOn(console, 'error').mockImplementation(() => {})

		await form.post('/users')
			.onSuccess(() => {
				throw new Error('handler blew up')
			})
			.onSuccess(second)
			.onFinally(onFinally)
			.promise

		await nextTask()

		expect(second).toHaveBeenCalledOnce()
		expect(onFinally).toHaveBeenCalledOnce()

		vi.restoreAllMocks()
	})

	it('reports the error rather than losing it on a promise nobody holds', async () => {
		const { client } = createClient()
		const form = useForm({ name: 'Ada' }, { client })
		const blewUp = new Error('handler blew up')
		const reported = vi.spyOn(console, 'error').mockImplementation(() => {})

		await form.post('/users')
			.onSuccess(() => {
				throw blewUp
			})
			.promise

		await nextTask()

		expect(reported).toHaveBeenCalledWith(expect.any(String), blewUp)

		vi.restoreAllMocks()
	})
})
