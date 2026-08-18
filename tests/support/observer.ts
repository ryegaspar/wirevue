/**
 * A stand-in for `IntersectionObserver`, installed on the global object for the length of a test.
 *
 * A DOM environment would not remove the need for this: jsdom implements no intersection
 * observer either, and a test cannot scroll a layout that is never laid out. What the composable
 * asks of one is small — construct, observe, disconnect, and a callback carrying `isIntersecting`
 * — so the double is the whole contract, and the suite stays in the same `node` environment as
 * the rest of the package.
 */
export interface FakeObserver {
	/** Reports the sentinel as having come on screen, or gone off it. */
	intersect(isIntersecting?: boolean): void
	/** The elements currently watched, which is empty again once the observer is disconnected. */
	watching(): unknown[]
	/** How many observers have been constructed, one per element the sentinel ref has held. */
	created(): number
	restore(): void
}

export function stubIntersectionObserver(): FakeObserver {
	const previous = (globalThis as any).IntersectionObserver
	let current: Fake | null = null
	let created = 0

	class Fake {
		callback: (entries: { isIntersecting: boolean }[]) => void

		elements: unknown[] = []

		constructor(callback: (entries: { isIntersecting: boolean }[]) => void) {
			this.callback = callback
			created += 1
			current = this
		}

		observe(element: unknown) {
			this.elements.push(element)
		}

		unobserve(element: unknown) {
			this.elements = this.elements.filter(watched => watched !== element)
		}

		disconnect() {
			this.elements = []
		}
	}

	;(globalThis as any).IntersectionObserver = Fake

	return {
		intersect(isIntersecting = true) {
			current?.callback([ { isIntersecting } ])
		},
		watching() {
			return current ? current.elements : []
		},
		created() {
			return created
		},
		restore() {
			;(globalThis as any).IntersectionObserver = previous
		}
	}
}
