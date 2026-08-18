# wirevue — useDatatable

Extracting the app's `useDatatable` into `wirevue/datatable`, the second module after the form
helper. `useFilters` sits beside it and may follow.

**In progress. The first part has landed** — everything the composable does that needs no DOM —
and infinite scroll is what is left. `documentation/form.md` stays authoritative for the package
as a whole; the settled layout decisions below are recorded there, and the form module's
remaining work is unaffected by any of this.

## Why it comes before a publish

The `exports` shape and the peer list are what any consumer pins the moment it installs the
package. A second module added afterwards can only add subpaths; it cannot change what the first
publish said about either. So the questions worth answering while there is still nothing installed
anywhere are the ones this module raises, not the ones the form module has left.

All three are now settled and stay settled:

- **One directory per module, each with its own `index.ts` as the entry.** `src/datatable/`
  alongside `src/form/`, its own `exports` entry, and a Vite `lib.entry` key of `'datatable/index'`
  so the bundle lands beside its declarations.
- **Subpaths only, no root entry.** `import useDatatable from 'wirevue/datatable'`. A root barrel
  would re-export every module and drag each one's types into consumers that never import it —
  which was exactly this module's problem, since it needs a table event type and the form module
  does not.
- **No peer dependency for one module's type.** Settled by inlining; see below.

## Settled: the type is inlined, and no peer is declared

Peer dependencies are package-wide and npm has no per-module notion of one, so declaring PrimeVue
would have asked a consumer that only ever imports `wirevue/form` for a UI library it never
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

`src/datatable/useDatatable.ts` and its `index.ts`, published as `wirevue/datatable`. Everything
the app's version does apart from infinite scroll: the parameters, the load, `change`,
`setFilters`, the row edits, the seeded first page, and the row effects. 36 tests in
`tests/Datatable/`, in the same `environment: 'node'` as the rest of the suite — nothing in this
half touches the DOM.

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
never fire; and `loadData` returns its promise, so a call site that wants to wait for a reload
can, while every existing one that ignores it is unaffected.

## What is left

**Infinite scroll**, and it is the whole of part two: `loadMore`, the appending branch of
`loadData`, `dtAppending`, `dtHasMore`, `loadMoreTrigger`, the `IntersectionObserver` and the
`watch` that re-arms it, and `onUnmounted` to disconnect. It is held back because it is the only
part of the composable that touches the DOM, and it brings a test-environment decision with it —
a jsdom environment for those tests against stubbing the observer in the node one.

**An error surface**, if a call site ever wants one. A failed load currently keeps the rows and
says nothing; nothing has asked to distinguish "no rows" from "the request failed" yet, and
surface nobody calls does not get built.

**`useFilters`**, 125 lines, as a third module. It brings its own dependency question: it uses
`watchDebounced` from `@vueuse/core`, which is the same choice this module just made about
PrimeVue, with a smaller thing to inline.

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
