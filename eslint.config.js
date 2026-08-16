// eslint.config.js
import js from '@eslint/js'
import tsParser from '@typescript-eslint/parser'
import tsPlugin from '@typescript-eslint/eslint-plugin'

/*
 * Deliberately mirrors the escort app's eslint.config.js, rule for rule, because that app is
 * the consumer and code moves between the two. Same ESLint 10, same core formatting rules —
 * not @stylistic — so a disable comment written in one repo means the same thing in the other.
 *
 * Dropped as app-only: eslint-plugin-vue, better-tailwindcss, the generated-file ignores and
 * most of the browser globals. This package has no .vue files and no CSS.
 *
 * Added, and the only intentional divergence: @typescript-eslint/no-explicit-any as a warning.
 * See the note on the rule.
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
			 * Not in the escort config, but its .editorconfig already asks for both
			 * (trim_trailing_whitespace, insert_final_newline) — these just move the rule
			 * where `--fix` can act on it. Without them the object-curly-newline fixer
			 * emits trailing spaces that the editor then silently strips, so the two
			 * tools disagree about a file nobody has edited. Worth porting back.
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
			 * Not in the escort config, and a warning rather than an error so it never fails
			 * the build. The `any`s in this package are tracked debt with named owners: the
			 * response-typing and FormError items in documentation/todo.md retire most of
			 * them, so the count reads as a progress bar. Drop the rule if the noise outweighs
			 * that, but do not silence it per-line.
			 */
			'@typescript-eslint/no-explicit-any': 'warn'
		}
	}
]
