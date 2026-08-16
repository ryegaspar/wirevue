export type ErrorsFor<T> = Partial<Record<keyof T & string, string | undefined>>
export default class Errors<K extends string = string> {
	// optional internal store kept for compatibility if needed
	private store: Partial<Record<K, string>> = {}

	record(errors: Record<string, string | string[]>) {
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

				this.store[field as K] = msg;

				(this as any)[field] = msg
			})
	}

	clear() {
		Object.keys(this).forEach(key => {
			if (key === 'store') return

			delete (this as any)[key]
		})

		this.store = {}
	}

	// region not used functions
	get(field: K): string | undefined {
		return (this as any)[field as string] ?? this.store[field]
	}

	any(): boolean { // not used yet
		return Object.keys(this.store).length > 0
	}

	all(): Partial<Record<K, string>> {
		return { ...this.store }
	}

	toJSON(): Partial<Record<K, string>> {
		const out: Partial<Record<K, string>> = {}

		Object.keys(this).forEach(key => {
			if (key === 'store') return
			const v = (this as any)[key]
			if (v !== undefined) out[key as K] = v
		})

		return out
	}
	// endregion
}
