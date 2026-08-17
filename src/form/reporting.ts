/**
 * Where the package sends the faults it has nowhere else to put.
 *
 * Both of them are reached from a promise callback nobody holds, so rethrowing would surface as
 * an unhandled rejection pointing at this package and naming neither the form nor the handler.
 * Writing them to the console instead only puts them where a developer happens to be looking,
 * which is why installing a handler is offered: a thrown handler is a fault the application's
 * own error reporting should see, on the same terms as any other exception it collects.
 */

/**
 * - `unwatched-failure` — a submit failed and no `onFailure` handler was attached to hear it.
 * - `handler-threw` — a handler the call site chained onto a submit threw, and the rest of the
 *   chain ran without it.
 */
export type FormEventKind = 'unwatched-failure' | 'handler-threw'

export interface FormEvent {
	kind: FormEventKind;
	/** What the console would have said, so a handler that only forwards has something to send. */
	message: string;
	/** A `FormError` for `unwatched-failure`; whatever was thrown for `handler-threw`. */
	cause: unknown
}

export type FormErrorHandler = (event: FormEvent) => void

let handler: FormErrorHandler | null = null

/**
 * Routes every fault the form module reports to `handler` instead of the console — one handler
 * for the module, because this is application-wide plumbing rather than something a call site
 * repeats per form.
 *
 * Pass `null` to put the reports back on the console, or `() => {}` to drop them entirely.
 */
export function setFormErrorHandler(next: FormErrorHandler | null): void {
	handler = next
}

/**
 * With no handler installed the console is all there is, so a fault is still reported rather
 * than swallowed. The message and cause go as two arguments so a console keeps the cause
 * inspectable instead of flattening it into a string.
 */
export function report(kind: FormEventKind, message: string, cause: unknown): void {
	if (!handler) {
		console.error(message, cause)

		return
	}

	try {
		handler({
			kind,
			message,
			cause
		})
	} catch (e) {
		// The handler is host code and can fail like any other. Falling back to the console keeps
		// the fault it was told about from disappearing along with it, and swallowing its own
		// throw is what stops a broken handler becoming a second unhandled rejection.
		console.error(message, cause)
		console.error('[Form] the installed error handler threw', e)
	}
}
