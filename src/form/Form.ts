import Errors, { type ErrorsFor } from './Errors'
import axios, {
	type AxiosInstance, type AxiosProgressEvent, type AxiosRequestConfig, type AxiosResponse
} from 'axios'
import {
	computed, reactive, toRaw
} from 'vue'

type HttpAction = 'get' | 'post' | 'put' | 'patch' | 'delete'

/**
 * The response body a submit hands to `onSuccess` when the call site names no type for it.
 *
 * `any` rather than `unknown`, deliberately and in one place so it can be reconsidered in one
 * place: `unknown` would be the safer default, but it turns every existing `onSuccess(data =>
 * data.id)` into a compile error, which makes naming the type mandatory rather than available.
 */
type DefaultResponse = any

interface SubmitOptions<T = any> {
	resetAfterSuccess?: boolean;
	dataOverrides?: Partial<T> | null;
	/**
	 * Send these fields and no others, for saving one input on blur or one section of a longer
	 * form. Left out, every field the form was built with goes — which an endpoint that writes
	 * what it is handed turns into an overwrite of the fields the user never opened.
	 *
	 * Per submit rather than a setting on the form: a subset that outlived the call it was
	 * written for would silently narrow the next full save, and nothing about the payload would
	 * say so.
	 */
	only?: (keyof T)[] | null;
	/**
	 * Send a multipart body even with no file in the payload. For an endpoint that only ever
	 * reads one — a form whose file field is optional would otherwise change content type
	 * depending on whether the user picked anything.
	 */
	forceFormData?: boolean;
	/** The raw axios event, for a call site that needs bytes rather than {@link Form.progress}. */
	onUploadProgress?: ((event: AxiosProgressEvent) => void) | null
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

/**
 * What a Laravel back end reads to decide it is answering a script rather than a browser: with
 * neither of these a failed validation can come back as a 302 to the previous page, leaving a
 * submit that reports success with nothing recorded and nothing saved.
 *
 * `Accept` is already covered in practice — axios defaults it to a list that includes
 * `application/json`, which is enough — but leaning on another library's default is what makes
 * the failure quiet: one interceptor that rewrites the header turns every 422 into a redirect,
 * with nothing in this package to point at. Stated per request, it is at least visible here.
 *
 * Sent in the request config and never written to the client, so a form cannot change what the
 * rest of the host application sends. A fresh copy goes out with each request, so nothing
 * downstream can edit one submit's headers and have the next inherit the edit.
 */
const laravelHeaders = {
	Accept: 'application/json',
	'X-Requested-With': 'XMLHttpRequest'
}

/**
 * `only` is pinned to its own default rather than typed against a field list: one object stands
 * in for every form's defaults, and the fields it could name are a different set for each.
 */
const submitDefaults: Omit<Required<SubmitOptions>, 'only'> & { only: null } = {
	// The form keeps its values. Call sites here repopulate on open rather than on close,
	// and clearing the fields while a dialog is still animating shut reads as a glitch.
	resetAfterSuccess: false,
	dataOverrides: null,
	// Every field, which is what a form with no partial submit in it means.
	only: null,
	// A file in the payload asks for this on its own; the option is for the endpoint that
	// expects multipart whether or not one was chosen.
	forceFormData: false,
	onUploadProgress: null
}

/**
 * The options a caller actually set. An option is routinely `undefined` rather than absent —
 * that is what forwarding an optional variable produces — and spreading it would override the
 * default with nothing, because the key is present. Harmless only while every default is falsy;
 * the first default that means anything else would be lost without a call site asking for it.
 */
function defined<O extends object>(options: O): Partial<O> {
	return Object.fromEntries(
		Object.entries(options).filter(([
			, value
		]) => value !== undefined)
	) as Partial<O>
}

/**
 * Whether a response carries field errors to record against inputs, as opposed to an empty bag
 * or a bare message. The type is checked before the count because `Object.keys` reports a
 * string's character indices and an array's positions, either of which would otherwise pass for
 * a populated bag and be recorded as fields named `0`, `1`, `2`.
 */
function isFieldErrors(errors: unknown): errors is Record<string, unknown> {
	return typeof errors === 'object'
		&& errors !== null
		&& !Array.isArray(errors)
		&& Object.keys(errors).length > 0
}

/**
 * A file, or anything else with bytes rather than properties. `File` extends `Blob`, so one test
 * covers both, and the guard in front of it is what keeps the package importable where neither
 * exists — a server-rendered pass has no `Blob` and no file to find either.
 */
function isFileLike(value: unknown): value is Blob {
	return typeof Blob !== 'undefined' && value instanceof Blob
}

/**
 * Whether a value holds a file anywhere inside it, a file field being what a JSON body cannot
 * carry. `seen` stops a field that refers back to itself from recursing forever; a value already
 * being examined can hold nothing this walk will not reach by another route.
 */
function containsFile(value: unknown, seen: Set<object> = new Set()): boolean {
	if (isFileLike(value)) return true

	if (typeof value !== 'object' || value === null || seen.has(value)) return false

	seen.add(value)

	return Object.values(value).some(entry => containsFile(entry, seen))
}

/** The fields holding a file, named so a refusal can say which ones they were. */
function fileFields(data: Record<string, unknown>): string[] {
	return Object.keys(data).filter(field => containsFile(data[field]))
}

/**
 * The payload cut down to the fields a partial submit asked for.
 *
 * A name with nothing behind it is refused rather than skipped: the payload would go out missing
 * the field the call site meant to send, the endpoint would answer about what it was given, and
 * nothing anywhere would mention the name that was wrong. An empty list is not that mistake — it
 * says send nothing, and sends nothing.
 */
function narrowTo(data: Record<string, any>, fields: string[]): Record<string, any> {
	const missing = fields.filter(field => !Object.hasOwn(data, field))

	if (missing.length > 0) {
		throw new Error(
			`[Form] A partial submit asked for ${missing.join(', ')}, which this form has no `
			+ `field for and no override supplied. Nothing would be sent under that name. `
			+ `Name a field the form was built with.`
		)
	}

	return Object.fromEntries(fields.map(field => [
		field, data[field]
	]))
}

/**
 * The payload with every null rendered as an empty string, for a multipart body only.
 *
 * axios drops a null before its serializer sees it, so a field the user cleared would arrive
 * absent rather than empty and an update meaning "remove my bio" would silently keep it. An empty
 * string is what a browser's own form sends for a cleared input, and what Laravel's
 * `ConvertEmptyStringsToNull` middleware turns back into a null on arrival — so the same submit
 * means the same thing whether it went as JSON or as multipart. Inside an array it matters twice
 * over: a dropped entry shifts every one after it down an index.
 *
 * Files are returned untouched. Rebuilt from their entries they would come apart, having bytes
 * and no properties. A value already being rewritten is returned as it is, leaving the cycle for
 * axios to refuse with a message that names it.
 */
function withNullsAsEmpty<V>(value: V, seen: Set<object> = new Set()): V {
	if (value === null) return '' as V

	if (typeof value !== 'object' || isFileLike(value) || value instanceof Date) return value

	if (seen.has(value)) return value

	seen.add(value)

	if (Array.isArray(value)) {
		return value.map(entry => withNullsAsEmpty(entry, seen)) as V
	}

	return Object.fromEntries(
		Object.entries(value).map(([
			key, entry
		]) => [
			key, withNullsAsEmpty(entry, seen)
		])
	) as V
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
		/**
		 * The response body. Deliberately `any`, for the reason {@link DefaultResponse} is:
		 * only the call site knows what its endpoints return, and `unknown` would turn every
		 * `error.data.message` into a compile error rather than an invitation to type it.
		 */
		public data: any,
		// Not readonly: a bag that passes for field errors here can still turn out to hold no
		// message at all, and whoever records it downgrades the outcome to a plain failure.
		public isValidation: boolean,
		/** Absent when the request never reached the server, which is also when `status` is 0. */
		public response: AxiosResponse | undefined,
		cause?: unknown
	) {
		super(message, { cause })

		this.name = 'FormError'

		// Downlevelled to ES5, `extends Error` produces an object whose prototype is `Error`'s
		// rather than this class's, and `instanceof FormError` is then false for every instance.
		// Restoring the link by hand is the only fix that survives that transform, and it costs
		// nothing where the transform never happens.
		Object.setPrototypeOf(this, FormError.prototype)
	}

