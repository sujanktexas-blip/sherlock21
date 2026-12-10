import firebaseRules from '@firebase/eslint-plugin-security-rules';

export default [
  {
    files: ['**/*.rules'],
    plugins: {
      '@firebase/security-rules': firebaseRules,
    },
    languageOptions: {
      parser: firebaseRules.parser,
    },
    rules: {
      ...firebaseRules.configs.recommended.rules,
    },
  },
];
