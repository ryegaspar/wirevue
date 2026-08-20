/**
 * The `wirevue/icons` entry point. Each module in this package is its own subpath so that a
 * consumer only ever resolves the dependencies of what it actually imports — there is no
 * package-wide barrel to pull a module's peers in behind its back.
 *
 * The plugin that generates the icons themselves is `wirevue/icons/vite`, and stays a separate
 * subpath: it runs in Node, and a browser bundle must never pull a build-time entry in behind
 * an import of this one.
 */
export {
	default, default as iconOptions
} from './options'
export type {
	IconLike, IconOption
} from './options'