	/**
	 * A 422 counts as a validation failure only when it carries a non-empty bag of field
	 * errors. Endpoints that `abort(422, 'message')` are stating a business rule, and their
	 * message is the caller's to surface — as is a 422 whose bag arrives empty, which has
	 * nothing to mark against an input and would otherwise fail the submit in silence: no
	 * field flagged, and the handler that would have shown the message never called.
	 */
	static from(e: unknown): FormError {
		// A rejection can be anything a thrown value can be, so the shape is asserted once here
		// rather than assumed at each read below.
		const source = e as { response?: AxiosResponse; message?: string } | null | undefined

		const response = source?.response
		const status: number = response?.status ?? 0
		const data = response?.data ?? {}

		return new FormError(
			data?.message ?? source?.message ?? 'The request failed.',
			status,
			data,
			status === 422 && isFieldErrors(data?.errors),
			response,
			e
		)
	}
}

/**
 * `dropped` is the outcome of a submit that was never sent. Nothing can be registered against
 * it — there is no `onDropped` — so it exists to give such a handle somewhere to settle that is
 * not one of the three outcomes a call site is waiting on.
 */
type OutcomeKind = 'success' | 'validation' | 'failure' | 'dropped'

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
export class FormRequest<R = DefaultResponse> {
	private outcome: { kind: OutcomeKind; payload: any } | null = null

