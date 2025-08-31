import database from '../database/index.js';
import workerPool, { TaskTypes } from '../workers/worker-pool.js';
import { UserStats } from '../models/index.js';

class StatsService {
  public cache: Map<string, any>;
  public cacheTimeout: number;

  constructor() {
    this.cache = new Map();
    this.cacheTimeout = 5 * 60 * 1000; // 5 minutes
  }

  // Get user statistics
  async getUserStats(phoneNumber) {
    try {
      const cacheKey = `user_stats_${phoneNumber}`;
      const cached = this.cache.get(cacheKey);

      if (cached && Date.now() - cached.timestamp < this.cacheTimeout) {
        return cached.data;
      }

      const stats = await database.getUserStats(phoneNumber);
      
      if (stats) {
        this.cache.set(cacheKey, {
          data: stats,
          timestamp: Date.now()
        });
      }

      return stats;

    } catch (error) {
      console.error('Error getting user stats:', error);
      throw error;
    }
  }

  // Get global system statistics
  async getGlobalStats() {
    try {
      const cacheKey = 'global_stats';
      const cached = this.cache.get(cacheKey);

      if (cached && Date.now() - cached.timestamp < this.cacheTimeout) {
        return cached.data;
      }

      const stats = await database.getGlobalStats();
      
      // Add additional computed stats using worker
      const enhancedStats = await this.enhanceStats(stats);

      this.cache.set(cacheKey, {
        data: enhancedStats,
        timestamp: Date.now()
      });

      return enhancedStats;

    } catch (error) {
      console.error('Error getting global stats:', error);
      throw error;
    }
  }

  // Get message statistics for a time period
  async getMessageStats(timeRange = '7d') {
    try {
      const cacheKey = `message_stats_${timeRange}`;
      const cached = this.cache.get(cacheKey);

      if (cached && Date.now() - cached.timestamp < this.cacheTimeout) {
        return cached.data;
      }

      // Get messages from database for the specified time range
      const messages = await this.getMessagesForTimeRange(timeRange);

      // Generate stats locally
      const stats = this.generateStatsLocally(messages, timeRange);

      this.cache.set(cacheKey, {
        data: stats,
        timestamp: Date.now()
      });

      return stats;

    } catch (error) {
      console.error('Error getting message stats:', error);
      throw error;
    }
  }

  // Get channel performance statistics
  async getChannelStats() {
    try {
      const cacheKey = 'channel_stats';
      const cached = this.cache.get(cacheKey);

      if (cached && Date.now() - cached.timestamp < this.cacheTimeout) {
        return cached.data;
      }

      const query = `
        SELECT 
          'sms' as channel,
          COUNT(*) as message_count,
          COUNT(DISTINCT sender_id) as unique_users,
          AVG(LENGTH(content)) as avg_message_length
        FROM messages 
        WHERE created_at >= NOW() - INTERVAL '7 days'
        
        UNION ALL
        
        SELECT 
          'whatsapp' as channel,
          COUNT(*) as message_count,
          COUNT(DISTINCT sender_id) as unique_users,
          AVG(LENGTH(content)) as avg_message_length
        FROM messages 
        WHERE created_at >= NOW() - INTERVAL '7 days'
        AND vonage_message_id IS NOT NULL
      `;

      const result = await database.query(query);
      const channelStats = result.rows;

      this.cache.set(cacheKey, {
        data: channelStats,
        timestamp: Date.now()
      });

      return channelStats;

    } catch (error) {
      console.error('Error getting channel stats:', error);
      throw error;
    }
  }

  // Get real-time system metrics
  async getSystemMetrics() {
    try {
      const workerStats = workerPool.getStats();
      const dbHealth = await database.healthCheck();
      
      // Get memory usage
      const memUsage = process.memoryUsage();
      
      // Get uptime
      const uptime = process.uptime();

      return {
        timestamp: new Date().toISOString(),
        workers: workerStats,
        database: dbHealth,
        memory: {
          rss: Math.round(memUsage.rss / 1024 / 1024), // MB
          heapUsed: Math.round(memUsage.heapUsed / 1024 / 1024), // MB
          heapTotal: Math.round(memUsage.heapTotal / 1024 / 1024), // MB
          external: Math.round(memUsage.external / 1024 / 1024) // MB
        },
        uptime: {
          seconds: Math.round(uptime),
          formatted: this.formatUptime(uptime)
        },
        node: {
          version: process.version,
          platform: process.platform,
          arch: process.arch
        }
      };

    } catch (error) {
      console.error('Error getting system metrics:', error);
      throw error;
    }
  }

  // Get conversation statistics
  async getConversationStats(phoneNumber = null) {
    try {
      let query;
      let params = [];

      if (phoneNumber) {
        query = `
          SELECT 
            conversation_id,
            COUNT(*) as message_count,
            MIN(created_at) as first_message,
            MAX(created_at) as last_message,
            COUNT(DISTINCT sender_id) as participant_count
          FROM messages 
          WHERE conversation_id LIKE $1
          GROUP BY conversation_id
          ORDER BY last_message DESC
          LIMIT 10
        `;
        params = [`%${phoneNumber}%`];
      } else {
        query = `
          SELECT 
            conversation_id,
            COUNT(*) as message_count,
            MIN(created_at) as first_message,
            MAX(created_at) as last_message,
            COUNT(DISTINCT sender_id) as participant_count
          FROM messages 
          WHERE created_at >= NOW() - INTERVAL '7 days'
          GROUP BY conversation_id
          ORDER BY message_count DESC
          LIMIT 20
        `;
      }

      const result = await database.query(query, params);
      return result.rows;

    } catch (error) {
      console.error('Error getting conversation stats:', error);
      throw error;
    }
  }

