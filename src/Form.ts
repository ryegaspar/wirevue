import Errors, { type ErrorsFor } from './Errors'
import axios, {
	type AxiosInstance, type AxiosResponse
} from 'axios'
import { reactive } from 'vue'

type HttpAction = 'get' | 'post' | 'put' | 'patch' | 'delete'

interface SubmitOptions<T = any> {
	resetAfterSuccess?: boolean;
	dataOverrides?: Partial<T> | null
}

export interface FormOptions {
	/**
	 * Defaults to the consumer's own default axios instance, so their interceptors, their
	 * `axios.defaults` and their XSRF handling all cover submits without being asked for.
	 * Pass one only to reach a different `baseURL`, to keep an isolated interceptor chain,
	 * or to inject a double under test.
	 */
	client?: AxiosInstance
}

const submitDefaults: Required<SubmitOptions> = {
	// The form keeps its values. Call sites here repopulate on open rather than on close,
	// and clearing the fields while a dialog is still animating shut reads as a glitch.
	resetAfterSuccess: false,
	dataOverrides: null
}

/**
 * The rejection value of every failed submit. `status` and `data` are always present, so
 * a call site can branch on them without first checking whether a response arrived at
 * all — a request that never reached the server carries status 0 and an empty body.
 */
export class FormError extends Error {
	constructor(
		message: string,
		public status: number,
		public data: any,
		public isValidation: boolean,
		public response: any,
		// `override` because this shadows `Error.cause`, which is the thing the TODO wants
		// replaced by `super(message, { cause })`. The modifier makes the shadowing explicit
		// rather than fixing it.
		public override cause: unknown
	) {
		super(message)

		this.name = 'FormError'
	}

	/**
	 * A 422 counts as a validation failure only when it carries field errors. Endpoints
	 * that `abort(422, 'message')` are stating a business rule, and their message is the
	 * caller's to surface.
	 */
	static from(e: any): FormError {
		const response = e?.response
		const status: number = response?.status ?? 0
		const data = response?.data ?? {}

		return new FormError(
			data?.message ?? e?.message ?? 'The request failed.',
			status,
			data,
			status === 422 && Boolean(data?.errors),
			response,
			e
		)
	}
}

type OutcomeKind = 'success' | 'validation' | 'failure'

/**
 * The handle every submit returns. Each handler names the outcome it answers to, which is
 * why none of them need to test what they were given: `onFailure` cannot receive a
 * validation error, because those are recorded against the fields that produced them and
 * routed to `onValidation` instead.
 *
 * Handlers are optional and chainable. The handle attaches its own listeners as soon as it
 * is built, so a failure never escapes as an unhandled rejection — a submit that fails with
 * no `onFailure` attached is reported to the console rather than lost. Reach for `promise`
 * only to drive the request by hand; it settles for every outcome, validation included.
 */
export class FormRequest<R = any> {
	private outcome: { kind: OutcomeKind; payload: any } | null = null

	private readonly handlers: Record<OutcomeKind | 'finally', Array<(payload?: any) => void>> = {
		success: [],
		validation: [],
		failure: [],
		finally: []
	}

	constructor(public readonly promise: Promise<R>) {
		promise.then(
			(data: R) => this.settle('success', data),
			(error: FormError) => this.settle(error.isValidation ? 'validation' : 'failure', error)
		)
	}

	onSuccess(handler: (data: R) => void): this {
		return this.register('success', handler)
	}

	/**
	 * Field errors are already recorded on `form.errors` and rendering against their
	 * inputs by the time this runs. Register it only to do something beyond that.
	 */
	onValidation(handler: (error: FormError) => void): this {
		return this.register('validation', handler)
	}

	/**
	 * Everything the form cannot fix by retyping: a conflict, a refused business rule, a
	 * 5xx, a request that never reached the server.
	 */
	onFailure(handler: (error: FormError) => void): this {
		return this.register('failure', handler)
	}

	/** Runs on every outcome, after the handler for that outcome. */
	onFinally(handler: () => void): this {
		return this.register('finally', handler)
	}

	/**
	 * A handle for a submit that was never sent, because one was already in flight. It
	 * settles for nothing, so none of the handlers chained onto it run.
	 */
	static inert<R = any>(): FormRequest<R> {
		return new FormRequest<R>(new Promise<R>(() => {}))
	}

	private register(kind: OutcomeKind | 'finally', handler: (payload?: any) => void): this {
		this.handlers[kind].push(handler)

		if (this.outcome) {
			this.flush()
		}

		return this
	}

	private settle(kind: OutcomeKind, payload: any): void {
		this.outcome = {
			kind,
			payload
		}

		// The chain is built in one expression, so every handler it declares is registered
		// before the request can settle. Nothing here means nothing is watching.
		if (kind === 'failure' && this.handlers.failure.length === 0) {
			console.error('[Form] submit failed with no onFailure handler attached', payload)
		}

		this.flush()
	}

