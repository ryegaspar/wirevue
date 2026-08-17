import {
	describe, expect, it
} from 'vitest'
import useForm, {
	Errors, Form
} from '../../src/form'

/**
 * A form sets its fields on itself, which is what lets `form.email` and `form.post(...)` be
 * reads of one object. It also means a field named after a member replaces that member, with no
 * type error and nothing at runtime to say so: the form goes on looking like a form until
 * something calls the member that is no longer there.
 */
describe('a field named after a member of the form', () => {
	it('is refused when it collides with a method', () => {
		expect(() => useForm({ post: '' })).toThrow(/post/)
	})

	it('is refused when it collides with a getter', () => {
		expect(() => useForm({ isDirty: false })).toThrow(/isDirty/)
	})

	/**
	 * The worst of them: the loop that sets the fields walks `defaultData`, so this one replaces
	 * the object being iterated part way through iterating it.
	 */
	it('is refused when it collides with an instance property', () => {
		expect(() => useForm({ defaultData: {} })).toThrow(/defaultData/)
	})

	/** Not part of the published surface, but the field would still overwrite the axios client. */
	it('is refused when it collides with a private property', () => {
		expect(() => useForm({ _client: null })).toThrow(/_client/)
	})

	/**
	 * Laravel keys its validation messages by field name, and `Errors` stores each message as an
	 * own property under that key — so a field named `clear` would leave the error bag unable to
	 * clear itself on the next submit.
	 */
	it('is refused when it collides with a member of the error bag', () => {
		expect(() => useForm({ clear: '' })).toThrow(/clear/)
	})

	it('names every colliding field, not just the first', () => {
		expect(() => useForm({
			data: null,
			email: '',
			reset: null
		})).toThrow(/data.*reset|reset.*data/)
	})

	it('is refused for a form built without useForm', () => {
		expect(() => new Form({ submit: '' })).toThrow(/submit/)
	})
})

describe('a field named anything else', () => {
	it('is accepted, including names that only look like members', () => {
		const form = useForm({
			email: '',
			is_dirty: false,
			postcode: '',
			data_url: ''
		})

		expect(form.postcode).toBe('')
		expect(form.isDirty).toBe(false)
	})

	it('is accepted for a form with no fields at all', () => {
		expect(() => useForm({})).not.toThrow()
	})
})

/**
 * The guard is only as good as the list behind it, and a list written out by hand stops matching
 * the classes the first time a member is added to either of them. This is the assertion that
 * fails if the list is ever restated rather than derived.
 */
describe('the reserved names', () => {
	it('cover every member both classes define', () => {
		const declared = (target: object): string[] => {
			const names: string[] = []

			for (
				let source: object | null = target;
				source && source !== Object.prototype;
				source = Object.getPrototypeOf(source)
			) {
				names.push(...Object.getOwnPropertyNames(source))
			}

			return names
		}

		const members = [
			...declared(new Form({})),
			...declared(new Errors())
		]

		// The probe forms above are the only two the classes can be asked for, so an empty list
		// here would let every assertion below pass without testing anything.
		expect(members.length).toBeGreaterThan(10)

		for (const member of members) {
			expect(() => useForm({ [member]: null }), member).toThrow(/named after/)
		}
	})
})
