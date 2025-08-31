// Request/Response interfaces for API endpoints
export interface TokenRequest {
  phoneNumber: string;
}

export interface Auth0TokenRequest {
  accessToken: string;
}

export interface ValidateTokenRequest {
  token: string;
}

export interface SendMessageRequest {
  phoneNumber: string;
  message: string;
  conversationId?: string;
}

// Database record interfaces
export interface UserRecord {
  id?: string;
  auth0_user_id?: string;
  email?: string;
  phone_number?: string;
  first_name?: string;
  last_name?: string;
  whatsapp_phone_id?: string;
  viber_id?: string;
  facebook_id?: string;
  instagram_id?: string;
  sms_id?: string;
  oauth_provider?: string;
  oauth_access_token?: string;
  oauth_refresh_token?: string;
  oauth_token_expiry?: Date;
  last_login_date?: Date;
  created_at?: Date;
}

export interface MessageRecord {
  id?: string;
  conversation_id?: string;
  from?: string;
  to?: string;
  content?: string;
  message_type?: string;
  channel?: string;
  vonage_message_id?: string;
  webhook_payload?: any;
  status?: string;
  is_read?: boolean;
  metadata?: any;
  created_at?: Date;
  updated_at?: Date;
  sender_id?: string;
  direction?: string;
  timestamp?: Date;
}

export interface IdentityRecord {
  id?: string;
  user_id?: string;
  platform?: string;
  platform_user_id?: string;
  email?: string;
  metadata?: any;
  is_active?: boolean;
  created_at?: Date;
  updated_at?: Date;
}

export interface WebhookLogRecord {
  id?: string;
  provider?: string;
  event_type?: string;
  payload?: any;
  processed?: boolean;
  error?: string;
  created_at?: Date;
}

// User model
export class User {
  public id?: string;
  public auth0UserId?: string;
  public email?: string;
  public phoneNumber?: string;
  public firstName?: string;
  public lastName?: string;
  public whatsappPhoneId?: string;
  public viberId?: string;
  public facebookId?: string;
  public instagramId?: string;
  public smsId?: string;
  public oauthProvider?: string;
  public oauthAccessToken?: string;
  public oauthRefreshToken?: string;
  public oauthTokenExpiry?: Date;
  public lastLoginDate?: Date;
  public createdAt?: Date;

  constructor(data: UserRecord = {}) {
    this.id = data.id;
    this.auth0UserId = data.auth0_user_id;
    this.email = data.email;
    this.phoneNumber = data.phone_number;
    this.firstName = data.first_name;
    this.lastName = data.last_name;
    this.whatsappPhoneId = data.whatsapp_phone_id;
    this.viberId = data.viber_id;
    this.facebookId = data.facebook_id;
    this.instagramId = data.instagram_id;
    this.smsId = data.sms_id;
    this.oauthProvider = data.oauth_provider;
    this.oauthAccessToken = data.oauth_access_token;
    this.oauthRefreshToken = data.oauth_refresh_token;
    this.oauthTokenExpiry = data.oauth_token_expiry;
    this.lastLoginDate = data.last_login_date;
    this.createdAt = data.created_at;
  }

  toJSON(): UserRecord {
    return {
      id: this.id,
      auth0_user_id: this.auth0UserId,
      email: this.email,
      phone_number: this.phoneNumber,
      first_name: this.firstName,
      last_name: this.lastName,
      whatsapp_phone_id: this.whatsappPhoneId,
      viber_id: this.viberId,
      facebook_id: this.facebookId,
      instagram_id: this.instagramId,
      sms_id: this.smsId,
      oauth_provider: this.oauthProvider,
      oauth_access_token: this.oauthAccessToken,
      oauth_refresh_token: this.oauthRefreshToken,
      oauth_token_expiry: this.oauthTokenExpiry,
      last_login_date: this.lastLoginDate,
      created_at: this.createdAt
    };
  }
}

// Message model
export class Message {
  public id?: string;
  public conversationId?: string;
  public from?: string;
  public to?: string;
  public senderId?: string;
  public content?: string;
  public messageType?: string;
  public channel?: string;
  public vonageMessageId?: string;
  public webhookPayload?: any;
  public status?: string;
  public isRead?: boolean;
  public metadata?: any;
  public direction?: string;
  public timestamp?: Date;
  public createdAt?: Date;
  public updatedAt?: Date;

  constructor(data: MessageRecord = {}) {
    this.id = data.id;
    this.conversationId = data.conversation_id;
    this.from = data.from;
    this.to = data.to;
    this.senderId = data.sender_id;
    this.content = data.content;
    this.messageType = data.message_type;
    this.channel = data.channel;
    this.vonageMessageId = data.vonage_message_id;
    this.webhookPayload = data.webhook_payload;
    this.status = data.status;
    this.isRead = data.is_read;
    this.metadata = data.metadata;
    this.direction = data.direction;
    this.timestamp = data.timestamp;
    this.createdAt = data.created_at;
    this.updatedAt = data.updated_at;
  }

  toJSON(): MessageRecord {
    return {
      id: this.id,
      conversation_id: this.conversationId,
      from: this.from,
      to: this.to,
      sender_id: this.senderId,
      content: this.content,
      message_type: this.messageType,
      channel: this.channel,
      vonage_message_id: this.vonageMessageId,
      webhook_payload: this.webhookPayload,
      status: this.status,
      is_read: this.isRead,
      metadata: this.metadata,
      direction: this.direction,
      timestamp: this.timestamp,
      created_at: this.createdAt,
      updated_at: this.updatedAt
    };
  }
}

