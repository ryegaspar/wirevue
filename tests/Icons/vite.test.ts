import {
	VIRTUAL_ICONS, icons
} from '../../src/icons/vite'
import {
	describe, expect, it
} from 'vitest'
import {
	hook, stubLoader
} from '../support/icons'

const plugin = (include: readonly string[]) => {
	const loader = stubLoader()

	return {
		loader,
		plugin: icons({ include }, loader.load)
	}
}

describe('the icons plugin', () => {
	it('resolves the virtual specifier to an id no file can claim', () => {
		const { plugin: subject } = plugin([ 'faStar' ])

		expect(hook(subject, 'resolveId')(VIRTUAL_ICONS)).toBe(`\0${VIRTUAL_ICONS}`)
	})

	it('leaves every other specifier alone', () => {
		const { plugin: subject } = plugin([ 'faStar' ])

		expect(hook(subject, 'resolveId')('virtual:something-else')).toBeUndefined()
		expect(hook(subject, 'load')('@fortawesome/free-solid-svg-icons')).toBeUndefined()
	})

	it('answers the resolved id with the generated module', async () => {
		const { plugin: subject } = plugin([
			'faStar', 'far:faCircleCheck'
		])

		await hook(subject, 'buildStart')()

		const source = await hook(subject, 'load')(`\0${VIRTUAL_ICONS}`)

		expect(source).toContain(`import { faStar } from '@fortawesome/free-solid-svg-icons'`)
		expect(source).toContain('faCircleCheck as farCircleCheck')
		expect(source).toContain('library.add(faStar, farCircleCheck)')
	})

	it('generates once however many entries import the module', async () => {
		const {
			loader, plugin: subject
		} = plugin([ 'faStar' ])

		await hook(subject, 'buildStart')()
		await hook(subject, 'load')(`\0${VIRTUAL_ICONS}`)
		await hook(subject, 'load')(`\0${VIRTUAL_ICONS}`)

		expect(loader.calls).toHaveLength(1)
	})

	it('generates on demand for a load that arrives without a build having started', async () => {
		const { plugin: subject } = plugin([ 'faStar' ])

		await expect(hook(subject, 'load')(`\0${VIRTUAL_ICONS}`)).resolves.toContain('library.add(faStar)')
	})

	it('fails at the start of the build, naming the entry no package exports', async () => {
		const { plugin: subject } = plugin([
			'faStar', 'faNotAnIcon'
		])

		await expect(hook(subject, 'buildStart')()).rejects.toThrow(`'faNotAnIcon' is not exported by @fortawesome/free-solid-svg-icons.`)
	})

	it('keeps Font Awesome bundled in an SSR build, so one library holds every icon', () => {
		const { plugin: subject } = plugin([ 'faStar' ])

		expect(hook(subject, 'config')()).toEqual({ ssr: { noExternal: [ /^@fortawesome\// ] } })
	})
})
