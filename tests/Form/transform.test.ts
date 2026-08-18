import {
	describe, expect, it
} from 'vitest'
import { createClient } from '../support/client'
import useForm from '../../src/form'

/**
 * A form's fields are the shape a component binds to, and they are rarely the shape an endpoint
 * reads. `transform` sits between the two: the fields stay whatever the inputs need, and the
 * payload becomes whatever the route expects, without a call site assembling the body by hand at
 * every verb and losing the file detection and null handling that come with submitting properly.
 */
describe('transform', () => {
	it('sends what the callback returned rather than the fields', async () => {
		const {
			client, calls
		} = createClient()
		const form = useForm({
			firstName: 'Ada',
			lastName: 'Lovelace'
		}, { client })

		await form.transform(data => ({ name: `${data.firstName} ${data.lastName}` }))
			.post('/users').promise

		expect(calls[0].payload).toEqual({ name: 'Ada Lovelace' })
	})

	it('hands the callback the form\'s own values', async () => {
		const { client } = createClient()
		const form = useForm({
			name: 'Ada',
			tags: [ 'maths' ]
		}, { client })

		let seen: unknown

		form.name = 'Grace'

		await form.transform(data => {
			seen = data

			return data
		}).post('/users').promise

		expect(seen).toEqual({
			name: 'Grace',
			tags: [ 'maths' ]
		})
	})

	it('cannot reach the fields through the object it was handed', async () => {
		const {
			client, calls
		} = createClient()
		const form = useForm({
			name: 'Ada',
			tags: [ 'maths' ]
		}, { client })

		await form.transform(data => {
			data.name = 'Grace'
			data.tags.push('computing')

			return data
		}).post('/users').promise

		expect(calls[0].payload.name).toBe('Grace')
		expect(form.name).toBe('Ada')
		expect(form.tags).toEqual([ 'maths' ])
	})

	it('applies to every later submit until it is replaced', async () => {
		const {
			client, calls
		} = createClient()
		const form = useForm({ name: 'Ada' }, { client })

		form.transform(data => ({
			...data,
			role: 'admin'
		}))

		await form.post('/users').promise
		await form.put('/users/1').promise

		form.transform(data => ({
			...data,
			role: 'member'
		}))

		await form.put('/users/1').promise

		expect(calls[0].payload.role).toBe('admin')
		expect(calls[1].payload.role).toBe('admin')
		expect(calls[2].payload.role).toBe('member')
	})

	it('runs on the payload dataOverrides already changed', async () => {
		const {
			client, calls
		} = createClient()
		const form = useForm({ name: 'Ada' }, { client })

		await form.transform(data => ({ name: data.name.toUpperCase() }))
			.post('/users', { dataOverrides: { name: 'Grace' } }).promise

		expect(calls[0].payload).toEqual({ name: 'GRACE' })
	})

	it('decides the multipart body from what it returned', async () => {
		const {
			client, calls
		} = createClient()
		const form = useForm({ name: 'Ada' }, { client })
		const file = new File([ 'x' ], 'avatar.png', { type: 'image/png' })

		await form.transform(data => ({
			...data,
			avatar: file
		})).post('/users').promise

		expect(calls[0].config.headers['Content-Type']).toBe('multipart/form-data')
	})

	it('releases processing when the callback throws', async () => {
		const {
			client, calls
		} = createClient()
		const form = useForm({ name: 'Ada' }, { client })

		form.transform(() => {
			throw new Error('nope')
		})

		expect(() => form.post('/users')).toThrow('nope')
		expect(form.processing).toBe(false)

		form.transform(data => data)

		await form.post('/users').promise

		expect(calls).toHaveLength(1)
	})

	it('leaves the fields and the baseline alone', async () => {
		const { client } = createClient()
		const form = useForm({ name: 'Ada' }, { client })

		form.name = 'Grace'

		await form.transform(() => ({ name: 'someone else' })).post('/users').promise

		expect(form.name).toBe('Grace')
		expect(form.isDirty).toBe(false)
	})
})
