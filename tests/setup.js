// Jest setup file
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test-secret';
process.env.DATABASE_URL = 'postgres://postgres:postgres@localhost:5432/chatwidget_test';

// Mock external services in tests
jest.mock('../src/workers/worker-pool.js', () => ({
  default: {
    initialize: jest.fn(),
    executeTask: jest.fn().mockResolvedValue({ success: true, data: {} }),
    terminate: jest.fn(),
    getStats: jest.fn().mockReturnValue({ totalWorkers: 2, busyWorkers: 0 })
  },
  TaskTypes: {
    PROCESS_MESSAGE: 'process_message',
    VERIFY_TOKEN: 'verify_token'
  }
}));
