import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import reactHooks from 'eslint-plugin-react-hooks';
import globals from 'globals';

export default tseslint.config(
  {
    ignores: ['dist', 'node_modules', 'supabase', 'pnpm-lock.yaml', '*.config.js'],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['src/**/*.{ts,tsx}'],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'module',
      globals: { ...globals.browser },
    },
    plugins: {
      'react-hooks': reactHooks,
    },
    rules: {
      // React hooks correctness — the rules that would have caught the
      // useDb infinite-loop bug and the "missing dependency" footguns.
      ...reactHooks.configs.recommended.rules,

      // Project-specific guard: supabase.auth.* must be confined to the auth
      // context. UI code uses useAuth() instead. See "State layers" in CLAUDE.md.
      'no-restricted-syntax': [
        'error',
        {
          selector:
            "MemberExpression[object.name='supabase'][property.name='auth']",
          message:
            'Do not call supabase.auth.* directly outside src/contexts/auth.tsx. Use useAuth() (user, authUser, signInWithGoogle, signOut, upsertProfile).',
        },
      ],

      // Row mappers use `Record<string, any>` intentionally for snake_case
      // payloads we don't control. Don't fight it project-wide.
      '@typescript-eslint/no-explicit-any': 'off',

      // Unused vars are errors, but allow `_`-prefixed ones to mark intentional
      // discards (e.g. `(_event, session) =>` in onAuthStateChange callbacks).
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],

      // We have a `void promise` convention for fire-and-forget mutations
      // inside event handlers. Don't flag that as floating.
      '@typescript-eslint/no-floating-promises': 'off',

      // react-hooks v7 added this rule. It's too strict for the
      // initial-fetch-then-subscribe pattern used by every domain hook
      // (useActiveList, useItems, useMessages) — the setState inside the
      // effect body IS the seed update, which is the correct shape per
      // https://react.dev/reference/react/useSyncExternalStore .
      'react-hooks/set-state-in-effect': 'off',
    },
  },
  {
    // Exemption: auth.tsx IS the wrapper around supabase.auth.*.
    files: ['src/contexts/auth.tsx'],
    rules: {
      'no-restricted-syntax': 'off',
    },
  },
);
