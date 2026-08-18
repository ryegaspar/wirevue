import { defineConfig } from 'vitest/config'

export default defineConfig({
	build: {
		lib: {
			/*
			 * One entry per module, keyed by the path it is published under, so `wirevue/form`
			 * resolves to `dist/form/index.js`. A module a consumer never imports never enters
			 * its graph — which is the whole reason the package has no root barrel.
			 */
			entry: {
				'datatable/index': 'src/datatable/index.ts',
				'filters/index': 'src/filters/index.ts',
				'form/index': 'src/form/index.ts'
			},

			// ESM only. The consumers are bundled applications, and a CJS build would need a
			// second set of type definitions to stay honest about it.
			formats: [ 'es' ]
		},
		rollupOptions: {
			/*
			 * Code shared by more than one entry becomes a chunk of its own, and this puts it
			 * on the path its declarations already mirror rather than at the root under a
			 * hashed name. One copy is the point: a second would give each entry its own
			 * `RequestError`, and `instanceof` would then be false for whichever module a
			 * check was not written against.
			 */
			output: { chunkFileNames: 'shared/[name].js' },
			/*
			 * Never bundled. A copy of axios inside this package would not be the instance the
			 * host registered its interceptors on, so their 401/419 handling would quietly stop
			 * covering submits; a second Vue would break reactivity across the boundary.
			 */
			external: [
				'axios', 'vue'
			]
		},
		sourcemap: true,
		target: 'es2022'
	},
	test: {
		// The helper touches no DOM: it holds plain state and calls axios. Tests that need a
		// browser environment would be testing Vue, not this package.
		environment: 'node',
		globals: true,
		include: [ 'tests/**/*.test.ts' ]
	}
})
