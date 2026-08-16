export type ErrorsFor<T> = Partial<Record<keyof T & string, string | undefined>>
export default class Errors<K extends string = string> {
	// optional internal store kept for compatibility if needed
	private store: Partial<Record<K, string>> = {}

	record(errors: Record<string, string[]>) {
		Object.keys(errors)
			.forEach(field => {
				const msg = errors[field][0]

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
