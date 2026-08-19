import type { IconCatalogue } from '../../src/icons/generate'

/**
 * A stand-in for what the Font Awesome packages export.
 *
 * Small on purpose, but it keeps the one property that matters: `faBell` and `faUser` are in the
 * solid *and* the regular set, which is the case any grouping or aliasing mistake collapses.
 */
export const catalogue: IconCatalogue = {
	fas: [
		'faBell', 'faShieldHalved', 'faStar', 'faUser', 'faXmark'
	],
	far: [
		'faBell', 'faCircleCheck', 'faUser'
	],
	fab: [
		'faApple', 'faGithub', 'faYoutube'
	]
}
