import type { AxiosInstance } from 'axios'

export interface RecordedCall {
	action: string
	route: string
	payload: any
}

type Responder = (call: RecordedCall) => Promise<{ data: any }>

/**
 * A stand-in for an axios instance, recording what each verb was handed. Injecting this
 * through `useForm(fields, { client })` is why the suite never needs to mock the `axios`
 * module: the seam is the published API, so the tests exercise the same path consumers do.
 */
export function createClient(responder: Responder = async () => ({ data: {} })) {
	const calls: RecordedCall[] = []

	const verb = (action: string) => (route: string, payload?: any) => {
		const call: RecordedCall = {
			action,
			route,
			payload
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
