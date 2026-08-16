# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

`wirevue`, a Vue 3 helper package for Laravel back ends, being extracted from an existing
application. **The form helper is the first module, not the whole package** — `useDatatable` and
`useFilters` are expected to follow, which is why the directory layout and `exports` shape are
open questions rather than settled ones. See "Package scope" in `documentation/todo.md`.

The form module holds field state, tracks dirtiness, submits over axios, records Laravel's 422
field errors against the fields that produced them, and returns a chainable outcome-named handle
(`onSuccess` / `onValidation` / `onFailure` / `onFinally`).

## Commands

```
npm test           # vitest run
npm run test:watch
npm run typecheck  # tsc --noEmit
npm run lint       # eslint .
npm run lint:fix
```

Run a single test file with `npx vitest run tests/Form/Form.test.ts`, or a single case with
`npx vitest run -t 'part of the test name'`.

`npm run lint` exits clean but prints ~29 `no-explicit-any` **warnings**. That is deliberate:
they are tracked debt owned by the response-typing and `FormError` items in
`documentation/todo.md`, and the count is meant to fall as those land. Do not silence them
per-line.

## Repository state

Scaffolded but not yet packaged, and not a git repository. Still missing: Vite lib mode with
`external: ['axios', 'vue']`, `vue-tsc` for the `.d.ts` output, the `exports` map, a README, and
a decision on the published name — `wirevue` is a placeholder, and `package.json` is marked
`private` until then. `documentation/todo.md` tracks all of it.

`src/Form.ts` and `src/Errors.ts` are **verbatim copies** of an internal "escort" app's
`resources/js/Helpers/`. Line references in `documentation/todo.md` point at both. The app still
runs its own copy; fixes made here need porting back, or the app switches to consuming the
package. Keep line-level drift in mind when editing.

## Read `documentation/todo.md` first

It is the authoritative spec and backlog: settled architecture decisions with their rationale, a
list of known bugs with exact line references, and the API changes to land before the first
release. Most tasks in this repo are already itemised there. When a fix lands, tick its box and
correct any line references that moved.

## Settled decisions — do not relitigate

- **axios is required, never abstracted.** Submits go on the consumer's *default* axios instance
  (`import axios from 'axios'`), because axios interceptors are per-instance —
  `axios.create()` starts with an empty chain, so a package-owned instance would silently orphan
  the host app's 401/419 handling.
- **`axios` and `vue` must be peerDependencies**, not dependencies. A nested copy would make "the
  default instance" a different object from the consumer's, with no error.
- **Never write to `axios.defaults`.** Anything the package needs goes in per-request config.

Already rejected: a transport adapter interface, a bundled fetch/XHR client, a package-owned
`axios.create()`, an `onSessionExpired` hook, and CSRF refresh-and-retry.

## Architecture — the form module

Two files, ~460 lines. This is all `src/` holds today.

**`src/Form.ts`**

- `useForm(fields)` (default export) wraps `new Form(fields)` in Vue's `reactive()` and returns
  `Form<T> & T` — every field is spliced onto the instance as an own property, so `form.email`
  and `form.post(...)` sit on the same object. That is why a field named `data`, `submit`,
  `errors`, etc. silently shadows the API (see the reserved-name item in the TODO).
- `Form` keeps three views of the data: `defaultData` (what the form was constructed with, used
  by `reset()`), `initialData` (the dirty-tracking baseline, re-snapshotted after every
  successful submit), and the live fields on `this`. `data()` reassembles the live fields by
  iterating `defaultData`'s keys, so **only keys present at construction are ever submitted**.
  Snapshots currently use `JSON.parse(JSON.stringify(...))`, which is the root of several listed
  bugs (`Date`, `File`/`Blob`, aliasing).
- `submit()` drops — does not queue — a submit made while one is in flight, returning
  `FormRequest.inert()`, so a double-click cannot fire twice or let the second submit's
  `errors.clear()` wipe what the first recorded. `_processing` is released in `.finally()`
  *before* any call-site handler runs, so a button bound to `processing` is already enabled when
  a handler opens a dialog.
- `FormError.from()` normalises every rejection: `status` and `data` are always present (a request
  that never reached the server carries status 0 and an empty body). `isValidation` is a 422
  *carrying field errors* — an endpoint that calls `abort(422, 'message')` is stating a business
  rule and routes to `onFailure` instead.
- `FormRequest` is the outcome router. Handlers are named after the outcome they answer to, so
  none of them need to test what they were given. It attaches its own `.then` in the constructor,
  so a failure never escapes as an unhandled rejection.

**`src/Errors.ts`**

`Errors` stores each field's *first* message twice — as an own property (so `form.errors.email`
works in templates and `ErrorsFor<T>` types it) and in a private `store` (so `any()`/`all()` can
enumerate). The two are synced only inside `record()`/`clear()`; collapsing them to one
representation is a listed API change.

## Conventions

Tabs for indentation, single quotes, no semicolons except where ASI requires one. Comments in
this codebase explain *why* a line is the way it is, usually naming the failure mode it prevents —
match that register rather than narrating what the code does.

**Comments must stand on their own.** Never reference `documentation/todo.md`, this file, any
other document, or the application this package was extracted from. Those move, get rewritten,
or stop being reachable, and a comment pointing at them rots into a dead link that outlives what
it described. State the constraint or failure mode directly instead: a reader with only the file
in front of them should get the whole reason. Planning and progress belong in
`documentation/todo.md`; the reasoning belongs in the code. The same goes for tests — describe
what the behaviour is, not who currently depends on it.

This applies to source, tests, and config alike. Naming *what the package is for* is fine —
"applications that consume this package" — but naming a specific consumer is not.
