/**
 * The two fields this reads off a Font Awesome icon.
 *
 * Structural rather than the package's own `IconDefinition`, so the option list can be built
 * without importing a type from a package that is only an optional peer here — an application
 * with no icons installed would otherwise be unable to typecheck an import of this module.
 */
export interface IconLike {
	prefix: string
	iconName: string
}

/**
 * One entry in a picker's list: the icon's two class spellings, and something to show a person.
 */
export interface IconOption {
	/** The full style name and the icon, as in `fa-solid fa-bell`. */
	fontFull: string
	/** The same icon in Font Awesome's shorthand, as in `fas fa-bell`. */
	fontShort: string
	/** The icon's name, spelled for display: `Circle Check`. */
	name: string
}

/**
 * The full style name behind each shorthand prefix.
 *
 * A prefix that is not here keeps its shorthand in both fields. Every shorthand is a valid class
 * on its own, so an icon from a package this does not know about still renders — guessing a full
 * style name from the prefix would not, and throwing would take a picker down over one entry.
 */
const STYLES: Record<string, string> = {
	fas: 'fa-solid',
	far: 'fa-regular',
	fab: 'fa-brands'
}

/**
 * `circle-check` as a person would read it.
 *
 * Derived from the icon rather than carried alongside it, which is what lets the list of names an
 * application wants be plugin configuration and not a second file to keep in sync.
 */
function display(iconName: string): string {
	return iconName.split('-').map(word => word.charAt(0).toUpperCase() + word.slice(1)).join(' ')
}

/**
 * Turns the icon arrays a picker imported into the options it lists.
 *
 * Groups are taken in the order they are passed and each group keeps its own order, so a picker
 * decides how its list reads by the order it hands them over — sorting here would take that away
 * with no way to get it back.
 *
 * The result is frozen: nothing about it changes after it is built, and Vue leaves a frozen object
 * alone rather than walking several hundred options to make them reactive.
 */
export function iconOptions(...groups: readonly (readonly IconLike[])[]): readonly IconOption[] {
	const options = groups.flat().map(icon => Object.freeze({
		fontFull: `${STYLES[icon.prefix] ?? icon.prefix} fa-${icon.iconName}`,
		fontShort: `${icon.prefix} fa-${icon.iconName}`,
		name: display(icon.iconName)
	}))

	return Object.freeze(options)
}

export default iconOptions
