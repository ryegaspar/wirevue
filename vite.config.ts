import { defineConfig } from 'vitest/config'

// Build config (lib mode, `external: ['axios', 'vue']`) lands with the packaging work.
export default defineConfig({
	test: {
		// The helper touches no DOM: it holds plain state and calls axios. Tests that need a
		// browser environment would be testing Vue, not this package.
		environment: 'node',
		globals: true,
		include: [ 'tests/**/*.test.ts' ]
	}
})
