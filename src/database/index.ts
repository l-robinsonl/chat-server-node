import pg from 'pg';
import config from '../config/index.js';
import { User, Message, UserStatsClass as UserStats } from '../models/index.js';

const { Pool } = pg;

class Database {
  public pool: pg.Pool | null = null;
  public isConnected: boolean = false;

  constructor() {
    // Properties are initialized above
  }

  async connect(): Promise<void> {
    const maxRetries = 5;
    const retryDelay = 2000; // 2 seconds

    for (let attempt = 1; attempt <= maxRetries; attempt++) {
      try {
        console.log(`Database connection attempt ${attempt}/${maxRetries}`);
        console.log('Connection config:', {
          connectionString: config.database.connectionString?.replace(/:[^:@]*@/, ':***@'),
          maxConnections: config.database.maxConnections,
          idleTimeout: config.database.idleTimeout,
          connectionTimeout: config.database.connectionTimeout,
        });

        this.pool = new Pool({
          connectionString: config.database.connectionString,
          max: config.database.maxConnections,
          idleTimeoutMillis: config.database.idleTimeout,
          connectionTimeoutMillis: config.database.connectionTimeout,
        });

        // Test the connection with explicit timeout
        const client = await Promise.race([
          this.pool.connect(),
          new Promise((_, reject) =>
            setTimeout(() => reject(new Error('Connection timeout')), 5000)
          )
        ]) as any;

        client.release();

        this.isConnected = true;
        console.log('Database connected successfully');

        if (config.database.recreateTablesOnStartup) {
          await this.recreateTables();
        } else {
          await this.createTablesIfNotExists();
        }

        return; // Success, exit retry loop

      } catch (error) {
        console.error(`Database connection attempt ${attempt} failed:`, error);

        if (this.pool) {
          try {
            await this.pool.end();
          } catch (poolError) {
            console.error('Error closing pool:', poolError);
          }
          this.pool = null;
        }

        if (attempt === maxRetries) {
          throw new Error(`Database connection failed after ${maxRetries} attempts: ${error instanceof Error ? error.message : 'Unknown error'}`);
        }

        // Wait before retrying
        console.log(`Retrying in ${retryDelay}ms...`);
        await new Promise(resolve => setTimeout(resolve, retryDelay));
      }
    }
  }

  async disconnect(): Promise<void> {
    if (this.pool) {
      await this.pool.end();
      this.isConnected = false;
      console.log('Database disconnected');
    }
  }

