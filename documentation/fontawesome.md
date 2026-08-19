# wirevue — the icons module

A fourth module, `wirevue/icons`: a build-time generator that turns a list of Font Awesome icon
names into the `library.add()` call an application needs, plus the runtime helper a picker reads
its options from.

**In progress.** The shape decisions — virtual module, include-only, and the format of an
`include` entry — are made, and the reasoning is recorded here so none of them gets re-litigated.

The generator itself has landed: `src/icons/generate.ts`, with 14 tests. Nothing else exists yet.
Read the remaining sections as the backlog, roughly in the order they are written.

## What this replaces

The escort app hand-maintains three files under `resources/js/font-awesome/`:

- `faicons.list.js` — arrays of icon *name strings*, ~230 solid, 15 regular, 2 brand, with
  duplicates that the generator deduplicates away.
- `generate.js` — reads the list and writes `faicons.js`: one `import` per Font Awesome package,
  three exported arrays, one `library.add(...)`. Regular icons are aliased `faX` → `farX`, because
  a name like `faBell` exists in both the solid and regular packages and the two imports would
  otherwise collide in one module scope.
- `faicons.js` — generated. Imported for its side effect by three app entries, and imported for
  its arrays by the icon picker.

Run by hand, `node resources/js/font-awesome/generate.js`, every time a name is added or removed.
That is the part this module exists to remove.

**The string list stops being an artifact.** The picker derives its display names from the icon
*objects* — it reads `prefix` and `iconName` off each one — so the strings were only ever
generator input. Here that input is plugin configuration, and there is no second file to keep in
sync with the first.

## Settled: a virtual module, not a file on disk

The plugin answers `virtual:wirevue/icons` from `resolveId`/`load` and generates the source in
memory. Nothing is written to the consuming application's tree.

Wayfinder writes real files because routes are imported by path from all over an application and
a developer wants go-to-definition on them. Icons are not that: there is one side-effect import in
each entry and one array import in the picker, and nobody reads or diffs the generated output. So
a written file buys nothing and costs a gitignore decision, `git status` noise, and a file that is
wrong until the next generate.

**It also sidesteps `"sideEffects": false`.** That flag is set in this package's `package.json`,
and the entire point of the icons entry is the side effect of `library.add()`. A real module
shipped inside `dist/` would be one a bundler is licensed to drop, and the failure is silent —
every icon renders as "Could not find". A virtual module resolves into the *consuming
application's* module graph, where this package's `sideEffects` flag does not reach.

The cost is an ambient `declare module 'virtual:wirevue/icons'` for TypeScript, which ships with
the package and which the consumer adds to `types` or references once.

## Settled: include-only, from an empty baseline

`include` names what an application wants. There is no `exclude`, and no icon is in the output
because the package put it there.

A default set with `exclude` to trim it inverts the cost: every consumer pays bundle weight for
icons it never asked for, and only discovers the list by reading the package. Include-only makes
the application's icon weight a function of what the application wrote down.

The ~250 icons the escort app carries ship as an opt-in constant instead, spread into `include`:

```ts
icons({
	include: [
		...commonIcons,
		'faShieldHalved',      // solid
		'far:faCircleCheck',   // regular
		'fab:faGithub',        // brands
	],
})
```

**An entry carries the prefix of the package to take it from, and a bare name means solid.** A
bare name cannot identify a package on its own: 12 of the 15 regular icons in that set are also
in its solid set, and both copies are wanted — a filled bell and an outlined one are two icons.
Resolving a bare name by looking it up would silently drop one of each pair. Solid is the
default rather than a fourth spelling to write, because 246 of the 263 entries are solid and
prefixing all of them would put the same four characters in front of almost every line.

**The constant cannot be named after the application it came from.** Conventions here forbid
naming a specific consumer anywhere in the package, and a public export is the most permanent
place to break that. `commonIcons` is a placeholder; whatever it ends up called should describe
what the set *is* — a general-purpose starting set — not where it was collected.

## The two entries

`wirevue/icons/vite` is the plugin: Node, generates. `wirevue/icons` is the runtime helper the
picker calls. They ship as separate subpaths because they run in different places and a browser
bundle must never pull `node:fs` in behind an import.

The plugin is the **first Node-targeted entry in this package**. It needs its own `lib.entry` key,
`'icons/vite'`, and `vite` plus the `node:*` builtins added to `rollupOptions.external`.

`@fortawesome/fontawesome-svg-core` and the three free icon packages become **optional peer
dependencies** — `peerDependenciesMeta.*.optional`, so an application that only uses `wirevue/form`
gets no install warning about packages it has no use for. They resolve from the consuming
application's `node_modules`, which is where the generated import runs.

## Wiring it to `dev` and `build`

One hook does almost all of it. `buildStart` fires for `vite build` and for dev-server startup
alike, which is how Wayfinder's plugin gets both without special-casing either.

Configuration passed inline in `vite.config.ts` gets dev-time regeneration for free: Vite already
restarts the dev server when its own config file changes, so an edited `include` array is picked
up with no watcher of this module's own. A watcher is only needed if the list ever moves into a
separate file, and that is a reason not to move it.

## Failure modes to close on the way over

**Unknown names fail deep inside a Font Awesome import.** A typo today produces a build error
pointing at the generated file, naming neither the typo nor the list it came from. The generator
can check every name against the real package exports as it runs and fail naming the bad
identifier. Worth doing while the code is being rewritten anyway.

**The SSR dual-library trap can be closed by the plugin itself.** Vite leaves dependencies
external in an SSR build, which gives Font Awesome two copies of its icon library — the generated
module fills one, the component reads the other, and every icon renders as "Could not find". The
fix is `ssr: { noExternal: [/^@fortawesome\//] }`, and the plugin can return exactly that from its
`config` hook rather than leaving each consumer to rediscover it.

**Deduplicate, and keep aliasing regular icons.** Both behaviours in the existing generator are
load-bearing: the duplicate names are real, and dropping the `far` aliasing reintroduces the
identifier collision between the solid and regular packages.

## Not moving

**The picker component stays in the application.** This package has no `.vue` files, no
`@vitejs/plugin-vue`, and no `vue-tsc`, and adding an SFC pipeline to carry one component is a
larger change than the component is worth. What can move is a composable returning the
`{ fontFull, fontShort, name }` option list; the `Select` and its template stay put.

**`resources/js/faicons.js` in the escort app is dead** — an older copy at the wrong path that
nothing imports, and whose `library.add(array)` passes an array where the function expects
variadic arguments. It should be deleted there rather than migrated.
