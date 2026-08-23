# @ryegaspar/wirevue — TODO

A Vue 3 helper package for Laravel back ends, extracted from an existing app. **The form module
is the first of several, not the whole package.** Everything below the "Package scope" section
concerns the form module unless it says otherwise.

The form module holds field state, tracks dirtiness, submits over axios, records Laravel's 422
field errors against the fields that produced them, and hands back a chainable outcome-named
handle (`onSuccess` / `onValidation` / `onFailure` / `onFinally`).

`src/form/Form.ts` and `src/form/Errors.ts` started as verbatim copies of the escort app's
`resources/js/Helpers/`. **They have since diverged**, in path as well as content: the files
moved under `src/form/` when the module layout settled, `Form.ts` is 1,034 lines against the app's
329, and `Errors.ts` 91 against its 52 now the dual storage is gone. Line references below no
longer point at either copy reliably — treat them as "roughly here, find the symbol". Prefer
naming the symbol when writing new ones.

## Where this stands

**The bug list is clear** — all ten, including the empty-field bag that the fixes themselves
turned up. `npm test` (254 across the three modules, 169 of them the form module's),
`npm run lint` and `npm run typecheck` all pass. Lint prints 77 `no-explicit-any` warnings
deliberately, 33 of them the form module's; see the ESLint item.

**It builds and it is importable.** `npm run build` emits `dist/form/index.js` plus its
declarations, and `@ryegaspar/wirevue/form` resolves and typechecks from a consumer package outside this
repo. See Packaging for what was verified rather than assumed.

**The breaking API changes are done.** The `Errors` dual-storage collapse (which took the
empty-field-bag edge with it), `inert()` (which settled the duplicate-submit rule with it), and
the `is_dirty` → `isDirty` rename have all landed. `get`/`delete` moving to `params` was breaking
on paper only — the app never called either. So the API is frozen as far as the migration is
concerned, and everything still open below is additive.

**The migration is deferred, and it lives in `documentation/migration.md`.** Installing the
package into the escort app and sweeping its call sites is work in the app rather than work here.
That document holds the two steps, what the sweep actually touches, and what to know before
starting it. Nothing in this file waits on it.

**Deferred work has its own page, `documentation/form-deferred.md`.** Anything weighed and put
down for now lives there with the condition that would bring it back, so it does not read as a gap
to be filled the next time someone works through this file. The `console.error` hook is the first
entry: it was built, and reverted for having no call site.

**`useDatatable` and `useFilters` are extracted, each with its own page** —
`documentation/usedatatable.md` and `documentation/usefilters.md`. Both are published, as
`@ryegaspar/wirevue/datatable` and `@ryegaspar/wirevue/filters`, and neither page has anything open. The dependency
question each raised — PrimeVue's event types, `@vueuse/core`'s `watchDebounced` — is closed the
same way, by inlining rather than declaring a package-wide peer for one module's want. What stays
here is the layout they land in, which is settled and package-wide.

**Next here.** Both shape decisions have landed — reserved names and nested error keys — so
nothing left below is one. What remains, none of it blocking, in rough order of cheapness:

- The rest of the deferred surface — `setError()`, `clearErrors(...fields)` and `hasErrors`, all
  three of them sugar over what the error bag already does — when a call site asks for one.
  `transform()`, `only` and `wasSuccessful` have landed; see the API section.
- Nothing left in the form module is cheaper before a publish than after, and the modules that
  were — `useDatatable` and `useFilters`, which is what froze the `exports` shape and the peer
  list — have both landed.

## Package scope

**Settled: the package is named `@ryegaspar/wirevue`, and it will carry more than the form helper.**
`useDatatable` is the second module, published as `@ryegaspar/wirevue/datatable`, and `useFilters` the
third, as `@ryegaspar/wirevue/filters`; each has its own page, `documentation/usedatatable.md` and
`documentation/usefilters.md`.

What stays here is the layout every module lands in. It is cheap now and expensive after the first
publish, because anything that imports the package pins it along with the `exports` shape:

- [x] **Directory layout.** One directory per module, each with its own `index.ts` as the entry:
      `src/form/{Form,Errors,index}.ts`, with `src/index.ts` re-exporting them.
- [x] **One entry or subpaths. Settled: both, subpaths first.** Every runtime helper is a named
      export of `@ryegaspar/wirevue`, and each module is also its own subpath —
      `import useForm from '@ryegaspar/wirevue/form'` and `import { useForm } from '@ryegaspar/wirevue'` are the same
      binding. **This reverses the original decision, which was subpaths only.** The reason given
      for it was that a root barrel drags each module's types into consumers who never import
      that module — `useDatatable` needs a PrimeVue type and the form module does not. That
      premise was retired by the decision below to inline the table event: with the shape stated
      as the datatable module's own, nothing under the root entry reaches for a type outside
      `axios` and `vue`, and both are required peers every consumer installs anyway. The cost the
      barrel was avoiding had already been paid off elsewhere.

      What the root entry deliberately leaves out:

      - **The Vite plugin.** `@ryegaspar/wirevue/icons/vite` runs in Node — it reads the filesystem and
        imports Vite's own types. Reaching it through an entry a browser bundle imports would put
        a build-time module in the application bundle, so it stays on its own subpath. Same for
        `@ryegaspar/wirevue/icons/virtual`, which is an ambient `declare module` and cannot travel through a
        barrel at all.
      - **A default export.** Four modules each have one and a barrel carries a single `default`,
        so choosing between them would make one helper's import shape differ from the other three
        for no inferable reason. Every name on the root entry is a named export.

      The re-exports are written out by name rather than starred, because `export *` drops a name
      exported by two of its sources instead of erroring, and `RequestError` is exported by both
      the form and datatable entries — a star form would silently leave it off.

      **The subpaths stay, and stay the narrower surface.** Naming a module directly resolves only
      that module's graph, which is what a consumer importing one helper wants. Adding the `.`
      entry was additive: no subpath changed.
- [x] **Code shared between modules lives in `src/shared/`, and is published through the modules
      that use it rather than under a subpath of its own.** `RequestError` and the normaliser
      under it are the first of it: `FormError` extends the class and the datatable reports a
      failed load as one, and both entries re-export it, so a call site names the type through a
      module it already imports and `@ryegaspar/wirevue/shared` stays unexported. One class rather than a
      copy per module is the point — two would leave `instanceof` false for whichever half a
      check was not written against — so the Vite output gives the shared code a single chunk,
      `output.chunkFileNames` puts it on the path its declarations already mirror, and a consumer
      outside this repo checks the identity rather than assuming it. A `.d.ts` reaching a file
      that has no `exports` entry is fine: `exports` governs what enters the package from
      outside, not what one file inside it imports from another.
- [x] **Peer dependencies are package-wide; npm has no per-module notion. Settled: no peer is
      added for a type — or a utility — one module wants.** The datatable module states the table
      event and the route it needs as its own shapes, and the filters module inlines the
      debounced watch it used to import, so a consumer that only imports `@ryegaspar/wirevue/form` is never
      asked for a UI library or a utility library. `peerDependenciesMeta` was the alternative and
      was not taken. See `documentation/usedatatable.md`, including the check that the inlined
      shapes still accept the real ones, and `documentation/usefilters.md`.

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

**A duplicate submit is dropped, never cancelled.** A submit made while one is in flight is not
sent at all. Aborting the request in flight instead would not stop the handler already running
on the server — an abort only stops the client listening — so the two would overlap, both
complete, and only the second answer would ever be seen. A double-click on a create endpoint
means two rows, which no database transaction prevents: two committed transactions are still two
rows. Real cancellation needs the server's cooperation, through a lock or an idempotency key,
and that is application work rather than something this package can offer.

Rejected: `cancel()` and an `AbortController` on the request.

**One consumer, and it is the escort app.** This is for your own projects, not npm at large,
and the app switches to consuming the package rather than keeping its copy. Two consequences:

- Every rename or behaviour change costs a sweep through the app's call sites, so they all
  land in one pass before the switch. That — not third-party stability — is why the API
  changes below come before the migration rather than after it.
- Surface nobody calls does not get built. Anything additive can wait until a call site
  actually wants it.

## Bugs

- [x] **`get()` and `delete()` send the payload as an axios config object.** Both now pass
      `{ params: submitData }`. The `as any` on the client call went with it: narrowing the
      action first means each branch calls a union of matching signatures, which TypeScript
      resolves on its own, so the mismatch the cast was hiding is now stated in the code. Five
      tests in `tests/Form/verbs.test.ts`, four failing first — the sharpest showed axios being
      handed `['url', 'baseURL', 'headers', 'timeout']` as its config.
- [x] **Constructor and `reset()` alias `defaultData` into the live fields.** Fixed by a
      `snapshot()` helper, applied on construction and on every read of the defaults, so the
      defaults, the baseline and the live field are three independent copies. `defaultData`
      itself is now cloned from the caller's object too, so a caller holding a reference to
      what it passed — props, a store — cannot shift the defaults later. Live victim in the
      app: `Pages/Public/ModelSignup.vue`, whose `languages`, `body_type` and `perks` are all
      `[] as string[]`; `reset()` on that form was permanently broken.
- [x] **Any `Date` field is permanently dirty.** Fixed by `structuredClone`, which keeps a
      `Date` a `Date`, so the `instanceof Date` branch in `deepEqual` can finally fire and
      `initialData: T` stops being a type lie. No change on the wire: axios JSON-serialises the
      payload either way, so a `Date` still leaves as an ISO string. Reachable in the app
      despite every form field being typed `string | null` — `TransferModal.vue` and
      `TransactionModal.vue` both guard with `typeof form.date === 'string' ? parse(...) :
      form.date`, which only makes sense if a `Date` can land there.
- [x] **A synchronous throw in `submit()` strands `processing` at `true` forever.** Fixed by
      releasing `_processing` before rethrowing. Note the original trigger is gone for a
      different reason: `structuredClone` handles circular references where `JSON.stringify`
      threw on them. The class of bug remains — a function-valued field still throws — but see
      the `deepEqual` item, which this makes worse.
- [x] **A 422 carrying `errors: {}` routes to `onValidation` and records nothing.** Fixed by an
      `isFieldErrors()` guard in place of `Boolean(data?.errors)`, so an empty bag routes to
      `onFailure` carrying the response `message` — the same place `abort(422, 'message')`
      already lands. It checks the type before the count, because `Object.keys` reports a
      string's character indices and an array's positions, so `errors: 'oops'` would otherwise
      read as a populated bag and record fields named `0`, `1`, `2`. Five tests in
      `tests/Form/validation.test.ts`, three failing first.
- [x] **`Errors.record` assumes every message is an array.** Fixed by taking `value[0]` only
      when the value is an array and the whole string otherwise, with the signature widened to
      `Record<string, string | string[]>` — the old one said `string[]` while accepting anything,
      since the call site reads `error.data.errors`, which is `any`. Anything that leaves the
      field with no message — an empty array, a number, a null — is now skipped rather than
      recorded as `undefined`, which used to make `any()` report a failure with nothing to show.
      Five tests in `tests/Form/Errors.test.ts`, four failing first.
- [x] **A bag whose every field is empty is the previous bug one level down.** `{ email: [] }`
      passes `isFieldErrors` — it is a non-empty object — so it routed to `onValidation` with
      nothing recorded. Fixed the second way, from what `record()` stored: the submit's `catch`
      records first and then sets `error.isValidation = this.errors.any()`, so the outcome and
      the rendered messages can no longer disagree. `isFieldErrors` stays, guarding `record()`
      from a non-bag rather than deciding the outcome, and `FormError.from` keeps its
      shape-based answer for a standalone caller. Two tests in `tests/Form/validation.test.ts`,
      one failing first. What made this affordable is the dual-storage collapse below: `any()`
      is now the single source of truth it was not before. Not reachable from Laravel, which
      never sends an empty array for a field.
- [x] **`onFinally` ordering breaks for handlers attached after settlement.** Both halves fixed.
      A flush triggered by a late registration now waits a microtask, which is what lets the
      rest of a chain land before the `finally` queue drains; `settle()` waits the same way, but
      only when a `finally` is queued and the outcome has no handler yet, so every ordinary
      chain still runs synchronously and awaiting `promise` still means the handlers have run.
      Handlers are called through a guard that reports a throw and carries on, so a failing
      `onSuccess` no longer skips the `onFinally` behind it. Six tests in
      `tests/Form/handlers.test.ts`, four failing first.
      One limit, now stated on `onFinally` itself: a handler attached in a *later task* than
      the `finally` it should follow cannot be ordered, because the cleanup has already run.
      The throw is reported through `console.error`, which is a second call site for the item
      below rather than a new decision.
- [x] **`deepEqual` edge cases.** All four fixed in place rather than by swapping in a
      dependency — the whole comparison is 30 lines and now has 9 tests of its own in
      `tests/Form/dirtiness.test.ts`. A `seen` map pairs each object with the one it is being
      compared against, so a cycle compares as deep as the cycle and stops; `Object.is`
      replaces `===`, so `NaN` no longer differs from itself; an `Array.isArray` mismatch is
      unequal, so `['a']` stops matching `{0: 'a'}`; and the return type is explicit.
      `Object.hasOwn` replaced `keys2.includes` on the way past, which drops the key walk from
      quadratic — it runs on every re-render.
      **What this did not fix:** anything with no own enumerable keys still compares *equal* to
      anything else in the same position, because both sides yield `[]`. A `Map` and a `Set` are
      what is left of that — `File` and `Date` are now answered by branches of their own, added
      with the `FormData` item, which also settled the `File` half this note used to defer. The
      same trap remains for anything else keyless: reference equality would flip it to permanently
      *dirty* instead, since `structuredClone` gives the baseline its own copy, so the answer has
      to be a branch that knows what the value is.
- [x] **Options with `undefined` values override the defaults.** Fixed by a `defined()` filter
      applied before the spread, so an option set to `undefined` means "not specified" — which
      is what forwarding an optional variable from a call site produces.
      **Landed without a failing test, deliberately: the bug is latent.** Both current options
      have falsy defaults, and neither use site can tell `undefined` from the default —
      `resetAfterSuccess` is read as `if (config.resetAfterSuccess)`, and `dataOverrides` is
      spread, where `undefined` and `null` are both no-ops. So the four tests in
      `tests/Form/options.test.ts` pin the rule rather than demonstrate a break; they passed before
      the fix as well, which was verified rather than assumed. What the fix actually buys is
      removing a constraint: until now the merge silently required every option to have a falsy
      default, and the first one that did not — `preserveErrors`, say — would have been lost
      with nothing to point at.

## API changes to land before the first release

Painful to change once published.

- [x] **`FormData` / file upload support.** A file anywhere in the payload — a field, an array,
      nested in an object — sends the body as multipart. `forceFormData` asks for one without a
      file, for an endpoint that expects multipart either way.
      **The package does not encode anything, and that is the finding.** axios's default
      `transformRequest` already builds the `FormData` from a plain object when the request
      config carries `Content-Type: multipart/form-data`, and `resolveConfig` then drops that
      header so the browser can set the one with the boundary. So the module decides *when* to
      ask, and hands over the same object a JSON submit would.
      **Verified end to end rather than assumed**, against a real `node:http` server: the body
      came back as `tags[]` repeated, `nested[line2]`, an ISO date, a file part with its filename
      and content type, and `_method=put`, under a boundary content type. That is also how the
      one Node limitation surfaced — see below.
      **`null` had to be handled here, and only here.** axios drops a null in `build()`, *before*
      the visitor runs, so a custom serializer cannot rescue one: a field the user cleared would
      arrive absent and an update meaning "remove my bio" would silently keep it. The payload
      goes through a pre-pass rendering nulls as `''`, which is what a browser's own form sends
      and what Laravel's `ConvertEmptyStringsToNull` turns back into a null — so JSON and
      multipart submits mean the same thing. Inside an array it matters twice over: a dropped
      entry shifts every one after it down an index.
      **`_method` spoofing, only when the body is multipart.** PHP fills `$_POST` and `$_FILES`
      from the body of a POST alone, so a multipart `PUT` reaches Laravel with every field empty —
      no error, just a validator failing on what the browser plainly sent. A `put` with no file
      is untouched, since a JSON body parses on any verb. A form with a field named `_method`
      would have it overwritten on a multipart update; it is not a reserved name, because it is
      not a member of either class.
      **`get` and `delete` refuse a file** rather than serialising one into a query string, and
      the throw names the fields holding one. The release of `_processing` on the way out is the
      same path the snapshot throw already used.
      **Progress is a reactive `form.progress`,** null unless a multipart submit is in flight and
      0–100 while one is, with `onUploadProgress` as the passthrough for a call site that wants
      axios's own event. Only a multipart submit moves it: a JSON body goes in one chunk, and a
      bar flashing 0 to 100 on every ordinary submit reports nothing. Three new reserved names
      came with it — `progress`, `_progress` and `bodyConfig` — all derived, all automatic.
      **The dirtiness question is answered by what the file *is*:** size, type, name and
      `lastModified`. Identity was never available — the baseline holds a `structuredClone` of
      the field, so reference equality would leave every file field dirty from the moment it was
      snapshotted — and the structural walk called any two files equal, so choosing a different
      one never marked the form dirty. Either side being file-like now decides the comparison, so
      a file no longer reads as equal to `{}`.
      **The `Date` branch had the same asymmetry and was fixed with it:** it asked whether *both*
      sides were dates, so a date against a bare object fell through to the key walk and compared
      equal, both having none. Two tests in `tests/Form/dirtiness.test.ts`, both verified failing
      against the old branch.
      **Browser-only, and stated in the README.** In Node, axios builds its multipart body with
      the `form-data` package, which takes streams and buffers and rejects a web `File`. Nothing
      to fix here — the target is a browser, and an SSR pass has no `File` to send — but it is
      why the end-to-end check above has to hand axios `env: { FormData: globalThis.FormData }`.
      26 tests in `tests/Form/uploads.test.ts`, 19 failing first. Of the seven that passed, four
      pin what must not move for a submit with no file in it. **The other three are the habit
      earning its keep:** the file-dirtiness pair asserting *clean* passed before the fix too,
      because a comparison that answers "clean" for every file satisfies them — they mean
      something only beside the two that failed.
- [x] **Response typing.** `R` is threaded through `submit()` and all five verbs, so
      `form.post<CreatedUser>('/users')` types both `onSuccess` and `promise`. **Additive, not
      breaking:** the default is `any`, not `unknown`, because 55 `onSuccess` call sites in the
      app reach into the payload without naming a type and `unknown` turns every one of them
      into a compile error — that makes naming the type mandatory rather than available.
      The default lives in one named alias, `DefaultResponse`, rather than being repeated at
      each of the eight generic positions, so flipping it later is a one-line change.
      `submit()` types `sent` on the result rather than passing a type argument to the call:
      `action` is still a union there, so the callee is a union of signatures and TypeScript
      will not take one. Four tests in `tests/Form/response-typing.test.ts`, verified failing
      first — they fail at `npm run typecheck` rather than in the test run, which is the right
      place for a typing change to be checked.
- [x] **Send the Laravel headers per request.** Both go out with every submit, in the request
      config and never on the client, so a form cannot change what the rest of the host
      application sends. A fresh copy per request, so nothing downstream can edit one submit's
      headers and have the next inherit the edit.
      **It was robustness rather than a fix, and it stays that way** — axios already defaults
      `Accept` to a list including `application/json`, which is enough for Laravel's
      `wantsJson()`, so nothing was broken for a consumer with no setup. What it buys is that
      the header is now stated where it can be read: leaning on another library's default is
      what makes the failure quiet if an interceptor ever rewrites it.
      Five tests in `tests/Form/headers.test.ts`, three failing first; the two that passed pin
      what must not move — the body and params where they were, and the client's defaults
      untouched.
      **Four assertions in `tests/Form/verbs.test.ts` changed with it**, because `get` and
      `delete` take the config where the fields go, so the object those tests compared whole now
      carries `headers` too. Three moved to asserting `payload.params`; the leak guard now
      expects exactly `headers` and `params` at the top level, which still proves no field
      reached it. The test client records a third argument now, and has a `configOf()` helper
      for the asymmetry between the verbs that take a body and the two that do not.
- [x] **Optional `AxiosInstance` override.** Landed as `useForm(fields, { client })`, stored on
      a private `_client` defaulting to the default axios instance. It is deliberately not a
      `data()` key, so it never rides along in a payload, and it needs no `markRaw` — an axios
      instance is callable and Vue's reactive conversion skips functions. The test suite injects
      through it rather than mocking the `axios` module.
- [x] **`FormError` types.** `response` is now `AxiosResponse | undefined`, `from()` takes
      `unknown` with the shape asserted once instead of an `any` parameter, `cause` goes through
      `super(message, { cause })` rather than a shadowing property, and
      `Object.setPrototypeOf(this, FormError.prototype)` keeps `instanceof` working for a
      consumer who downlevels the package to ES5.
      **`data` stays `any`, deliberately**, and is now documented as such rather than left
      looking unfinished. Only the call site knows what its endpoints return; anything narrower
      — an index-signature body type included — turns `error.data.message` into a compile error
      at 16 call sites, and breaks the one that passes the whole body to a function expecting a
      named shape.
      Four tests in `tests/Form/FormError.test.ts`. **No failing-first test here:** the typing
      is invisible at runtime, and the `setPrototypeOf` fix answers a transform this suite does
      not perform. They pin the contract instead — `instanceof`, `name`, `cause`, and a request
      that never reached the server carrying no response.
- [x] **Reserved-name collisions.** The constructor throws, naming every colliding field, before
      it assigns anything — a collision breaks the construction itself, not just the member a
      call site reaches for later: the loop that sets the fields walks `defaultData`, so a field
      of that name replaces the object being iterated part way through iterating it.
      **The list is derived, not written out.** `reservedNames()` reads every own and prototype
      name off a `Form` and an `Errors` built with no fields, so a member added to either class
      joins the list without anyone remembering to — which the README's old list, missing
      `defaultData`, `initialData`, `setInitialData` and `setCurrentDataAsInitial`, is the case
      for. The two fieldless probes are also why `assertUnreserved` returns on an empty bag
      before asking for the list: that is what stops them arriving back in it while it is built.
      `Errors`' members are reserved too — Laravel keys messages by field name and the bag stores
      them as properties, so a field named `clear` would leave it unable to clear itself.
      **Thrown always, not in dev only.** "Throw in dev" was the original wording, and there is
      no dev to detect: `process.env.NODE_ENV` is replaced textually by whichever bundler
      compiles the package and is absent entirely from an unbundled browser import — the same
      finding that `documentation/form-deferred.md` records against the `console.error` hook.
      Nothing is lost by throwing in production either, since there is no working form on the
      other side of the collision.
      Ten tests in `tests/Form/reserved-names.test.ts`, seven failing first (the three that pin
      what is still *accepted* — `is_dirty`, near-misses, an empty form — passed before). One of
      them is the drift guard: it derives the member list independently and asserts every name
      on it is refused, so restating the list by hand fails the suite.
      **Not typed, deliberately.** The collision is still not a compile error. A mapped
      constraint on `useForm`'s parameter could make it one, but it risks `T`'s inference at 55
      call sites to catch what construction now catches on the first render. Worth revisiting
      only if a collision survives to runtime in practice.
- [x] **Collapse `Errors`' dual storage** — `src/form/Errors.ts`. **Own properties won**, and
      the private `store` is gone: they are the representation a template reads and the one
      `ErrorsFor<T>` types, so the store was the copy that could be dropped without changing a
      single call site. `any()` counts own keys, `all()` spreads them, `get()` reads one — a
      direct `form.errors.foo = 'x'` now shows up in all three. Four tests in
      `tests/Form/Errors.test.ts`, two failing first (`any()` and `all()` were blind to a direct
      write; `get()` and `clear()` already read the surviving representation, so those two pin
      rather than demonstrate).
      One more test guards the thing the collapse could plausibly have broken: `any()` counts
      keys where it used to read a property, and a key being *added* is a different
      notification, so an `effect` on it must still re-run on `record()` and `clear()`. Verified
      it fails against an untracked enumeration rather than assumed.
- [x] **Nested error keys.** **Settled: storage stays flat, under the key the server sent.**
      Nesting it into `errors.items[0].name` would undo the dual-storage collapse — `clear()`,
      `any()` and `all()` all walk own keys, so a nested structure is a second one to keep in
      step — and it would invent a shape for a payload Laravel already sends flat. Nothing about
      the storage changed here, which three of the tests pin: a dotted key already recorded,
      counted, listed, cleared and routed to `onValidation` correctly.
      **`ErrorsFor<T>` now types the dotted half by shape** — an optional `${string}.${string}`
      index signature alongside the declared fields — so `form.errors['photos.0']` and
      ``form.errors[`photos.${i}`]`` both read while `form.errors.emial` stays an error: a
      misspelt flat field has no dot to excuse it. Deriving the exact paths from `T` instead was
      rejected: the index is a runtime value, so a listed path pins nothing the compiler can
      check, and a field typed `any` — which `Record<string, any>` permits — has no paths to
      derive at all, at real cost in compile time.
      **`first(field)` is the new surface**, and the only behaviour added: the message for a
      field or for anything beneath it, matching on `field` or `field.`. It replaces
      `Object.keys(errors).find(k => k.startsWith('photos'))`, hand-rolled at three call sites in
      the app, two of which already call `record()` — and it fixes what that idiom gets wrong,
      since a bare prefix test has `photos` answer for `photos_url`. Named after Laravel's
      `$errors->first()`, which is the same question in the same words.
      Twelve tests in `tests/Form/nested-keys.test.ts`, six failing first, plus three typing ones
      checked by `npm run typecheck` rather than the test run.
      `first` became a reserved field name the moment it landed, with no edit: the reserved list
      is derived from the class, which is the case for deriving it.
      **What the app actually needed, established rather than assumed.** Its only nested keys are
      `photos.*` (uploads) and `ids.*` (bulk actions); there is no array-of-objects validation
      anywhere in it, so `items.0.name` is a shape to be typed rather than a case to be served.
      All three `startsWith` sites are photo uploads that bypass the form entirely, on raw axios
      and `FormData` — so they come back through this only when the `FormData` item lands.
- [x] **Rename `is_dirty` to `isDirty`.** It was the only snake_case member. A clean break with
      no alias: one consumer, one sweep, and an alias would outlive the migration it was for.
      15 call sites in the escort app, 28 here. `is_dirty` is now an ordinary field name and
      `isDirty` a reserved one, which the reserved-name list below and the README both state.
- [x] **Memoize `isDirty`.** Landed as a `computed` assembled in `useForm` *after* `reactive()`
      and installed on a private `_dirtyMemo`, which the getter answers from when it is there.
      In the constructor it would have closed over the raw instance, where a field read registers
      no dependency: the cache would fill on the first read and never invalidate, freezing
      dirtiness rather than merely being slow. `new Form(...)` unwrapped keeps working and
      compares on every read — there is no reactivity around it to invalidate a cache with, so
      caching one there is the same freeze by another route.
      **Measured rather than assumed:** 20,000 reads of a 40-field form with nothing changing
      went from 6.75s to 6ms; with a write before each read — every one a real comparison — it is
      0.9s, which is the floor the cache cannot go below and what the old path was paying per
      render.
      The comparison itself moved out of the getter into a free `differsFromBaseline(form)`
      rather than a second method, so the memo can run it against the proxy without reserving
      another field name. `_dirtyMemo` reserves one, automatically: the list is derived from the
      instance, and the drift-guard test covers it with no edit. The README's hand-written copy
      of that list needed one.
      **The comparison short-circuits, and that is safe rather than lucky.** It stops at the
      first difference, leaving later fields unread and so untracked — but reaching a difference
      means the answer is already `true`, and it can only turn `false` again through a write on
      the path that produced it, every step of which was read.
      Six tests in `tests/Form/dirtiness.test.ts`, one failing first: the one that counts the
      comparisons behind three unchanged reads, which was 3 and is now 1. The rest pin
      invalidation — a write, a nested write, `reset()`, the baseline a successful submit
      re-takes — and the uncached path on an unwrapped `Form`.
      **One existing test changed with it, and the change is the point.** A watcher on `isDirty`
      used to re-run on every write to a field; it now re-runs only on the write that moves the
      answer, because Vue does not notify a computed's dependents when its value did not change.
      `['a', 'ab', 'abc']` typed into a field is one re-render of everything bound to dirtiness
      instead of three. What the test still pins is that the write itself is what the watcher
      sees — the half to rule out when dirtiness looks like it is lagging an input.
      **Narrowed, deliberately:** a write that bypasses reactivity — `toRaw(form).name = 'x'` —
      no longer shows up on the next read, since nothing marks the cache stale. Stated in the
      README beside the on-blur caveat it belongs with.
- **Replacing the bare `console.error` is deferred** — moved to
      `documentation/form-deferred.md`, which holds why, and what the attempt at it established.
      Short version: the only worthwhile form of the fix is a hook the application installs, and
      the one consumer has no error reporter to install one from. The two `console.error` calls
      stay as they are. **Do not re-propose this** until there is somewhere for a fault to go.
- [x] **`transform()`, partial submits and `wasSuccessful`.** Three of the six on the missing
      surface list, built in one pass because the first two are the same question — what leaves
      the form, as against what the form holds.
      **`transform()` is a setting on the form and `only` is a submit option, and that split is
      the decision.** A transform states how a form's fields map to its endpoint's shape, which is
      the same on every submit it makes; a subset states what one request is for. A subset that
      persisted would silently narrow the next full save, with nothing in the payload to say so —
      and a one-shot `only()` is the same trap one branch away, since a call site that sets one and
      returns before submitting leaves it for whatever submits next. As an option it has no
      lifetime to get wrong, and it costs no reserved field name.
      **Order in the payload pipeline is load-bearing.** `only` narrows before `transform`
      rewrites, because `only` names the form's own fields and a rewrite is free to rename every
      one of them; both run before the file scan, so a file a transform added asks for a multipart
      body and a file on a field a partial submit left out no longer refuses a `get`. Both sit
      inside the `try` that releases `_processing`, so a callback that throws cannot leave the form
      unable to submit again.
      **The callback cannot reach the fields.** It is handed the detached clone the submit already
      makes, so editing it in place changes the payload and nothing else: the fields go on
      rendering and `isDirty` goes on answering for the values the user can see. Typed
      `(data: T) => Record<string, any>`. `T` is a small lie under `only`, which hands it fewer
      keys than that; `Partial<T>` instead would make `data.name.toUpperCase()` a compile error at
      every ordinary call site, which is the larger one.
      **`only` is typed `(keyof T)[]`, so a misspelt field is a compile error**, and refused at
      runtime too, for the call site that is not typechecked: sent as it stood, the payload would
      go out missing exactly what it meant to send and nothing anywhere would name the key that
      was wrong. An empty list is not that mistake — it says send nothing, and does.
      **`wasSuccessful` clears as the next submit starts rather than when it lands,** so a message
      bound to it comes down on the click instead of a round trip later. `reset()` clears it as
      well — a form back at its initial values is not claiming a save — which is why the success
      path sets it *after* the `resetAfterSuccess` branch that would otherwise wipe it on the way
      past. A dropped submit leaves it alone, though nothing can observe that: a drop only happens
      while a submit is in flight, and that one has already cleared it.
      Four reserved names came with them — `transform`, `wasSuccessful`, `_transform` and
      `_wasSuccessful` — all automatic, since the list is derived; the README's hand-written copy
      needed the edit.
      26 tests across `tests/Form/transform.test.ts`, `partial.test.ts` and
      `was-successful.test.ts`, 25 failing first. The one that passed pins what must not move: a
      partial submit leaves every field on the form where it was, which ignoring `only` entirely
      also satisfies.
- [ ] **Missing surface — deferred.** `setError()`, `clearErrors(...fields)`, `hasErrors`. All
      additive, so none of them freeze the API; build one when a call site needs it. `setError()`
      shrank to sugar when the storage collapsed — `form.errors.email = '…'` is now a first-class
      message, counted by `any()` and returned by `all()` — and `hasErrors` is `any()` under
      another name, so `clearErrors(...fields)` is the only one of the three that does something
      the bag cannot already do: `clear()` is all or nothing.
      `cancel()` is not on this list; see the duplicate-submit decision above.
- [x] **`FormRequest.inert()`.** A dropped submit runs no outcome handler, runs `onFinally`, and
      rejects its promise. Nothing reached the server, so there is no result to report;
      `onFinally` is the cleanup a call site pairs with the attempt it just made; and a promise
      left pending strands whatever awaited it for the life of the page. It settles under a
      fourth `OutcomeKind`, `dropped`, that nothing can register against — which is also what
      keeps it out of the unwatched-failure warning. Five tests in `tests/Form/dropped.test.ts`,
      four failing first.
- [x] **Dead code:** the `// region not used functions` block. Settled with the collapse above.
      `toJSON()` went: it existed to hide `store` from `JSON.stringify`, and with one
      representation the default serialisation already emits exactly what it emitted. `get()`,
      `any()` and `all()` stayed — `any()` and `all()` are documented in the README and `any()`
      now decides the validation outcome, and `get()` is the accessor for keys a declared
      property cannot reach, which is what Laravel's `items.0.name` needs. The region marker
      went with them. (The commented-out `// this.initialData = {}` went with the clone
      rewrite.)

## Packaging

- [x] `package.json`: `peerDependencies` for `axios` (`^1.0.0`) and `vue` (`^3.0.0`), both
      also in `devDependencies`. No runtime `dependencies`. Marked `private` until the name
      is settled.
- [x] Vite lib mode, ESM only, `external: ['axios', 'vue']`. Verified externalised rather than
      assumed: the built file opens with `import m from "axios"` and carries none of axios's own
      symbols. One entry per module keyed by its published path — `'form/index'` — so the output
      lands at `dist/form/index.js` beside its declarations. `sourcemap: true`, and the map
      carries `sourcesContent`, so it is self-contained and `src` need not ship.
- [x] **Entry points.** `exports` has `./form` (`types` then `import`, in that order — TypeScript
      needs `types` first) plus `./package.json`, `files: ["dist"]`, and `sideEffects: false`.
      There is a `.` entry now as well, and still no `main`, `module` or root `types`: those are
      the fields a resolver that ignores `exports` reads, and such a resolver could never have
      found the subpaths either — `@ryegaspar/wirevue/form` under `moduleResolution: node10` looks for
      `@ryegaspar/wirevue/form/index.d.ts`, which the package does not ship. Adding them would advertise
      support for a resolver the rest of the package does not have. `prepack` runs the build, so a
      tarball can never ship a stale `dist`.
- [x] `.d.ts` output via `tsc -p tsconfig.build.json` — `emitDeclarationOnly` with `rootDir: src`
      and `outDir: dist`, which mirrors the source tree and so lands on the same paths as the
      Vite output. `vue-tsc` was never needed: it exists to pull types out of `.vue` SFCs and
      this package has none.
- [x] **Resolution proved, not assumed.** A throwaway consumer package outside this repo, with
      `@ryegaspar/wirevue`, `axios` and `vue` installed into its `node_modules`, resolves `@ryegaspar/wirevue/form` at
      runtime under plain `node` (default export callable, fields spliced on, dirtiness live) and
      typechecks against the shipped `.d.ts` under `moduleResolution: bundler` — including the
      chained handlers and `form.errors.name`. The root entry was proved the same way when it was
      added: every helper callable as a named import of `@ryegaspar/wirevue`, and `useForm`, `RequestError`
      from the form module and `RequestError` from the datatable module each identical to the
      binding its subpath hands out, so `instanceof` holds across both spellings. A subpath with
      no `exports` entry still fails with `ERR_PACKAGE_PATH_NOT_EXPORTED`. `npm pack --dry-run`
      ships `dist/**`, `types/**` and `package.json`, no `src`, no tests.
- [x] Test harness. Vitest, `environment: 'node'` — the helper touches no DOM, and with the
      client injected there is nothing to module-mock. `npm test`, `npm run typecheck`.
      13 characterisation tests in `tests/Form/Form.test.ts` pin current submit, validation,
      failure and dirtiness behaviour; `tests/support/client.ts` is the axios double.
- [x] ESLint, **aligned to the escort app's config rule for rule**. Same ESLint 10.8.1, same
      `@eslint/js` 10.0.1, same separate `@typescript-eslint/parser` + `eslint-plugin`, and the
      same core formatting rules rather than `@stylistic` — so a disable comment means the same
      thing in both repos. Dropped as app-only: `eslint-plugin-vue`, `better-tailwindcss`, the
      generated-file ignores, most browser globals. Two deliberate additions, both flagged in
      `eslint.config.js`:
      - `@typescript-eslint/no-explicit-any` as a **warning**, 33 — the count it started at. The
        escort config does not enable typescript-eslint's recommended set at all, so this never
        fires there. **The original framing — that the typing items would retire them — was
        wrong**: those items landed and took 7 between them, and the payload boundary has since
        put 5 back. What is there is mostly not debt. 26 are in `src/form/Form.ts`, 6 in the
        test client — which took two more when it started recording the request config — and 1 in
        `tests/Form/partial.test.ts`, on the cast that reaches a runtime guard the types otherwise
        make unreachable. Of the 26:
        - **6 are deliberate and staying.** `DefaultResponse` and `FormError.data` — only a call
          site knows what its own endpoints return; the same fact accounts for both warnings in
          `src/shared/RequestError.ts`, which are that one moved up to the base rather than two
          more — and the four on the payload boundary
          (`transform`'s return, `_transform`, `narrowTo`'s parameter and return), which are the
          same fact one step earlier: the body a form sends is the endpoint's shape, not the
          form's.
        - **5 are the field-bag constraint**, `Record<string, any>`. `unknown` does not
          substitute: an `interface` without an index signature is not assignable to
          `Record<string, unknown>`, so `useForm<SomeInterface>(...)` would stop compiling.
        - **7 are the `(this as any)[field]` splicing** and the untyped bags it is walked into,
          which is what putting fields on the instance costs. They go only if that design does.
          (Counted as 6 here until the categories were added up against the linter.)
        - **8 are genuinely retireable** — `deepEqual`'s two parameters could be `unknown` with
          narrowing, and the handler table's payload plumbing could be typed against the
          outcome it belongs to. Worth its own item if the count is ever worth chasing.
      - `no-trailing-spaces` + `eol-last`. **Worth porting back:** the escort `.editorconfig`
        already asks for both, but no ESLint rule enforces them, so `object-curly-newline`'s
        fixer emits trailing spaces that the editor then silently strips — `eslint --fix` and
        the editor disagree about files nobody has touched.
- [x] Tests for every bug on the list, written failing-first with each fix — 68 across eight
      files. The clone, aliasing and stranded-`processing` ones are 11 tests in
      `tests/Form/snapshots.test.ts`; `deepEqual` is 12 in `tests/Form/dirtiness.test.ts` (6 of
      them failing first: two stack overflows, two `NaN`, two array-against-object; the last
      three pin that a watcher on `isDirty` re-runs on the write itself, which is what rules
      the package out when dirtiness looks like it is lagging an input). Each was verified to
      fail against the old behaviour before the fix went in. **Keep the habit** — it has caught
      two tests that would have passed for the wrong reason. The aliasing and `Date` bugs needed
      *separate* reverts to demonstrate, because a JSON round trip deep-copies just as well as
      `structuredClone`; and the `any()` reactivity test passes under both storage schemes, so
      it was checked against an untracked key enumeration instead.
- [x] README. Leads on the peers and on *requests go through your default axios instance, so
      your interceptors apply* — with the corollary that the package never writes to
      `axios.defaults`. Then the API: submitting, the four outcome handlers as a table, options,
      errors, dirtiness. Two caveats a reader would otherwise hit as bugs: the reserved names a
      field cannot use, and that `isDirty` can only be as live as whatever writes to the field.
- [x] Package name: **`@ryegaspar/wirevue`**, settled. `private: true` stays for now — it blocks only
      `npm publish`, not a `file:` or workspace install, so local consumption is available
      throughout. Drop it when there is a build worth publishing.

## Relationship to the escort app

**Decided: the app switches to consuming the package,** and its `resources/js/Helpers/Form.ts`
goes away. Every breaking change it was waiting on has landed, so what is left is a sweep through
the app — deferred, and written up in `documentation/migration.md`: the two steps, the one rename
the sweep costs, what to know going in, and an app-side `InputNumber` bug that will look like a
package regression the day the switch happens.

Two things stay here because they shape the package rather than the migration. The app is the
only consumer, which is why breaking changes were front-loaded into one pass and why surface
nobody calls does not get built — see "One consumer" under Settled decisions. And every fix on the
bug list landed here and not in the app's copy, so until the switch happens the app runs without
them.
