// Health check handler
export async function healthCheck(request, reply) {
  try {
    const database = (await import('../database/index.js')).default;
    const workerPool = (await import('../workers/worker-pool.js')).default;
    
    const dbHealth = await database.healthCheck();
    const workerStats = workerPool.getStats();
    
    const health = {
      status: 'healthy',
      timestamp: new Date().toISOString(),
      services: {
        database: dbHealth,
        workers: {
          status: workerStats.totalWorkers > 0 ? 'healthy' : 'degraded',
          ...workerStats
        },
        memory: {
          rss: Math.round(process.memoryUsage().rss / 1024 / 1024),
          heapUsed: Math.round(process.memoryUsage().heapUsed / 1024 / 1024)
        }
      },
      uptime: process.uptime()
    };

    // Determine overall status
    if (dbHealth.status !== 'healthy' || workerStats.totalWorkers === 0) {
      health.status = 'degraded';
      reply.status(503);
    }

    reply.send(health);
  } catch (error) {
    reply.status(500).send({
      status: 'unhealthy',
      error: error.message,
      timestamp: new Date().toISOString()
    });
  }
}
