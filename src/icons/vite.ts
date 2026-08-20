import {
	type CatalogueLoader, loadCatalogue
} from './catalogue'
import type { Plugin } from 'vite'
import { generate } from './generate'

/*
 * Re-exported from the plugin's own entry rather than the runtime one, because it is
 * configuration: it is read where the plugin is configured, and a browser bundle should never
 * carry a few hundred strings it has no use for.
 */
export { starterIcons } from './starter'

/**
 * The specifier an application imports — for the side effect of `library.add()` in each entry,
 * and for the grouped arrays wherever it lists icons.
 */
export const VIRTUAL_ICONS = 'virtual:wirevue/icons'

/*
 * Resolving to a null-byte id is Rollup's convention for a module no file backs. It keeps every
 * other plugin's file-path handling away from an id that would otherwise look like a relative
 * import to resolve against the importer's directory.
 */
const RESOLVED = `\0${VIRTUAL_ICONS}`

export interface IconsOptions {
	/**
	 * The icons the application wants, as `faName` for solid, or `far:faName` / `fab:faName` to
	 * take one from another package. Nothing is included that is not named here: an application's
	 * icon weight is a function of this list and nothing else.
	 */
	include: readonly string[]
}

/**
 * Answers `virtual:wirevue/icons` with a module that imports the icons an application named,
 * exports them grouped, and registers them with Font Awesome's library.
 *
 * Nothing is written to the application's tree. The generated module is only ever imported by
 * specifier, so a file on disk would buy no navigation and cost a gitignore decision, a dirty
 * `git status`, and a copy that is stale until the next generate. Being virtual also puts the
 * module in the *application's* graph, out of reach of the `"sideEffects": false` this package
 * declares — a real module shipped in `dist` would be one a bundler is licensed to drop, and the
 * only symptom is every icon rendering as "Could not find".
 *
 * The catalogue loader is a parameter so a test can hand over a fixture instead of an
 * installation; call sites pass the one argument.
 */
export function icons(options: IconsOptions, load: CatalogueLoader = loadCatalogue): Plugin {
	let source: Promise<string> | null = null

	const build = () => load(options.include).then(catalogue => generate(options.include, catalogue))

	return {
		name: 'wirevue:icons',

		/*
		 * Vite leaves dependencies external in an SSR build, which gives Font Awesome two copies
		 * of its library: the generated module fills one and the component reads the other, and
		 * every icon renders as "Could not find". Returning it from the plugin closes the trap
		 * for every consumer rather than leaving each one to rediscover it.
		 */
		config() {
			return { ssr: { noExternal: [ /^@fortawesome\// ] } }
		},

		/*
		 * Fires for `vite build` and for dev-server startup alike, so a name no package exports
		 * fails at the start of either — not at the moment some entry happens to be loaded, by
		 * which point the message is buried in whatever else the build is printing.
		 *
		 * Configuration passed inline in `vite.config.ts` needs no watcher of its own: Vite
		 * restarts the dev server when its own config file changes, and this runs again.
		 */
		async buildStart() {
			source = build()

			await source
		},

		resolveId(id) {
			return id === VIRTUAL_ICONS ? RESOLVED : undefined
		},

		load(id) {
			// Reuses the promise `buildStart` made, so the packages are read once however many
			// entries import the module, and a failed read is reported the same way twice.
			return id === RESOLVED ? (source ??= build()) : undefined
		}
	}
}

export default icons
