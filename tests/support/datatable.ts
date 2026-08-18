/**
 * A stand-in for the route object a datatable is built with: it records what each request asked
 * for and answers with a URL carrying those parameters. Nothing about a real route helper is
 * needed here — the composable only ever calls `url({ mergeQuery })`, which is the whole reason
 * the package states that shape structurally instead of depending on one.
 */
export function createRoute(base = '/records') {
	const queries: Record<string, any>[] = []
	const urls: string[] = []

	const route = {
		url(options?: { query?: Record<string, any>, mergeQuery?: Record<string, any> }) {
			// Copied rather than kept: the parameters handed over are the live reactive object,
			// so a reference would show every later change as though it had been sent already.
			const merged = { ...options?.mergeQuery }

			const url = `${base}?${serialise(merged)}`

			queries.push(merged)
			urls.push(url)

			return url
		}
	}

	return {
		route,
		queries,
		urls
	}
}

/**
 * Drops null and undefined the way a route helper building a query string does, which is what
 * lets a cleared filter be sent as null and simply not appear.
 */
function serialise(params: Record<string, any>): string {
	return Object.entries(params)
		.filter(([
			, value
		]) => value !== null && value !== undefined)
		.map(([
			key, value
		]) => `${encodeURIComponent(key)}=${encodeURIComponent(String(value))}`)
		.join('&')
}

/** A paginated body, the envelope the composable reads `data` and `meta.total` out of. */
export function page<T>(data: T[], total = data.length, extra: Record<string, any> = {}) {
	return {
		data: {
			data,
			meta: { total },
			links: {},
			...extra
		}
	}
}

/**
 * Lets every already-settled promise run its handlers. A load is a chain of them, and no call
 * site — not the mount-time one, not an event handler — is handed the promise to await, so a
 * test has to wait for the chain rather than for a return value.
 */
export function flush(): Promise<void> {
	return new Promise(resolve => setTimeout(resolve, 0))
}
