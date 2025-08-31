import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import * as schema from './schema.js';
import config from '../config/index.js';

class Database {
  private client: postgres.Sql | null = null;
  private db: ReturnType<typeof drizzle> | null = null;
  public isConnected = false;

  async connect(): Promise<void> {
    try {
      this.client = postgres(config.database.connectionString, {
        max: config.database.maxConnections,
        idle_timeout: config.database.idleTimeout,
        connect_timeout: config.database.connectionTimeout,
      });

      this.db = drizzle(this.client, { schema });
      
      // Test the connection
      await this.client`SELECT NOW() as timestamp`;
      
      this.isConnected = true;
      console.log('Database connected successfully with Drizzle ORM');
      
      if (config.database.recreateTablesOnStartup) {
        console.warn('Table recreation is handled by migrations in Drizzle');
      }
      
    } catch (error) {
      console.error('Database connection failed:', error);
      throw error;
    }
  }

  async disconnect(): Promise<void> {
    if (this.client) {
      await this.client.end();
      this.isConnected = false;
      console.log('Database disconnected');
    }
  }

  getDb() {
    if (!this.db) {
      throw new Error('Database not connected');
    }
    return this.db;
  }

  getClient() {
    if (!this.client) {
      throw new Error('Database not connected');
    }
    return this.client;
  }

  async healthCheck() {
    try {
      if (!this.client) {
        return {
          status: 'unhealthy',
          error: 'Database not connected',
          connected: false
        };
      }

      const result = await this.client`SELECT NOW() as timestamp`;
      return {
        status: 'healthy',
        timestamp: result[0]?.timestamp,
        connected: this.isConnected
      };
    } catch (error: any) {
      return {
        status: 'unhealthy',
        error: error.message,
        connected: false
      };
    }
  }

  // Legacy query method for compatibility
  async query(text: string, params: any[] = []) {
    if (!this.client) {
      throw new Error('Database not connected');
    }
    
    try {
      const result = await this.client.unsafe(text, params);
      return { rows: Array.isArray(result) ? result : [result] };
    } catch (error) {
      console.error('Database query error:', error);
      throw error;
    }
  }
}

export default new Database();
