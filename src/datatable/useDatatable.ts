import {
	type UnwrapRef, getCurrentInstance, onMounted,
	reactive, readonly, ref
} from 'vue'
import axios, { type AxiosInstance } from 'axios'

/**
 * A row. The index signature is what lets `identity` be `keyof T` for a plain interface the
 * call site wrote — a row type with no index signature of its own still satisfies it.
 */
export interface DataRow {
	[key: string]: any
}

/**
 * Everything handed to the composable that is not a row: the query parameters the first request
 * starts from, plus `initial`, which is held back from the query string.
 */
export type DataTableArgs = Record<string, any>

/**
 * A first page the server already rendered, handed over as `args.initial`.
 *
 * A table given one skips its opening request and starts populated, which is what lets a page be
 * server-rendered: the mount-time fetch happens in the browser, so a crawler — and the
 * server-rendering pass — would otherwise only ever see the empty state.
 *
 * `per_page` comes from the server rather than the default below, so the size of the page it
 * rendered and the size the next request asks for cannot drift apart and skip or repeat rows.
 */
export interface SeededPage<T> {
	data: T[]
	total: number
	per_page: number
}

export type RowEffectSeverity = 'success' | 'danger' | 'warn' | 'info'

/**
 * A query-string builder: given parameters, it answers with a URL that carries them. Stated
 * structurally rather than imported, so a route-helper library is neither a dependency of this
 * package nor a requirement on the call site — a hand-written object with a `url` method does.
 */
export interface DataTableRoute {
	url(options?: { query?: Record<string, any>, mergeQuery?: Record<string, any> }): string
}

/**
 * What {@link change} reads off a table's page, sort and filter events.
 *
 * Declared here rather than imported from a component library. Peer dependencies are
 * package-wide and npm has no per-module notion of one, so importing the real event type would
 * ask every consumer of every module in this package to install a UI library that a single
 * composable wants. Every field is optional and widened to a supertype of the emitted events, so
 * a handler bound straight to `@page`, `@sort` or `@filter` still typechecks, and a caller that
 * is not a table at all can hand over a plain object.
 */
export interface DataTableChangeEvent {
	/** Index of the first row of the requested page, which is an offset rather than a number. */
	first?: number
	/** Rows per page. */
	rows?: number
	sortField?: string | ((item: any) => string)
	sortOrder?: 1 | 0 | -1 | null
	/** A sort already written the way the back end wants it, for a caller that is not a table. */
	sort?: string
	filters?: Record<string, unknown>
}

export interface DataTableOptions {
	/**
	 * Defaults to the consumer's own default axios instance, so their interceptors, their
	 * `axios.defaults` and their XSRF handling all cover these requests without being asked
	 * for. Pass one only to reach a different `baseURL`, to keep an isolated interceptor
	 * chain, or to inject a double under test.
	 */
	client?: AxiosInstance
}

/**
 * How long each effect class stays on a row.
 *
 * The animations themselves are the consuming application's stylesheet — this package ships no
 * CSS — so these are the contract between the two: the class is pulled off the row when the
 * timer ends, cutting off any animation still running. A stylesheet whose animation is longer
 * than the matching value here will visibly snap rather than finish.
 */
const glowDuration = 2000
const flashDuration = 700
const removeDuration = 380

/**
 * A row on its way out flashes first, so the removal starts once the flash is past its peak and
 * already fading — the two read as one gesture rather than as two things happening to one row.
 */
const flashBeforeRemove = 500

