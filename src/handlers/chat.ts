import Joi from 'joi';
import VonageService from '../services/vonage.js';
import ChatService from '../services/chat.js';
import database from '../database/index.js';
// import { SendMessageRequest } from '../models/index.js';

// Local type definitions to bypass module import issues
interface SendMessageRequest {
  phoneNumber: string;
  message: string;
  conversationId?: string;
}

const vonageService = new VonageService();

// Validation schemas
const sendMessageSchema = Joi.object({
  to: Joi.string().pattern(/^\+?[1-9]\d{1,14}$/).required(),
  content: Joi.string().min(1).max(1000).required(),
  type: Joi.string().valid('text', 'image', 'audio', 'video', 'file').default('text'),
  channel: Joi.string().valid('sms', 'whatsapp', 'messenger', 'instagram', 'viber').default('sms'),
  sandbox: Joi.boolean().default(false)
});

const chatHistorySchema = Joi.object({
  limit: Joi.number().integer().min(1).max(100).default(50),
  offset: Joi.number().integer().min(0).default(0)
});

// Send message handler
export async function sendMessage(request, reply) {
  try {
    const { error, value } = sendMessageSchema.validate(request.body);
    if (error) {
      return reply.status(400).send({
        error: 'Validation error',
        details: error.details[0].message
      });
    }

    const { to, content, type, channel, sandbox } = value;
    const userPhoneNumber = request.user.phoneNumber;

    // Validate channel is enabled
    if (!vonageService.isChannelEnabled(channel)) {
      return reply.status(400).send({
        error: `Channel ${channel} is not enabled`
      });
    }

    // Validate phone number for the specific channel
    if (!vonageService.validatePhoneNumber(to, channel)) {
      return reply.status(400).send({
        error: `Invalid phone number format for ${channel}`
      });
    }

    // Send message via Vonage
    const vonageResult = await vonageService.sendMessage({
      to,
      content,
      channel,
      type,
      sandbox
    });

    // Generate conversation ID
    const conversationId = generateConversationId(userPhoneNumber, to);

    // Store message in database
    const dbMessage = await database.createMessage({
      conversationId,
      senderId: userPhoneNumber,
      content,
      vonageMessageId: vonageResult.messageUuid,
      direction: 'outbound'
    });

    // Notify WebSocket clients (if chat service is available)
    try {
      const chatService = new ChatService();
      await chatService.processInboundMessage({
        from: userPhoneNumber,
        to,
        text: content,
        message_uuid: vonageResult.messageUuid
      });
    } catch (wsError) {
      console.warn('WebSocket notification failed:', wsError.message);
      // Don't fail the request if WebSocket notification fails
    }

    reply.send({
      success: true,
      message: {
        id: (dbMessage as any).id,
        vonage_message_id: vonageResult.messageUuid,
        conversation_id: conversationId,
        status: vonageResult.status,
        channel,
        timestamp: (dbMessage as any).createdAt
      }
    });

  } catch (error) {
    console.error('Error sending message:', error);
    
    if (error.message.includes('Channel') && error.message.includes('not enabled')) {
      return reply.status(400).send({
        error: error.message
      });
    }
    
    if (error.message.includes('Vonage API error')) {
      return reply.status(502).send({
        error: 'External API error',
        details: error.message
      });
    }
    
    reply.status(500).send({
      error: 'Internal server error',
      message: error.message
    });
  }
}

// Get chat history handler
export async function getChatHistory(request, reply) {
  try {
    const { conversationId } = request.params;
    const { error, value } = chatHistorySchema.validate(request.query);
    
    if (error) {
      return reply.status(400).send({
        error: 'Validation error',
        details: error.details[0].message
      });
    }

    const { limit, offset } = value;
    const userPhoneNumber = request.user.phoneNumber;

    // Verify user has access to this conversation
    if (!conversationId.includes(userPhoneNumber)) {
      return reply.status(403).send({
        error: 'Access denied to this conversation'
      });
    }

    // Get messages from database
    const messages = await database.getMessagesByConversationId(conversationId, limit, offset);

    reply.send({
      conversation_id: conversationId,
      messages: messages.map(msg => msg.toJSON()),
      pagination: {
        limit,
        offset,
        has_more: messages.length === limit
      }
    });

  } catch (error) {
    console.error('Error getting chat history:', error);
    reply.status(500).send({
      error: 'Internal server error',
      message: error.message
    });
  }
}

// Get conversations list
export async function getConversations(request, reply) {
  try {
    const userPhoneNumber = request.user.phoneNumber;
    const { limit = 20, offset = 0 } = request.query;

    // Get conversations where user is a participant
    const query = `
      SELECT 
        conversation_id,
        COUNT(*) as message_count,
        MAX(timestamp) as last_message_time,
        CASE 
          WHEN sender_id = $1 THEN 
            SUBSTRING(conversation_id FROM 'conv_(.+)_(.+)') 
          ELSE 
            sender_id 
        END as other_participant
      FROM messages 
      WHERE conversation_id LIKE $2
      GROUP BY conversation_id, sender_id
      ORDER BY last_message_time DESC
      LIMIT $3 OFFSET $4
    `;

    const result = await database.query(query, [
      userPhoneNumber,
      `%${userPhoneNumber}%`,
      limit,
      offset
    ]);

    // Get the last message for each conversation
    const conversations = await Promise.all(
      result.rows.map(async (conv) => {
        const lastMessage = await database.query(
          'SELECT * FROM messages WHERE conversation_id = $1 ORDER BY timestamp DESC LIMIT 1',
          [conv.conversation_id]
        );

        return {
          conversation_id: conv.conversation_id,
          other_participant: conv.other_participant,
          message_count: parseInt(conv.message_count),
          last_message_time: conv.last_message_time,
          last_message: lastMessage.rows[0] || null
        };
      })
    );

    reply.send({
      conversations,
      pagination: {
        limit: parseInt(limit),
        offset: parseInt(offset),
        has_more: conversations.length === limit
      }
    });

  } catch (error) {
    console.error('Error getting conversations:', error);
    reply.status(500).send({
      error: 'Internal server error',
      message: error.message
    });
  }
}

// Helper function to generate conversation ID
function generateConversationId(participant1, participant2) {
  const sorted = [participant1, participant2].sort();
  return `conv_${sorted[0]}_${sorted[1]}`;
}
