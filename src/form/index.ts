/**
 * The `wirevue/form` entry point. Each module in this package is its own subpath so that a
 * consumer only ever resolves the dependencies of what it actually imports — there is no
 * package-wide barrel to pull a module's peers in behind its back.
 */
export {
	default, default as useForm, Form, FormError, FormRequest
} from './Form'
export type { FormOptions } from './Form'
export { default as Errors } from './Errors'
export type { ErrorsFor } from './Errors'
export { setFormErrorHandler } from './reporting'
export type { FormErrorHandler, FormEvent, FormEventKind } from './reporting'
