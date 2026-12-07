const js = require('@eslint/js')
const vue = require('eslint-plugin-vue')
const tsPlugin = require('@typescript-eslint/eslint-plugin')
const tsParser = require('@typescript-eslint/parser')
const prettier = require('eslint-config-prettier')
const globals = require('globals')

module.exports = [
    { ignores: ['dist/**', 'node_modules/**', 'test-results/**', 'playwright-report/**'] },
    js.configs.recommended,
    ...tsPlugin.configs['flat/recommended'],
    ...vue.configs['flat/recommended'],
    {
        files: ['**/*.{ts,vue}'],
        languageOptions: {
            parserOptions: { parser: tsParser, ecmaVersion: 2022, sourceType: 'module' },
            globals: { ...globals.browser },
        },
        rules: {
            '@typescript-eslint/no-unused-vars': ['warn', { argsIgnorePattern: '^_' }],
            'vue/multi-word-component-names': 'off',
            // Empty catches are used deliberately around localStorage access
            'no-empty': ['error', { allowEmptyCatch: true }],
            // TODO: tighten to error once existing `any` usages are typed
            '@typescript-eslint/no-explicit-any': 'warn',
        },
    },
    {
        files: ['*.config.{ts,cjs}', 'vitest.setup.ts'],
        languageOptions: { globals: { ...globals.node } },
    },
    {
        files: ['**/*.cjs'],
        rules: { '@typescript-eslint/no-require-imports': 'off' },
    },
    // Must stay last: turns off formatting rules that conflict with Prettier
    prettier,
]
