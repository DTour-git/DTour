// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');

module.exports = defineConfig([
  expoConfig,
  {
    ignores: ['dist/*'],
  },
  // All data access goes through packages/shared/src/api.ts (AGENTS.md). Storage buckets and
  // realtime channels are fine here. Same rule as apps/web/eslint.config.mjs.
  {
    files: ['src/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector:
            "CallExpression[callee.type='MemberExpression'][callee.property.name=/^(from|rpc)$/][arguments.0.type='Literal']:not([callee.object.property.name='storage']):not([callee.object.name='Array'])",
          message: 'Query Supabase through a function in packages/shared/src/api.ts, not from a screen (see AGENTS.md).',
        },
        {
          // Server-rendered pages run in UTC, so these show the wrong day or month near midnight IST.
          selector: 'CallExpression[callee.property.name=/^toLocale(Date|Time)String$/]',
          message: 'Format dates with the IST helpers in packages/shared/src/format.ts (shortDate, monthYear, clock…).',
        },
      ],
    },
  },
]);
