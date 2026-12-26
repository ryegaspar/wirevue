import {
	type UnwrapRef, computed, getCurrentInstance,
	onMounted, onUnmounted, reactive,
	readonly, ref, shallowRef,
	watch
} from 'vue'
import axios, { type AxiosInstance } from 'axios'
import { RequestError } from '../shared/RequestError'

/**
 * A row. The index signature is what lets `identity` be `keyof T` for a plain interface the
 * call site wrote — a row type with no index signature of its own still satisfies it.
 */
export interface DataRow {
	[key: string]: any
}

/**
 * Everything handed to the composable that is not a row: the query parameters the first request
 * starts from, plus `initial` and `infiniteScroll`, which are held back from the query string.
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
	/*
	 * Held out of dtParams below, because everything else in `args` becomes a query parameter and
	 * neither of these is one: a seeded page is state the server already answered with, and
	 * infinite scroll is how this table behaves rather than something to ask the server about.
	 * The same destructure is why neither can reach the URL.
	 */
	const {
		initial, infiniteScroll, ...params
	} = args as DataTableArgs & { initial?: SeededPage<T>, infiniteScroll?: boolean }

	const client = options.client ?? axios

	const dtLoading = ref(false)
	/*
	 * Whether the load in flight is adding to the list rather than replacing it. It lets a call
	 * site tell "fetching the next page" — keep the rows, show a spinner under them — apart from
	 * "the filters changed", where the rows on screen are about to be the wrong ones and a
	 * skeleton is the honest thing to show. Both raise dtLoading.
	 */
	const dtAppending = ref(false)
	/*
	 * Why the last load failed, or null. A failed load keeps the rows it already had and clears
	 * the loading flag, which on its own is indistinguishable from a load that succeeded and
	 * changed nothing — and on the opening load it is worse than that, because the table then
	 * renders its empty state and tells the reader there are no records when nobody has
	 * established that there are none.
	 *
	 * Shallow, and handed out as a computed rather than a readonly ref, so that what a call
	 * site receives is the error itself: an error is replaced whole and never written into, so
	 * there is nothing for deep reactivity to track, and a proxy standing in for one would
	 * compare unequal to the rejection it was built from under an identity check.
	 */
	const dtError = shallowRef<RequestError | null>(null)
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
	// A seeded page that already holds everything there is has nothing further to fetch; with no
	// page loaded yet there is no count to reason from, so the first load is what decides.
	const dtHasMore = ref(initial ? initial.data.length < initial.total : true)
	/** Bound to the element at the end of the list, whose arrival on screen asks for more rows. */
	const loadMoreTrigger = ref<HTMLElement | null>(null)

	/*
	 * Every load takes the next ticket, and only the newest one is allowed to write what it
	 * received. Requests started close together — a filter typed into while the opening page is
	 * still in flight — settle in whatever order the server answers them, so without this the
	 * slower, older answer lands last and leaves the table showing rows nobody asked for, with
	 * dtParams describing a query whose result is not on screen.
	 */
	let latestRequest = 0

	/** Whether the sentinel is on screen, which is a fact about the viewport and not state. */
	let sentinelShowing = false
	/*
	 * Whether the last request came back at all. Set where the failure happens rather than once
	 * the promise chain has finished, because the loading flag falls in the same chain: the
	 * watcher that keeps the list filling runs off that flag, so a failure noticed any later is
	 * noticed after it has already asked for the next page — which against an endpoint that is
	 * down is a request every time the flag clears, with no pause anywhere in it.
	 */
	let lastLoadLanded = true
	let observer: IntersectionObserver | null = null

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

	// Not on a server-rendering pass, where there is no observer to construct and nothing to
	// scroll: the first page is rendered into the markup and the browser takes it from there.
	if (infiniteScroll && typeof IntersectionObserver !== 'undefined') {
		/*
		 * Watched rather than observed once at mount. The sentinel is routinely not the element
		 * it was: it sits behind a `v-if` on there being more to load, so it is destroyed and
		 * rebuilt every time the list completes and then grows again, and an observer holding
		 * the first one goes on watching a node that has left the document — scrolling to the
		 * end of the list then loads nothing, with nothing to say why.
		 */
		watch(loadMoreTrigger, element => {
			observer?.disconnect()

			if (!element) return

			observer = new IntersectionObserver(entries => {
				sentinelShowing = entries[0].isIntersecting

				if (!sentinelShowing) return

				// A reader who scrolled away and came back is asking again, which is the one
				// thing that lifts the stop a failed page put in place.
				lastLoadLanded = true

				loadMore()
			}, { threshold: 0.1 })

			observer.observe(element)
		}, { immediate: true })

		/*
		 * A page that does not fill the viewport leaves the sentinel on screen, and the observer
		 * reports an arrival rather than a state — it has already fired and will not fire again
		 * without the element moving. Without this the list stops one page in, on exactly the
		 * screens with room for more.
		 */
		watch([
			dtLoading, dtHasMore
		], ([
			loading, hasMore
		]) => {
			if (lastLoadLanded && !loading && hasMore && sentinelShowing) {
				loadMore()
			}
		})

		if (getCurrentInstance()) {
			onUnmounted(() => observer?.disconnect())
		}
	}

	/**
	 * Fetches with the parameters as they stand. Appending keeps the rows already on screen and
	 * adds to them; replacing swaps them. Answers whether the response landed, which is what lets
	 * a caller that moved the page number forward put it back if it did not.
	 */
	function loadData(append = false): Promise<boolean> {
		const ticket = ++latestRequest

		dtLoading.value = true
		dtAppending.value = append
		/*
		 * Cleared as the attempt starts rather than when one succeeds, so what it reports is the
		 * state of the newest attempt and not the last one to have gone wrong. Held until the
		 * next attempt begins, an error left standing through a retry would have a call site
		 * showing a failure and a spinner at the same time, and — if the retry succeeded — going
		 * on showing the failure over rows that had just arrived.
		 */
		dtError.value = null

		return client.get(route.url({ mergeQuery: dtParams }))
			/*
			 * Held rather than rethrown, and held around the request alone. Nothing awaits a
			 * load — the mount-time call and every event handler drop the promise — so a
			 * rejection that escaped here would surface only as an unhandled rejection, in a
			 * host application whose axios interceptors have already had their say about the
			 * status. The rows stay as they were.
			 */
			.catch((e: unknown) => {
				/*
				 * Only the newest request may report a failure, for the same reason it is the
				 * only one allowed to write rows: a superseded attempt failing after the one
				 * that replaced it succeeded would put an error on screen describing a query
				 * whose result is already showing.
				 *
				 * The stop below is guarded with it so that a superseded request writes
				 * nothing at all, which is the rule the ticket exists to state. On its own that
				 * half changes no outcome — a load that succeeds sets the flag back before the
				 * watcher reading it is ever run — so it is uniformity rather than a fix.
				 */
				if (ticket === latestRequest) {
					lastLoadLanded = false
					dtError.value = RequestError.from(e)
				}

				return null
			})
			.then((response: any) => {
				if (response === null || ticket !== latestRequest) return false

				lastLoadLanded = true

				const rows = response.data.data

				if (append) {
					dtData.value.push(...rows)
				} else {
					dtData.value = rows
				}

				// An endpoint that is not paginated answers without `meta`. Reading through it
				// blind sets the total to undefined, which a pager turns into a page count of
				// NaN rather than into no pager at all.
				dtTotalRecords.value = response.data.meta?.total ?? null

				/*
				 * A page that came back empty ends the list whatever the total says. The count
				 * was taken by a different query a moment earlier, so a row deleted in between
				 * leaves a total that can never be reached — and with the sentinel still on
				 * screen, asking again for a page that will keep coming back empty is a loop
				 * against the server rather than a table that finishes loading.
				 */
				dtHasMore.value = rows.length > 0
					&& dtData.value.length < (dtTotalRecords.value ?? 0)

				const {
					data: _data, meta: _meta, links: _links, ...extra
				} = response.data

				dtExtra.value = extra

				return true
			})
			.finally(() => {
				// A superseded request must not clear the flags: the load that replaced it is
				// still running, and the table would stop saying so mid-flight.
				if (ticket === latestRequest) {
					dtLoading.value = false
					dtAppending.value = false
				}
			})
	}

	/**
	 * Asks for the page after the one showing and adds it to the list. Does nothing while a load
	 * is in flight or once the list is complete — the sentinel can report itself on screen more
	 * than once for a single arrival, and each of those would otherwise be another page.
	 */
	function loadMore(): Promise<void> {
		if (dtLoading.value || !dtHasMore.value) return Promise.resolve()

		const previous = dtParams.page ?? 1

		dtParams.page = previous + 1

		return loadData(true).then(landed => {
			/*
			 * The page number goes back where it was. Left forward, the page nobody received is
			 * skipped: the next attempt asks for the one after it, and the rows in between are
			 * missing from a list that has no way to notice a gap in the middle of itself.
			 *
			 * Only if nothing else has moved it in the meantime. A filter change that superseded
			 * this request has already set its own page, and putting this one back would send
			 * that query to page two.
			 */
			if (!landed && dtParams.page === previous + 1) {
				dtParams.page = previous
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

	/** Keeps the total in step with a row added or removed here. An unknown total stays unknown. */
	function adjustTotal(by: number): void {
		if (dtTotalRecords.value !== null) {
			dtTotalRecords.value += by
		}
	}

	function removeRowAt(index: number): void {
		const removed = dtData.value.splice(index, 1)

		adjustTotal(-removed.length)
	}

	function insertRowAt(index: number, data: T, animate = false): void {
		dtData.value.splice(index, 0, data as unknown as typeof dtData.value[number])
		adjustTotal(1)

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
		dtAppending: readonly(dtAppending),
		dtError: computed(() => dtError.value),
		dtTotalRecords: readonly(dtTotalRecords),
		dtNumRows: readonly(dtNumRows),
		dtParams: readonly(dtParams),
		dtData: readonly(dtData),
		dtExtra: readonly(dtExtra),
		dtHasMore: readonly(dtHasMore),
		// Written by the template it is bound to, so this one is not readonly.
		loadMoreTrigger,
		rowEffectClass,
		/** The name `rowEffectClass` was introduced under, kept so both read the same way. */
		dtAnimatedRowClass: rowEffectClass,
		loadData,
		loadMore,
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