  // Enhance basic stats with additional computed metrics
  async enhanceStats(basicStats) {
    try {
      const enhanced = { ...basicStats };

      // Calculate additional metrics
      enhanced.averageMessagesPerUser = enhanced.total_users > 0 
        ? Math.round(enhanced.total_messages / enhanced.total_users * 100) / 100 
        : 0;

      enhanced.averageMessagesPerConversation = enhanced.total_conversations > 0
        ? Math.round(enhanced.total_messages / enhanced.total_conversations * 100) / 100
        : 0;

      enhanced.dailyGrowthRate = enhanced.messages_today > 0 && enhanced.messages_this_week > 0
        ? Math.round((enhanced.messages_today / (enhanced.messages_this_week / 7)) * 100) / 100
        : 0;

      enhanced.activityLevel = this.calculateActivityLevel(enhanced);

      return enhanced;

    } catch (error) {
      console.error('Error enhancing stats:', error);
      return basicStats;
    }
  }

  // Get messages for a specific time range
  async getMessagesForTimeRange(timeRange) {
    try {
      let interval;
      
      switch (timeRange) {
        case '1h': interval = '1 hour'; break;
        case '24h': interval = '24 hours'; break;
        case '7d': interval = '7 days'; break;
        case '30d': interval = '30 days'; break;
        default: interval = '7 days';
      }

      const query = `
        SELECT * FROM messages 
        WHERE created_at >= NOW() - INTERVAL '${interval}'
        ORDER BY created_at ASC
      `;

      const result = await database.query(query);
      return result.rows;

    } catch (error) {
      console.error('Error getting messages for time range:', error);
      return [];
    }
  }

  // Calculate activity level based on stats
  calculateActivityLevel(stats) {
    const { messages_today, messages_this_week, total_users } = stats;
    
    if (total_users === 0) return 'inactive';
    
    const dailyAverage = messages_this_week / 7;
    const userEngagement = messages_today / total_users;
    
    if (userEngagement > 5 && messages_today > dailyAverage * 1.5) {
      return 'very_high';
    } else if (userEngagement > 2 && messages_today > dailyAverage) {
      return 'high';
    } else if (userEngagement > 1 || messages_today > dailyAverage * 0.5) {
      return 'medium';
    } else if (messages_today > 0) {
      return 'low';
    } else {
      return 'inactive';
    }
  }

  // Format uptime in human-readable format
  formatUptime(seconds) {
    const days = Math.floor(seconds / 86400);
    const hours = Math.floor((seconds % 86400) / 3600);
    const minutes = Math.floor((seconds % 3600) / 60);
    const secs = Math.floor(seconds % 60);

    if (days > 0) {
      return `${days}d ${hours}h ${minutes}m ${secs}s`;
    } else if (hours > 0) {
      return `${hours}h ${minutes}m ${secs}s`;
    } else if (minutes > 0) {
      return `${minutes}m ${secs}s`;
    } else {
      return `${secs}s`;
    }
  }

  // Clear cache
  clearCache(pattern = null) {
    if (pattern) {
      for (const key of this.cache.keys()) {
        if (key.includes(pattern)) {
          this.cache.delete(key);
        }
      }
    } else {
      this.cache.clear();
    }
  }

  // Get cache statistics
  getCacheStats() {
    const entries = Array.from(this.cache.entries());
    const now = Date.now();
    
    return {
      totalEntries: entries.length,
      validEntries: entries.filter(([, value]) => 
        now - value.timestamp < this.cacheTimeout
      ).length,
      expiredEntries: entries.filter(([, value]) => 
        now - value.timestamp >= this.cacheTimeout
      ).length,
      memoryUsage: JSON.stringify(entries).length
    };
  }

  // Generate stats locally without worker
  generateStatsLocally(messages, timeRange) {
    const stats = {
      totalMessages: messages.length,
      messagesByHour: {},
      messagesByDay: {},
      averageMessageLength: 0,
      responseTime: 0,
      topUsers: {},
      channelDistribution: {},
      sentimentDistribution: { positive: 0, negative: 0, neutral: 0 }
    };

    if (messages.length === 0) {
      return stats;
    }

    // Process messages
    let totalLength = 0;
    const responseDelays = [];

    messages.forEach((message, index) => {
      totalLength += message.content.length;
      
      const hour = new Date(message.timestamp).getHours();
      const day = new Date(message.timestamp).toDateString();
      
      stats.messagesByHour[hour] = (stats.messagesByHour[hour] || 0) + 1;
      stats.messagesByDay[day] = (stats.messagesByDay[day] || 0) + 1;
      
      stats.topUsers[message.senderId] = (stats.topUsers[message.senderId] || 0) + 1;
      
      // Calculate response times
      if (index > 0 && messages[index - 1].senderId !== message.senderId) {
        const delay = new Date(message.timestamp).getTime() - new Date(messages[index - 1].timestamp).getTime();
        responseDelays.push(delay);
      }
    });

    stats.averageMessageLength = totalLength / messages.length;
    stats.responseTime = responseDelays.length > 0 
      ? responseDelays.reduce((a, b) => a + b, 0) / responseDelays.length 
      : 0;

    return stats;
  }

  // Clean expired cache entries
  cleanExpiredCache() {
    const now = Date.now();
    let cleaned = 0;

    for (const [key, value] of this.cache.entries()) {
      if (now - value.timestamp >= this.cacheTimeout) {
        this.cache.delete(key);
        cleaned++;
      }
    }

    return cleaned;
  }
}

export default StatsService;
