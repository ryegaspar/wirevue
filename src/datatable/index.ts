/**
 * The `wirevue/datatable` entry point. Each module in this package is its own subpath so that a
 * consumer only ever resolves the dependencies of what it actually imports — there is no
 * package-wide barrel to pull a module's peers in behind its back.
 */
export {
	default, default as useDatatable
} from './useDatatable'
export type {
	DataRow, DataTableArgs, DataTableChangeEvent, DataTableOptions,
	DataTableRoute, RowEffectSeverity, SeededPage
} from './useDatatable'
