/**
 * A stand-in for the table a set of filters drives. It records what was written and when, which
 * is the whole of what the composable does to it — filters hold values and hand them over; the
 * fetching belongs to whatever receives them.
 */
export function createTable() {
	const seeded: Record<string, unknown>[] = []
	const changes: Record<string, unknown>[] = []
	const raw: Record<string, { value: unknown }>[] = []

	const dt = {
		change(event: { filters: Record<string, { value: unknown }> }) {
			raw.push(event.filters)
			changes.push(unwrap(event.filters))
		},
		setFilters(filters: Record<string, { value: unknown }>) {
			raw.push(filters)
			seeded.push(unwrap(filters))
		}
	}

	return {
		dt,
		seeded,
		changes,
		raw
	}
}

/** The values alone, which is what most assertions here are about. */
function unwrap(filters: Record<string, { value: unknown }>): Record<string, unknown> {
	const values: Record<string, unknown> = {}

	for (const key in filters) {
		values[key] = filters[key].value
	}

	return values
}
