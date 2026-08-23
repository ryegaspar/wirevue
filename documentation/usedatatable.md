# @ryegaspar/wirevue — useDatatable

Extracting the app's `useDatatable` into `@ryegaspar/wirevue/datatable`, the second module after the form
helper. `useFilters`, which drives one, followed as a third and has its own page,
`documentation/usefilters.md`.

**`useDatatable` is extracted.** Both parts have landed — everything the composable does, now
including infinite scroll and the error surface — and nothing on this page is open.
`documentation/form.md` stays authoritative for the package as a whole; the settled layout
decisions below are recorded there, and the form module's remaining work is unaffected by any of
this.

## Why it comes before a publish

The `exports` shape and the peer list are what any consumer pins the moment it installs the
package. A second module added afterwards can only add subpaths; it cannot change what the first
publish said about either. So the questions worth answering while there is still nothing installed
anywhere are the ones this module raises, not the ones the form module has left.

All three are now settled. Two stay settled; the entry-point one was reopened once, by a later
decision on this page that removed the reason for it:

- **One directory per module, each with its own `index.ts` as the entry.** `src/datatable/`
  alongside `src/form/`, its own `exports` entry, and a Vite `lib.entry` key of `'datatable/index'`
  so the bundle lands beside its declarations.
- **Subpaths, with a root entry over them.** `import useDatatable from '@ryegaspar/wirevue/datatable'` and
  `import { useDatatable } from '@ryegaspar/wirevue'` are the same binding. This was originally settled as
  subpaths only: a root barrel would re-export every module and drag each one's types into
  consumers that never import it, which was exactly this module's problem, since it needs a table
  event type and the form module does not. **Inlining that type retired the objection** — see
  below — so the root entry was added afterwards, additively, with the subpaths unchanged and
  still the narrower surface. The Vite plugin is the one thing kept off it, because it runs in
  Node.
- **No peer dependency for one module's type.** Settled by inlining; see below.

## Settled: the type is inlined, and no peer is declared

Peer dependencies are package-wide and npm has no per-module notion of one, so declaring PrimeVue
would have asked a consumer that only ever imports `@ryegaspar/wirevue/form` for a UI library it never
loads. Subpaths do not solve this — they keep the *type graph* apart while the install prompt
stays package-wide.

So `DataTableChangeEvent` is declared in `src/datatable/useDatatable.ts`: every field optional,
each one widened to a supertype of what the real events carry. `peerDependenciesMeta` was the
alternative and was not taken — it keeps the real type at the cost of a package-wide entry for
something one module wants.

**Checked rather than assumed.** A consumer compiled against the app's own `node_modules`
typechecks with all three of PrimeVue's `DataTableSortEvent`, `DataTablePageEvent` and
`DataTableFilterEvent` assigned to the inlined type, and with `dt.change` bound as a `@sort`
handler. Reopen this only if the inlined shape drifts against theirs, which that check is the way
to notice.

`RouteQueryOptions` went the same way, and needed no decision: the composable only ever calls
`route.url({ mergeQuery })`, so `DataTableRoute` states that structurally. A Wayfinder route
object satisfies it, and the same check confirms it.

## What has landed

`src/datatable/useDatatable.ts` and its `index.ts`, published as `@ryegaspar/wirevue/datatable`. Everything
the app's version does: the parameters, the load, `change`, `setFilters`, the row edits, the
seeded first page, the row effects, and infinite scroll. 57 tests in `tests/Datatable/`, in the
same `environment: 'node'` as the rest of the suite.

The axios client is injected the way the form module's is, through a fourth `options` argument,
which is what lets the tests exercise the published surface rather than a mocked module.

Six behaviour changes came with it, each one a failure the app's copy still has:

- **Only the newest request writes.** Loads started close together settle in whatever order the
  server answers them, so the older answer landing last left the table showing rows nobody asked
  for, with `dtParams` describing a query whose result was not on screen. Every load now takes a
  ticket, and a superseded one neither writes rows nor lowers the loading flag.
- **An endpoint without `meta` no longer reads through it.** A non-paginated response threw
  inside the handler, losing the rows with it; the total is now null rather than undefined,
  which is a value a pager can recognise as absent instead of dividing by.
- **A failed load is held rather than left as an unhandled rejection.** Held around the request
  alone, so a genuine mistake in the handler still surfaces.
- **A function `sortField` is ignored.** A column can sort through one, and it has no
  query-string form — it was being stringified into the URL.
- **Row effects are keyed to the row, not to the index.** An index taken before an animation
  started names a different row once anything above it has arrived or left, so a delayed removal
  could splice out whichever row moved into that position.
- **`dtNumRows` follows the page size.** It stayed at the value the table was built with while
  `per_page` moved, so a control bound to it read back a size the next request would not use.

Two smaller things also changed. The mount-time load is guarded by `getCurrentInstance()`, so a
composable created outside `setup()` loads immediately instead of registering a hook that will
never fire; and `loadData` answers with a promise for whether the response landed, so a call site
that wants to wait for a reload can, while every existing one that ignores it is unaffected.

## Part two: infinite scroll

`loadMore`, the appending branch of `loadData`, `dtAppending`, `dtHasMore`, `loadMoreTrigger`,
the observer, and the `watch` that keeps a short page filling.

**Settled: the tests stay in the node environment and stub the observer.** jsdom implements no
`IntersectionObserver` either, so a DOM environment would need the same double while making
every datatable test slower — and a test cannot scroll a layout that is never laid out anyway.
What the composable asks of an observer is small enough that the double in
`tests/support/observer.ts` is the whole contract.

