import { defineConfig } from 'vitest/config'

export default defineConfig({
	build: {
		lib: {
			/*
			 * One entry per module, keyed by the path it is published under, so `@ryegaspar/wirevue/form`
			 * resolves to `dist/form/index.js`. Naming a module directly is what keeps a module
			 * a consumer never imports out of its graph, which is why the subpaths remain the
			 * narrower surface even though a root entry now sits over them.
			 */
			entry: {
				/*
				 * The root entry, `@ryegaspar/wirevue`, carrying every runtime helper under one specifier.
				 * It re-exports the module entries below rather than reaching past them, so a
				 * consumer that names both spellings gets one copy of the shared code between
				 * them instead of two.
				 */
				index: 'src/index.ts',
				'datatable/index': 'src/datatable/index.ts',
				'filters/index': 'src/filters/index.ts',
				'form/index': 'src/form/index.ts',
				/*
				 * The plugin, and the first entry here that runs in Node rather than a browser.
				 * It is published under a subpath of its own so that importing the icons module
				 * in an application cannot pull a build-time entry into the browser bundle.
				 */
				'icons/index': 'src/icons/index.ts',
				'icons/vite': 'src/icons/vite.ts'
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
				'axios', 'vue',
				/*
				 * The host's own Vite, and Node's builtins, for the plugin entry: it runs inside
				 * a build that already has both.
				 */
				'vite', /^node:/,
				/*
				 * Read at build time from the *application's* installation, so what a name is
				 * checked against is the same copy the generated import will resolve. They are
				 * optional peers, and bundling them would also make a package an application
				 * never installed a hard resolution failure here.
				 */
				/^@fortawesome\//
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
