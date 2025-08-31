import Joi from 'joi';
import VonageService from '../services/vonage.js';
import ChatService from '../services/chat.js';
import database from '../database/index.js';

const vonageService = new VonageService();

// Validation schemas
const inboundMessageSchema = Joi.object({
  message_uuid: Joi.string().required(),
  to: Joi.string().required(),
  from: Joi.string().required(),
  text: Joi.string().optional(),
  type: Joi.string().optional(),
  timestamp: Joi.string().optional()
});

const statusUpdateSchema = Joi.object({
  message_uuid: Joi.string().required(),
  to: Joi.string().required(),
  from: Joi.string().required(),
  status: Joi.string().required(),
  timestamp: Joi.string().optional(),
  error_code: Joi.string().optional(),
  error_text: Joi.string().optional()
});

// Handle inbound message webhook
export async function handleInboundMessage(request, reply) {
  try {
    // Validate webhook signature if needed
    const signature = request.headers['x-vonage-signature'];
    if (signature && !vonageService.validateWebhookSignature(request.body, signature)) {
      return reply.status(401).send({
        error: 'Invalid webhook signature'
      });
    }

    const { error, value } = inboundMessageSchema.validate(request.body);
    if (error) {
      console.warn('Invalid inbound message webhook:', error.details[0].message);
      return reply.status(400).send({
        error: 'Invalid webhook payload',
        details: error.details[0].message
      });
    }

    const webhookData = value;
    
    console.log('Processing inbound message:', webhookData);

    // Process the inbound message
    const result = await vonageService.processInboundMessage(webhookData);

    // Generate conversation ID
    const conversationId = generateConversationId(webhookData.from, webhookData.to);

    // Store message in database
    const dbMessage = await database.createMessage({
      conversationId,
      senderId: webhookData.from,
      content: webhookData.text || '',
      vonageMessageId: webhookData.message_uuid,
      direction: 'inbound'
    });

    // Notify WebSocket clients
    try {
      const chatService = new ChatService();
      await chatService.processInboundMessage(webhookData);
    } catch (wsError) {
      console.warn('WebSocket notification failed:', wsError.message);
      // Don't fail the webhook if WebSocket notification fails
    }

    reply.status(200).send({
      success: true,
      message_id: (dbMessage as any).id
    });

  } catch (error) {
    console.error('Error handling inbound message webhook:', error);
    reply.status(500).send({
      error: 'Internal server error',
      message: error.message
    });
  }
}

// Handle status update webhook
export async function handleStatusUpdate(request, reply) {
  try {
    // Validate webhook signature if needed
    const signature = request.headers['x-vonage-signature'];
    if (signature && !vonageService.validateWebhookSignature(request.body, signature)) {
      return reply.status(401).send({
        error: 'Invalid webhook signature'
      });
    }

    const { error, value } = statusUpdateSchema.validate(request.body);
    if (error) {
      console.warn('Invalid status update webhook:', error.details[0].message);
      return reply.status(400).send({
        error: 'Invalid webhook payload',
        details: error.details[0].message
      });
    }

    const webhookData = value;
    
    console.log('Processing status update:', webhookData);

    // Process the status update
    const statusUpdate = await vonageService.processStatusUpdate(webhookData);

    // Update message status in database if we have the message
    try {
      const updateQuery = `
        UPDATE messages 
        SET status = $1, updated_at = NOW()
        WHERE vonage_message_id = $2
        RETURNING *
      `;
      
      const result = await database.query(updateQuery, [
        statusUpdate.status,
        statusUpdate.messageUuid
      ]);

      if (result.rows.length > 0) {
        console.log(`Updated message status: ${statusUpdate.messageUuid} -> ${statusUpdate.status}`);
        
        // Notify WebSocket clients about status update
        try {
          const chatService = new ChatService();
          // Broadcast status update to relevant clients
          // This would need to be implemented in the chat service
        } catch (wsError) {
          console.warn('WebSocket status notification failed:', wsError.message);
        }
      }

    } catch (dbError) {
      console.warn('Failed to update message status in database:', dbError.message);
      // Don't fail the webhook if database update fails
    }

    reply.status(200).send({
      success: true,
      status: statusUpdate.status
    });

  } catch (error) {
    console.error('Error handling status update webhook:', error);
    reply.status(500).send({
      error: 'Internal server error',
      message: error.message
    });
  }
}