	private readonly handlers: Record<OutcomeKind | 'finally', Array<(payload?: any) => void>> = {
		success: [],
		validation: [],
		failure: [],
		dropped: [],
		finally: []
	}

	private flushing = false

	constructor(public readonly promise: Promise<R>, private readonly dropped = false) {
		promise.then(
			(data: R) => this.settle('success', data),
			(error: FormError) => this.settle(this.rejectionKind(error), error)
		)
	}

	private rejectionKind(error: FormError): OutcomeKind {
		if (this.dropped) {
			return 'dropped'
		}

		return error.isValidation ? 'validation' : 'failure'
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

	/**
	 * Runs on every outcome, after the handler for that outcome — including when the outcome
	 * arrived before either was attached, and including a submit dropped for one already in
	 * flight, which runs this and nothing else. The one case that cannot be ordered is a handler
	 * attached in a later task than the `finally` it is meant to precede, by which point the
	 * cleanup has already run.
	 */
	onFinally(handler: () => void): this {
		return this.register('finally', handler)
	}

	/**
	 * A handle for a submit that was never sent, because one was already in flight.
	 *
	 * No outcome handler runs. Nothing reached the server, so there is no result to report, and
	 * reporting it as a failure would have a call site show an error and tear down its dialog
	 * while the submit that *is* in flight is still running — on nothing worse than a
	 * double-click. The submit in flight reports for itself.
	 *
	 * `onFinally` does run: it is the cleanup a call site pairs with the attempt it just made,
	 * and the attempt is over. The promise rejects rather than staying pending, because a
	 * promise that never settles strands whatever awaited it for the life of the page.
	 */
	static inert<R = DefaultResponse>(): FormRequest<R> {
		const dropped = new FormError(
			'A submit is already in flight.',
			0,
			{},
			false,
			undefined,
			undefined
		)

		// Rejected before anything can observe it, and the constructor attaches its own handler
		// on the next line, so it is never an unhandled rejection.
		return new FormRequest<R>(Promise.reject(dropped), true)
	}

	private register(kind: OutcomeKind | 'finally', handler: (payload?: any) => void): this {
		this.handlers[kind].push(handler)

		// A chain registers one handler per call, so anything attached to an outcome that has
		// already arrived has to let the rest of the chain land first. Running it here would
		// put an `onFinally` ahead of the `onSuccess` written on the next line.
		if (this.outcome) {
			this.scheduleFlush()
		}

		return this
	}

	private settle(kind: OutcomeKind, payload: any): void {
		this.outcome = {
			kind,
			payload
		}

		// Nothing registered for this outcome means nothing is watching a failure.
		if (kind === 'failure' && this.handlers.failure.length === 0) {
			console.error('[Form] submit failed with no onFailure handler attached', payload)
		}

		// Same reason as in `register`, for the chain that was still being written when the
		// response arrived: with a `finally` waiting and no handler yet for the outcome, the
		// one it is supposed to follow may be a line away. Every other case runs now, so
		// awaiting `promise` still means the handlers have run.
		if (this.handlers[kind].length === 0 && this.handlers.finally.length > 0) {
			this.scheduleFlush()

			return
		}

		this.flush()
	}

	private scheduleFlush(): void {
		if (this.flushing) {
			return
		}

		this.flushing = true

		queueMicrotask(() => {
			this.flushing = false

			this.flush()
		})
	}

	private flush(): void {
		const outcome = this.outcome

		if (!outcome) {
			return
		}

		const matched = this.handlers[outcome.kind]

		while (matched.length > 0) {
			this.run(matched.shift()!, outcome.payload)
		}

		while (this.handlers.finally.length > 0) {
			this.run(this.handlers.finally.shift()!)
		}
	}

	/**
	 * A throwing handler is a fault in call-site code, and it must not take the rest of the
	 * chain with it — an `onSuccess` that fails would otherwise skip the `onFinally` that
	 * closes the dialog, stranding the interface on a request that succeeded. Reported rather
	 * than rethrown because the only caller is a promise callback nobody holds: thrown from
	 * there it would surface as an unhandled rejection pointing at this file, naming neither
	 * the handler nor the form.
	 */
	private run(handler: (payload?: any) => void, payload?: any): void {
		try {
			handler(payload)
		} catch (e) {
			console.error('[Form] a handler attached to a submit threw', e)
		}
	}
}

/**
 * Structural comparison, used to decide whether a field still matches its baseline.
 *
 * `seen` pairs each object with the one it is currently being compared against. A field holding
 * a reference back to itself — a node that knows its parent, say — otherwise recurses until the
 * stack goes, and because dirtiness is read on every re-render that is a crash on sight rather
 * than a crash on submit. Re-encountering a pair already under comparison means the cycle has
 * closed in both values at the same point, which is as far as it can be told apart.
 */
function deepEqual(obj1: any, obj2: any, seen: Map<object, object> = new Map()): boolean {
	// `Object.is` rather than `===`, so a `NaN` field is not counted as differing from itself
	// and left permanently dirty.
	if (Object.is(obj1, obj2)) return true

	// Either side being one decides the comparison, rather than only both: with no own
	// enumerable keys of its own a `Date` would otherwise reach the key walk below and compare
	// equal to any other keyless object, `{}` included.
	if (obj1 instanceof Date || obj2 instanceof Date) {
		return obj1 instanceof Date && obj2 instanceof Date && obj1.getTime() === obj2.getTime()
	}

	// Two files are the same file when they describe the same bytes. Identity is no answer: the
	// baseline holds a clone of whatever the field held, never that same object, so comparing by
	// reference would leave every file field dirty from the moment it was snapshotted. Neither is
	// the walk below, which reads any two files as equal — they have bytes, not keys — so
	// choosing a different file would never mark the form dirty at all.
	if (isFileLike(obj1) || isFileLike(obj2)) {
		if (!isFileLike(obj1) || !isFileLike(obj2)) return false

		const [
			named1, named2
		] = [
			obj1 as Partial<File>, obj2 as Partial<File>
		]

		return obj1.size === obj2.size
			&& obj1.type === obj2.type
			&& named1.name === named2.name
			&& named1.lastModified === named2.lastModified
	}

	if (typeof obj1 !== 'object' || obj1 === null || typeof obj2 !== 'object' || obj2 === null) {
		return false
	}

	// `Object.keys` reports an array's indices as string keys, so `['a']` and `{ 0: 'a' }` are
	// indistinguishable below this line.
	if (Array.isArray(obj1) !== Array.isArray(obj2)) return false

	if (seen.get(obj1) === obj2) return true

	seen.set(obj1, obj2)

	const keys1 = Object.keys(obj1)
	const keys2 = Object.keys(obj2)

	if (keys1.length !== keys2.length) return false

	for (const key of keys1) {
		if (!Object.hasOwn(obj2, key) || !deepEqual(obj1[key], obj2[key], seen)) {
			return false
		}
	}

	return true
}

/**
 * The dirtiness comparison itself, kept out of the class so that the cached form of it can run
 * against the reactive proxy a form is handed out inside. As a method it would be one more name
 * a field is forbidden to take, for something no call site has any reason to reach.
 */
function differsFromBaseline(form: { initialData: unknown; data(): unknown }): boolean {
	return !deepEqual(form.initialData, form.data())
}

/**
 * Every name a class defines, its prototype chain included and `Object.prototype` excluded.
 * Own properties are in there too, which is the reason this takes an instance: `defaultData`,
 * `errors` and the rest are assigned in the constructor and appear nowhere on the prototype.
 */
function declaredNames(target: object): string[] {
	const names: string[] = []

	for (
		let source: object | null = target;
		source && source !== Object.prototype;
		source = Object.getPrototypeOf(source)
	) {
		names.push(...Object.getOwnPropertyNames(source))
	}

	return names
}

let reserved: Set<string> | null = null

/**
 * The names a field cannot take, derived from the classes themselves rather than written out.
 * A list kept by hand stops matching the class the first time a member is added to either of
 * them, and the collisions it stops covering go back to being silent.
 *
 * Built once from a pair of empty probes, which is affordable precisely because it is once: an
 * instance is the only place the constructor-assigned properties can be read from.
 */
function reservedNames(): Set<string> {
	if (!reserved) {
		reserved = new Set([
			...declaredNames(new Form({})),
			...declaredNames(new Errors())
		])
	}

	return reserved
}

/**
 * A form's fields are set on the form itself, which is what lets `form.email` and
 * `form.post(...)` be reads of one object — and what makes a field named after a member replace
 * that member. `form.data` stops being callable, `form.errors` stops being the error bag, and a
 * field named `defaultData` is overwritten part way through the loop that walks it. The error
 * bag is exposed the same way, keyed by field name, so its members are reserved as well.
 *
 * Thrown rather than reported, and thrown everywhere rather than in development alone. There is
 * no working form on the other side of this, and no build-time flag to read either: a bundler
 * replaces `process.env.NODE_ENV` textually, so it would resolve differently for every consumer
 * that compiles this package and not at all for one that imports it unbundled.
 */
function assertUnreserved(fields: string[]): void {
	// An empty bag has nothing to check. Returning before the list is asked for is also what
	// stops the fieldless probes that build it from arriving back here while it is being built.
	if (fields.length === 0) {
		return
	}

	const taken = reservedNames()
	const collisions = fields.filter(field => taken.has(field))

	if (collisions.length === 0) {
		return
	}

	throw new Error(
		`[Form] A field cannot be named after a member of the form or its errors: `
		+ `${collisions.join(', ')}. Fields are set on the form itself, so the field and the `
		+ `member would be one property and the member would be gone. Rename the field.`
	)
}

/**
 * A copy of a value with nothing left pointing back at the original, so later edits to a field
 * cannot reach a snapshot taken from it.
 *
 * `structuredClone` rather than a JSON round trip, which is lossy in ways that matter here: it
 * renders a `Date` as a string and a `File` as an empty object, leaving a field that can never
 * compare equal to its own snapshot and so reads as permanently dirty.
 *
 * Vue's reactive proxies are not structured-cloneable, so the value is unwrapped first. One
 * level does it: unwrapping yields the raw object, whose own contents were never replaced by
 * proxies — those are created on access and cached separately.
 *
 * Throws on anything with no structured-clone representation, a function most likely. Callers
 * that hold state across the call have to release it before letting that escape.
 */
function snapshot<V>(value: V): V {
	return structuredClone(toRaw(value))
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
		// Ahead of every assignment below, because a collision breaks the construction itself
		// rather than only what a call site reaches for afterwards.
		assertUnreserved(Object.keys(data))

		this._client = options.client ?? axios

		// Three independent copies. The caller keeps whatever they passed, and a caller that
		// holds a reference to it — props, a store, a fixture reused across mounts — can go on
		// mutating it without the defaults shifting underneath this form.
		this.defaultData = snapshot(data)
		this.initialData = snapshot(this.defaultData)

		for (const field in this.defaultData) {
			(this as any)[field] = snapshot(this.defaultData[field])
		}

		this.errors = new Errors() as unknown as ErrorsFor<T> & Errors
		this._processing = false
	}

