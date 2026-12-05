module.exports = {
  preset: 'jest-expo',
  testPathIgnorePatterns: ['/node_modules/', '/android/', '/ios/'],
  // Only the pure-logic layers (parsing, matching) are unit tested so far —
  // see "Remaining limitations" in the feature's delivery notes for what's
  // not covered (UI/integration, the SQLite repositories, the API route).
  testMatch: ['**/__tests__/**/*.test.ts'],
  // jest-expo's default ignore list doesn't cover @reduxjs/toolkit's immer
  // dependency, which ships an ESM build Jest can't require() untransformed.
  transformIgnorePatterns: [
    'node_modules/(?!((jest-)?react-native|@react-native(-community)?)|expo(nent)?|@expo(nent)?/.*|@expo-google-fonts/.*|react-navigation|@react-navigation/.*|@unimodules/.*|unimodules|sentry-expo|native-base|react-native-svg|@reduxjs/toolkit|immer)',
  ],
};