// Handle general Vonage events webhook
export async function handleVonageEvents(request, reply) {
  try {
    // Validate webhook signature if needed
    const signature = request.headers['x-vonage-signature'];
    if (signature && !vonageService.validateWebhookSignature(request.body, signature)) {
      return reply.status(401).send({
        error: 'Invalid webhook signature'
      });
    }

    const eventData = request.body;
    
    console.log('Processing Vonage event:', eventData);

    // Log the event for debugging
    const logQuery = `
      INSERT INTO webhook_logs (type, payload, created_at)
      VALUES ($1, $2, NOW())
    `;

    try {
      await database.query(logQuery, ['vonage_event', JSON.stringify(eventData)]);
    } catch (logError) {
      console.warn('Failed to log webhook event:', logError.message);
    }

    // Process different event types
    switch (eventData.type) {
      case 'message':
        // Handle as inbound message
        return handleInboundMessage(request, reply);
        
      case 'status':
        // Handle as status update
        return handleStatusUpdate(request, reply);
        
      default:
        console.log(`Unknown event type: ${eventData.type}`);
        break;
    }

    reply.status(200).send({
      success: true,
      event_type: eventData.type
    });

  } catch (error) {
    console.error('Error handling Vonage event webhook:', error);
    reply.status(500).send({
      error: 'Internal server error',
      message: error.message
    });
  }
}

// Get webhook logs (admin only)
export async function getWebhookLogs(request, reply) {
  try {
    const { limit = 50, offset = 0, type } = request.query;
    
    let query = 'SELECT * FROM webhook_logs';
    const params = [];
    let paramCount = 1;

    if (type) {
      query += ` WHERE type = $${paramCount}`;
      params.push(type);
      paramCount++;
    }

    query += ` ORDER BY created_at DESC LIMIT $${paramCount} OFFSET $${paramCount + 1}`;
    params.push(limit, offset);

    const result = await database.query(query, params);

    reply.send({
      logs: result.rows,
      pagination: {
        limit: parseInt(limit),
        offset: parseInt(offset),
        has_more: result.rows.length === parseInt(limit)
      }
    });

  } catch (error) {
    console.error('Error getting webhook logs:', error);
    reply.status(500).send({
      error: 'Internal server error',
      message: error.message
    });
  }
}

// Test webhook endpoint (development only)
export async function testWebhook(request, reply) {
  try {
    if (process.env.NODE_ENV === 'production') {
      return reply.status(403).send({
        error: 'Test webhook not available in production'
      });
    }

    const { type = 'inbound', ...testData } = request.body;

    let result;
    
    switch (type) {
      case 'inbound':
        const mockInbound = {
          message_uuid: `test-${Date.now()}`,
          to: testData.to || '+1234567890',
          from: testData.from || '+0987654321',
          text: testData.text || 'Test message',
          type: 'text',
          timestamp: new Date().toISOString()
        };
        
        request.body = mockInbound;
        result = await handleInboundMessage(request, reply);
        break;
        
      case 'status':
        const mockStatus = {
          message_uuid: testData.message_uuid || `test-${Date.now()}`,
          to: testData.to || '+1234567890',
          from: testData.from || '+0987654321',
          status: testData.status || 'delivered',
          timestamp: new Date().toISOString()
        };
        
        request.body = mockStatus;
        result = await handleStatusUpdate(request, reply);
        break;
        
      default:
        return reply.status(400).send({
          error: 'Invalid test type. Use "inbound" or "status"'
        });
    }

    return result;

  } catch (error) {
    console.error('Error testing webhook:', error);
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