	private _processing: boolean

	/**
	 * The cached comparison, installed by `useForm` once the instance is inside a reactive
	 * proxy and absent on an instance that is not — see both sites for why it cannot be built
	 * here in the constructor.
	 */
	private _dirtyMemo: (() => boolean) | null = null

	/** Null unless a multipart submit is in flight: see {@link Form.progress}. */
	private _progress: number | null = null

	/** The payload rewrite a call site installed, if it installed one: see {@link Form.transform}. */
	private _transform: ((data: T) => Record<string, any>) | null = null

	private _wasSuccessful = false

	get processing(): boolean {
		return this._processing
	}

	/**
	 * How much of a multipart body has been sent, 0 to 100, and null whenever one is not in
	 * flight. Only a multipart submit moves it — a JSON body is gone in one chunk, and a bar
	 * that flashed 0 to 100 on every ordinary submit would be reporting nothing.
	 */
	get progress(): number | null {
		return this._progress
	}

	/**
	 * Whether the last submit succeeded, for a template to render a success by. `onSuccess` is
	 * where to *act* on one; without this a call site that only wants to show one has to keep
	 * the same flag by hand beside every submit it writes.
	 *
	 * Cleared as the next submit starts rather than when it lands, so a badge bound to it comes
	 * down when the user submits again instead of a round trip later, and cleared by
	 * {@link Form.reset} — a form put back to its initial values is not claiming a save.
	 */
	get wasSuccessful(): boolean {
		return this._wasSuccessful
	}

