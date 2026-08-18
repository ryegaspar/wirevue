# wirevue — useDatatable

Extracting the app's `useDatatable` into `wirevue/datatable`, the second module after the form
helper. `useFilters` sits beside it and may follow.

**Open, and the one piece of work left that is cheaper before the first publish than after.**
Nothing blocks it and nothing waits on it. `documentation/todo.md` stays authoritative for the
package as a whole — the settled layout decisions below are recorded there, and the form module's
remaining work is unaffected by any of this.

## Why it comes before a publish

The `exports` shape and the peer list are what any consumer pins the moment it installs the
package. A second module added afterwards can only add subpaths; it cannot change what the first
publish said about either. So the questions worth answering while there is still nothing installed
anywhere are the ones this module raises, not the ones the form module has left.

Two of the three are already settled and stay settled:

- **One directory per module, each with its own `index.ts` as the entry.** `src/datatable/`
  alongside `src/form/`, its own `exports` entry, and a Vite `lib.entry` key of `'datatable/index'`
  so the bundle lands beside its declarations.
- **Subpaths only, no root entry.** `import useDatatable from 'wirevue/datatable'`. A root barrel
  would re-export every module and drag each one's types into consumers that never import it —
  which is exactly this module's problem, since it needs a PrimeVue type and the form module does
  not.

The third is open, and it is below.

## The open question: a peer dependency for one module

**Peer dependencies are package-wide; npm has no per-module notion.** If PrimeVue becomes a peer
for this module, a consumer that only ever imports `wirevue/form` is asked for it too. Subpaths do
not solve this: they keep the *type graph* apart, while the install prompt stays package-wide.

Two answers, and they are not equal:

- **Inline the one type.** The coupling is a single union (below), so the shape can be stated here
  and the dependency never declared. The question disappears rather than being configured around,
  and no consumer is ever asked for a library it does not use.
- **Declare it optional through `peerDependenciesMeta`.** Keeps the real type, at the cost of a
  package-wide entry for something one module wants.

Inlining is the smaller commitment, and it is consistent with the rule the package is built on:
surface nobody calls does not get built, and a dependency nobody needs is the same thing one level
up. Take the optional peer only if the inlined shape turns out to drift against PrimeVue's.

## What must go before it can be extracted

`useDatatable` is coupled to the app at exactly two type positions, each used once, so neither is
structural — but both have to go, because neither resolves from inside this package:

- **`RouteQueryOptions` from `@/wayfinder`**, an app-internal alias. Used only as
  `route: { url: (options?: RouteQueryOptions) => string }`. Genericise it, or accept the shape
  structurally.
- **`DataTableSortEvent` from `primevue`**, used in a single union. Inline the shape, or take the
  optional peer above.

## What comes across

- `useDatatable` itself, 310 lines, with 23 call sites in the app.
- Its own 135-line `useDatatable.md`, which is worth bringing across rather than rewriting.
- `useFilters`, 125 lines, which sits beside it and may follow as a third module.

The call-site count is the reason to get the surface right in one pass: as with the form module,
there is one consumer, so every rename costs a sweep through the app rather than a deprecation
cycle.
