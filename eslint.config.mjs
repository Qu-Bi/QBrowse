import globals from 'globals';
import reactHooks from 'eslint-plugin-react-hooks';

const sharedBugRules = {
  'no-undef': 'error',
  'no-dupe-keys': 'error',
  'no-dupe-args': 'error',
  'no-unreachable': 'error',
  'no-const-assign': 'error',
  'no-func-assign': 'error',
  'use-isnan': 'error',
  'valid-typeof': 'error'
};

export default [
  {
    ignores: [
      'dist/**',
      'dist_electron/**',
      'android/**',
      'rust/**',
      'node_modules/**',
      'packaging/**',
      'electron/webview_preload.min.cjs',
      'src/i18n/bundles/**'
    ]
  },
  {
    files: ['src/**/*.{js,jsx}'],
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'module',
      parserOptions: {
        ecmaFeatures: { jsx: true }
      },
      globals: {
        ...globals.browser,
        ...globals.es2024,
        process: 'readonly',
        Buffer: 'readonly',
        global: 'readonly'
      }
    },
    plugins: {
      'react-hooks': reactHooks
    },
    rules: {
      ...sharedBugRules,
      'react-hooks/rules-of-hooks': 'error'
    }
  },
  {
    files: ['electron/**/*.{js,cjs}', 'scripts/**/*.cjs'],
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'commonjs',
      globals: {
        ...globals.node,
        ...globals.browser,
        ...globals.es2024,
        chrome: 'readonly',
        importScripts: 'readonly'
      }
    },
    rules: {
      ...sharedBugRules
    }
  }
];
