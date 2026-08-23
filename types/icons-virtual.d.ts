/**
 * The module the icons plugin answers with.
 *
 * Referenced once by an application that uses the plugin, from a file its own `tsconfig` already
 * includes:
 *
 * ```ts
 * /// <reference types="@ryegaspar/wirevue/icons/virtual" />
 * ```
 *
 * There is no file behind the specifier — it is generated in memory on every dev start and every
 * build — so nothing else tells TypeScript what importing it yields.
 *
 * Hand-written, and so kept outside `src`: the declarations there are emitted from the sources
 * they describe, and a `.d.ts` dropped among them would be an input the compiler reads and never
 * copies, leaving the package without the file an application is told to reference.
 */
declare module 'virtual:wirevue/icons' {
	import type { IconDefinition } from '@fortawesome/fontawesome-svg-core'

	/*
	 * All three are always exported, whether or not an application's list named anything from
	 * that package, so code reading `brandIcons` keeps resolving when the list happens to name
	 * no brands.
	 */
	export const solidIcons: IconDefinition[]
	export const regularIcons: IconDefinition[]
	export const brandIcons: IconDefinition[]
}
