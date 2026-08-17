import {
	configOf, createClient
} from '../support/client'
import {
	describe, expect, it
} from 'vitest'
import type { RecordedCall } from '../support/client'
import useForm from '../../src/form'

const verbs = [
	'get', 'post', 'put', 'patch', 'delete'
] as const

/**
 * Laravel decides between a JSON body and a redirect from what the request asked for, so a
 * submit that does not say it wants JSON can be answered with a 302 to the login page and no
 * 422 to record. Both headers go in the per-request config rather than on the client, so a
 * form cannot change what any other request in the host application sends.
 */
describe('the headers a Laravel back end reads', () => {
	it('asks for JSON on every verb', async () => {
		const {
			client, calls
		} = createClient()
		const form = useForm({ name: 'Ada' }, { client })

		for (const verb of verbs) {
			await form[verb]('/users').promise
		}

		for (const call of calls) {
			expect(configOf(call).headers.Accept, call.action).toBe('application/json')
		}
	})

	it('announces itself as an XHR on every verb', async () => {
		const {
			client, calls
		} = createClient()
		const form = useForm({ name: 'Ada' }, { client })

		for (const verb of verbs) {
			await form[verb]('/users').promise
		}

		for (const call of calls) {
			expect(configOf(call).headers['X-Requested-With'], call.action).toBe('XMLHttpRequest')
		}
	})

	it('leaves the body and the params where they were', async () => {
		const {
			client, calls
		} = createClient()
		const form = useForm({ name: 'Ada' }, { client })

		await form.post('/users').promise
		await form.get('/users').promise

		expect(calls[0].payload).toEqual({ name: 'Ada' })
		expect(calls[1].payload.params).toEqual({ name: 'Ada' })
	})

	/**
	 * The headers belong to this request and no other. Written to the client's defaults instead
	 * they would ride along on every call the host application makes through the same instance,
	 * which is not a form's decision to take.
	 */
	it('leaves the defaults on the client untouched', async () => {
		const { client } = createClient()
		const defaults = { headers: { common: {} } };

		(client as unknown as { defaults: unknown }).defaults = defaults

		const form = useForm({ name: 'Ada' }, { client })

		await form.post('/users').promise

		expect(defaults).toEqual({ headers: { common: {} } })
	})

	/**
	 * A fresh object each time, so nothing downstream — an interceptor, an axios version that
	 * normalises in place — can edit one request's headers and have the next request inherit it.
	 */
	it('does not hand two requests the same headers object', async () => {
		const {
			client, calls
		} = createClient()
		const form = useForm({ name: 'Ada' }, { client })

		await form.post('/users').promise
		await form.post('/users').promise

		const [
			first, second
		] = calls as RecordedCall[]

		expect(configOf(first).headers).not.toBe(configOf(second).headers)
	})
})
