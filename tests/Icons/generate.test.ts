import {
	describe, expect, it
} from 'vitest'
import {
	generate, prefixesUsed
} from '../../src/icons/generate'
import { catalogue } from '../support/icons'

describe('generating the icon module', () => {
	it('imports a bare name from the solid package', () => {
		const source = generate([ 'faStar' ], catalogue)

		expect(source).toContain(`import { faStar } from '@fortawesome/free-solid-svg-icons'`)
		expect(source).toContain('export const solidIcons = [faStar]')
		expect(source).toContain('library.add(faStar)')
	})

	it('takes a prefixed name from the package the prefix names', () => {
		const source = generate([
			'far:faCircleCheck', 'fab:faGithub'
		], catalogue)

		expect(source).toContain(`from '@fortawesome/free-regular-svg-icons'`)
		expect(source).toContain(`from '@fortawesome/free-brands-svg-icons'`)
		expect(source).not.toContain('free-solid-svg-icons')
	})

	it('aliases everything outside the solid package so its prefix is in the identifier', () => {
		const source = generate([
			'far:faCircleCheck', 'fab:faGithub'
		], catalogue)

		expect(source).toContain('faCircleCheck as farCircleCheck')
		expect(source).toContain('faGithub as fabGithub')
		expect(source).toContain('export const regularIcons = [farCircleCheck]')
		expect(source).toContain('export const brandIcons = [fabGithub]')
	})

	it('keeps both copies of a name that two packages export', () => {
		const source = generate([
			'faBell', 'far:faBell'
		], catalogue)

		expect(source).toContain(`import { faBell } from '@fortawesome/free-solid-svg-icons'`)
		expect(source).toContain('faBell as farBell')
		expect(source).toContain('library.add(faBell, farBell)')
	})

	it('collapses a name listed more than once', () => {
		const source = generate([
			'faStar', 'faStar', 'fas:faStar'
		], catalogue)

		expect(source).toContain('export const solidIcons = [faStar]')
		expect(source).toContain('library.add(faStar)')
	})

	it('produces the same source whatever order the list is in', () => {
		const one = generate([
			'faXmark', 'far:faBell', 'faStar'
		], catalogue)
		const other = generate([
			'faStar', 'faXmark', 'far:faBell'
		], catalogue)

		expect(one).toBe(other)
	})

	it('exports all three arrays even when nothing asked for a group', () => {
		const source = generate([ 'faStar' ], catalogue)

		expect(source).toContain('export const regularIcons = []')
		expect(source).toContain('export const brandIcons = []')
	})

	it('registers every icon in one call', () => {
		const source = generate([
			'faStar', 'far:faBell', 'fab:faGithub'
		], catalogue)

		expect(source).toContain('library.add(faStar, farBell, fabGithub)')
	})

	it('leaves the library alone when the list is empty', () => {
		const source = generate([], catalogue)

		expect(source).not.toContain('fontawesome-svg-core')
		expect(source).not.toContain('library.add')
		expect(source).toContain('export const solidIcons = []')
	})

	it('names an icon its package does not export', () => {
		expect(() => generate([ 'faNotAnIcon' ], catalogue))
			.toThrow(/'faNotAnIcon' is not exported by @fortawesome\/free-solid-svg-icons/)
	})

	it('reports a name that exists in a different package than the one asked for', () => {
		expect(() => generate([ 'far:faShieldHalved' ], catalogue))
			.toThrow(/free-regular-svg-icons/)
	})

	it('rejects an unknown prefix rather than reading it as part of the name', () => {
		expect(() => generate([ 'fal:faStar' ], catalogue)).toThrow(/is not an icon name/)
	})

	it('rejects anything that is not an identifier, so a name cannot end the import', () => {
		const injection = `faStar } from 'x'; console.log(1); import { faStar`

		expect(() => generate([ injection ], catalogue)).toThrow(/is not an icon name/)
	})

	it('reports every bad entry at once', () => {
		try {
			generate([
				'faNope', 'faStar', 'fal:faStar'
			], catalogue)
			expect.unreachable('the bad entries should have thrown')
		} catch (e) {
			expect((e as Error).message).toContain('faNope')
			expect((e as Error).message).toContain('fal:faStar')
		}
	})
})

describe('the packages a list draws from', () => {
	it('names only the ones entries point at, so the rest never have to be installed', () => {
		expect(prefixesUsed([ 'faStar' ])).toEqual([ 'fas' ])
		expect(prefixesUsed([ 'fab:faGithub' ])).toEqual([ 'fab' ])
	})

	it('reports them in a fixed order however the list is written', () => {
		expect(prefixesUsed([
			'fab:faGithub', 'far:faCircleCheck', 'faStar'
		])).toEqual([
			'fas', 'far', 'fab'
		])
	})

	it('leaves out an entry that does not parse, so a typo is reported as one', () => {
		expect(prefixesUsed([ 'not an icon' ])).toEqual([])
	})

	it('is empty for an empty list', () => {
		expect(prefixesUsed([])).toEqual([])
	})
})
