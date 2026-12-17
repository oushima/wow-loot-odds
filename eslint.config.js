import js from '@eslint/js'
import globals from 'globals'
import vue from 'eslint-plugin-vue'
import { withVueTs, vueTsConfigs } from '@vue/eslint-config-typescript'

export default withVueTs(
  { ignores: ['docs/**', 'dist/**', 'output/**', '.playwright-cli/**'] },
  { ...js.configs.recommended, files: ['**/*.{mjs,js}'], languageOptions: { globals: globals.node } },
  { files: ['tests/browser.mjs', 'tests/plans.mjs', 'tests/acquisition.mjs'], languageOptions: { globals: globals.browser } },
  vue.configs['flat/essential'],
  vueTsConfigs.recommended,
)
