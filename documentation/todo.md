# Form helper package — TODO

A Vue 3 form helper for Laravel back ends: holds field state, tracks dirtiness, submits over
axios, records Laravel's 422 field errors against the fields that produced them, and hands
back a chainable outcome-named handle (`onSuccess` / `onValidation` / `onFailure` /
`onFinally`).

`src/Form.ts` and `src/Errors.ts` started as verbatim copies of the escort app's
`resources/js/Helpers/`. **They have since diverged** — the `AxiosInstance` override and the
scaffold added ~25 lines to `Form.ts`, so line references below are now offset against this
copy and no longer point at the app's. `Errors.ts` is still identical. Treat the references as
"roughly here, find the symbol"; they get re-derived once the bug pass settles, at which point
they should probably become symbol names instead.

## Settled decisions

**axios is required, not abstracted.** No transport adapter, no fetch/XHR fallback. Submits
go on the consumer's *default* axios instance (`import axios from 'axios'`), because axios
interceptors are per-instance — `axios.create()` starts with an empty chain
(`axios/lib/core/Axios.js`), so an owned instance would silently orphan the host project's
401/419 handling. Using their default instance means their interceptors, their
`axios.defaults`, and their XSRF cookie handling all apply for free.

Consequences that are not optional:

- `axios` and `vue` are **peerDependencies**. As a regular dependency a version mismatch
  installs a nested copy, and "the default instance" stops being the same object as the
  consumer's — their interceptors quietly stop covering submits, with no error.
- The package **never writes to `axios.defaults`**. Anything it needs goes in per-request
  config, so it cannot change unrelated requests in the host app.

Rejected: a transport adapter interface, a bundled fetch/XHR client, a package-owned
`axios.create()` instance, an `onSessionExpired` hook, and CSRF refresh-and-retry. All of
them trade away automatic interceptor coverage for flexibility nobody asked for. Revisit
only if a consumer genuinely cannot take an axios dependency.

**One consumer, and it is the escort app.** This is for your own projects, not npm at large,
and the app switches to consuming the package rather than keeping its copy. Two consequences:

- Every rename or behaviour change costs a sweep through the app's call sites, so they all
  land in one pass before the switch. That — not third-party stability — is why the API
  changes below come before the migration rather than after it.
- Surface nobody calls does not get built. Anything additive can wait until a call site
  actually wants it.

## Bugs

- [ ] **`get()` and `delete()` send the payload as an axios config object** — `src/Form.ts:279`.
      `axios.get(url, config)` / `axios.delete(url, config)` take config, not a body, so the
      data is never sent — and a field named `url`, `method`, `params`, `headers`,
      `baseURL`, `timeout`, or `data` silently reconfigures or redirects the request. Route
      these two verbs through `params`.
- [ ] **Constructor and `reset()` alias `defaultData` into the live fields** —
      `src/Form.ts:204-206`, `246-250`. Object and array fields are copied by reference, so
      `form.tags.push(...)` mutates `defaultData.tags` and the defaults are permanently
      corrupted. `reset()` then points `initialData[field]` at the same object as the live
      field, so `isDirty` compares an object to itself and reads `false` forever after.
      Deep-clone on construction and on every read of the defaults.
- [ ] **Any `Date` field is permanently dirty** — `src/Form.ts:202`, `227`, `233`. The
      `JSON.parse(JSON.stringify(...))` snapshot turns `Date` into a string, so `deepEqual`
      compares a string against a `Date`, bails at its `typeof !== 'object'` guard, and
      returns `false`. The `instanceof Date` branch at `src/Form.ts:169` can never fire.
      Also makes `initialData: T` a type lie. Use `structuredClone`. Live in the escort app
      wherever a PrimeVue `DatePicker` feeds a form field.
- [ ] **A synchronous throw in `submit()` strands `processing` at `true` forever** —
      `src/Form.ts:271-277`. `errors.clear()` and `_processing = true` run before the clone;
      a circular reference throws straight out of `submit()`, the `.finally()` is never
      attached, and every later submit hits the in-flight guard and returns `inert()`. Wrap
      the setup so `_processing` is released before rethrowing.
