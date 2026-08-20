import {
	PACKAGES, generate
} from '../../src/icons/generate'
import {
	describe, expect, it
} from 'vitest'
import type { IconPrefix } from '../../src/icons/generate'
import { starterIcons } from '../../src/icons/vite'

/**
 * The names the set draws from one package, with the prefix taken back off.
 */
function names(prefix: IconPrefix): string[] {
	const marker = `${prefix}:`

	return starterIcons
		.filter(entry => prefix === 'fas' ? !entry.includes(':') : entry.startsWith(marker))
		.map(entry => entry.startsWith(marker) ? entry.slice(marker.length) : entry)
}

/**
 * A catalogue holding exactly what the set names, so these tests answer whether every entry is
 * *spelled* the way `include` takes one. Whether a name is still exported is a question about an
 * installation, and belongs to the check the plugin runs against the real packages.
 */
const catalogue = {
	fas: names('fas'),
	far: names('far'),
	fab: names('fab')
}

describe('the starter set', () => {
	it('is every entry in the spelling include takes', () => {
		// A name that does not parse is reported before any catalogue lookup, so a set that
		// generates against its own names is one whose every entry is a name at all.
		expect(() => generate(starterIcons, catalogue)).not.toThrow()
	})

	it('names each icon once', () => {
		expect([ ...new Set(starterIcons) ]).toEqual([ ...starterIcons ])
	})

	it('draws on all three free packages', () => {
		const source = generate(starterIcons, catalogue)

		for (const pkg of Object.values(PACKAGES)) {
			expect(source).toContain(`from '${pkg}'`)
		}
	})

	it('is a list an application extends rather than one applied on its own', () => {
		const source = generate([
			...starterIcons, 'faShieldHalved'
		], {
			...catalogue,
			fas: [
				...catalogue.fas, 'faShieldHalved'
			]
		})

		expect(source).toContain('faShieldHalved')
		expect(source).toContain('faAddressBook')
	})
})