	/**
	 * Rewrite the payload on its way out, without touching the fields a component is bound to.
	 * The callback is handed a detached copy of the form's values and returns whatever the
	 * endpoint reads, so a field can be renamed, dropped, combined or computed with nothing on
	 * screen changing and dirtiness still answering for the values the user actually sees.
	 *
	 * It runs on every later submit until another call replaces it, which is what makes it a
	 * statement about the endpoint's shape rather than about one request; a `reset()` leaves it
	 * alone for the same reason. Assembling the body at the call site instead is the alternative
	 * it exists to avoid, and it costs the file detection, the null handling and the `_method`
	 * spoofing that only go through a submit.
	 *
	 * The callback's argument is typed as the form's fields, which is what it is handed on an
	 * ordinary submit. A partial submit hands it fewer keys than that — the ones `only` named.
	 */
	transform(callback: (data: T) => Record<string, any>): this {
		this._transform = callback

		return this
	}

	/**
	 * Whether anything differs from the baseline. The comparison walks every field and this is
	 * read on every re-render of every component bound to it, so a form from `useForm` answers
	 * from a cache; one constructed directly compares on each read, having no reactivity to
	 * invalidate a cache with.
	 */
	get isDirty(): boolean {
		return this._dirtyMemo ? this._dirtyMemo() : differsFromBaseline(this)
	}