// Identity model
export class Identity {
  public id?: string;
  public userId?: string;
  public platform?: string;
  public platformUserId?: string;
  public email?: string;
  public metadata?: any;
  public isActive?: boolean;
  public createdAt?: Date;
  public updatedAt?: Date;

  constructor(data: IdentityRecord = {}) {
    this.id = data.id;
    this.userId = data.user_id;
    this.platform = data.platform;
    this.platformUserId = data.platform_user_id;
    this.email = data.email;
    this.metadata = data.metadata;
    this.isActive = data.is_active;
    this.createdAt = data.created_at;
    this.updatedAt = data.updated_at;
  }

  toJSON(): IdentityRecord {
    return {
      id: this.id,
      user_id: this.userId,
      platform: this.platform,
      platform_user_id: this.platformUserId,
      email: this.email,
      metadata: this.metadata,
      is_active: this.isActive,
      created_at: this.createdAt,
      updated_at: this.updatedAt
    };
  }
}

// WebhookLog model
export class WebhookLog {
  public id?: string;
  public provider?: string;
  public eventType?: string;
  public payload?: any;
  public processed?: boolean;
  public error?: string;
  public createdAt?: Date;

  constructor(data: WebhookLogRecord = {}) {
    this.id = data.id;
    this.provider = data.provider;
    this.eventType = data.event_type;
    this.payload = data.payload;
    this.processed = data.processed;
    this.error = data.error;
    this.createdAt = data.created_at;
  }

  toJSON(): WebhookLogRecord {
    return {
      id: this.id,
      provider: this.provider,
      event_type: this.eventType,
      payload: this.payload,
      processed: this.processed,
      error: this.error,
      created_at: this.createdAt
    };
  }
}

// WebSocket Message model
export class WSMessage {
  public type: string;
  public data: any;
  public messageId?: string;
  public timestamp: Date;

  constructor(type: string, data: any, messageId?: string) {
    this.type = type;
    this.data = data;
    this.messageId = messageId;
    this.timestamp = new Date();
  }

  toJSON(): any {
    return {
      type: this.type,
      data: this.data,
      messageId: this.messageId,
      timestamp: this.timestamp
    };
  }
}

// Chat client model for WebSocket connections
export class ChatClient {
  public connection: any; // WebSocket connection
  public phoneNumber: string;
  public userId?: string;
  public token?: string;
  public lastPing?: number;
  public isAlive?: boolean;

  constructor(phoneNumber: string, connection: any) {
    this.phoneNumber = phoneNumber;
    this.connection = connection;
    this.isAlive = true;
    this.lastPing = Date.now();
  }
}

// Validation and response interfaces
export interface ValidateTokenResponse {
  valid: boolean;
  user?: User;
  phoneNumber?: string;
  error?: string;
}

export interface AuthResponse {
  token: string;
  expiresAt: Date;
  user: User;
}

export interface MessageSendResponse {
  success: boolean;
  messageUuid?: string;
  error?: string;
  message?: Message;
}

export interface VonageMessageResult {
  messageUuid: string;
  status: string;
}

// Statistics interfaces
export interface UserStats {
  totalMessages: number;
  messagesLastWeek: number;
  messagesLastMonth: number;
  activeConversations: number;
  activityLevel: string;
  lastActive?: Date;
}

// UserStats class implementation
export class UserStatsClass implements UserStats {
  public totalMessages: number = 0;
  public messagesLastWeek: number = 0;
  public messagesLastMonth: number = 0;
  public activeConversations: number = 0;
  public activityLevel: string = '';
  public lastActive?: Date;

  constructor(data: any = {}) {
    Object.assign(this, data);
  }
}

export interface SystemStats {
  totalUsers: number;
  totalMessages: number;
  messagesLast24h: number;
  messagesLastWeek: number;
  messagesLastMonth: number;
  activeUsers: number;
  systemUptime: string;
  serverHealth: string;
}

// Vonage models
export class VonageInboundMessage {
  public messageUuid?: string;
  public to?: string;
  public from?: string;
  public text?: string;
  public type?: string;
  public timestamp?: string;

  constructor(data: any = {}) {
    this.messageUuid = data.message_uuid;
    this.to = data.to;
    this.from = data.from;
    this.text = data.text;
    this.type = data.type;
    this.timestamp = data.timestamp;
  }
}

export class VonageStatusUpdate {
  public messageUuid?: string;
  public to?: string;
  public from?: string;
  public status?: string;
  public timestamp?: string;
  public errorCode?: string;
  public errorText?: string;

  constructor(data: any = {}) {
    this.messageUuid = data.message_uuid;
    this.to = data.to;
    this.from = data.from;
    this.status = data.status;
    this.timestamp = data.timestamp;
    this.errorCode = data.error_code;
    this.errorText = data.error_text;
  }
}

// Export model constructors for convenience
export const Models = {
  User,
  Message,
  Identity,
  WebhookLog,
  WSMessage,
  ChatClient,
  UserStatsClass,
  VonageInboundMessage,
  VonageStatusUpdate
};

export default Models;

// Ensure this file is treated as a module
export {};
