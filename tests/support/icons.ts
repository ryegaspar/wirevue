import type { IconCatalogue } from '../../src/icons/generate'
import type { Plugin } from 'vite'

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

/**
 * A catalogue loader over the fixture above, standing in for reading a real installation.
 *
 * It records what it was asked for, because loading only the packages a list names is the
 * behaviour that lets an application install just the ones it uses.
 */
export function stubLoader() {
	const calls: string[][] = []

	const load = async (include: readonly string[]) => {
		calls.push([ ...include ])

		return catalogue
	}

	return {
		calls,
		load
	}
}

/**
 * A Vite hook, called directly.
 *
 * Rollup lets a plugin declare a hook either as a function or as `{ handler }`, and the type
 * covers both; a test calling one has to pick the shape apart the same way the bundler does.
 */
export function hook(plugin: Plugin, name: 'buildStart' | 'config' | 'load' | 'resolveId'): (...args: any[]) => any {
	const declared = plugin[name] as any

	return (typeof declared === 'function' ? declared : declared.handler).bind(plugin)
}
