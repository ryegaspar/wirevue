import type { AxiosResponse } from 'axios'

/**
 * The parts of a failed request, read off whatever the rejection turned out to be.
 *
 * Kept apart from the classes built on them so the reading happens in one place. A second copy
 * would drift the day one of them learned about a shape the other had not seen, and two modules
 * of the same package would then disagree about the status of the same failure.
 */
export interface RequestFailure {
	/** Never empty: an endpoint that sent no message leaves the rejection's own, or a default. */
	message: string
	/** 0 when the request never reached the server. */
	status: number
	/**
	 * The response body, `{}` when there is none. Deliberately `any`: only a call site knows
	 * what its own endpoints answer with, and `unknown` would turn every `error.data.message`
	 * into a compile error rather than an invitation to type it.
	 */
	data: any
	/** Absent when the request never reached the server, which is also when `status` is 0. */
	response: AxiosResponse | undefined
}

/**
 * Normalises a rejection into parts that are always present, so a caller can branch on the status
 * without first establishing whether a response arrived at all.
 */
export function readFailure(e: unknown): RequestFailure {
	// A rejection can be anything a thrown value can be, so the shape is asserted once here
	// rather than assumed at each read below.
	const source = e as { response?: AxiosResponse; message?: string } | null | undefined

	const response = source?.response
	const status: number = response?.status ?? 0
	const data = response?.data ?? {}

	return {
		message: data?.message ?? source?.message ?? 'The request failed.',
		status,
		data,
		response
	}
}

/**
 * A failed request, normalised. `status` and `data` are always present, and the rejection it was
 * built from is its `cause`, so nothing about the original is lost on the way through.
 *
 * Modules that need more than this subclass it — the form module records which fields a 422
 * named — and every one of them re-exports this class from its own entry point, so a call site
 * holding failures from two of them can still test them against one type.
 */
export class RequestError extends Error {
	constructor(
		message: string,
		public status: number,
		/** @see {@link RequestFailure.data} for why this is `any`. */
		public data: any,
		/** Absent when the request never reached the server, which is also when `status` is 0. */
		public response: AxiosResponse | undefined,
		cause?: unknown
	) {
		super(message, { cause })

		this.name = 'RequestError'

		// Downlevelled to ES5, `extends Error` produces an object whose prototype is `Error`'s
		// rather than this class's, and `instanceof` is then false for every instance. Restoring
		// the link by hand is the only fix that survives that transform, and it costs nothing
		// where the transform never happens. A subclass repeats it for its own prototype, which
		// is what keeps both tests true of the same object.
		Object.setPrototypeOf(this, RequestError.prototype)
	}

	static from(e: unknown): RequestError {
		const failure = readFailure(e)

		return new RequestError(
			failure.message, failure.status, failure.data, failure.response, e
		)
	}
}
