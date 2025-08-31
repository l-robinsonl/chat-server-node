import fastify from 'fastify';
import cors from '@fastify/cors';
import jwt from '@fastify/jwt';
import rateLimit from '@fastify/rate-limit';
import config from './config/index.js';
import database from './database/index.js';
import workerPool from './workers/worker-pool.js';
import AuthService from './services/auth.js';
import VonageService from './services/vonage.js';
import ChatService from './services/chat.js';
import StatsService from './services/stats.js';

// Import route handlers
import { healthCheck } from './handlers/health.js';
import {
  generateToken,
  generatePhoneToken,
  handleAuth0Login,
  validateToken
} from './handlers/auth.js';
import {
  sendMessage,
  getChatHistory,
  getConversations
} from './handlers/chat.js';
import {
  getUserStats,
  getGlobalStats,
  getMessageStats,
  getChannelStats,
  getSystemMetrics,
  getConversationStats,
  clearStatsCache,
  getCacheStats
} from './handlers/stats.js';
import {
  handleInboundMessage,
  handleStatusUpdate,
  handleVonageEvents,
  getWebhookLogs,
  testWebhook
} from './handlers/vonage.js';

async function createApp() {
  // Validate configuration
  config.validate();

  // Create Fastify instance
  const app = fastify({
    logger: {
      level: config.server.logLevel,
      transport: config.server.prettyPrint && config.isDevelopment() ? {
        target: 'pino-pretty',
        options: {
          colorize: true,
          translateTime: 'HH:MM:ss Z',
          ignore: 'pid,hostname'
        }
      } : undefined
    },
    trustProxy: true
  });

  // Register plugins
  await registerPlugins(app);

  // Setup middleware
  await setupMiddleware(app);

  // Register routes
  await registerRoutes(app);

  // Setup services
  await setupServices(app);

  return app;
}

async function registerPlugins(app) {
  // CORS
  await app.register(cors, {
    origin: config.cors.allowedOrigins,
    methods: config.cors.allowedMethods,
    allowedHeaders: config.cors.allowedHeaders,
    credentials: config.cors.allowCredentials
  });

  // JWT
  await app.register(jwt, {
    secret: config.auth.jwtSecret
  });

  // Rate limiting
  await app.register(rateLimit, {
    max: 100,
    timeWindow: '1 minute'
  });
}

async function setupMiddleware(app) {
  // Request logging
  app.addHook('onRequest', async (request, reply) => {
    request.log.info({
      method: request.method,
      url: request.url,
      ip: request.ip,
      userAgent: request.headers['user-agent']
    }, 'Incoming request');
  });

  // Response logging
  app.addHook('onResponse', async (request, reply) => {
    request.log.info({
      method: request.method,
      url: request.url,
      statusCode: reply.statusCode,
      responseTime: reply.elapsedTime
    }, 'Request completed');
  });

  // Error handling
  app.setErrorHandler(async (error, request, reply) => {
    request.log.error(error, 'Request error');

    if (error.statusCode) {
      reply.status(error.statusCode).send({
        error: error.message
      });
    } else {
      reply.status(500).send({
        error: 'Internal server error'
      });
    }
  });

  // Auth middleware
  const authService = new AuthService();

  app.decorate('authenticate', async function (request, reply) {
    try {
      const authHeader = request.headers.authorization;

      if (!authHeader || !authHeader.startsWith('Bearer ')) {
        reply.status(401).send({ error: 'Missing or invalid authorization header' });
        return;
      }

      const token = authHeader.substring(7);
      const validation = await authService.validateToken(token);

      if (!validation.valid) {
        reply.status(401).send({ error: 'Invalid or expired token' });
        return;
      }

      // Add user info to request
      request.user = {
        phoneNumber: validation.phoneNumber,
        token: token
      };

    } catch (error) {
      request.log.error(error, 'Auth middleware error');
      reply.status(500).send({ error: 'Internal server error' });
    }
  });
}

async function registerRoutes(app) {
  // Health check
  app.get('/health', healthCheck);

  // Auth routes (no authentication required)
  app.post('/auth/token', generateToken);
  app.post('/auth/phone-token', generatePhoneToken);
  app.post('/auth/auth0', handleAuth0Login);
  app.post('/auth/validate', validateToken);

  // Webhook routes (no authentication required)
  app.post('/webhooks/vonage/inbound', handleInboundMessage);
  app.post('/webhooks/vonage/status', handleStatusUpdate);
  app.post('/webhooks/vonage/events', handleVonageEvents);

  // Test webhook (development only)
  if (config.isDevelopment()) {
    app.post('/webhooks/test', testWebhook);
  }

  // API routes (authentication required)
  app.register(async (fastify) => {
    // Add auth middleware to all routes in this context
    fastify.addHook('preHandler', fastify.authenticate);

    // Chat endpoints
    fastify.post('/chat/send', sendMessage);
    fastify.get('/chat/history/:conversationId', getChatHistory);
    fastify.get('/chat/conversations', getConversations);

    // Stats endpoints
    fastify.get('/stats', getUserStats);
    fastify.get('/stats/messages', getMessageStats);
    fastify.get('/stats/conversations', getConversationStats);

    // Admin endpoints (would need additional admin auth in production)
    if (config.isDevelopment() || config.isDebugEnabled()) {
      fastify.get('/admin/stats/global', getGlobalStats);
      fastify.get('/admin/stats/channels', getChannelStats);
      fastify.get('/admin/stats/system', getSystemMetrics);
      fastify.get('/admin/stats/cache', getCacheStats);
      fastify.delete('/admin/stats/cache', clearStatsCache);
      fastify.get('/admin/webhooks/logs', getWebhookLogs);
    }
  }, { prefix: '/api/v1' });

  // WebSocket endpoint will be handled by ChatService
  // The route registration is done during service setup
}

async function setupServices(app) {
  try {
    // Initialize database
    await database.connect();
    app.log.info('Database connected');

    // Initialize worker pool
    if (config.workers.enabled) {
      await workerPool.initialize();
      app.log.info('Worker pool initialized');
    }

    // Initialize chat service with WebSocket support
    const chatService = new ChatService();
    chatService.initialize(app.server);
    app.log.info('Chat service initialized');

    // Setup graceful shutdown
    const gracefulShutdown = async (signal) => {
      app.log.info(`Received ${signal}, starting graceful shutdown`);

      // Close chat service
      chatService.shutdown();

      // Terminate worker pool
      if (config.workers.enabled) {
        await workerPool.terminate();
      }

      // Close database
      await database.disconnect();

      // Close Fastify
      await app.close();

      app.log.info('Graceful shutdown completed');
      process.exit(0);
    };

    process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
    process.on('SIGINT', () => gracefulShutdown('SIGINT'));

  } catch (error) {
    app.log.error(error, 'Failed to setup services');
    throw error;
  }
}

async function start() {
  try {
    const app = await createApp();

    const host = config.server.host;
    const port = config.server.port;

    await app.listen({ host, port });

    app.log.info(`🚀 Server started successfully`);
    app.log.info(`📍 Server running on http://${host}:${port}`);
    app.log.info(`🌍 Environment: ${config.app.environment}`);
    app.log.info(`📋 Workers: ${config.workers.enabled ? 'enabled' : 'disabled'}`);

  } catch (error) {
    console.error('Failed to start server:', error);
    process.exit(1);
  }
}

// Start the server if this file is executed directly
if (import.meta.url === `file://${process.argv[1]}`) {
  start();
}

export { createApp, start };
