import js from '@eslint/js'
import tsParser from '@typescript-eslint/parser'
import tsPlugin from '@typescript-eslint/eslint-plugin'

/*
 * Core formatting rules rather than @stylistic, and the separate @typescript-eslint parser and
 * plugin rather than the meta package. Both choices keep this config interchangeable with the
 * ones used by applications that consume the package: identical rule names mean a disable
 * comment carries the same meaning on either side.
 *
 * No Vue or CSS plugins — there are no .vue files and no stylesheets in this package.
 */
export default [
	{
		ignores: [
			'dist/**',
			'coverage/**'
		]
	},
	js.configs.recommended,
	{
		languageOptions: {
			globals: {
				console: true,
				structuredClone: true,
				queueMicrotask: true,
				setTimeout: true,
				clearTimeout: true,
				IntersectionObserver: true,
				HTMLElement: true,
				URL: true,
				File: true,
				Blob: true,
				FormData: true
			}
		},
		rules: {
			indent: [
				'error', 'tab', { SwitchCase: 1 }
			],
			'linebreak-style': [
				'error', 'unix'
			],
			quotes: [
				'error', 'single', { allowTemplateLiterals: true }
			],
			semi: [
				'error', 'never'
			],
			'object-curly-spacing': [
				'error', 'always'
			],
			'object-curly-newline': [
				'error',
				{
					ObjectExpression: { multiline: true },
					ObjectPattern: { minProperties: 2 },
					ImportDeclaration: {
						multiline: true,
						minProperties: 2,
						consistent: true
					}
				}
			],
			'object-property-newline': [
				'error', { allowAllPropertiesOnSameLine: false }
			],
			'array-bracket-newline': [
				'error',
				{
					multiline: true,
					minItems: 2
				}
			],
			'array-bracket-spacing': [
				'error', 'always'
			],
			'block-spacing': 'error',
			'no-multi-spaces': 'error',

			/*
			 * Both are load-bearing here: the object-curly-newline fixer emits trailing
			 * spaces, which an editor set to trim on save then strips again. Without these
			 * rules the formatter and the editor produce different bytes for a file nobody
			 * has edited.
			 */
			'no-trailing-spaces': 'error',
			'eol-last': [
				'error', 'always'
			],
			'no-multiple-empty-lines': [
				'error',
				{
					max: 1,
					maxEOF: 0
				}
			],
			'lines-between-class-members': [
				'error', 'always'
			],
			'sort-imports': [
				'error',
				{
					ignoreCase: false,
					ignoreDeclarationSort: false,
					ignoreMemberSort: false,
					memberSyntaxSortOrder: [
						'none', 'all', 'multiple', 'single'
					],
					allowSeparatedGroups: false
				}
			]
		}
	},
	{
		files: [
			'**/*.ts', '**/*.tsx'
		],
		languageOptions: { parser: tsParser },
		plugins: { '@typescript-eslint': tsPlugin },
		rules: {
			// The base rule misreads TypeScript type-annotation params as
			// unused; defer to the type-aware rule on TS files.
			'no-unused-vars': 'off',
			'@typescript-eslint/no-unused-vars': [
				'error',
				{
					argsIgnorePattern: '^_',
					varsIgnorePattern: '^_'
				}
			],

			/*
			 * A warning rather than an error, so it never fails the build. The `any`s here
			 * are known debt being retired as the public types are tightened, and the count
			 * is meant to fall. Drop the rule outright if that stops being true — but do not
			 * silence it per-line, which would hide the ones still worth fixing.
			 */
			'@typescript-eslint/no-explicit-any': 'warn'
		}
	}
]