	private flush(): void {
		const outcome = this.outcome

		if (!outcome) {
			return
		}

		const matched = this.handlers[outcome.kind]

		while (matched.length > 0) {
			matched.shift()!(outcome.payload)
		}

		while (this.handlers.finally.length > 0) {
			this.handlers.finally.shift()!()
		}
	}
}

function deepEqual(obj1: any, obj2: any) {
	if (obj1 === obj2) return true

	if (obj1 instanceof Date && obj2 instanceof Date) {
		return obj1.getTime() === obj2.getTime()
	}

	if (typeof obj1 !== 'object' || obj1 === null || typeof obj2 !== 'object' || obj2 === null) {
		return false
	}

	const keys1 = Object.keys(obj1)
	const keys2 = Object.keys(obj2)

	if (keys1.length !== keys2.length) return false

	for (const key of keys1) {
		if (!keys2.includes(key) || !deepEqual(obj1[key], obj2[key])) {
			return false
		}
	}

	return true
}

export class Form<T extends Record<string, any> = Record<string, any>>{
	defaultData: T

	initialData: T

	errors: ErrorsFor<T> & Errors

	/**
	 * Left off `data()` because that walks `defaultData`'s keys, so the client never rides
	 * along in a payload. Safe to hold on a `reactive()` instance without `markRaw`: an
	 * axios instance is callable, and Vue's reactive conversion skips functions.
	 */
	private _client: AxiosInstance

	constructor(data: T, options: FormOptions = {}) {
		this._client = options.client ?? axios
		this.defaultData = data

		// this.initialData = {}
		this.initialData = JSON.parse(JSON.stringify(this.defaultData))

		for (const field in data) {
			(this as any)[field] = data[field]
		}

		this.errors = new Errors() as unknown as ErrorsFor<T> & Errors
		this._processing = false
	}

	private _processing: boolean

	get processing(): boolean {
		return this._processing
	}

	get is_dirty(): boolean {
		return !deepEqual(this.initialData, this.data())
	}

	setInitialData(data: Partial<T>) {
		for (const field in this.defaultData) {
			if (data[field] !== undefined) {
				(this as any)[field] = data[field]
				// clone without reactivity
				this.initialData[field] = JSON.parse(JSON.stringify(data[field]))
			}
		}
	}

	setCurrentDataAsInitial() {
		this.initialData = JSON.parse(JSON.stringify(this.data())) as T
	}

	data() {
		const data: any = {}

		for (const property in this.defaultData) {
			data[property] = (this as any)[property]
		}

		return data as T
	}

	reset() {
		for (const field in this.defaultData) {
			(this as any)[field] = this.defaultData[field]
			this.initialData[field] = this.defaultData[field]
		}

		this.errors.clear()
	}

	/**
	 * Sends the form and hands back a {@link FormRequest} to hang the outcome handlers on.
	 * A submit made while one is already in flight is dropped rather than queued, so a
	 * double-click cannot fire two requests or let the second one's `errors.clear()` wipe
	 * what the first recorded.
	 */
	submit(action: HttpAction, route: string, options: SubmitOptions<T> = {}): FormRequest {
		if (this._processing) {
			return FormRequest.inert()
		}

		const config = {
			...submitDefaults,
			...options
		}

		this.errors.clear()
		this._processing = true

		const submitData = {
			...JSON.parse(JSON.stringify(this.data())),
			...config.dataOverrides
		}

		// Cast because `get`/`delete` take a config object where the others take a body, so
		// the union has no compatible call signature. That mismatch is the bug in the TODO:
		// these two verbs never send `submitData` at all. Removing the cast is that fix.
		const request = (this._client[action] as any)(route, submitData)
			.then((response: AxiosResponse) => {
				if (config.resetAfterSuccess) {
					this.reset()
				} else {
					this.setCurrentDataAsInitial()
				}

				return response.data
			})
			.catch((e: unknown) => {
				const error = FormError.from(e)

				if (error.isValidation) {
					this.errors.record(error.data.errors)
				}

				throw error
			})
			// Ahead of every handler the call site attached, so a button bound to
			// `processing` is already released by the time one of them opens a dialog.
			.finally(() => {
				this._processing = false
			})

		return new FormRequest(request)
	}

	get(route: string, options: SubmitOptions<T> = {}) {
		return this.submit('get', route, options)
	}

	post(route: string, options: SubmitOptions<T> = {}) {
		return this.submit('post', route, options)
	}

	put(route: string, options: SubmitOptions<T> = {}) {
		return this.submit('put', route, options)
	}

	patch(route: string, options: SubmitOptions<T> = {}) {
		return this.submit('patch', route, options)
	}

	delete(route: string, options: SubmitOptions<T> = {}) {
		return this.submit('delete', route, options)
	}
}

export default function useForm<T extends Record<string, any>>(
	fields: T,
	options: FormOptions = {}
): Form<T> & T {
	return reactive(new Form<T>(fields, options)) as unknown as Form<T> & T
}