function useDatatable<T extends DataRow = DataRow>(
	route: DataTableRoute,
	args: DataTableArgs = {},
	identity: keyof T,
	options: DataTableOptions = {}
) {
	// Held out of dtParams below: everything else in `args` becomes a query parameter, and a
	// seeded page is state the server already answered with, not a question to ask it. The same
	// destructure is why `initial` can never reach the URL.
	const {
		initial, ...params
	} = args as DataTableArgs & { initial?: SeededPage<T> }

	const client = options.client ?? axios

	const dtLoading = ref(false)
	const dtTotalRecords = ref<number | null>(initial?.total ?? null)
	const dtNumRows = ref(initial?.per_page ?? 25)
	const dtParams = reactive({
		per_page: dtNumRows.value,
		page: 1,
		...params
	}) as DataTableArgs
	const dtData = ref<UnwrapRef<T>[]>((initial?.data ?? []) as UnwrapRef<T>[])
	const dtExtra = ref<Record<string, any>>({})
	const updatedRows = ref<Set<T[keyof T]>>(new Set())
	const flashingRows = ref<Map<T[keyof T], RowEffectSeverity>>(new Map())
	const removingRows = ref<Set<T[keyof T]>>(new Set())

	/*
	 * Every load takes the next ticket, and only the newest one is allowed to write what it
	 * received. Requests started close together — a filter typed into while the opening page is
	 * still in flight — settle in whatever order the server answers them, so without this the
	 * slower, older answer lands last and leaves the table showing rows nobody asked for, with
	 * dtParams describing a query whose result is not on screen.
	 */
	let latestRequest = 0

	function loadOnMount(): void {
		// A seeded table is already showing its first page. Loading here would fetch the same
		// rows the server sent, replacing identical markup a moment after hydration.
		if (initial) return

		loadData()
	}

	if (getCurrentInstance()) {
		onMounted(loadOnMount)
	} else {
		// Called outside a component's setup, where lifecycle hooks are never run: registering
		// onMounted here would warn and then never fire, leaving a table that renders its empty
		// state and asks the server for nothing.
		loadOnMount()
	}

	function loadData(): Promise<void> {
		const ticket = ++latestRequest

		dtLoading.value = true

		return client.get(route.url({ mergeQuery: dtParams }))
			/*
			 * Held rather than rethrown, and held around the request alone. Nothing awaits a
			 * load — the mount-time call and every event handler drop the promise — so a
			 * rejection that escaped here would surface only as an unhandled rejection, in a
			 * host application whose axios interceptors have already had their say about the
			 * status. The rows stay as they were.
			 */
			.catch(() => null)
			.then((response: any) => {
				if (response === null || ticket !== latestRequest) return

				dtData.value = response.data.data
				// An endpoint that is not paginated answers without `meta`. Reading through it
				// blind sets the total to undefined, which a pager turns into a page count of
				// NaN rather than into no pager at all.
				dtTotalRecords.value = response.data.meta?.total ?? null

				const {
					data: _data, meta: _meta, links: _links, ...extra
				} = response.data

				dtExtra.value = extra
			})
			.finally(() => {
				// A superseded request must not clear the flag: the load that replaced it is
				// still running, and the table would stop saying so mid-flight.
				if (ticket === latestRequest) {
					dtLoading.value = false
				}
			})
	}

	function change(event: DataTableChangeEvent): void {
		if (event.rows) {
			dtParams.per_page = event.rows
			// Kept in step with the parameter rather than left at the value the table was built
			// with: a page-size control bound to this reads back the size it just chose, instead
			// of a default the next request will not use.
			dtNumRows.value = event.rows
		}

		/*
		 * A pagination event carries first and rows together. Anything else — a sort, a filter —
		 * carries neither and starts again at page one, because the row that was at offset 200
		 * is not the same row once the ordering or the filtering changed, and a page number kept
		 * across that change can land past the end of a result set that just got shorter.
		 */
		if (event.first !== undefined && event.rows) {
			dtParams.page = event.first / event.rows + 1
		} else {
			dtParams.page = 1
		}

		// A column can sort through a function, which has no query-string form. Only a named
		// field can be sent, so anything else leaves the sort as it was.
		if (typeof event.sortField === 'string') {
			dtParams.sort = event.sortOrder === -1 ? `-${event.sortField}` : event.sortField
		}

		if (event.sort) {
			dtParams.sort = event.sort
		}

		if (event.filters) {
			setFilters(event.filters)
		}

		loadData()
	}

	/**
	 * Writes filters into dtParams without reloading — for seeding defaults during setup, before
	 * the mount-time load. Going through {@link change} there would fire a second request.
	 */
	function setFilters(filters: Record<string, unknown>): void {
		Object.keys(filters).forEach(filter => {
			const value = filters[filter]

			if (value && typeof value === 'object' && 'value' in value) {
				// The shape a table's filter model uses, `{ value, matchMode }`. Only the value
				// is a query parameter; the match mode is the component's own business.
				dtParams[`filter[${filter}]`] = (value as { value: any }).value
			} else {
				dtParams[`filter[${filter}]`] = value
			}
		})
	}

	function changeRowAt(index: number, data: Partial<T>, animate = true): void {
		const current = dtData.value[index]

		// The row may have moved or gone since the index was taken — a reload between the two
		// is enough — and writing past the end would append a partial row to the table.
		if (!current) return

		const merged = Object.assign({}, current, data as any) as UnwrapRef<T>

		dtData.value[index] = merged as unknown as typeof dtData.value[number]

		if (animate) {
			animateRow(dtData.value[index] as unknown as UnwrapRef<T>)
		}
	}

	function removeRowAt(index: number): void {
		dtData.value.splice(index, 1)
	}

	function insertRowAt(index: number, data: T, animate = false): void {
		dtData.value.splice(index, 0, data as unknown as typeof dtData.value[number])

		if (animate) {
			animateRow(dtData.value[index] as unknown as UnwrapRef<T>)
		}
	}

	function updateExtra(data: Record<string, any>): void {
		dtExtra.value = {
			...dtExtra.value,
			...data
		}
	}

	/**
	 * The effect classes currently active on a row, for binding to `:class`. The styles behind
	 * these names belong to the consuming application; this returns names and nothing else.
	 */
	function rowEffectClass(rowData: UnwrapRef<T>): string[] {
		const id = identityOf(rowData)
		const classes: string[] = []

		if (id !== undefined && updatedRows.value.has(id)) classes.push('row-glow')

		const flash = id === undefined ? undefined : flashingRows.value.get(id)

		if (flash) classes.push(`row-flash-${flash}`)
		if (id !== undefined && removingRows.value.has(id)) classes.push('row-removing')

		return classes
	}

	function animateRow(data: UnwrapRef<T>): void {
		const id = identityOf(data)

		if (id === undefined || id === null) return

		updatedRows.value.add(id)

		setTimeout(() => {
			updatedRows.value.delete(id)
		}, glowDuration)
	}

	function flashRowAt(index: number, severity: RowEffectSeverity, duration = flashDuration): void {
		const id = identityOf(dtData.value[index] as UnwrapRef<T> | undefined)

		if (id === undefined || id === null) return

		flashingRows.value.set(id, severity)

		setTimeout(() => flashingRows.value.delete(id), duration)
	}

	function removeRowAtAnimated(index: number): void {
		const id = identityOf(dtData.value[index] as UnwrapRef<T> | undefined)

		if (id === undefined || id === null) return

		removeRowWithId(id)
	}

	function flashThenRemoveRowAt(index: number, severity: RowEffectSeverity): void {
		const id = identityOf(dtData.value[index] as UnwrapRef<T> | undefined)

		if (id === undefined || id === null) return

		flashRowAt(index, severity)

		setTimeout(() => removeRowWithId(id), flashBeforeRemove)
	}

	/*
	 * Effects are scheduled against a row's identity rather than the index it was at, and the
	 * row is found again when the timer ends. An index taken before an animation started names
	 * a different row once anything above it has arrived or left, and a reload while the
	 * animation runs is enough — so splicing by the old index removes whichever row moved into
	 * that position instead.
	 */
	function removeRowWithId(id: T[keyof T]): void {
		removingRows.value.add(id)

		setTimeout(() => {
			removingRows.value.delete(id)

			const current = dtData.value.findIndex(row => identityOf(row as UnwrapRef<T>) === id)

			if (current !== -1) removeRowAt(current)
		}, removeDuration)
	}

	/** A row's own value for the field named as its identity, which is what the effects key on. */
	function identityOf(row: UnwrapRef<T> | undefined): T[keyof T] | undefined {
		return (row as any)?.[identity]
	}

	return {
		dtLoading: readonly(dtLoading),
		dtTotalRecords: readonly(dtTotalRecords),
		dtNumRows: readonly(dtNumRows),
		dtParams: readonly(dtParams),
		dtData: readonly(dtData),
		dtExtra: readonly(dtExtra),
		rowEffectClass,
		/** The name `rowEffectClass` was introduced under, kept so both read the same way. */
		dtAnimatedRowClass: rowEffectClass,
		loadData,
		change,
		setFilters,
		changeRowAt,
		removeRowAt,
		insertRowAt,
		updateExtra,
		flashRowAt,
		removeRowAtAnimated,
		flashThenRemoveRowAt
	}
}

export default useDatatable