Four more failures fixed on the way across, in the same spirit as the six above:

- **The sentinel is watched through the ref, not fetched once at mount.** It sits behind a
  `v-if` on there being more to load, so it is destroyed and rebuilt every time the list
  completes and grows again — an observer holding the first one watches a node that has left the
  document, and scrolling to the end of the list then loads nothing, with nothing to say why.
- **A page that fails puts the page number back.** Left forward, the page nobody received is
  skipped: the next attempt asks for the one after it, and the rows in between are missing from
  a list that has no way to notice a gap in the middle of itself. The rollback is skipped if
  something else moved the page in the meantime, which is what stops it from sending a filter
  change's fresh query to page two.
- **A failure stops the automatic fetching.** The re-arming watcher runs off the loading flag,
  so a failure noticed any later than the failure itself is noticed after the next request has
  already gone — against an endpoint that is down, a request every time the flag clears. A fresh
  arrival of the sentinel lifts the stop, since that is a reader asking again.
- **An empty page ends the list.** The total was taken by an earlier query, so a row deleted
  since leaves a count that can never be reached, and a table that trusted it would ask for page
  after page for as long as the sentinel stayed on screen.

And `infiniteScroll` is held out of the query string, beside `initial`. It was going to the
server as a parameter, which no endpoint reads.

## Part three: the error surface

`dtError`, and `RequestError` under it.

A failed load kept the rows and said nothing, which is indistinguishable from a load that
succeeded and changed nothing — and on the opening load worse than that, because the table then
renders its empty state and tells the reader there are no records when the request that would
have established it never came back. `dtError` is that failure, or null.

**Settled: one ref, not a pair.** An append that fails and a replace that fails write the same
`dtError`, because the fact a call site needs to tell them apart by is whether there are rows on
screen — `dtData.length` — which is already reactive and already right. A second flag would
restate it and could disagree with it.

**Settled: cleared as the next attempt starts, not when one succeeds.** Held until the attempt
after it finished, an error would have a call site showing a failure and a spinner at once, and
— if that attempt succeeded — go on showing the failure over rows that had just arrived. So what
it reports is the state of the newest attempt rather than the last thing to have gone wrong.
Only the newest request may write it, under the same ticket the rows are written under: a
superseded attempt failing after the one that replaced it succeeded would otherwise describe a
query whose result is already showing.

**Settled: the normaliser is shared, and lives in `src/shared/`.** `FormError.from` already read
a rejection into a status, a message, a body and a response; a second copy in the datatable would
drift the day one of them learned about a shape the other had not seen, and the two modules would
then disagree about the same failure. So `src/shared/RequestError.ts` holds `readFailure` and the
`RequestError` class, `FormError extends RequestError` and adds `isValidation`, and both entries
re-export the base.

- **No `exports` entry for it**, deliberately: `@ryegaspar/wirevue/shared` fails with
  `ERR_PACKAGE_PATH_NOT_EXPORTED` the way `@ryegaspar/wirevue` itself does, and a call site names the type
  through the module it already imports. A `.d.ts` reaching it by relative path is unaffected —
  `exports` governs what enters the package from outside, not what one file inside it imports
  from another.
- **One class, checked rather than assumed.** Rollup emits the shared code as a single chunk both
  entries import, and a consumer package outside this repo confirms
  `RequestError` from `@ryegaspar/wirevue/form` is the same object as `RequestError` from
  `@ryegaspar/wirevue/datatable`, with a `FormError` passing `instanceof` against both. Two copies would
  leave `instanceof` false for whichever half a check was not written against, which is the whole
  reason to share it. `output.chunkFileNames` puts that chunk at `dist/shared/RequestError.js`,
  the path its declarations already mirror.
- **The type a call site sees** is `ComputedRef<RequestError | null>`. A computed rather than
  `readonly()`, so what arrives is the error itself and not a proxy standing in for one — an
  error is replaced whole and never written into, so there is nothing for deep reactivity to
  track, and a proxied error compares unequal to the rejection it was built from.

One thing changed that is not a fix and is recorded so it is not mistaken for one: the stop a
failed page puts on the automatic fetching is now written under the ticket guard too, so a
superseded request writes nothing at all. On its own that half changes no outcome — a load that
succeeds sets the flag back before the watcher reading it is ever run — and it was kept for
uniformity after a test written to pin it turned out to pass against the old behaviour as well.

## What is left

**Disconnecting the observer outside a component.** `onUnmounted` is registered only when there
is an instance to register it against, so a table created outside `setup()` — which is how the
tests use it — leaves its observer connected. Nothing in an application reaches that path, and
returning a `stop()` nobody calls is surface for its own sake; reopen it if a call site ever
builds one outside a component.

## Notes for the sweep, when the app moves over

The app's stylesheet and its timers disagree, and the package keeps the timers as they were —
so these are call-site fixes rather than package ones:

- `row-flash-success` animates for 1.8s while the class is pulled after 700ms, cutting it off
  two thirds of the way through. The other severities animate for 0.7s and match. Pass the
  duration — `flashRowAt(index, 'success', 1800)` — or shorten the animation.
- `row-removing` animates for 0.45s and the row is spliced after 380ms, so the fade never
  finishes.
- `row-glow` animates for 1s and is held for 2s, which is harmless: the animation ends on a
  transparent background, so the extra second shows nothing.

The call sites themselves need no rename. Everything the app calls is present under the name it
already uses, including `dtAnimatedRowClass`, which stays as the alias it already was.
