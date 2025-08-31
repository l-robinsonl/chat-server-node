import { eq, and, desc, asc, count, sql } from 'drizzle-orm';
import { db } from './client.js';
import { 
  users, 
  identities, 
  messages, 
  webhookLogs,
  type User,
  type NewUser,
  type Identity,
  type NewIdentity,
  type Message,
  type NewMessage,
  type WebhookLog,
  type NewWebhookLog,
  Platform,
  MessageDirection
} from './schema.js';

export class UserRepository {
  async create(userData: NewUser): Promise<User> {
    const [user] = await db.insert(users).values(userData).returning();
    return user;
  }

  async findByAuth0Id(auth0UserId: string): Promise<User | null> {
    const [user] = await db
      .select()
      .from(users)
      .where(eq(users.auth0UserId, auth0UserId))
      .limit(1);
    
    return user || null;
  }

  async findByPhoneNumber(phoneNumber: string): Promise<User | null> {
    const [user] = await db
      .select()
      .from(users)
      .where(eq(users.phoneNumber, phoneNumber))
      .limit(1);
    
    return user || null;
  }

  async findById(id: string): Promise<User | null> {
    const [user] = await db
      .select()
      .from(users)
      .where(eq(users.id, id))
      .limit(1);
    
    return user || null;
  }

  async update(id: string, userData: Partial<NewUser>): Promise<User | null> {
    const [user] = await db
      .update(users)
      .set({ ...userData, lastLoginDate: new Date() })
      .where(eq(users.id, id))
      .returning();
    
    return user || null;
  }

  async delete(id: string): Promise<boolean> {
    const result = await db
      .delete(users)
      .where(eq(users.id, id));
    
    return result.length > 0;
  }

  async findWithIdentities(id: string): Promise<(User & { identities: Identity[] }) | null> {
    const user = await this.findById(id);
    if (!user) return null;

    const userIdentities = await db
      .select()
      .from(identities)
      .where(eq(identities.userId, id));

    return {
      ...user,
      identities: userIdentities
    };
  }
}

export class IdentityRepository {

  async create(identityData: NewIdentity): Promise<Identity> {
    const [identity] = await db
      .insert(identities)
      .values(identityData)
      .returning();
    
    return identity;
  }

  async findByUserAndPlatform(userId: string, platform: Platform): Promise<Identity | null> {
    const [identity] = await db
      .select()
      .from(identities)
      .where(and(
        eq(identities.userId, userId),
        eq(identities.platform, platform)
      ))
      .limit(1);
    
    return identity || null;
  }

  async findByPlatformUserId(platform: Platform, platformUserId: string): Promise<Identity | null> {
    const [identity] = await db
      .select()
      .from(identities)
      .where(and(
        eq(identities.platform, platform),
        eq(identities.platformUserId, platformUserId)
      ))
      .limit(1);
    
    return identity || null;
  }

  async findByUserId(userId: string): Promise<Identity[]> {
    return await db
      .select()
      .from(identities)
      .where(eq(identities.userId, userId))
      .orderBy(asc(identities.platform));
  }

  async findByEmail(email: string): Promise<Identity[]> {
    return await db
      .select()
      .from(identities)
      .where(eq(identities.email, email))
      .orderBy(asc(identities.platform));
  }

  async update(id: string, identityData: Partial<NewIdentity>): Promise<Identity | null> {
    const [identity] = await db
      .update(identities)
      .set({ ...identityData, updatedAt: new Date() } as any)
      .where(eq(identities.id, id))
      .returning();
    
    return identity || null;
  }

  async delete(id: string): Promise<boolean> {
    const result = await db
      .delete(identities)
      .where(eq(identities.id, id));
    
    return result.length > 0;
  }

  async deactivate(id: string): Promise<Identity | null> {
    return await this.update(id, { isActive: false } as any);
  }

  async activate(id: string): Promise<Identity | null> {
    return await this.update(id, { isActive: true } as any);
  }

