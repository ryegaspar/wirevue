import {
	createClient, httpError
} from '../support/client'
import {
	describe, expect, expectTypeOf, it
} from 'vitest'
import Errors from '../../src/form/Errors'
import useForm from '../../src/form'

/**
 * Laravel names a message after the value that failed, so a rule on an array arrives as
 * `photos.0` or `items.0.name` rather than as `photos` or `items`. The bag stores that key
 * exactly as it arrives — the index belongs to the response, and inventing a structure for it
 * would mean keeping a second one in step with the properties every other member reads.
 */
describe('a message recorded under a nested key', () => {
	it('is stored under the key the server sent', () => {
		const errors = new Errors()

		errors.record({ 'items.0.name': [ 'The name is required.' ] })

		expect(errors.get('items.0.name')).toBe('The name is required.')
	})

	it('is counted, listed and cleared like any other', () => {
		const errors = new Errors()

		errors.record({ 'photos.0': [ 'The file is too large.' ] })

		expect(errors.any()).toBe(true)
		expect(errors.all()).toEqual({ 'photos.0': 'The file is too large.' })

		errors.clear()

		expect(errors.any()).toBe(false)
	})

	it('routes the submit to onValidation, the same as a flat one', async () => {
		const { client } = createClient(async () => {
			throw httpError(422, {
				message: 'The given data was invalid.',
				errors: { 'photos.0': [ 'The file is too large.' ] }
			})
		})

		const form = useForm({ photos: [] as File[] }, { client })
		let seen: string | undefined

		await form.post('/photos')
			.onValidation(() => {
				seen = form.errors.get('photos.0')
			})
			.promise
			.catch(() => {})

		expect(seen).toBe('The file is too large.')
	})
})

/**
 * Which index failed is the server's answer, not something the page knows before it asks — so
 * the message has to be reachable from the field name alone.
 */
describe('first(), for a field whose messages land beneath it', () => {
	it('returns the message recorded against the field itself', () => {
		const errors = new Errors()

		errors.record({ photos: [ 'At least one photo is required.' ] })

		expect(errors.first('photos')).toBe('At least one photo is required.')
	})

	it('returns a message recorded beneath the field', () => {
		const errors = new Errors()

		errors.record({ 'photos.2': [ 'The file is too large.' ] })

		expect(errors.first('photos')).toBe('The file is too large.')
	})

	/**
	 * The separator is part of the match. Testing the prefix alone makes `photos` answer for
	 * `photos_url`, which is a different field with a different input.
	 */
	it('does not answer for a field that merely starts with the same letters', () => {
		const errors = new Errors()

		errors.record({ photos_url: [ 'The URL is invalid.' ] })

		expect(errors.first('photos')).toBeUndefined()
	})

	it('returns undefined when nothing was recorded for the field', () => {
		const errors = new Errors()

		errors.record({ email: [ 'Already taken.' ] })

		expect(errors.first('photos')).toBeUndefined()
	})

	/** Own properties keep insertion order, so "first" is whichever the server sent first. */
	it('returns the earliest of several matches', () => {
		const errors = new Errors()

		errors.record({
			'photos.1': [ 'The second file is too large.' ],
			'photos.0': [ 'The first file is too large.' ]
		})

		expect(errors.first('photos')).toBe('The second file is too large.')
	})

	it('reads a message assigned directly, like every other accessor', () => {
		const errors = new Errors() as Errors & Record<string, string>

		errors['photos.0'] = 'Assigned by hand.'

		expect(errors.first('photos')).toBe('Assigned by hand.')
	})
})

/**
 * A dotted key cannot be enumerated from the field bag — the index in it is a runtime value —
 * so it is typed by its shape instead. That keeps the declared fields spell-checked while
 * leaving `form.errors[`photos.${i}`]` readable in a template.
 *
 * Checked by `npm run typecheck` rather than by the test run.
 */
describe('typing a nested key', () => {
	const form = useForm({
		photos: [] as File[],
		email: ''
	})

	type Bag = typeof form.errors

	it('reads a dotted key as a message', () => {
		expectTypeOf(form.errors['photos.0']).toEqualTypeOf<string | undefined>()
		expectTypeOf(form.errors['items.0.name']).toEqualTypeOf<string | undefined>()
	})

	it('reads one built from an index that is only known at runtime', () => {
		const index = 2

		expectTypeOf(form.errors[`photos.${index}`]).toEqualTypeOf<string | undefined>()
	})

	it('still refuses a misspelt field, which has no dot to excuse it', () => {
		expectTypeOf<'emial' extends keyof Bag ? true : false>().toEqualTypeOf<false>()
		expectTypeOf<'email' extends keyof Bag ? true : false>().toEqualTypeOf<true>()
	})
})
