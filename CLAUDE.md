# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

`wirevue`, a Vue 3 helper package for Laravel back ends, extracted from an existing application.
**The form helper is the first module, not the whole package** — `useDatatable` and `useFilters`
are meant to follow, which is what the directory layout and `exports` shape are built for.

The form module holds field state, tracks dirtiness, submits over axios, records Laravel's 422
field errors against the fields that produced them, and returns a chainable outcome-named handle
(`onSuccess` / `onValidation` / `onFailure` / `onFinally`).

## Tech

**Peer dependencies, and no runtime dependencies at all:** `vue` (`^3.0.0`) and `axios`
(`^1.0.0`). Both are peers rather than dependencies on purpose — a nested copy would make "the
default axios instance" a different object from the consumer's, with no error.

**axios is required and never abstracted.** Submits go on the consumer's *default* axios instance
(`import axios from 'axios'`), because axios interceptors are per-instance: `axios.create()`
starts with an empty chain, so a package-owned instance would silently orphan the host app's
401/419 handling. Consumers can pass their own instance through `useForm(fields, { client })`.
The package never writes to `axios.defaults` — anything it needs goes in per-request config, so
it cannot change unrelated requests in the host app.

**Build:** Vite in library mode, ESM only, with `axios` and `vue` externalised. One entry per
module, keyed by its published path (`'form/index'`), so output lands at `dist/form/index.js`.
Declarations come from `tsc -p tsconfig.build.json` (`emitDeclarationOnly`, `rootDir: src`), which
mirrors the source tree onto the same paths. `vue-tsc` is not used and is not needed — there are
no `.vue` SFCs here.

**Tests:** Vitest, `environment: 'node'`. The helper touches no DOM, and the axios client is
injected rather than module-mocked; `tests/support/client.ts` is the double.

**Lint:** ESLint flat config, `@typescript-eslint` parser and plugin. `npm run lint` exits clean
but prints `no-explicit-any` **warnings**. Do not silence them per-line — most are deliberate:
the response defaults (`DefaultResponse`, `FormError.data` — only a call site knows what its
endpoints return), the `Record<string, any>` field-bag constraint (`unknown` would reject an
`interface` with no index signature), and the `(this as any)[field]` splicing that putting fields
on the instance costs.

`package.json` is `private`, which blocks `npm publish` but not a `file:` or workspace install.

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

## Package layout

**Modules are published as subpaths, and there is no root entry.** `wirevue/form` resolves to
`src/form/index.ts`; `import ... from 'wirevue'` is meant to fail with
`ERR_PACKAGE_PATH_NOT_EXPORTED`. A root barrel would re-export every module and so drag each one's
types into consumers that never import it.

A new module gets its own `src/<name>/` directory, its own `index.ts` as the entry, an `exports`
entry in `package.json`, and a Vite `lib.entry` key of `'<name>/index'` so its output lands beside
its declarations.

## Architecture — the form module

Three files behind `src/form/index.ts`, ~725 lines. This is all `src/` holds today.

**`src/form/Form.ts`**

- `useForm(fields)` (default export) wraps `new Form(fields)` in Vue's `reactive()` and returns
  `Form<T> & T` — every field is spliced onto the instance as an own property, so `form.email`
  and `form.post(...)` sit on the same object. That is also why a field named `data`, `submit`,
  `errors` and so on silently shadows the API.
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
  `errors.clear()` wipe what the first recorded. Aborting the in-flight request instead would not
  stop the handler already running on the server, so both would complete and only the second
  answer would be seen — two rows on a create endpoint, which no database transaction prevents.
  That handle runs `onFinally` and no outcome handler, and rejects its promise; it settles under
  a fourth `OutcomeKind`, `dropped`, that nothing can register against. `_processing` is released
  in `.finally()` *before* any call-site handler runs, so a button bound to `processing` is
  already enabled when a handler opens a dialog.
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

**`src/form/reporting.ts`**

The two faults the module has nowhere else to put — a failure with no `onFailure` attached, and a
handler that threw — go through one `report()` rather than a bare `console.error`. Neither can be
rethrown: both are reached from a promise nobody holds, so a throw would surface as an unhandled
rejection naming this package instead of the call site. `setFormErrorHandler` (exported from
`wirevue/form`) hands them to the host's own error reporting, which is where a fault in call-site
code belongs; with none installed the console is the fallback, and a handler that throws is caught
and falls back to it too. It is module-level, not a `FormOptions` entry — where an application
sends errors is one decision for the app, not one every `useForm` call repeats, and
`FormRequest.inert()` is static with no form to read an option from. Deliberately **no**
`process.env.NODE_ENV` gate: bundlers replace that string textually and this package defines
nothing at build time, so the check would read differently depending on who compiled it and not at
all in unbundled ESM. `setFormErrorHandler(() => {})` is the off switch instead.

## Conventions

Tabs for indentation, single quotes, no semicolons except where ASI requires one. Comments in
this codebase explain *why* a line is the way it is, usually naming the failure mode it prevents —
match that register rather than narrating what the code does.

**Comments must stand on their own.** Never reference this file, any document under
`documentation/`, or the application this package was extracted from. Those move, get rewritten,
or stop being reachable, and a comment pointing at them rots into a dead link that outlives what
it described. State the constraint or failure mode directly instead: a reader with only the file
in front of them should get the whole reason. The same goes for tests — describe what the
behaviour is, not who currently depends on it.

This applies to source, tests, and config alike. Naming *what the package is for* is fine —
"applications that consume this package" — but naming a specific consumer is not.

## Documentation

`documentation/todo.md` holds the backlog and the rationale behind decisions already made.
`documentation/migration.md` covers moving the consuming application onto this package, which is
deferred.