  async query(text: string, params: any[] = []): Promise<pg.QueryResult> {
    if (!this.isConnected) {
      throw new Error('Database not connected');
    }

    try {
      const result = await this.pool!.query(text, params);
      return result;
    } catch (error: unknown) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      console.error('Database query error:', errorMessage);
      throw error;
    }
  } async createTablesIfNotExists() {
    const createUsersTable = `
      CREATE TABLE IF NOT EXISTS users (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        auth0_user_id VARCHAR(255) UNIQUE,
        email VARCHAR(255),
        phone_number VARCHAR(20),
        first_name VARCHAR(100),
        last_name VARCHAR(100),
        whatsapp_phone_id VARCHAR(255),
        viber_id VARCHAR(255),
        facebook_id VARCHAR(255),
        instagram_id VARCHAR(255),
        sms_id VARCHAR(255),
        oauth_provider VARCHAR(50),
        oauth_access_token TEXT,
        oauth_refresh_token TEXT,
        oauth_token_expiry TIMESTAMPTZ,
        last_login_date TIMESTAMPTZ DEFAULT NOW(),
        created_at TIMESTAMPTZ DEFAULT NOW()
      );
    `;

    const createMessagesTable = `
      CREATE TABLE IF NOT EXISTS messages (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        conversation_id VARCHAR(255) NOT NULL,
        sender_id VARCHAR(255) NOT NULL,
        content TEXT NOT NULL,
        vonage_message_id VARCHAR(255),
        direction VARCHAR(10) NOT NULL CHECK (direction IN ('inbound', 'outbound')),
        status VARCHAR(20) DEFAULT 'sent',
        timestamp TIMESTAMPTZ DEFAULT NOW(),
        created_at TIMESTAMPTZ DEFAULT NOW(),
        updated_at TIMESTAMPTZ DEFAULT NOW()
      );
    `;

    const createIndexes = `
      CREATE INDEX IF NOT EXISTS idx_users_auth0_user_id ON users(auth0_user_id);
      CREATE INDEX IF NOT EXISTS idx_users_phone_number ON users(phone_number);
      CREATE INDEX IF NOT EXISTS idx_messages_conversation_id ON messages(conversation_id);
      CREATE INDEX IF NOT EXISTS idx_messages_sender_id ON messages(sender_id);
      CREATE INDEX IF NOT EXISTS idx_messages_timestamp ON messages(timestamp);
      CREATE INDEX IF NOT EXISTS idx_messages_vonage_id ON messages(vonage_message_id);
    `;

    const createIdentitiesTable = `
      CREATE TABLE IF NOT EXISTS identities (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        platform VARCHAR(50) NOT NULL,
        platform_user_id VARCHAR(255) NOT NULL,
        platform_username VARCHAR(255),
        email VARCHAR(255),
        email_verified BOOLEAN DEFAULT FALSE,
        is_active BOOLEAN DEFAULT TRUE,
        metadata TEXT,
        created_at TIMESTAMPTZ DEFAULT NOW(),
        updated_at TIMESTAMPTZ DEFAULT NOW(),
        UNIQUE(platform, platform_user_id)
      );
    `;

    const createWebhookLogsTable = `
      CREATE TABLE IF NOT EXISTS webhook_logs (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        type VARCHAR(50) NOT NULL,
        payload JSONB NOT NULL,
        created_at TIMESTAMPTZ DEFAULT NOW()
      );
    `;

    try {
      await this.query(createUsersTable);
      await this.query(createIdentitiesTable);
      await this.query(createMessagesTable);
      await this.query(createWebhookLogsTable);
      await this.query(createIndexes);
      console.log('Database tables created successfully');
    } catch (error) {
      console.error('Error creating tables:', error);
      throw error;
    }
  }

  async recreateTables() {
    const dropTables = `
      DROP TABLE IF EXISTS webhook_logs CASCADE;
      DROP TABLE IF EXISTS messages CASCADE;
      DROP TABLE IF EXISTS identities CASCADE;
      DROP TABLE IF EXISTS users CASCADE;
    `;

    try {
      await this.query(dropTables);
      await this.createTablesIfNotExists();
      console.log('Database tables recreated successfully');
    } catch (error) {
      console.error('Error recreating tables:', error);
      throw error;
    }
  }

  // User operations
  async createUser(userData: any): Promise<User> {
    const query = `
      INSERT INTO users (
        auth0_user_id, email, phone_number, first_name, last_name,
        whatsapp_phone_id, viber_id, facebook_id, instagram_id, sms_id,
        oauth_provider, oauth_access_token, oauth_refresh_token, oauth_token_expiry
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
      RETURNING *;
    `;

    const values = [
      userData.auth0UserId,
      userData.email,
      userData.phoneNumber,
      userData.firstName,
      userData.lastName,
      userData.whatsappPhoneId,
      userData.viberId,
      userData.facebookId,
      userData.instagramId,
      userData.smsId,
      userData.oauthProvider,
      userData.oauthAccessToken,
      userData.oauthRefreshToken,
      userData.oauthTokenExpiry
    ];

    const result = await this.query(query, values);
    return new User(result.rows[0]);
  }

  async getUserByAuth0Id(auth0UserId: string): Promise<User | null> {
    const query = 'SELECT * FROM users WHERE auth0_user_id = $1';
    const result = await this.query(query, [auth0UserId]);
    return result.rows.length > 0 ? new User(result.rows[0]) : null;
  }

  async getUserByPhoneNumber(phoneNumber: string): Promise<User | null> {
    const query = 'SELECT * FROM users WHERE phone_number = $1';
    const result = await this.query(query, [phoneNumber]);
    return result.rows.length > 0 ? new User(result.rows[0]) : null;
  }

  async updateUser(userId: string, userData: any): Promise<User | null> {
    const fields = [];
    const values = [];
    let paramCount = 1;

    for (const [key, value] of Object.entries(userData)) {
      if (value !== undefined && value !== null) {
        fields.push(`${key} = $${paramCount}`);
        values.push(value);
        paramCount++;
      }
    }

    if (fields.length === 0) {
      throw new Error('No fields to update');
    }

    values.push(userId);
    const query = `
      UPDATE users 
      SET ${fields.join(', ')}
      WHERE id = $${paramCount}
      RETURNING *;
    `;

    const result = await this.query(query, values);
    return result.rows.length > 0 ? new User(result.rows[0]) : null;
  }

  // Message operations
  async createMessage(messageData) {
    const query = `
      INSERT INTO messages (conversation_id, sender_id, content, vonage_message_id, direction)
      VALUES ($1, $2, $3, $4, $5)
      RETURNING *;
    `;

    const values = [
      messageData.conversationId,
      messageData.senderId,
      messageData.content,
      messageData.vonageMessageId,
      messageData.direction
    ];

    const result = await this.query(query, values);
    return new Message(result.rows[0]);
  }

  async getMessagesByConversationId(conversationId, limit = 50, offset = 0) {
    const query = `
      SELECT * FROM messages 
      WHERE conversation_id = $1 
      ORDER BY timestamp DESC 
      LIMIT $2 OFFSET $3;
    `;

    const result = await this.query(query, [conversationId, limit, offset]);
    return result.rows.map(row => new Message(row));
  }

  async getMessageById(messageId) {
    const query = 'SELECT * FROM messages WHERE id = $1';
    const result = await this.query(query, [messageId]);
    return result.rows.length > 0 ? new Message(result.rows[0]) : null;
  }

  // Statistics operations
  async getUserStats(phoneNumber) {
    const query = `
      SELECT 
        u.phone_number,
        COUNT(m.id) as total_messages,
        COUNT(DISTINCT m.conversation_id) as total_conversations,
        MAX(m.timestamp) as last_activity,
        COUNT(CASE WHEN m.timestamp::date = CURRENT_DATE THEN 1 END) as messages_today,
        COUNT(CASE WHEN m.timestamp >= CURRENT_DATE - INTERVAL '7 days' THEN 1 END) as messages_this_week
      FROM users u
      LEFT JOIN messages m ON u.phone_number = m.sender_id
      WHERE u.phone_number = $1
      GROUP BY u.phone_number;
    `;

    const result = await this.query(query, [phoneNumber]);
    return result.rows.length > 0 ? new UserStats(result.rows[0]) : null;
  }

  async getGlobalStats() {
    const query = `
      SELECT 
        COUNT(DISTINCT u.id) as total_users,
        COUNT(m.id) as total_messages,
        COUNT(DISTINCT m.conversation_id) as total_conversations,
        COUNT(CASE WHEN m.timestamp::date = CURRENT_DATE THEN 1 END) as messages_today,
        COUNT(CASE WHEN m.timestamp >= CURRENT_DATE - INTERVAL '7 days' THEN 1 END) as messages_this_week
      FROM users u
      LEFT JOIN messages m ON u.phone_number = m.sender_id;
    `;

    const result = await this.query(query);
    return result.rows[0];
  }

  // Health check
  async healthCheck() {
    try {
      const result = await this.query('SELECT NOW() as timestamp');
      return {
        status: 'healthy',
        timestamp: result.rows[0].timestamp,
        connected: this.isConnected
      };
    } catch (error) {
      return {
        status: 'unhealthy',
        error: error.message,
        connected: false
      };
    }
  }
}

export default new Database();
