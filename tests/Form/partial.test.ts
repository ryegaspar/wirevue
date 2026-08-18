import {
	configOf, createClient
} from '../support/client'
import {
	describe, expect, it
} from 'vitest'
import useForm from '../../src/form'

/**
 * A form holds every field its component binds, and a submit does not always mean all of them:
 * saving one field on blur, or patching a section of a longer form, sends what changed and leaves
 * the rest of the record alone. Without this the whole form goes every time, so an endpoint that
 * writes what it is given quietly overwrites fields the user never opened.
 */
describe('a partial submit', () => {
	it('sends only the fields it names', async () => {
		const {
			client, calls
		} = createClient()
		const form = useForm({
			name: 'Ada',
			email: 'ada@example.com',
			bio: ''
		}, { client })

		await form.patch('/users/1', { only: [ 'email' ] }).promise

		expect(calls[0].payload).toEqual({ email: 'ada@example.com' })
	})

	it('leaves every field on the form where it was', async () => {
		const { client } = createClient()
		const form = useForm({
			name: 'Ada',
			email: 'ada@example.com'
		}, { client })

		form.name = 'Grace'

		await form.patch('/users/1', { only: [ 'email' ] }).promise

		expect(form.name).toBe('Grace')
		expect(form.email).toBe('ada@example.com')
	})

	it('applies to that submit alone', async () => {
		const {
			client, calls
		} = createClient()
		const form = useForm({
			name: 'Ada',
			email: 'ada@example.com'
		}, { client })

		await form.patch('/users/1', { only: [ 'email' ] }).promise
		await form.patch('/users/1').promise

		expect(calls[0].payload).toEqual({ email: 'ada@example.com' })
		expect(calls[1].payload).toEqual({
			name: 'Ada',
			email: 'ada@example.com'
		})
	})

	it('narrows the query parameters of a get the same way', async () => {
		const {
			client, calls
		} = createClient()
		const form = useForm({
			term: 'ada',
			page: 2
		}, { client })

		await form.get('/search', { only: [ 'term' ] }).promise

		expect(configOf(calls[0]).params).toEqual({ term: 'ada' })
	})

	it('keeps an override for a field it names and drops one for a field it does not', async () => {
		const {
			client, calls
		} = createClient()
		const form = useForm({
			name: 'Ada',
			email: 'ada@example.com'
		}, { client })

		await form.patch('/users/1', {
			only: [ 'email' ],
			dataOverrides: {
				email: 'grace@example.com',
				name: 'Grace'
			}
		}).promise

		expect(calls[0].payload).toEqual({ email: 'grace@example.com' })
	})

	it('sends nothing at all for an empty list', async () => {
		const {
			client, calls
		} = createClient()
		const form = useForm({ name: 'Ada' }, { client })

		await form.patch('/users/1', { only: [] }).promise

		expect(calls[0].payload).toEqual({})
	})

	it('is what transform is handed', async () => {
		const {
			client, calls
		} = createClient()
		const form = useForm({
			name: 'Ada',
			email: 'ada@example.com'
		}, { client })

		let seen: unknown

		await form.transform(data => {
			seen = data

			return data
		}).patch('/users/1', { only: [ 'email' ] }).promise

		expect(seen).toEqual({ email: 'ada@example.com' })
		expect(calls[0].payload).toEqual({ email: 'ada@example.com' })
	})

	it('leaves a file on a field it excluded out of the decision to send multipart', async () => {
		const {
			client, calls
		} = createClient()
		const form = useForm({
			term: 'ada',
			avatar: null as File | null
		}, { client })

		form.avatar = new File([ 'x' ], 'avatar.png', { type: 'image/png' })

		await form.get('/search', { only: [ 'term' ] }).promise

		expect(configOf(calls[0]).params).toEqual({ term: 'ada' })
	})

	it('refuses a field the form does not have, naming it', () => {
		const { client } = createClient()
		const form = useForm({ name: 'Ada' }, { client })

		// The compiler already refuses this — `only` is typed against the form's own keys — so
		// the guard is for a call site that is not typechecked, and for a list assembled at
		// runtime. Sent as it stands the payload would silently be missing what it meant to send.
		expect(() => form.patch('/users/1', { only: [ 'emial' ] as any })).toThrow(/emial/)

		expect(form.processing).toBe(false)
	})
})
