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
/*
 * The type a failed load is reported as. Re-exported here rather than published under a subpath
 * of its own, so a call site names it through the module it already imports and there is one
 * class behind both names.
 */
export { RequestError } from '../shared/RequestError'
export type { RequestFailure } from '../shared/RequestError'