- [ ] **A 422 carrying `errors: {}` routes to `onValidation` and records nothing** —
      `src/Form.ts:52`. `Boolean({})` is `true`. The user gets a dead submit with no message
      anywhere. Require a non-empty error bag.
- [ ] **`Errors.record` assumes every message is an array** — `src/Errors.ts:9`. A field whose
      value is a plain string stores its first *character*. Normalize both shapes.
- [ ] **`onFinally` ordering breaks for handlers attached after settlement** —
      `src/Form.ts:147-163`. `flush()` drains the `finally` queue on every call, so a
      `onFinally` registered before the outcome runs ahead of an `onSuccess` registered
      after it, contradicting the documented "runs after the handler for that outcome".
      Handlers that throw inside `flush()` during `settle()` also surface as unhandled
      rejections rather than reaching the caller.
- [ ] **`deepEqual` edge cases** — `src/Form.ts:166`. No cycle guard (stack overflow), `NaN`
      makes a field permanently dirty, and `['a']` compares equal to `{0: 'a'}`. Missing an
      explicit `: boolean` return type. Prefer a small tested deep-equal over this one.
- [ ] **Options with `undefined` values override the defaults** — `src/Form.ts:266-269`.
      Spreading `{ resetAfterSuccess: undefined }` wins over the default, which bites when a
      call site forwards an optional variable. Drop undefined before merging.

## API changes to land before the first release

Painful to change once published.

- [ ] **`FormData` / file upload support.** The `JSON.parse(JSON.stringify(...))` clone turns
      `File` and `Blob` into `{}`, so uploads are impossible today. Needs the `_method`
      spoofing path for `PUT`/`PATCH` with files, and `onUploadProgress` exposed.
- [ ] **Response typing.** `submit()` returns a bare `FormRequest` (`FormRequest<any>`), so
      `onSuccess(data => ...)` is `any` everywhere. Thread `R` through: `post<TResponse>(...)`.
- [ ] **Send the Laravel headers per request.** `Accept: application/json` above all — it is
      what makes `expectsJson()` true so validation failures come back as a 422 body instead
      of a redirect — plus `X-Requested-With: XMLHttpRequest`. Today the escort app only gets
      this because its `bootstrap.js` sets it on the global instance; that is an invisible
      dependency that would not travel with the package.
- [x] **Optional `AxiosInstance` override.** Landed as `useForm(fields, { client })`, stored on
      a private `_client` defaulting to the default axios instance. It is deliberately not a
      `data()` key, so it never rides along in a payload, and it needs no `markRaw` — an axios
      instance is callable and Vue's reactive conversion skips functions. The test suite injects
      through it rather than mocking the `axios` module.
- [ ] **`FormError` types.** `data` and `response` are `any` but `response` is literally an
      `AxiosResponse`, so axios types leak through an untyped surface. Type them properly,
      pass `cause` via `super(message, { cause })` instead of assigning a same-named
      property, and add `Object.setPrototypeOf(this, FormError.prototype)` so `instanceof`
      survives consumers compiling to an ES5 target.
- [ ] **Reserved-name collisions.** `useForm` returns `Form<T> & T` (`src/Form.ts:328`), so a
      field named `data`, `get`, `post`, `delete`, `submit`, `reset`, `errors`, `processing`,
      or `isDirty` silently shadows the API with no type error. `errors` has the same problem
      against `clear`, `record`, `get`, `any`, `all`, `store`. No collisions exist in the
      escort app today. Throw in dev on collision, and document the reserved list.
- [ ] **Collapse `Errors`' dual storage** — `src/Errors.ts:4`. `store` plus own properties,
      synced only inside `record`/`clear`; `any()` reads one and `get()` prefers the other,
      so a direct `form.errors.foo = 'x'` desyncs them. Pick one representation.
- [ ] **Nested error keys.** Laravel sends `items.0.name`. It is stored under that literal
      key so bracket access works, but `ErrorsFor<T>` does not model it and there is no typed
      accessor. Decide the shape before the API is frozen.
- [ ] **Rename `is_dirty` to `isDirty`** — the only snake_case member. 15 call sites in the
      escort app. It is also an uncached getter running a full deep compare over reactive
      proxies on every re-render; consider memoizing.
