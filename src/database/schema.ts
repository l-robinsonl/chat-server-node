import { 
  pgTable, 
  uuid, 
  varchar, 
  text, 
  timestamp, 
  boolean,
  foreignKey,
  index,
  check
} from 'drizzle-orm/pg-core';
import { relations, sql } from 'drizzle-orm';

// Users table
export const users = pgTable('users', {
  id: uuid('id').primaryKey().defaultRandom(),
  auth0UserId: varchar('auth0_user_id', { length: 255 }).unique(),
  email: varchar('email', { length: 255 }),
  phoneNumber: varchar('phone_number', { length: 20 }),
  firstName: varchar('first_name', { length: 100 }),
  lastName: varchar('last_name', { length: 100 }),
  oauthProvider: varchar('oauth_provider', { length: 50 }),
  oauthAccessToken: text('oauth_access_token'),
  oauthRefreshToken: text('oauth_refresh_token'),
  oauthTokenExpiry: timestamp('oauth_token_expiry', { withTimezone: true }),
  lastLoginDate: timestamp('last_login_date', { withTimezone: true }).defaultNow(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
}, (table) => ({
  phoneNumberIdx: index('idx_users_phone_number').on(table.phoneNumber),
  auth0UserIdIdx: index('idx_users_auth0_user_id').on(table.auth0UserId),
}));

// Identities table - stores various platform identities for users
export const identities = pgTable('identities', {
  id: uuid('id').primaryKey().defaultRandom(),
  userId: uuid('user_id').notNull(),
  platform: varchar('platform', { length: 50 }).notNull(), // 'whatsapp', 'viber', 'facebook', 'instagram', 'sms'
  platformUserId: varchar('platform_user_id', { length: 255 }).notNull(),
  platformUsername: varchar('platform_username', { length: 255 }),
  email: varchar('email', { length: 255 }), // Platform-specific email if available
  emailVerified: boolean('email_verified').default(false), // Whether the email is verified on the platform
  isActive: boolean('is_active').default(true),
  metadata: text('metadata'), // JSON string for additional platform-specific data
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow(),
}, (table) => ({
  userIdFk: foreignKey({
    columns: [table.userId],
    foreignColumns: [users.id],
    name: 'identities_user_id_fk'
  }).onDelete('cascade'),
  userIdIdx: index('idx_identities_user_id').on(table.userId),
  platformIdx: index('idx_identities_platform').on(table.platform),
  platformUserIdIdx: index('idx_identities_platform_user_id').on(table.platformUserId),
  emailIdx: index('idx_identities_email').on(table.email),
  // Unique constraint to prevent duplicate platform identities
  uniquePlatformUser: index('idx_identities_platform_user_unique').on(table.platform, table.platformUserId),
  // Check constraint for valid platforms
  platformCheck: check('platform_check', sql`${table.platform} IN ('whatsapp', 'viber', 'facebook', 'instagram', 'sms', 'messenger')`),
}));

// Messages table
export const messages = pgTable('messages', {
  id: uuid('id').primaryKey().defaultRandom(),
  conversationId: varchar('conversation_id', { length: 255 }).notNull(),
  senderId: varchar('sender_id', { length: 255 }).notNull(),
  content: text('content').notNull(),
  vonageMessageId: varchar('vonage_message_id', { length: 255 }),
  direction: varchar('direction', { length: 10 }).notNull(),
  status: varchar('status', { length: 20 }).default('sent'),
  platform: varchar('platform', { length: 50 }).default('sms'),
  timestamp: timestamp('timestamp', { withTimezone: true }).defaultNow(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow(),
}, (table) => ({
  conversationIdIdx: index('idx_messages_conversation_id').on(table.conversationId),
  senderIdIdx: index('idx_messages_sender_id').on(table.senderId),
  timestampIdx: index('idx_messages_timestamp').on(table.timestamp),
  vonageMessageIdIdx: index('idx_messages_vonage_id').on(table.vonageMessageId),
  directionCheck: check('direction_check', sql`${table.direction} IN ('inbound', 'outbound')`),
  statusCheck: check('status_check', sql`${table.status} IN ('sent', 'delivered', 'read', 'failed', 'sending')`),
}));

// Webhook logs table
export const webhookLogs = pgTable('webhook_logs', {
  id: uuid('id').primaryKey().defaultRandom(),
  type: varchar('type', { length: 50 }).notNull(),
  payload: text('payload').notNull(), // JSON string
  headers: text('headers'), // JSON string
  statusCode: varchar('status_code', { length: 10 }),
  processingTime: varchar('processing_time', { length: 20 }),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow(),
}, (table) => ({
  typeIdx: index('idx_webhook_logs_type').on(table.type),
  createdAtIdx: index('idx_webhook_logs_created_at').on(table.createdAt),
}));

// Relations
export const usersRelations = relations(users, ({ many }) => ({
  identities: many(identities),
}));

export const identitiesRelations = relations(identities, ({ one }) => ({
  user: one(users, {
    fields: [identities.userId],
    references: [users.id],
  }),
}));

// Type exports for use in application
export type User = typeof users.$inferSelect;
export type NewUser = typeof users.$inferInsert;

export type Identity = typeof identities.$inferSelect;
export type NewIdentity = typeof identities.$inferInsert;

export type Message = typeof messages.$inferSelect;
export type NewMessage = typeof messages.$inferInsert;

export type WebhookLog = typeof webhookLogs.$inferSelect;
export type NewWebhookLog = typeof webhookLogs.$inferInsert;

// Platform enum for TypeScript
export enum Platform {
  WHATSAPP = 'whatsapp',
  VIBER = 'viber',
  FACEBOOK = 'facebook',
  INSTAGRAM = 'instagram',
  SMS = 'sms',
  MESSENGER = 'messenger',
  AUTH0 = 'auth0'
}

export enum MessageDirection {
  INBOUND = 'inbound',
  OUTBOUND = 'outbound'
}

export enum MessageStatus {
  SENDING = 'sending',
  SENT = 'sent',
  DELIVERED = 'delivered',
  READ = 'read',
  FAILED = 'failed'
}
