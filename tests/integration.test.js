import { createApp } from '../src/main.js';

describe('API Integration Tests', () => {
  let app;

  beforeAll(async () => {
    app = await createApp();
  });

  afterAll(async () => {
    await app.close();
  });

  describe('Health Check', () => {
    test('GET /health should return 200', async () => {
      const response = await app.inject({
        method: 'GET',
        url: '/health'
      });

      expect(response.statusCode).toBe(200);
      expect(response.json()).toHaveProperty('status');
    });
  });

  describe('Authentication', () => {
    test('POST /auth/phone-token should generate token for valid phone', async () => {
      const response = await app.inject({
        method: 'POST',
        url: '/auth/phone-token',
        payload: {
          phone_number: '+1234567890'
        }
      });

      expect(response.statusCode).toBe(200);
      expect(response.json()).toHaveProperty('token');
      expect(response.json()).toHaveProperty('user');
    });

    test('POST /auth/phone-token should reject invalid phone', async () => {
      const response = await app.inject({
        method: 'POST',
        url: '/auth/phone-token',
        payload: {
          phone_number: 'invalid'
        }
      });

      expect(response.statusCode).toBe(400);
    });
  });

  describe('Protected Routes', () => {
    let authToken;

    beforeAll(async () => {
      const response = await app.inject({
        method: 'POST',
        url: '/auth/phone-token',
        payload: {
          phone_number: '+1234567890'
        }
      });
      authToken = response.json().token;
    });

    test('GET /api/v1/stats should require authentication', async () => {
      const response = await app.inject({
        method: 'GET',
        url: '/api/v1/stats'
      });

      expect(response.statusCode).toBe(401);
    });

    test('GET /api/v1/stats should work with valid token', async () => {
      const response = await app.inject({
        method: 'GET',
        url: '/api/v1/stats',
        headers: {
          authorization: `Bearer ${authToken}`
        }
      });

      expect(response.statusCode).toBe(200);
    });
  });
});
