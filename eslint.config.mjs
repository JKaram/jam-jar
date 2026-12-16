import tsParser from '@typescript-eslint/parser';
import noComments from './lint/no-comments.mjs';

export default [
  {
    ignores: ['**/node_modules/**', '**/.claude-plugin/types/**', '**/.mcpb-cache/**'],
  },
  {
    files: ['**/*.{js,mjs,cjs,jsx,ts,mts,cts,tsx}'],
    languageOptions: {
      parser: tsParser,
      parserOptions: { ecmaFeatures: { jsx: true } },
    },
    linterOptions: {
      noInlineConfig: true,
      reportUnusedDisableDirectives: 'off',
    },
    plugins: { jamjar: { rules: { 'no-comments': noComments } } },
    rules: { 'jamjar/no-comments': 'error' },
  },
];
