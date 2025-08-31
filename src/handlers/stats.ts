import Joi from 'joi';
import StatsService from '../services/stats.js';

const statsService = new StatsService();

// Validation schemas
const timeRangeSchema = Joi.object({
  range: Joi.string().valid('1h', '24h', '7d', '30d').default('7d')
});

// Get user statistics
export async function getUserStats(request, reply) {
  try {
    const userPhoneNumber = request.user.phoneNumber;
    
    const stats = await statsService.getUserStats(userPhoneNumber);
    
    if (!stats) {
      return reply.status(404).send({
        error: 'No statistics found for user'
      });
    }
    
    reply.send(stats);
    
  } catch (error) {
    console.error('Error getting user stats:', error);
    reply.status(500).send({
      error: 'Internal server error',
      message: error.message
    });
  }
}

// Get global system statistics (admin only)
export async function getGlobalStats(request, reply) {
  try {
    const stats = await statsService.getGlobalStats();
    
    reply.send(stats);
    
  } catch (error) {
    console.error('Error getting global stats:', error);
    reply.status(500).send({
      error: 'Internal server error',
      message: error.message
    });
  }
}

// Get message statistics for a time period
export async function getMessageStats(request, reply) {
  try {
    const { error, value } = timeRangeSchema.validate(request.query);
    if (error) {
      return reply.status(400).send({
        error: 'Validation error',
        details: error.details[0].message
      });
    }

    const { range } = value;
    
    const stats = await statsService.getMessageStats(range);
    
    reply.send({
      time_range: range,
      statistics: stats
    });
    
  } catch (error) {
    console.error('Error getting message stats:', error);
    reply.status(500).send({
      error: 'Internal server error',
      message: error.message
    });
  }
}

// Get channel performance statistics
export async function getChannelStats(request, reply) {
  try {
    const stats = await statsService.getChannelStats();
    
    reply.send({
      channels: stats
    });
    
  } catch (error) {
    console.error('Error getting channel stats:', error);
    reply.status(500).send({
      error: 'Internal server error',
      message: error.message
    });
  }
}

// Get system metrics (admin only)
export async function getSystemMetrics(request, reply) {
  try {
    const metrics = await statsService.getSystemMetrics();
    
    reply.send(metrics);
    
  } catch (error) {
    console.error('Error getting system metrics:', error);
    reply.status(500).send({
      error: 'Internal server error',
      message: error.message
    });
  }
}

// Get conversation statistics
export async function getConversationStats(request, reply) {
  try {
    const userPhoneNumber = request.user?.phoneNumber; // Optional for admin users
    
    const stats = await statsService.getConversationStats(userPhoneNumber);
    
    reply.send({
      conversations: stats
    });
    
  } catch (error) {
    console.error('Error getting conversation stats:', error);
    reply.status(500).send({
      error: 'Internal server error',
      message: error.message
    });
  }
}

// Clear statistics cache (admin only)
export async function clearStatsCache(request, reply) {
  try {
    const { pattern } = request.query;
    
    statsService.clearCache(pattern);
    
    reply.send({
      success: true,
      message: pattern 
        ? `Cache cleared for pattern: ${pattern}` 
        : 'All cache cleared'
    });
    
  } catch (error) {
    console.error('Error clearing stats cache:', error);
    reply.status(500).send({
      error: 'Internal server error',
      message: error.message
    });
  }
}

// Get cache statistics (admin only)
export async function getCacheStats(request, reply) {
  try {
    const cacheStats = statsService.getCacheStats();
    
    // Clean expired entries
    const cleanedCount = statsService.cleanExpiredCache();
    
    reply.send({
      cache: cacheStats,
      cleaned_entries: cleanedCount
    });
    
  } catch (error) {
    console.error('Error getting cache stats:', error);
    reply.status(500).send({
      error: 'Internal server error',
      message: error.message
    });
  }
}