- [ ] **Replace the bare `console.error`** — `src/Form.ts:141`. Library code should not log
      unconditionally; gate it behind a dev check or a configurable hook.
- [ ] **Missing surface — deferred.** `transform()`, `only()` / partial submit, `setError()`,
      `clearErrors(...fields)`, `hasErrors`, `wasSuccessful`. All additive, so none of them
      freeze the API; build one when a call site needs it. The exception is `cancel()` via
      `AbortController`, which would let the silent drop-duplicate-submit rule at
      `src/Form.ts:262` become something the caller controls — decide that rule's fate
      alongside the `inert()` item below, because together they are breaking.
- [ ] **`FormRequest.inert()`** — `src/Form.ts:118-120` returns a promise that never settles,
      so `onFinally` never runs and the promise is retained forever. Decide whether a dropped
      submit should be observable at all.
- [ ] **Dead code:** the commented-out `// this.initialData = {}` at `src/Form.ts:201`, and
      the `// region not used functions` block at `src/Errors.ts:27-51`.

## Packaging

- [x] `package.json`: `peerDependencies` for `axios` (`^1.0.0`) and `vue` (`^3.0.0`), both
      also in `devDependencies`. No runtime `dependencies`. Marked `private` until the name
      is settled.
- [ ] Vite lib mode with `external: ['axios', 'vue']`. `vite.config.ts` exists but carries
      only the `test` block so far.
- [ ] `vue-tsc` for the `.d.ts` output; `exports` map.
- [x] Test harness. Vitest, `environment: 'node'` — the helper touches no DOM, and with the
      client injected there is nothing to module-mock. `npm test`, `npm run typecheck`.
      13 characterisation tests in `tests/Form.test.ts` pin current submit, validation,
      failure and dirtiness behaviour; `tests/support/client.ts` is the axios double.
- [x] ESLint, **aligned to the escort app's config rule for rule**. Same ESLint 10.8.1, same
      `@eslint/js` 10.0.1, same separate `@typescript-eslint/parser` + `eslint-plugin`, and the
      same core formatting rules rather than `@stylistic` — so a disable comment means the same
      thing in both repos. Dropped as app-only: `eslint-plugin-vue`, `better-tailwindcss`, the
      generated-file ignores, most browser globals. Two deliberate additions, both flagged in
      `eslint.config.js`:
      - `@typescript-eslint/no-explicit-any` as a **warning** (29 of them). The escort config
        does not enable typescript-eslint's recommended set at all, so this never fires there.
        Kept because the response-typing and `FormError` items below are what retire them.
      - `no-trailing-spaces` + `eol-last`. **Worth porting back:** the escort `.editorconfig`
        already asks for both, but no ESLint rule enforces them, so `object-curly-newline`'s
        fixer emits trailing spaces that the editor then silently strips — `eslint --fix` and
        the editor disagree about files nobody has touched.
- [ ] Tests for the bugs themselves. The clone, aliasing, and stranded-`processing` bugs are
      two lines of test each, and want writing failing-first with their fixes.
- [ ] README stating plainly: *requests go through your default axios instance, so your
      interceptors apply* — and that axios and vue must already be installed.
- [ ] Decide the published package name. The folder name is a placeholder.

## Relationship to the escort app

**Decided: the app switches to consuming the package.** Its `resources/js/Helpers/Form.ts` goes
away once the breaking items have landed together — the `is_dirty` rename, `get`/`delete`
moving to `params`, whatever `inert()` and the duplicate-submit rule become, and the `Errors`
storage collapse. Everything else on the list is additive and can follow at any time.

Watch on the way over: `get()` and `delete()` have never actually sent their payload, so fixing
that bug means those requests start carrying data the server has never received. Check what the
affected routes do with it before assuming the fix is invisible.

Its `bootstrap.js` registers the 401/419 reload on the global axios instance and covers form
submits today only because the helper imports that same instance. That keeps working under the
settled design. Its global `X-Requested-With` line stays needed regardless, for `useDatatable`
and the ~55 direct `axios.delete` call sites.
