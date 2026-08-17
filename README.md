# wirevue

Vue 3 helpers for Laravel back ends.

Each helper is published as its own subpath, so importing one never pulls in the dependencies of
another. The form module is the first; `useDatatable` and `useFilters` are expected to follow.

```js
import useForm from 'wirevue/form'
```

## Requirements

`axios` and `vue` are **peer dependencies** — install them in the consuming application:

```
npm install axios vue
```

They are peers rather than dependencies on purpose. A nested copy of axios would be a different
object from the one the application configured, and the guarantee below would quietly stop
holding.

## Requests go through your default axios instance

Submits are sent on `axios` itself — the default instance, the same one you get from
`import axios from 'axios'`. **Your interceptors already cover them.** A 401/419 handler
registered in the application's bootstrap applies to form submits without being told to, as do
`axios.defaults`, the XSRF cookie handling, and any request or response interceptor.

This package never writes to `axios.defaults`. Anything a request needs goes in that request's
own config, so nothing it does can change requests it did not make.

To send on a different instance — another `baseURL`, an isolated interceptor chain, or a double
under test — pass one:

```js
const form = useForm({ email: '' }, { client: myAxiosInstance })
```

## Usage

```js
import useForm from 'wirevue/form'

const form = useForm({
	name: '',
	email: ''
})
```

Every field is spliced onto the form as its own property, so `form.email` and `form.post(...)`
sit on the same object and `v-model="form.email"` works directly.

```vue
<input v-model="form.email">
<small v-if="form.errors.email">{{ form.errors.email }}</small>

<button :disabled="form.processing || !form.isDirty">Save</button>
```

### Submitting

`get`, `post`, `put`, `patch` and `delete` all take a route and return a handle to attach
handlers to. `get` and `delete` send the fields as query parameters; the rest send a body.

```js
form.post('/users')
	.onSuccess(data => close(data.id))
	.onValidation(() => focusFirstError())
	.onFailure(error => toast(error.message))
	.onFinally(() => refresh())
```

Each handler is named for the outcome it answers, so none of them has to test what it was
given:

| Handler | Runs when |
| --- | --- |
| `onSuccess(data)` | The request succeeded. Receives the response body. |
| `onValidation(error)` | A 422 carrying field errors. They are already recorded on `form.errors` before this runs, so register it only to do something further. |
| `onFailure(error)` | Anything the form cannot fix by retyping: a conflict, a refused business rule, a 5xx, a request that never reached the server. A 422 that carries only a message lands here too. |
| `onFinally()` | Every outcome, after the handler for that outcome. |

All four are optional and chainable. A failure with no `onFailure` attached is reported rather
than lost, and a handler that throws does not stop the ones behind it — see
[Where faults are reported](#where-faults-are-reported) for where those two go.

`error` is a `FormError`: `status` and `data` are always present, so a request that never
reached the server carries status 0 and an empty body rather than nothing at all.

To drive a request by hand, `form.post('/users').promise` settles for every outcome, validation
included.

### Typing the response

Name the response body on the verb and both `onSuccess` and `promise` carry it:

```ts
interface CreatedUser {
	id: number
	name: string
}

form.post<CreatedUser>('/users')
	.onSuccess(user => close(user.id))   // user is CreatedUser

const user = await form.put<CreatedUser>('/users/1').promise
```

The type argument is optional and defaults to `any`, so a call site that reaches into the
payload without naming a type keeps working.

### Double submits

A submit made while one is already in flight is **dropped**, not queued and not cancelled: no
second request goes out. The handle you get back runs `onFinally` and no outcome handler — the
submit still in flight will report its own result — and its promise rejects, so anything
awaiting it resumes rather than hanging.

Cancelling instead would not help. Aborting only stops the browser listening; the handler on the
server runs to completion either way, so the two would overlap and both take effect while you
saw only the second one's answer.

### Options

```js
form.post('/users', {
	resetAfterSuccess: true,
	dataOverrides: { role: 'admin' }
})
```

`resetAfterSuccess` restores the values the form was built with; by default it keeps them and
takes what was submitted as the new baseline. `dataOverrides` is merged over the fields for that
one request. An option set to `undefined` means "not specified", so forwarding an optional
variable leaves the default in place.

### Errors

```js
form.errors.email        // first message for the field, or undefined
form.errors.any()        // is anything recorded
form.errors.all()        // every recorded message, keyed by field
form.errors.clear()      // discard them
```

Laravel's 422 field errors are recorded against the fields that produced them. Each submit
clears what the last one recorded.

The messages are held as properties of `form.errors` and nowhere else, so one you assign
yourself — `form.errors.email = 'Already taken.'` — renders and counts in `any()` and `all()`
exactly like a recorded one, and is cleared by the same `clear()`.

A 422 only reaches `onValidation` if it left a message on at least one field. One that names no
field, or names fields with no message, is a failure carrying the response's own message.

### Dirtiness

```js
form.isDirty             // does anything differ from the baseline
form.reset()             // back to the values the form was built with
form.setInitialData({ name: 'Ada' })
```

The baseline is what the form was constructed with, re-taken after every successful submit. The
comparison is structural and handles `Date`s, nested objects and arrays, and values that refer
back to themselves.

`isDirty` is a getter, so it re-evaluates whenever a field changes — as long as something
writes to the field. A component that only writes its model on blur will leave the form clean
while the user is still typing, which is a property of that component rather than of the form.

### Where faults are reported

Two things happen that no handler asked to hear about: a submit fails with no `onFailure`
attached, and a handler chained onto a submit throws. Neither can be rethrown — both are reached
from a promise nothing holds — so they go to `console.error` by default.

Hand them to your own error reporting instead:

```js
import { setFormErrorHandler } from 'wirevue/form'

setFormErrorHandler(({ kind, message, cause }) => {
	Sentry.captureException(cause, { extra: { kind, message } })
})
```

One handler covers every form in the application. `kind` is `'unwatched-failure'` (`cause` is
the `FormError`) or `'handler-threw'` (`cause` is whatever was thrown). Nothing goes to the
console once a handler is installed, so `setFormErrorHandler(() => {})` silences the package and
`setFormErrorHandler(null)` puts it back. A handler that throws is caught, and its report falls
back to the console rather than being lost.

### A field cannot be named after the API

Fields share the object with the methods, so a field named `data`, `errors`, `processing`,
`submit`, `reset`, `get`, `post`, `put`, `patch`, `delete` or `isDirty` shadows the member of
the same name. Only keys present at construction are ever submitted, so add every field up
front, even the empty ones.

## Development

```
npm test           # vitest run
npm run typecheck  # tsc --noEmit
npm run lint       # eslint .
npm run build      # ESM bundle + .d.ts into dist/
```
