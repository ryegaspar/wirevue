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
npm run build      # vite lib build + tsc declarations into dist/
```

Run a single test file with `npx vitest run tests/Form/Form.test.ts`, or a single case with
`npx vitest run -t 'part of the test name'`.

`npm run lint` exits clean but prints 26 `no-explicit-any` **warnings**. Do not silence them
per-line. Most are not debt and are not going anywhere: the deliberate defaults
(`DefaultResponse`, `FormError.data` — only a call site knows what its endpoints return), the
`Record<string, any>` field-bag constraint (`unknown` would reject an `interface` with no index
signature), and the `(this as any)[field]` splicing that putting fields on the instance costs.
`documentation/todo.md` breaks down which are which under the ESLint item.

## Repository state

A git repository, tested, and packaged. The listed bugs are fixed, the breaking API changes have
landed, and `npm run build` produces a consumable `dist/`. What remains is the migration itself —
install into the consuming app, then sweep its call sites — plus additive work that does not
block it. `package.json` stays `private` — it blocks `npm publish`, not a `file:` or workspace
install. `documentation/todo.md` tracks the rest.

**Modules are published as subpaths, and there is no root entry.** `wirevue/form` resolves to
`src/form/index.ts`; `import ... from 'wirevue'` is meant to fail. A root barrel would re-export
every module and so drag each one's types into consumers that never import it. A new module gets
its own `src/<name>/` directory, its own `index.ts`, an `exports` entry, and a Vite `lib.entry`
key of `'<name>/index'` so its output lands beside its declarations.

`src/form/Form.ts` and `src/form/Errors.ts` began as verbatim copies of an internal "escort" app's
`resources/js/Helpers/` and **have since diverged** — the bug fixes landed here and not there.
The app still runs its own copy, so fixes made here need porting back, or the app switches to
consuming the package. Line references in `documentation/todo.md` no longer point reliably at
either copy: treat them as "roughly here, find the symbol".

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

- **A duplicate submit is dropped, never cancelled.** Aborting the request in flight would not
  stop the handler already running on the server, so the two would overlap and both complete
  with only the second answer seen — two rows on a create endpoint, which no database
  transaction prevents, since two committed transactions are still two rows. Real cancellation
  needs a server-side lock or idempotency key, which is application work.

Already rejected: a transport adapter interface, a bundled fetch/XHR client, a package-owned
`axios.create()`, an `onSessionExpired` hook, CSRF refresh-and-retry, and `cancel()` via
`AbortController`.

## Architecture — the form module

Two files behind `src/form/index.ts`, ~580 lines. This is all `src/` holds today.

**`src/form/Form.ts`**

- `useForm(fields)` (default export) wraps `new Form(fields)` in Vue's `reactive()` and returns
  `Form<T> & T` — every field is spliced onto the instance as an own property, so `form.email`
  and `form.post(...)` sit on the same object. That is why a field named `data`, `submit`,
  `errors`, etc. silently shadows the API (see the reserved-name item in the TODO).
- `Form` keeps three views of the data: `defaultData` (what the form was constructed with, used
  by `reset()`), `initialData` (the dirty-tracking baseline, re-snapshotted after every
  successful submit), and the live fields on `this`. `data()` reassembles the live fields by
  iterating `defaultData`'s keys, so **only keys present at construction are ever submitted**.
  Snapshots go through a `snapshot()` helper built on `structuredClone`, which keeps a `Date` a
  `Date` and a `File` a `File` — a JSON round trip flattened both and left the field
  permanently dirty. It throws on anything with no structured-clone representation, a function
  most likely, so callers holding state across the call must release it before that escapes.
- `submit()` drops — does not queue, and does not cancel — a submit made while one is in flight,
  returning `FormRequest.inert()`, so a double-click cannot fire twice or let the second submit's
  `errors.clear()` wipe what the first recorded. That handle runs `onFinally` and no outcome
  handler, and rejects its promise; it settles under a fourth `OutcomeKind`, `dropped`, that
  nothing can register against. `_processing` is released in `.finally()`
  *before* any call-site handler runs, so a button bound to `processing` is already enabled when
  a handler opens a dialog.
- `FormError.from()` normalises every rejection: `status` and `data` are always present (a request
  that never reached the server carries status 0 and an empty body). `isValidation` is a 422
  that *left a message on a field* — an endpoint that calls `abort(422, 'message')`, or sends
  `errors: {}`, or sends `errors: { email: [] }`, has nothing to mark against an input and
  routes to `onFailure` instead. See the `Errors.ts` note below for which half decides that.
- `FormRequest` is the outcome router. Handlers are named after the outcome they answer to, so
  none of them need to test what they were given. It attaches its own `.then` in the constructor,
  so a failure never escapes as an unhandled rejection. A flush triggered by a handler attached
  after the outcome waits a microtask, so the rest of the chain lands before the `finally` queue
  drains; handlers run behind a guard, so one that throws cannot skip the ones behind it.

**`src/form/Errors.ts`**

`Errors` stores each field's *first* message as an own property, and nowhere else — so
`form.errors.email` reads in a template, `ErrorsFor<T>` types it, and `any()`/`all()` enumerate
the same properties rather than a parallel copy. A private `store` alongside them used to be a
second answer to "is this field at fault", desynced by any write that skipped `record()`.
`FormError.from` still decides `isValidation` from the *shape* of the bag, but `submit()` has
the last word: it records first, then sets `isValidation` from `errors.any()`, so a 422 whose
fields all carry empty arrays routes to `onFailure` with the response message instead of failing
in silence.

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
