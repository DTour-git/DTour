import { defineConfig, globalIgnores } from 'eslint/config';
import nextVitals from 'eslint-config-next/core-web-vitals';
import nextTs from 'eslint-config-next/typescript';

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // All data access goes through packages/shared/src/api.ts (AGENTS.md). Storage buckets and
  // realtime channels are fine here; e2e tests set up data directly and aren't covered.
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
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    '.next/**',
    'out/**',
    'build/**',
    'next-env.d.ts',
  ]),
]);

export default eslintConfig;
