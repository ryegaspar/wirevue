/**
 * The `@ryegaspar/wirevue` root entry: every runtime helper under one specifier, for a call site that wants
 * `import { useForm, useDatatable } from '@ryegaspar/wirevue'` rather than a line per module.
 *
 * The per-module subpaths stay, and stay the narrower surface. Naming a module directly resolves
 * only that module's graph, which is what a consumer wants when it imports one helper and not
 * the rest. This entry is the convenience over the top of them, not a replacement.
 *
 * Two things are deliberately absent:
 *
 * - **The Vite plugin.** `@ryegaspar/wirevue/icons/vite` runs in Node — it reads the filesystem and imports
 *   Vite's own types. Reaching it through an entry a browser bundle imports would put a
 *   build-time module in the application bundle, so it is only ever named by its own subpath.
 * - **A default export.** Four modules each have one, and a barrel can only carry a single
 *   `default`. Choosing between them would make one helper's import shape differ from the other
 *   three for no reason a reader could infer, so every name here is a named export.
 *
 * Every re-export below is written out by name rather than starred. `export *` drops a name
 * exported by two of the sources instead of erroring, and `RequestError` is exported by both the
 * form and datatable entries — a star form would silently leave it off this entry.
 */

export {
	Errors, Form, FormError, FormRequest, useForm
} from './form'
export type {
	ErrorsFor, FormOptions
} from './form'

export { useDatatable } from './datatable'
export type {
	DataRow, DataTableArgs, DataTableChangeEvent, DataTableOptions,
	DataTableRoute, RowEffectSeverity, SeededPage
} from './datatable'

export { useFilters } from './filters'
export type {
	FilterDefinition, FilterField, FilterValues, FilterableDataTable
} from './filters'

export { iconOptions } from './icons'
export type {
	IconLike, IconOption
} from './icons'

/*
 * Taken from one of the two module entries that carry it rather than from `src/shared/`, so that
 * this entry and `@ryegaspar/wirevue/form` name the same binding. Two paths to the class would risk two
 * copies in the output, and `instanceof` is then false for whichever spelling a check was not
 * written against.
 */
export { RequestError } from './form'
export type { RequestFailure } from './form'
