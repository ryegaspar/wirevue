import {
	describe, expect, it
} from 'vitest'
import { createClient } from '../support/client'
import useForm from '../../src/Form'

/**
 * Call sites forward optional variables into these options, so an option set to `undefined` is
 * routine rather than a mistake, and it has to mean "not specified" — the same as leaving it
 * out. Spread over the defaults it means the opposite: the key is present, so it wins, and the
 * default is replaced by nothing.
 */
describe('submit options that arrive undefined', () => {
	it('leaves resetAfterSuccess at its default', async () => {
		const { client } = createClient()
		const form = useForm({ name: 'Ada' }, { client })

		form.name = 'Grace'

		await form.post('/users', { resetAfterSuccess: undefined }).promise

		expect(form.name).toBe('Grace')
	})

	it('does not disturb an explicit resetAfterSuccess', async () => {
		const { client } = createClient()
		const form = useForm({ name: 'Ada' }, { client })

		form.name = 'Grace'

		await form.post('/users', {
			resetAfterSuccess: true,
			dataOverrides: undefined
		}).promise

		expect(form.name).toBe('Ada')
	})

	it('sends the fields untouched when dataOverrides is undefined', async () => {
		const {
			client, calls
		} = createClient()
		const form = useForm({ name: 'Ada' }, { client })

		await form.post('/users', { dataOverrides: undefined }).promise

		expect(calls[0].payload).toEqual({ name: 'Ada' })
	})

	it('behaves the same as omitting the options entirely', async () => {
		const {
			client, calls
		} = createClient()
		const form = useForm({ name: 'Ada' }, { client })

		await form.post('/users').promise
		await form.post('/users', {
			resetAfterSuccess: undefined,
			dataOverrides: undefined
		}).promise

		expect(calls[1]).toEqual(calls[0])
		expect(form.name).toBe('Ada')
	})
})
