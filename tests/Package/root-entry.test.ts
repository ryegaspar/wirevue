import * as datatable from '../../src/datatable'
import * as filters from '../../src/filters'
import * as form from '../../src/form'
import * as icons from '../../src/icons'
import * as root from '../../src'
import {
	describe, expect, it
} from 'vitest'

/**
 * The root entry is a convenience over the module subpaths, so the two spellings have to answer
 * with the same thing. What is checked here is identity rather than shape: a barrel that reached
 * past the module entries into their sources would still export something callable under every
 * name below while handing out a second copy of each one.
 */
describe('the root entry', () => {
	it('exports the same binding as the module subpath for every helper', () => {
		expect(root.useForm).toBe(form.useForm)
		expect(root.useDatatable).toBe(datatable.useDatatable)
		expect(root.useFilters).toBe(filters.useFilters)
		expect(root.iconOptions).toBe(icons.iconOptions)
	})

	it('exports the form module classes', () => {
		expect(root.Form).toBe(form.Form)
		expect(root.FormError).toBe(form.FormError)
		expect(root.FormRequest).toBe(form.FormRequest)
		expect(root.Errors).toBe(form.Errors)
	})

	/*
	 * Both module entries carry `RequestError`, which is what makes a starred re-export the wrong
	 * shape for this entry: a name exported by two sources of an `export *` is dropped rather
	 * than reported, so it would go missing here without anything failing.
	 */
	it('carries the one RequestError both modules report failures as', () => {
		expect(root.RequestError).toBe(form.RequestError)
		expect(root.RequestError).toBe(datatable.RequestError)
	})

	/*
	 * The plugin reads the filesystem and imports Vite's own types. Reaching it through the entry
	 * an application bundle imports would pull a build-time module into that bundle.
	 */
	it('does not expose the Vite plugin, which runs in Node', () => {
		expect(Object.keys(root)).not.toContain('icons')
		expect(Object.keys(root)).not.toContain('starterIcons')
		expect(Object.keys(root)).not.toContain('VIRTUAL_ICONS')
	})

	/*
	 * Four modules each have a default export and a barrel can only carry one, so this entry has
	 * none: every helper is named the same way rather than one of them being spelled differently
	 * from the other three.
	 */
	it('has no default export', () => {
		expect(Object.keys(root)).not.toContain('default')
	})
})