	setInitialData(data: Partial<T>) {
		for (const field in this.defaultData) {
			if (data[field] !== undefined) {
				(this as any)[field] = snapshot(data[field])
				this.initialData[field] = snapshot(data[field])
			}
		}
	}

	setCurrentDataAsInitial() {
		this.initialData = snapshot(this.rawData())
	}

	data() {
		const data: any = {}

		for (const property in this.defaultData) {
			data[property] = (this as any)[property]
		}

		return data as T
	}

	/**
	 * The same values as {@link data}, with Vue's proxies stripped so the result can be handed
	 * to {@link snapshot}. Kept apart from `data()` on purpose: reading a field through its
	 * proxy is what registers the dependency, so the dirtiness check has to keep using the
	 * proxied form or a change nested inside a field would never be noticed.
	 */
	private rawData(): T {
		const data: any = {}

		for (const property in this.defaultData) {
			data[property] = toRaw((this as any)[property])
		}

		return data as T
	}

	reset() {
		for (const field in this.defaultData) {
			// Snapshotted separately, or the field and the baseline would be the same object
			// and the form could never read as dirty again.
			(this as any)[field] = snapshot(this.defaultData[field])
			this.initialData[field] = snapshot(this.defaultData[field])
		}

		this.errors.clear()

		// A form back at the values it was built with is not reporting the last save any more.
		// The success path sets this again after the reset it may have asked for.
		this._wasSuccessful = false
	}

