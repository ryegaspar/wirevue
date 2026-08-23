import {
	computed, getCurrentInstance, nextTick,
	onUnmounted, reactive, watch
} from 'vue'

/**
 * One filter: the value it starts at, optionally how long to wait after the last keystroke
 * before reloading, and optionally how to turn what the control holds into what the server
 * wants.
 *
 * `V` is inferred from `default`, so `transform` is handed the value the control writes rather
 * than `unknown`.
 */
export interface FilterField<V = any> {
	/** Both the opening value and what {@link useFilters} restores on reset. */
	default: V
	/**
	 * Milliseconds to wait after the last change before reloading. Omitted, the reload goes out
	 * on the change itself — right for a select, wrong for anything typed into.
	 */
	debounce?: number
	/**
	 * The query value for what the control holds. Returning null, undefined, an empty string or
	 * an empty array marks the filter inactive, which drops it from the query rather than
	 * sending it empty — so "any status" is the absence of a parameter, not a parameter meaning
	 * anything.
	 */
	transform?: (value: V) => unknown
}

export type FilterDefinition = Record<string, FilterField>

/** The live value of every filter, keyed and typed by the definition it came from. */
export type FilterValues<D extends FilterDefinition> = {
	[K in keyof D]: D[K]['default']
}

/**
 * What this composable asks of the table it drives: somewhere to write filters without loading,
 * and somewhere to write them and load.
 *
 * Stated structurally rather than imported from the datatable module, so that a consumer of
 * `@ryegaspar/wirevue/filters` does not drag that module's types in behind it — and so that a call site
 * driving something else, a list of its own or a test double, satisfies it by having the two
 * methods.
 */
export interface FilterableDataTable {
	change(event: { filters: Record<string, { value: unknown }> }): void
	setFilters(filters: Record<string, { value: unknown }>): void
}

function isEmpty(value: unknown): boolean {
	if (value === null || value === undefined || value === '') {
		return true
	}

	return Array.isArray(value) && value.length === 0
}

/**
 * Owns the filter state for a datatable: seeds each value from its default, applies the
 * per-field debounce and transform, and reloads the table whenever a value settles.
 *
 * The values are meant to be bound straight to controls — `v-model="filters.values.search"` —
 * and everything else follows from a write to one.
 */
export default function useFilters<D extends FilterDefinition>(dt: FilterableDataTable, definition: D) {
	const values = reactive({}) as FilterValues<D>

	for (const key in definition) {
		(values as Record<string, unknown>)[key] = definition[key].default
	}

	/*
	 * Raised while a caller is writing several values at once, so the per-field watchers see
	 * their changes and do nothing with them. Without it, `set({ a, b })` is two reloads and
	 * `reset()` on a wide form is one per filter — each with a different half-applied query.
	 */
	let suspended = false

	/** A pending debounce per field, so one filter's wait cannot cancel another's. */
	const timers = new Map<string, ReturnType<typeof setTimeout>>()

	function cancelPending(): void {
		timers.forEach(timer => clearTimeout(timer))
		timers.clear()
	}

	function paramFor(key: keyof D): unknown {
		const field = definition[key as string]
		const raw = (values as Record<string, unknown>)[key as string]
		const value = field.transform ? field.transform(raw) : raw

		return isEmpty(value) ? null : value
	}

	/*
	 * Every key, every time, null where the filter is inactive. A key left out would keep
	 * whatever the table already had for it, so clearing a filter would go on filtering by the
	 * value the reader just removed; null is what the query builder drops.
	 *
	 * Each value is wrapped the way a table's own filter model wraps one. Sending the bare value
	 * would be ambiguous for a filter whose value is itself an object with a `value` key — the
	 * table would unwrap it and send the inside.
	 */
	function buildParams(): Record<string, { value: unknown }> {
		const params: Record<string, { value: unknown }> = {}

		for (const key in definition) {
			params[key] = { value: paramFor(key) }
		}

		return params
	}

	/*
	 * The table loads once on mount and no watcher has fired by then, so a default that is not
	 * written here reaches the server only after something changes — the opening page ignoring
	 * the filters the controls are already showing.
	 */
	dt.setFilters(buildParams())

	function apply(): void {
		if (suspended) {
			return
		}

		dt.change({ filters: buildParams() })
	}

	for (const key in definition) {
		const wait = definition[key].debounce
		const source = () => (values as Record<string, unknown>)[key]

		/*
		 * Deep, because a filter value is routinely an array or an object — a set of selected
		 * ids, a date range — and a control that mutates one in place rather than replacing it
		 * would otherwise change what the next unrelated reload sends without causing one. The
		 * table would then be showing rows for a query the controls no longer describe.
		 */
		watch(source, () => {
			if (!wait) {
				apply()

				return
			}

			// Trailing edge only: the reload answers where the reader stopped, not where they
			// started, so a search box sends one request rather than one per keystroke.
			clearTimeout(timers.get(key))

			timers.set(key, setTimeout(() => {
				timers.delete(key)
				apply()
			}, wait))
		}, { deep: true })
	}

	const activeCount = computed(
		() => Object.keys(definition).filter(key => paramFor(key) !== null).length
	)

	function isActive(key: keyof D): boolean {
		return paramFor(key) !== null
	}

	/**
	 * Writes several values as one change: the field watchers flush against the guard, then a
	 * single reload goes out.
	 */
	async function applyOnce(mutate: () => void): Promise<void> {
		suspended = true

		try {
			mutate()

			// Lets the watchers this mutation woke run — and do nothing — before the guard comes
			// off. They flush before render rather than synchronously, so releasing the guard
			// any earlier would let them through and reload once per field after all.
			await nextTick()
		} finally {
			/*
			 * Even if the mutation threw. A guard left raised is silent and permanent: every
			 * later change to every filter would update the values on screen and never reload
			 * the table.
			 */
			suspended = false
		}

		/*
		 * A debounce still counting down is a change this call has just overwritten. Left armed
		 * it fires after the reload below and asks for the same page a second time, and a value
		 * the reader cleared with `reset()` would flash back through on a query built from
		 * whatever the field holds when it lands.
		 */
		cancelPending()

		apply()
	}

	/** Puts every filter back to its default and reloads once. */
	async function reset(): Promise<void> {
		await applyOnce(() => {
			for (const key in definition) {
				(values as Record<string, unknown>)[key] = definition[key].default
			}
		})
	}

	/** Writes some of the filters and reloads once, whatever the debounce on any of them. */
	async function set(next: Partial<FilterValues<D>>): Promise<void> {
		await applyOnce(() => Object.assign(values, next))
	}

	/*
	 * A pending debounce outlives the component that armed it: the timer holds the composable,
	 * and the reload it fires goes out for a table nobody is looking at. Registered only where
	 * there is an instance to register it against — a composable built outside `setup()`, which
	 * is how the tests build one, has no unmount to hook and nothing that ends its life either.
	 */
	if (getCurrentInstance()) {
		onUnmounted(cancelPending)
	}

	return reactive({
		values,
		activeCount,
		isActive,
		reset,
		set
	})
}
