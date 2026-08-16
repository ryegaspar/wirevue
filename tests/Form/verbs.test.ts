import {
	describe, expect, it
} from 'vitest'
import { createClient } from '../support/client'
import useForm from '../../src/Form'

/**
 * `get` and `delete` take a request config where `post`, `put` and `patch` take a body. Handing
 * the fields straight to those two does not send them: axios reads the object as configuration,
 * so the payload never leaves, and a field whose name axios recognises reconfigures the request
 * instead.
 */
describe('verbs that take a config rather than a body', () => {
	it('sends the fields as query params on get', async () => {
		const {
			client, calls
		} = createClient()
		const form = useForm({
			search: 'ada',
			page: 2
		}, { client })

		await form.get('/users').promise

		expect(calls[0].payload).toEqual({
			params: {
				search: 'ada',
				page: 2
			}
		})
	})

	it('sends the fields as query params on delete', async () => {
		const {
			client, calls
		} = createClient()
		const form = useForm({ reason: 'duplicate' }, { client })

		await form.delete('/users/7').promise

		expect(calls[0].payload).toEqual({ params: { reason: 'duplicate' } })
	})

	it('keeps a field named after a request option out of the config', async () => {
		const {
			client, calls
		} = createClient()
		const form = useForm({
			url: '/somewhere-else',
			baseURL: 'https://example.test',
			headers: { authorization: 'leaked' },
			timeout: 1
		}, { client })

		await form.get('/reports').promise

		// Every field belongs under `params`. Anything else at the top level is an axios
		// setting, and would redirect the request or rewrite its headers.
		expect(Object.keys(calls[0].payload)).toEqual([ 'params' ])
		expect(calls[0].route).toBe('/reports')
	})

	it('merges dataOverrides into the params', async () => {
		const {
			client, calls
		} = createClient()
		const form = useForm({ search: 'ada' }, { client })

		await form.get('/users', { dataOverrides: { search: 'grace' } }).promise

		expect(calls[0].payload).toEqual({ params: { search: 'grace' } })
	})

	it('still sends a bare body on the verbs that take one', async () => {
		const {
			client, calls
		} = createClient()
		const form = useForm({ name: 'Ada' }, { client })

		await form.post('/users').promise
		await form.put('/users/7').promise
		await form.patch('/users/7').promise

		for (const call of calls) {
			expect(call.payload).toEqual({ name: 'Ada' })
		}
	})
})