	/**
	 * The config for the three verbs that take a body. Progress is watched only where there is
	 * something to watch: a `get` and a `delete` send no body, and asking axios to report on one
	 * they do not have would put a key in the config object that only the payload belongs in.
	 */
	private bodyConfig(
		headers: Record<string, string>,
		multipart: boolean,
		config: Required<SubmitOptions<T>>
	): AxiosRequestConfig {
		if (!multipart && !config.onUploadProgress) {
			return { headers }
		}

		if (multipart) {
			// Set before the first event arrives, so a bar bound to `progress` appears with the
			// upload rather than at whatever fraction the connection first reports.
			this._progress = 0
		}

		return {
			headers,
			onUploadProgress: (event: AxiosProgressEvent) => {
				if (multipart) {
					// `total` is absent when the body's length is not known ahead of time,
					// which leaves the fraction with nothing to be a fraction of.
					this._progress = event.total
						? Math.round((event.loaded * 100) / event.total)
						: 0
				}

				config.onUploadProgress?.(event)
			}
		}
	}

	/**
	 * Sends the form and hands back a {@link FormRequest} to hang the outcome handlers on.
	 * A submit made while one is already in flight is dropped rather than queued, so a
	 * double-click cannot fire two requests or let the second one's `errors.clear()` wipe
	 * what the first recorded. Dropping rather than cancelling is deliberate: aborting the
	 * request in flight would not stop the handler already running on the server, so the two
	 * would overlap and both complete, with only the second one's answer ever seen.
	 * See {@link FormRequest.inert} for what the dropped submit's handle does.
	 *
	 * `R` is the response body, which is the one thing about a submit this class cannot know.
	 * Name it — `form.post<CreatedUser>('/users')` — and `onSuccess` and `promise` both carry it.
	 * It defaults to `any` rather than `unknown` so that a call site reaching into the payload
	 * without naming a type keeps compiling.
	 */
	submit<R = DefaultResponse>(
		action: HttpAction,
		route: string,
		options: SubmitOptions<T> = {}
	): FormRequest<R> {
		if (this._processing) {
			return FormRequest.inert<R>()
		}

		const config = {
			...submitDefaults,
			...defined(options)
		}

		this.errors.clear()
		this._processing = true
		this._wasSuccessful = false

		let submitData: Record<string, any>
		let multipart: boolean

		try {
			submitData = {
				...snapshot(this.rawData()),
				...config.dataOverrides
			}

			// Narrowed before the rewrite below, because `only` names the form's own fields and
			// a rewrite is free to leave none of them: run the other way round, a subset asked
			// for by field name would be matched against keys that answer to the endpoint.
			if (config.only) {
				submitData = narrowTo(submitData, config.only as string[])
			}

			// The payload is already a detached clone, so a callback that edits its argument in
			// place cannot reach the live fields — and the fields are what the form goes on
			// showing and comparing for dirtiness, whatever shape leaves here.
			if (this._transform) {
				submitData = this._transform(submitData as T)
			}

			// Read after both, so a file the rewrite added asks for a multipart body and one on a
			// field left out of a partial submit does not.
			const files = fileFields(submitData)

			multipart = config.forceFormData || files.length > 0

			if (multipart && (action === 'get' || action === 'delete')) {
				const asked = files.length > 1
					? `the fields ${files.join(', ')} hold a file`
					: files.length > 0
						? `the field ${files[0]} holds a file`
						: 'forceFormData was set'

				throw new Error(
					`[Form] A ${action} carries its fields in the query string, which has nowhere `
					+ `to put a file and no encoding that would survive one, but ${asked}. Send `
					+ `it with post, put or patch instead.`
				)
			}

			if (multipart) {
				submitData = withNullsAsEmpty(submitData)
			}
		} catch (e) {
			// Nothing has been sent, so there is no `.finally()` coming to release the flag.
			// Left set, it would fail the in-flight check above on every later submit and the
			// form would go quiet for the rest of its life.
			this._processing = false

			throw e
		}

		const headers: Record<string, string> = { ...laravelHeaders }

		// The verb actually sent. PHP fills `$_POST` and `$_FILES` from the body of a POST and
		// of nothing else, so a multipart PUT or PATCH reaches Laravel with every field empty —
		// no error, no files, and a validator failing on what the browser plainly sent. Naming
		// the real verb in the body is the way round it that Laravel's own form helper uses.
		let verb: HttpAction = action

		if (multipart) {
			// What axios reads to build the `FormData` itself, out of the same plain object a
			// JSON submit hands over: nested fields become `a[b]`, arrays `a[]`, dates ISO
			// strings, and files are passed through. It then drops this header again so the
			// browser can set the one carrying the boundary, which only it knows.
			headers['Content-Type'] = 'multipart/form-data'

			if (action === 'put' || action === 'patch') {
				submitData._method = action
				verb = 'post'
			}
		}

		// `get` and `delete` take a request config where the other three take a body, so the
		// fields go under `params` for those two. Handed over bare they are read as
		// configuration instead: nothing reaches the server, and a field named `url`,
		// `baseURL`, `headers` or `timeout` quietly redirects or rewrites the request.
		// Typed on the result rather than as a type argument on the call: `verb` is still a
		// union here, so the callee is a union of signatures and TypeScript will not take one.
		const sent: Promise<AxiosResponse<R>> = verb === 'get' || verb === 'delete'
			? this._client[verb](route, {
				params: submitData,
				headers
			})
			: this._client[verb](route, submitData, this.bodyConfig(headers, multipart, config))

		const request: Promise<R> = sent
			.then((response: AxiosResponse<R>) => {
				if (config.resetAfterSuccess) {
					this.reset()
				} else {
					this.setCurrentDataAsInitial()
				}

				// After the reset above, which clears it: the values are back where they
				// started, but the submit that put them there still succeeded.
				this._wasSuccessful = true

				return response.data
			})
			.catch((e: unknown) => {
				const error = FormError.from(e)

				if (error.isValidation) {
					this.errors.record(error.data.errors)

					// The outcome follows what was stored, not the shape that arrived: a bag
					// whose fields all carry an empty array is a non-empty object holding no
					// message, and routing that to `onValidation` fails the submit in silence —
					// no field marked, and the handler that would have shown the response
					// message never called.
					error.isValidation = this.errors.any()
				}

				throw error
			})
			// Ahead of every handler the call site attached, so a button bound to
			// `processing` is already released by the time one of them opens a dialog.
			.finally(() => {
				this._processing = false
				this._progress = null
			})

		return new FormRequest<R>(request)
	}

