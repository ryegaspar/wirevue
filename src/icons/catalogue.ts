import {
	type IconCatalogue, type IconPrefix, PACKAGES, prefixesUsed
} from './generate'

/**
 * How a list names an icon from each package, quoted back in the error when the package the
 * entries point at is not installed. A message naming only the package leaves the reader to work
 * out which lines in their list are asking for it.
 */
const ENTRIES: Record<IconPrefix, string> = {
	fas: 'unprefixed entries',
	far: `'far:' entries`,
	fab: `'fab:' entries`
}

/**
 * An icon export, as opposed to the handful of other things these packages export — `prefix`, and
 * an array named after the prefix itself. Every icon is `fa` followed by a capital, and nothing
 * else in the namespace is.
 */
const ICON = /^fa[A-Z]/

/**
 * Reads the names a Font Awesome package exports.
 *
 * The catalogue is a function of what is installed rather than a list held here, so a package
 * upgrade that adds icons makes them available without a release of this one.
 */
export type CatalogueLoader = (include: readonly string[]) => Promise<IconCatalogue>

async function namesFrom(prefix: IconPrefix): Promise<string[]> {
	let icons: Record<string, unknown>

	try {
		icons = await import(/* @vite-ignore */ PACKAGES[prefix]) as Record<string, unknown>
	} catch {
		// Named as the optional peer it is: the resolution failure on its own reads as a broken
		// install rather than as a package this application has not asked for yet.
		throw new Error(`Cannot load ${PACKAGES[prefix]}, which the icon list needs for its ${ENTRIES[prefix]}. It is an optional peer dependency of this package — install it in the application.`)
	}

	return Object.keys(icons).filter(name => ICON.test(name))
}

/**
 * The names the installed packages export, for the packages a list actually draws from.
 *
 * Only those are loaded, so an application whose list names no brands never has to install the
 * brands package to build. The prefixes it skips are present and empty rather than absent, so a
 * name checked against one of them is unknown rather than a lookup on `undefined`.
 */
export const loadCatalogue: CatalogueLoader = async include => {
	const catalogue: Record<IconPrefix, readonly string[]> = {
		fas: [],
		far: [],
		fab: []
	}

	for (const prefix of prefixesUsed(include)) {
		catalogue[prefix] = await namesFrom(prefix)
	}

	return catalogue
}

export default loadCatalogue
