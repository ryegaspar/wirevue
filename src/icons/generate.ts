/**
 * The three free Font Awesome packages, keyed by the prefix an `include` entry names one with.
 *
 * `fas` is the default rather than a spelling anyone has to write: a set large enough to be
 * worth curating is overwhelmingly solid, and making the common case explicit would put the
 * same four characters in front of almost every entry.
 */
export type IconPrefix = 'fas' | 'far' | 'fab'

/**
 * The icon names each package actually exports.
 *
 * Passed in rather than read from the packages here, so this stays a pure function of its two
 * arguments: the names can come from a real installation at build time and from a fixture in a
 * test, and neither path is a special case of the other.
 */
export type IconCatalogue = Record<IconPrefix, readonly string[]>

/**
 * Exported so the code that reads a real installation resolves the same package for a prefix as
 * the generated import will. Two copies of this map would let a name be checked against one
 * package and imported from another.
 */
export const PACKAGES: Record<IconPrefix, string> = {
	fas: '@fortawesome/free-solid-svg-icons',
	far: '@fortawesome/free-regular-svg-icons',
	fab: '@fortawesome/free-brands-svg-icons'
}

/**
 * The array each group is exported as. Named for the group rather than the prefix so that code
 * reading them never has to know how a prefix is spelled.
 */
const ARRAYS: Record<IconPrefix, string> = {
	fas: 'solidIcons',
	far: 'regularIcons',
	fab: 'brandIcons'
}

/**
 * An entry is a name, optionally carrying the prefix of the package to take it from. The name is
 * matched rather than merely split off, because it is spliced straight into generated source: a
 * value that is not an identifier could close the import and open a statement of its own.
 */
const ENTRY = /^(?:(fas|far|fab):)?(fa[A-Za-z0-9]+)$/

const PREFIXES = Object.keys(PACKAGES) as IconPrefix[]

/**
 * The identifier an icon is imported under.
 *
 * Only solid keeps its own name. `faBell` is exported by the solid *and* the regular package, and
 * an application wanting both — a filled bell and an outlined one — would otherwise bind the same
 * identifier twice in one module, so every non-solid import carries its prefix instead.
 */
function local(prefix: IconPrefix, name: string): string {
	return prefix === 'fas' ? name : prefix + name.slice(2)
}

/**
 * The packages a list actually draws from, in a fixed order.
 *
 * An application that names no brands should never have to install the brands package, so the
 * caller reading a real installation only loads what this returns. Entries that do not parse are
 * left out: `generate` reports them, and loading a package on the strength of a typo would
 * replace that message with a resolution failure.
 */
export function prefixesUsed(include: readonly string[]): IconPrefix[] {
	const used = new Set<IconPrefix>()

	for (const entry of include) {
		const parsed = ENTRY.exec(entry)

		if (parsed) {
			used.add((parsed[1] ?? 'fas') as IconPrefix)
		}
	}

	return PREFIXES.filter(prefix => used.has(prefix))
}

/**
 * Turns a list of icon names into the source of a module that imports them, exports them grouped,
 * and registers the lot with Font Awesome's library.
 *
 * Throws on any name the catalogue does not have, reporting every bad entry at once: a list is
 * edited in batches, and failing on the first would make finding the rest a matter of running the
 * build once per mistake.
 */
export function generate(include: readonly string[], catalogue: IconCatalogue): string {
	const known: Record<IconPrefix, Set<string>> = {
		fas: new Set(catalogue.fas),
		far: new Set(catalogue.far),
		fab: new Set(catalogue.fab)
	}

	const groups: Record<IconPrefix, Set<string>> = {
		fas: new Set(),
		far: new Set(),
		fab: new Set()
	}

	const problems: string[] = []

	for (const entry of include) {
		const parsed = ENTRY.exec(entry)

		if (!parsed) {
			problems.push(`'${entry}' is not an icon name. Expected 'faName', or 'far:faName' / 'fab:faName' to take it from another package.`)
			continue
		}

		const prefix = (parsed[1] ?? 'fas') as IconPrefix
		const name = parsed[2]

		if (!known[prefix].has(name)) {
			problems.push(`'${entry}' is not exported by ${PACKAGES[prefix]}.`)
			continue
		}

		groups[prefix].add(name)
	}

	if (problems.length) {
		throw new Error(`Cannot build the icon library:\n${problems.map(p => `  - ${p}`).join('\n')}`)
	}

	// Sorted, so that the same set of icons produces byte-identical source however the list
	// happens to be ordered. A module rebuilt on every dev start would otherwise invalidate
	// itself over a reordering that changes nothing.
	const names = (prefix: IconPrefix) => [ ...groups[prefix] ].sort()

	const all = PREFIXES.flatMap(prefix => names(prefix).map(name => local(prefix, name)))

	const lines = [
		'// Generated in memory on every dev start and every build. There is no file to edit —',
		'// change the `include` list the icons plugin was given instead.'
	]

	if (all.length) {
		lines.push(`import { library } from '@fortawesome/fontawesome-svg-core'`)
	}

	for (const prefix of PREFIXES) {
		const group = names(prefix)

		if (!group.length) {
			continue
		}

		const bindings = group.map(name => name === local(prefix, name) ? name : `${name} as ${local(prefix, name)}`)

		lines.push(`import { ${bindings.join(', ')} } from '${PACKAGES[prefix]}'`)
	}

	lines.push('')

	// Every group is exported whether or not anything asked for it, so that code reading
	// `brandIcons` keeps resolving when a list happens to name no brands.
	for (const prefix of PREFIXES) {
		const group = names(prefix).map(name => local(prefix, name))

		lines.push(`export const ${ARRAYS[prefix]} = [${group.join(', ')}]`)
	}

	if (all.length) {
		lines.push('')
		lines.push(`library.add(${all.join(', ')})`)
	}

	return `${lines.join('\n')}\n`
}

export default generate