  async findActiveByPlatform(platform: Platform): Promise<Identity[]> {
    return await db
      .select()
      .from(identities)
      .where(and(
        eq(identities.platform, platform),
        eq(identities.isActive, true)
      ))
      .orderBy(asc(identities.createdAt));
  }
}

export class MessageRepository {

  async create(messageData: NewMessage): Promise<Message> {
    const [message] = await db
      .insert(messages)
      .values(messageData)
      .returning();
    
    return message;
  }

  async findById(id: string): Promise<Message | null> {
    const [message] = await db
      .select()
      .from(messages)
      .where(eq(messages.id, id))
      .limit(1);
    
    return message || null;
  }

  async findByConversationId(
    conversationId: string, 
    limit: number = 50, 
    offset: number = 0
  ): Promise<Message[]> {
    return await db
      .select()
      .from(messages)
      .where(eq(messages.conversationId, conversationId))
      .orderBy(desc(messages.timestamp))
      .limit(limit)
      .offset(offset);
  }

  async findByVonageMessageId(vonageMessageId: string): Promise<Message | null> {
    const [message] = await db
      .select()
      .from(messages)
      .where(eq(messages.vonageMessageId, vonageMessageId))
      .limit(1);
    
    return message || null;
  }

  async updateStatus(id: string, status: string): Promise<Message | null> {
    const [message] = await db
      .update(messages)
      .set({ status, updatedAt: new Date() } as any)
      .where(eq(messages.id, id))
      .returning();
    
    return message || null;
  }

  async updateStatusByVonageId(vonageMessageId: string, status: string): Promise<Message | null> {
    const [message] = await db
      .update(messages)
      .set({ status, updatedAt: new Date() } as any)
      .where(eq(messages.vonageMessageId, vonageMessageId))
      .returning();
    
    return message || null;
  }

  async getConversationStats(phoneNumber: string) {
    const result = await db
      .select({
        conversationId: messages.conversationId,
        messageCount: count(messages.id),
        lastMessageTime: sql<Date>`MAX(${messages.timestamp})`,
      })
      .from(messages)
      .where(sql`${messages.conversationId} LIKE ${`%${phoneNumber}%`}`)
      .groupBy(messages.conversationId)
      .orderBy(desc(sql`MAX(${messages.timestamp})`))
      .limit(10);

    return result;
  }

  async getUserStats(phoneNumber: string) {
    const result = await db
      .select({
        totalMessages: count(messages.id),
        lastActivity: sql<Date>`MAX(${messages.timestamp})`,
      })
      .from(messages)
      .where(eq(messages.senderId, phoneNumber));

    return result[0] || null;
  }
}

export class WebhookLogRepository {

  async create(logData: NewWebhookLog): Promise<WebhookLog> {
    const [log] = await db
      .insert(webhookLogs)
      .values(logData)
      .returning();
    
    return log;
  }

  async findByType(
    type: string, 
    limit: number = 50, 
    offset: number = 0
  ): Promise<WebhookLog[]> {
    return await db
      .select()
      .from(webhookLogs)
      .where(eq(webhookLogs.type, type))
      .orderBy(desc(webhookLogs.createdAt))
      .limit(limit)
      .offset(offset);
  }

  async findAll(limit: number = 50, offset: number = 0): Promise<WebhookLog[]> {
    return await db
      .select()
      .from(webhookLogs)
      .orderBy(desc(webhookLogs.createdAt))
      .limit(limit)
      .offset(offset);
  }

  async deleteOlderThan(days: number): Promise<number> {
    const cutoffDate = new Date();
    cutoffDate.setDate(cutoffDate.getDate() - days);
    
    const result = await db
      .delete(webhookLogs)
      .where(sql`${webhookLogs.createdAt} < ${cutoffDate}`);
    
    return result.length;
  }
}

// Repository instances
export const userRepository = new UserRepository();
export const identityRepository = new IdentityRepository();
export const messageRepository = new MessageRepository();
export const webhookLogRepository = new WebhookLogRepository();
