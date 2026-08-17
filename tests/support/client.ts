import type { AxiosInstance } from 'axios'

export interface RecordedCall {
	action: string
	route: string
	/** The second argument: a body on `post`, `put` and `patch`, the whole config on the other two. */
	payload: any
	/** The third argument, which only the verbs that take a body have. */
	config: any
}

/** The request config, wherever the verb in question happens to take it. */
export function configOf(call: RecordedCall) {
	return call.action === 'get' || call.action === 'delete' ? call.payload : call.config
}

type Responder = (call: RecordedCall) => Promise<{ data: any }>

/**
 * A stand-in for an axios instance, recording what each verb was handed. Injecting this
 * through `useForm(fields, { client })` is why the suite never needs to mock the `axios`
 * module: the seam is the published API, so the tests exercise the same path consumers do.
 */
export function createClient(responder: Responder = async () => ({ data: {} })) {
	const calls: RecordedCall[] = []

	const verb = (action: string) => (route: string, payload?: any, config?: any) => {
		const call: RecordedCall = {
			action,
			route,
			payload,
			config
		}

		calls.push(call)

		return responder(call)
	}

	const client = {
		get: verb('get'),
		post: verb('post'),
		put: verb('put'),
		patch: verb('patch'),
		delete: verb('delete')
	}

	return {
		client: client as unknown as AxiosInstance,
		calls
	}
}

/** An axios-shaped rejection: the error carries the response, which is what `FormError.from` reads. */
export function httpError(status: number, data: any = {}) {
	const error = new Error('Request failed') as Error & { response: unknown }

	error.response = {
		status,
		data
	}

	return error
}
