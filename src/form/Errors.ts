/**
 * The messages a form's fields can carry: one per declared field, plus any dotted key — which is
 * how Laravel names a message for a value inside an array, `photos.2` or `items.0.name`.
 *
 * The dotted half is typed by its shape rather than enumerated from `T`. Which index failed
 * arrives with the response, so a listed path would pin nothing the compiler can check, and a
 * field typed `any` — which the field bag permits — has no paths to derive from in the first
 * place. Matching the shape keeps `form.errors[`photos.${i}`]` readable while a misspelt flat
 * field stays an error, having no dot to excuse it.
 */
export type ErrorsFor<T> =
	& Partial<Record<keyof T & string, string | undefined>>
	& { [K in `${string}.${string}`]?: string }

/** The messages as their own object, for the reads that cannot go through a declared key. */
type MessageBag = Record<string, string | undefined>

/**
 * The messages recorded against a form's fields, held as own properties so `form.errors.email`
 * reads in a template and `ErrorsFor<T>` can type it.
 *
 * Those properties are the only representation. A second copy kept alongside them is a second
 * answer to "is this field at fault", and the two part company as soon as anything writes a
 * message without going through `record()` — leaving a message rendering under an input while
 * `any()` reports the form is fine, or the reverse.
 */
export default class Errors<K extends string = string> {
	record(errors: Record<string, string | string[]>) {
		const fields = this as unknown as MessageBag

		Object.keys(errors)
			.forEach(field => {
				const value = errors[field]

				// A field usually arrives with an array of messages, of which the first is the
				// one shown. Indexing blindly would reduce a field that carries a single
				// message as a plain string to its first character.
				const msg = Array.isArray(value) ? value[0] : value

				// An empty array, or anything that is not a message, leaves the field with
				// nothing to render. Recorded anyway it would make `any()` report a failure
				// that no input can show and no message describes.
				if (typeof msg !== 'string') return

				fields[field] = msg
			})
	}

	clear() {
		const fields = this as unknown as MessageBag

		// Every own property is a message; the methods live on the prototype.
		Object.keys(this).forEach(field => {
			delete fields[field]
		})
	}

	/**
	 * The message for a field, for keys a declared property cannot reach: Laravel names a
	 * nested field `items.0.name`, which `ErrorsFor<T>` does not model.
	 */
	get(field: K): string | undefined {
		return (this as unknown as MessageBag)[field]
	}

	/**
	 * The first message for a field or for anything beneath it. That is how a message about a
	 * value inside an array is found: Laravel names it after the index that failed — `photos.2` —
	 * and which index that is comes back with the response rather than being known before it.
	 *
	 * The separator is part of the match. Testing the prefix alone would have `photos` answer for
	 * `photos_url`, a different field with its own input. Own properties keep insertion order, so
	 * of several matches this returns whichever the server sent first.
	 */
	first(field: K): string | undefined {
		const fields = this as unknown as MessageBag
		const beneath = `${field}.`

		const match = Object.keys(this).find(key => key === field || key.startsWith(beneath))

		return match === undefined ? undefined : fields[match]
	}

	any(): boolean {
		return Object.keys(this).length > 0
	}

	all(): Partial<Record<K, string>> {
		return { ...this as unknown as MessageBag } as Partial<Record<K, string>>
	}
}
