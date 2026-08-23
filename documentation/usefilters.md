# @ryegaspar/wirevue — useFilters

Extracting the app's `useFilters` into `@ryegaspar/wirevue/filters`, the third module, after the form helper
and `useDatatable`. `documentation/usedatatable.md` covers the module it drives, and
`documentation/form.md` stays authoritative for the package as a whole.

**`useFilters` is extracted.** 28 tests in `tests/Filters/`, and nothing on this page is open
except the sweep notes at the end, which are for the day the app moves over.

## Settled: the debounce is inlined, and no peer is declared

The app's copy takes `watchDebounced` from `@vueuse/core`. Declaring that as a peer would be the
same mistake the PrimeVue question raised for `useDatatable`: peer dependencies are package-wide
and npm has no per-module notion of one, so a consumer that only ever imports `@ryegaspar/wirevue/form`
would be asked to install a utility library it never loads.

Inlined, it is a `setTimeout` per field and a `clearTimeout` before each rearm — eleven lines
against a package-wide install prompt. There is no version of this worth reopening: the whole of
what the composable wanted from the library is the trailing edge.

Two things came with owning it rather than importing it:

- **Timers are cancelled on unmount**, guarded by `getCurrentInstance()` the way the datatable's
  observer is. A pending debounce otherwise outlives the component that armed it and reloads a
  table nobody is looking at.
- **`reset()` and `set()` cancel what is counting down.** See below — it is a bug fix, not
  bookkeeping.

## What has landed

`src/filters/useFilters.ts` and its `index.ts`, published as `@ryegaspar/wirevue/filters`. The whole surface
the app calls, under the names it already uses: `values`, `activeCount`, `isActive`, `reset`,
`set`.

**The table is stated structurally.** `FilterableDataTable` is an object with `change` and
`setFilters`, declared in the module rather than imported from `src/datatable/`, so a consumer of
`@ryegaspar/wirevue/filters` does not drag the datatable's types in behind it — and a call site driving a
list of its own satisfies it by having the two methods. `useDatatable`'s return does satisfy it,
which `tests/Filters/table.test.ts` proves against the real composable rather than a double.

Four behaviour changes came with the move, each one a failure the app's copy still has:

- **A batch cancels a debounce still counting down.** `reset()` while a search box has a
  keystroke armed reloads at once, and the armed timer then fires against values the reset has
  already replaced — a second request for the page just asked for, and on a slower endpoint the
  answer that lands last. Both `reset()` and `set()` now cancel before they apply.
- **A mutation that raised no reload can no longer strand the table.** The watchers are deep,
  because a filter value is routinely an array or an object — a set of selected ids, a date range
  — and a control that pushes onto one rather than replacing it changed what the *next* unrelated
  reload would send without causing one. The table went on showing rows for a query the controls
  no longer described.
- **A mutation that throws no longer stops the filters.** The suspend guard `reset()` and `set()`
  raise is released in a `finally`. Left raised it is silent and permanent: every later change to
  every filter updates the controls and never reloads the table.
- **A pending debounce is cancelled on unmount.** As above.

And one thing deliberately kept: **each value is handed over wrapped as `{ value }`**, the shape a
table's own filter model uses. Sending the bare value would be ambiguous for a filter whose value
is itself an object with a `value` key — the table unwraps one, and would send the inside.
`tests/Filters/table.test.ts` pins that.

**Checked rather than assumed.** The app's real definitions — the date range with
`default: ... as string[] | null` and a transform over it, the multi-select defaulting to `[]`,
the `ALL_FILTER` transforms, and every call to `values`, `activeCount`, `isActive`, `reset` and
`set` — compile against the built `dist/filters/index.d.ts` under `moduleResolution: bundler`,
with `useDatatable`'s return passed straight in as the table. Redo that check if the definition
types change shape.

## The tests

28 across four files in `tests/Filters/`, in the same `environment: 'node'` as the rest of the
suite: `values.test.ts` (seeding, transforms, what counts as inactive, the active count),
`debounce.test.ts` (waiting, coalescing, a timer per field, the deep watch), `batch.test.ts`
(`reset`, `set`, and the two guards above), `table.test.ts` (against a real `useDatatable`).
`tests/support/filters.ts` is the table double.

Each of the three testable fixes was verified failing first, against the old behaviour restored
line for line. The fourth — cancelling on unmount — has no test: a component has to unmount for
it to happen, and there is nothing to mount in a node environment. It is the same untested path
as the datatable's `onUnmounted`, for the same reason.

## What is left

Nothing here. Two things were weighed and not built:

- **Coalescing across fields.** Two debounced fields changed together keep their own timers and
  so make two requests. Sharing one timer would mean choosing whose wait wins, and the case is a
  reader typing in two boxes at once — rare, and cheap when it happens. Reopen it if a call site
  ever shows it costing a page of results.
- **An error surface**, which was the datatable's question rather than this module's and has
  since been answered there: a reload that fails is reported by the table as `dtError`, so a
  filter call site reads it off the table it already holds and this module needs nothing.
  See `documentation/usedatatable.md`.

## Notes for the sweep, when the app moves over

**No rename.** Everything the app calls is present under the name it already uses, and the
definitions it passes typecheck as written. The sweep is the import path —
`@/Composables/useFilters` becomes `@ryegaspar/wirevue/filters` — and deleting the app's copy.

`@vueuse/core` stays in the app's own dependencies regardless; this module simply stops being a
reason for it.

**One visible difference.** With the watchers deep, a control that mutates a filter value in
place now reloads the table where it used to do nothing until something else changed. That is the
fix above, and the reload is the correct behaviour, but it is the one place where the app's
current behaviour and the package's differ in a way a reader could see.