	get<R = DefaultResponse>(route: string, options: SubmitOptions<T> = {}) {
		return this.submit<R>('get', route, options)
	}

	post<R = DefaultResponse>(route: string, options: SubmitOptions<T> = {}) {
		return this.submit<R>('post', route, options)
	}

	put<R = DefaultResponse>(route: string, options: SubmitOptions<T> = {}) {
		return this.submit<R>('put', route, options)
	}

	patch<R = DefaultResponse>(route: string, options: SubmitOptions<T> = {}) {
		return this.submit<R>('patch', route, options)
	}

	delete<R = DefaultResponse>(route: string, options: SubmitOptions<T> = {}) {
		return this.submit<R>('delete', route, options)
	}
}

export default function useForm<T extends Record<string, any>>(
	fields: T,
	options: FormOptions = {}
): Form<T> & T {
	const form = reactive(new Form<T>(fields, options)) as unknown as Form<T> & T

	/*
	 * Dirtiness is a deep walk of every field, run on every re-render of every component bound
	 * to `isDirty`, so the answer is cached against the reactive values it read and computed
	 * again only when one of them moves.
	 *
	 * Built here rather than in the constructor because a `computed` created there would close
	 * over the unwrapped instance, and reading a raw field registers no dependency: the cache
	 * would fill on the first read and never invalidate, freezing dirtiness at whatever it was
	 * the first time anything asked. Slow is a cost; frozen is a form that cannot be saved.
	 *
	 * The comparison stops at the first difference it finds, leaving the fields past it unread
	 * and so untracked. That is safe rather than lucky: reaching a difference at all means the
	 * answer is already `true`, and it can only turn `false` again through a write somewhere on
	 * the path that produced it — every step of which was read, and so is tracked.
	 */
	const dirty = computed(() => differsFromBaseline(form))

	// The cast is what a private member costs from outside the class; the alternative is a
	// public installer, which would reserve a field name to serve one call site in this file.
	const memoized = form as unknown as { _dirtyMemo: () => boolean }

	memoized._dirtyMemo = () => dirty.value

	return form
}
