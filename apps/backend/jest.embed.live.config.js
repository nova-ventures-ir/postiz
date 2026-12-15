const base = require('./jest.embed.config');

module.exports = {
  ...base,
  testMatch: ['<rootDir>/apps/backend/src/services/embed/**/*.live.test.ts'],
  setupFiles: ['<rootDir>/apps/backend/jest.embed.live.setup.js'],
};
