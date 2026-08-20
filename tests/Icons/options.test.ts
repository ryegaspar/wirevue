import {
	describe, expect, it
} from 'vitest'
import { iconOptions } from '../../src/icons/options'

const icon = (prefix: string, iconName: string) => ({
	prefix,
	iconName
})

describe('the options a picker lists', () => {
	it('spells an icon both ways Font Awesome accepts', () => {
		expect(iconOptions([ icon('fas', 'bell') ])).toEqual([
			{
				fontFull: 'fa-solid fa-bell',
				fontShort: 'fas fa-bell',
				name: 'Bell'
			}
		])
	})

	it('names the style each prefix stands for', () => {
		const options = iconOptions([
			icon('far', 'bell'), icon('fab', 'github')
		])

		expect(options.map(option => option.fontFull)).toEqual([
			'fa-regular fa-bell', 'fa-brands fa-github'
		])
	})

	it('leaves a prefix it does not know in the shorthand it arrived as', () => {
		// Every shorthand is a valid class on its own, so an icon from a package this has no
		// style name for still renders rather than taking the picker down.
		const [ option ] = iconOptions([ icon('fal', 'bell') ])

		expect(option.fontFull).toBe('fal fa-bell')
		expect(option.fontShort).toBe('fal fa-bell')
	})

	it('reads a hyphenated name as words', () => {
		const [ option ] = iconOptions([ icon('far', 'circle-check') ])

		expect(option.name).toBe('Circle Check')
		expect(option.fontFull).toBe('fa-regular fa-circle-check')
	})

	it('keeps the order it was given, group by group', () => {
		const options = iconOptions([
			icon('fas', 'star'), icon('fas', 'bell')
		], [ icon('fab', 'github') ])

		expect(options.map(option => option.name)).toEqual([
			'Star', 'Bell', 'Github'
		])
	})

	it('is frozen, so Vue leaves a list of several hundred options alone', () => {
		const options = iconOptions([ icon('fas', 'bell') ])

		expect(Object.isFrozen(options)).toBe(true)
		expect(Object.isFrozen(options[0])).toBe(true)
	})

	it('is empty for no icons at all', () => {
		expect(iconOptions()).toEqual([])
		expect(iconOptions([], [])).toEqual([])
	})
})
