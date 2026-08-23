/**
 * The `@ryegaspar/wirevue/icons` entry point. Each module in this package is its own subpath so that a
 * consumer only ever resolves the dependencies of what it actually imports. The root entry
 * re-exports this one under the same names, so both spellings hand out the same bindings; this
 * subpath is the narrower of the two, resolving only what this module needs.
 *
 * The plugin that generates the icons themselves is `@ryegaspar/wirevue/icons/vite`, and stays a separate
 * subpath: it runs in Node, and a browser bundle must never pull a build-time entry in behind
 * an import of this one.
 */
export {
	default, default as iconOptions
} from './options'
export type {
	IconLike, IconOption
} from './options'
