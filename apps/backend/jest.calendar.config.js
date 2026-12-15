/**
 * @type {import('ts-jest').JestConfigWithTsJest}
 */
module.exports = {
  displayName: 'calendar-system',
  rootDir: '../..',
  testEnvironment: 'node',
  testMatch: [
    '<rootDir>/libraries/helpers/src/calendar/**/*.spec.ts',
    '<rootDir>/libraries/helpers/src/upload/**/*.spec.ts',
  ],
  transform: {
    '^.+\\.ts$': [
      'ts-jest',
      { tsconfig: '<rootDir>/apps/backend/tsconfig.json' },
    ],
  },
  moduleNameMapper: {
    '^@gitroom/helpers/(.*)$': '<rootDir>/libraries/helpers/src/$1',
  },
};
