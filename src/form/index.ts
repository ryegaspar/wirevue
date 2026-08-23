/**
 * The `@ryegaspar/wirevue/form` entry point. Each module in this package is its own subpath so that a
 * consumer only ever resolves the dependencies of what it actually imports. The root entry
 * re-exports this one under the same names, so both spellings hand out the same bindings; this
 * subpath is the narrower of the two, resolving only what this module needs.
 */
export {
	default, default as useForm, Form, FormError, FormRequest
} from './Form'
export type { FormOptions } from './Form'
export { default as Errors } from './Errors'
export type { ErrorsFor } from './Errors'
/*
 * The base every `FormError` is one of, shared with the other modules that report a failed
 * request. Re-exported here so a call site holding failures from more than one of them can test
 * them against a single type without importing a module it does not otherwise use.
 */
export { RequestError } from '../shared/RequestError'
export type { RequestFailure } from '../shared/RequestError'
