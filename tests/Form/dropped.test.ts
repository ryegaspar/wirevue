import {
	describe, expect, it, vi
} from 'vitest'
import { createClient } from '../support/client'
import { nextTick } from 'vue'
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
 * A submit made while one is in flight is dropped, and the handle it hands back reports an
 * attempt that never happened. Nothing reached the server, so no outcome handler runs: routing
 * it to `onFailure` would have a call site showing an error and tearing down its dialog while
 * the submit that *is* in flight is still running, on nothing worse than a double-click.
 *
 * What still runs is `onFinally`, the cleanup paired with the attempt just made, and the promise
 * settles — left pending it strands anything awaiting it for the life of the page.
 */
describe('a submit dropped because one is in flight', () => {
	it('runs no outcome handler', async () => {
		const {
			client, release
		} = heldClient()
		const form = useForm({ name: 'Ada' }, { client })
		const onSuccess = vi.fn()
		const onValidation = vi.fn()
		const onFailure = vi.fn()

		form.post('/users')

		const dropped = form.post('/users')
			.onSuccess(onSuccess)
			.onValidation(onValidation)
			.onFailure(onFailure)

		release()

		await dropped.promise.catch(() => {})
		await nextTick()

		expect(onSuccess).not.toHaveBeenCalled()
		expect(onValidation).not.toHaveBeenCalled()
		expect(onFailure).not.toHaveBeenCalled()
	})

	it('runs onFinally', async () => {
		const {
			client, release
		} = heldClient()
		const form = useForm({ name: 'Ada' }, { client })
		const onFinally = vi.fn()

		form.post('/users')

		const dropped = form.post('/users').onFinally(onFinally)

		release()

		await dropped.promise.catch(() => {})
		await nextTick()

		expect(onFinally).toHaveBeenCalledOnce()
	})

	it('settles its promise rather than leaving it pending for the life of the page', async () => {
		const { client } = heldClient()
		const form = useForm({ name: 'Ada' }, { client })

		form.post('/users')

		const dropped = form.post('/users')

		const settled = await Promise.race([
			dropped.promise.then(() => 'settled', () => 'settled'),
			new Promise(resolve => setTimeout(() => resolve('pending'), 0))
		])

		expect(settled).toBe('settled')
	})

	it('is not reported as a failure nobody is watching', async () => {
		const reported = vi.spyOn(console, 'error').mockImplementation(() => {})

		const {
			client, release
		} = heldClient()
		const form = useForm({ name: 'Ada' }, { client })

		form.post('/users')

		const dropped = form.post('/users')

		release()

		await dropped.promise.catch(() => {})
		await nextTick()

		expect(reported).not.toHaveBeenCalled()

		reported.mockRestore()
	})

	it('leaves the submit already in flight to finish and report on its own', async () => {
		const {
			client, calls, release
		} = heldClient()
		const form = useForm({ name: 'Ada' }, { client })
		const onSuccess = vi.fn()

		const first = form.post('/users').onSuccess(onSuccess)

		form.post('/users').onFailure(() => {})

		release()

		await first.promise
		await nextTick()

		expect(calls).toHaveLength(1)
		expect(onSuccess).toHaveBeenCalledOnce()
		expect(form.processing).toBe(false)
	})
})
