import {
	describe, expect, expectTypeOf, it
} from 'vitest'
import { createClient } from '../support/client'
import useForm from '../../src/form'

interface CreatedUser {
	id: number
	name: string
}

const body = {
	id: 1,
	name: 'Ada'
}

/**
 * The response body is the one thing about a submit the package cannot know, so the verb takes
 * the type and hands it to whatever reads the body. Without it every `onSuccess` argument is
 * `any`, and a renamed field on the server is found by a user rather than by the compiler.
 *
 * The type argument is optional and defaults to `any`, which is what keeps this additive: a call
 * site that reaches into the payload without naming a type goes on compiling exactly as before.
 * These assertions are checked by `npm run typecheck`, not by the test run.
 */
describe('typing the response', () => {
	it('gives onSuccess the type the verb was called with', async () => {
		const { client } = createClient(async () => ({ data: body }))
		const form = useForm({ name: 'Ada' }, { client })

		let seen: CreatedUser | undefined

		await form.post<CreatedUser>('/users')
			.onSuccess(user => {
				expectTypeOf(user).toEqualTypeOf<CreatedUser>()

				seen = user
			})
			.promise

		expect(seen).toEqual(body)
	})

	it('types the promise the same way, for a request driven by hand', async () => {
		const { client } = createClient(async () => ({ data: body }))
		const form = useForm({ name: 'Ada' }, { client })

		const user = await form.post<CreatedUser>('/users').promise

		expectTypeOf(user).toEqualTypeOf<CreatedUser>()

		expect(user.id).toBe(1)
	})

	it('threads through every verb', async () => {
		const { client } = createClient(async () => ({ data: body }))
		const form = useForm({ name: 'Ada' }, { client })

		// One at a time: a submit fired while another is in flight is dropped, and would be
		// testing the drop rule rather than the typing.
		const fetched = await form.get<CreatedUser>('/users').promise
		const replaced = await form.put<CreatedUser>('/users/1').promise
		const patched = await form.patch<CreatedUser>('/users/1').promise
		const removed = await form.delete<CreatedUser>('/users/1').promise

		expectTypeOf(fetched).toEqualTypeOf<CreatedUser>()
		expectTypeOf(replaced).toEqualTypeOf<CreatedUser>()
		expectTypeOf(patched).toEqualTypeOf<CreatedUser>()
		expectTypeOf(removed).toEqualTypeOf<CreatedUser>()

		expect(removed).toEqual(body)
	})

	it('leaves a call site that names no type reaching into the payload', async () => {
		const { client } = createClient(async () => ({ data: body }))
		const form = useForm({ name: 'Ada' }, { client })

		let seen: unknown

		await form.post('/users')
			.onSuccess(data => {
				seen = data.name
			})
			.promise

		expect(seen).toBe('Ada')
	})
})
