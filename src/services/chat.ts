import { WebSocketServer } from 'ws';
import database from '../database/index.js';
import workerPool, { TaskTypes } from '../workers/worker-pool.js';
import { Message, ChatClient, WSMessage } from '../models/index.js';

class ChatService {
  public clients: Map<string, ChatClient>;
  public connectionsByToken: Map<string, any>;
  public pingInterval: number;
  public pongTimeout: number;
  public wss?: WebSocketServer;

  constructor() {
    this.clients = new Map(); // phoneNumber -> ChatClient
    this.connectionsByToken = new Map(); // token -> connection info
    this.pingInterval = 30000; // 30 seconds
    this.pongTimeout = 5000; // 5 seconds
  }

  // Initialize WebSocket server
  initialize(server) {
    this.wss = new WebSocketServer({
      server,
      path: '/ws'
    });

    this.wss.on('connection', (ws, request) => {
      this.handleConnection(ws, request);
    });

    // Start ping interval
    this.startPingInterval();

    console.log('Chat service initialized with WebSocket server');
  }

  // Handle new WebSocket connection
  async handleConnection(ws, request) {
    try {
      // Extract token from query parameters or headers
      const url = new URL(request.url, 'http://localhost');
      const token = url.searchParams.get('token') || request.headers.authorization?.replace('Bearer ', '');

      if (!token) {
        ws.close(1008, 'Missing authentication token');
        return;
      }

      // Validate token and get user info
      const authService = new (await import('./auth.js')).default();
      const user = await authService.extractUserFromToken(token);

      if (!user) {
        ws.close(1008, 'Invalid authentication token');
        return;
      }

      // Create client
      const client = new ChatClient(user.phoneNumber, ws);
      client.userId = user.id;
      client.token = token;
      client.lastPing = Date.now();

      // Store client
      this.clients.set(user.phoneNumber, client);
      this.connectionsByToken.set(token, {
        phoneNumber: user.phoneNumber,
        userId: user.id,
        connectedAt: new Date()
      });

      // Setup connection handlers
      this.setupConnectionHandlers(ws, client);

      // Send connection confirmation
      const welcomeMessage = new WSMessage('connection_established', {
        phoneNumber: user.phoneNumber,
        timestamp: new Date().toISOString()
      });

      ws.send(JSON.stringify(welcomeMessage.toJSON()));

      console.log(`Client connected: ${user.phoneNumber}`);

    } catch (error) {
      console.error('Error handling WebSocket connection:', error);
      ws.close(1011, 'Internal server error');
    }
  }

  // Setup connection event handlers
  setupConnectionHandlers(ws, client) {
    ws.on('message', async (data) => {
      try {
        await this.handleMessage(ws, client, data);
      } catch (error) {
        console.error('Error handling WebSocket message:', error);
      }
    });

    ws.on('close', (code, reason) => {
      this.handleDisconnection(client, code, reason);
    });

    ws.on('error', (error) => {
      console.error(`WebSocket error for ${client.phoneNumber}:`, error);
      this.handleDisconnection(client);
    });

    ws.on('pong', () => {
      client.lastPing = Date.now();
    });
  }

  // Handle incoming WebSocket message
  async handleMessage(ws, client, data) {
    try {
      const message = JSON.parse(data.toString());
      const { type, data: messageData } = message;

      switch (type) {
        case 'ping':
          ws.send(JSON.stringify(new WSMessage('pong', { timestamp: new Date().toISOString() })));
          break;

        case 'send_message':
          await this.handleSendMessage(client, messageData);
          break;

        case 'get_history':
          await this.handleGetHistory(ws, client, messageData);
          break;

        case 'typing_start':
          await this.handleTypingIndicator(client, messageData, true);
          break;

        case 'typing_stop':
          await this.handleTypingIndicator(client, messageData, false);
          break;

        case 'mark_read':
          await this.handleMarkAsRead(client, messageData);
          break;

        default:
          console.warn(`Unknown message type: ${type}`);
      }

    } catch (error) {
      console.error('Error processing WebSocket message:', error);
      const errorMessage = new WSMessage('error', {
        message: 'Failed to process message',
        timestamp: new Date().toISOString()
      });
      ws.send(JSON.stringify(errorMessage.toJSON()));
    }
  }

  // Handle send message request
  async handleSendMessage(client, messageData) {
    try {
      const { to, content, channel = 'sms', type = 'text' } = messageData;

      // Process message locally (no worker needed for simple processing)
      const conversationId = this.generateConversationId(client.phoneNumber, to);

      // Store message in database
      const dbMessage = await database.createMessage({
        conversationId: conversationId,
        senderId: client.phoneNumber,
        content: content,
        direction: 'outbound'
      });

      // Send via Vonage (if external recipient)
      if (to !== client.phoneNumber) {
        const vonageService = new (await import('./vonage.js')).default();
        const vonageResult = await vonageService.sendMessage({
          to,
          content,
          channel,
          type
        });

        // Update message with Vonage ID
        (dbMessage as any).vonageMessageId = vonageResult.messageUuid;
      }

      // Create WebSocket message
      const wsMessage = new WSMessage('message_sent', {
        message: dbMessage.toJSON(),
        status: 'sent',
        timestamp: new Date().toISOString()
      });

      // Send to sender
      client.connection.send(JSON.stringify(wsMessage.toJSON()));

      // Send to recipient if they're connected
      const recipientClient = this.clients.get(to);
      if (recipientClient) {
        const inboundMessage = new WSMessage('new_message', {
          message: {
            ...dbMessage.toJSON(),
            direction: 'inbound'
          },
          timestamp: new Date().toISOString()
        });
        recipientClient.connection.send(JSON.stringify(inboundMessage.toJSON()));
      }

    } catch (error) {
      console.error('Error handling send message:', error);
      const errorMessage = new WSMessage('message_error', {
        error: error.message,
        timestamp: new Date().toISOString()
      });
      client.connection.send(JSON.stringify(errorMessage.toJSON()));
    }
  }

  // Handle get history request
  async handleGetHistory(ws, client, messageData) {
    try {
      const { conversationId, limit = 50, offset = 0 } = messageData;

      const messages = await database.getMessagesByConversationId(conversationId, limit, offset);

      const historyMessage = new WSMessage('chat_history', {
        conversationId,
        messages: messages.map(msg => msg.toJSON()),
        hasMore: messages.length === limit,
        timestamp: new Date().toISOString()
      });

      ws.send(JSON.stringify(historyMessage.toJSON()));

    } catch (error) {
      console.error('Error getting chat history:', error);
      const errorMessage = new WSMessage('history_error', {
        error: error.message,
        timestamp: new Date().toISOString()
      });
      ws.send(JSON.stringify(errorMessage.toJSON()));
    }
  }

  // Handle typing indicator
  async handleTypingIndicator(client, messageData, isTyping) {
    try {
      const { conversationId } = messageData;

      // Find other participants in the conversation
      const otherParticipants = this.getConversationParticipants(conversationId, client.phoneNumber);

      const typingMessage = new WSMessage(isTyping ? 'user_typing' : 'user_stopped_typing', {
        conversationId,
        user: client.phoneNumber,
        timestamp: new Date().toISOString()
      });

      // Send to other participants
      otherParticipants.forEach(participant => {
        const participantClient = this.clients.get(participant);
        if (participantClient) {
          participantClient.connection.send(JSON.stringify(typingMessage.toJSON()));
        }
      });

    } catch (error) {
      console.error('Error handling typing indicator:', error);
    }
  }

  // Handle mark as read
  async handleMarkAsRead(client, messageData) {
    try {
      const { messageId, conversationId } = messageData;

      // In a real implementation, you would update the message status in the database

      const readMessage = new WSMessage('message_read', {
        messageId,
        conversationId,
        readBy: client.phoneNumber,
        timestamp: new Date().toISOString()
      });

      // Notify other participants
      const otherParticipants = this.getConversationParticipants(conversationId, client.phoneNumber);
      otherParticipants.forEach(participant => {
        const participantClient = this.clients.get(participant);
        if (participantClient) {
          participantClient.connection.send(JSON.stringify(readMessage.toJSON()));
        }
      });

    } catch (error) {
      console.error('Error handling mark as read:', error);
    }
  }

  // Handle disconnection
  handleDisconnection(client, code = null, reason = null) {
    console.log(`Client disconnected: ${client.phoneNumber} (code: ${code}, reason: ${reason})`);

    this.clients.delete(client.phoneNumber);
    this.connectionsByToken.delete(client.token);

    // Notify other users about disconnection if needed
    const disconnectionMessage = new WSMessage('user_disconnected', {
      phoneNumber: client.phoneNumber,
      timestamp: new Date().toISOString()
    });

    // In a real implementation, you might want to notify relevant contacts
  }

  // Process inbound message from external sources (Vonage)
  async processInboundMessage(vonageMessage) {
    try {
      const { from, to, text, message_uuid } = vonageMessage;

      // Process message locally
      const conversationId = this.generateConversationId(from, to);

      // Store in database
      const dbMessage = await database.createMessage({
        conversationId: conversationId,
        senderId: from,
        content: text,
        vonageMessageId: message_uuid,
        direction: 'inbound'
      });

      // Send to connected clients
      const recipientClient = this.clients.get(to);
      if (recipientClient) {
        const wsMessage = new WSMessage('new_message', {
          message: dbMessage.toJSON(),
          timestamp: new Date().toISOString()
        });
        recipientClient.connection.send(JSON.stringify(wsMessage.toJSON()));
      }

      return dbMessage;

    } catch (error) {
      console.error('Error processing inbound message:', error);
      throw error;
    }
  }

  // Start ping interval for connection health
  startPingInterval() {
    setInterval(() => {
      const now = Date.now();

      this.clients.forEach((client, phoneNumber) => {
        if (client.connection.readyState === client.connection.OPEN) {
          // Check if client responded to last ping
          if (now - client.lastPing > this.pingInterval + this.pongTimeout) {
            console.log(`Client ${phoneNumber} not responding to ping, disconnecting`);
            client.connection.terminate();
            this.handleDisconnection(client);
          } else {
            // Send ping
            client.connection.ping();
          }
        }
      });
    }, this.pingInterval);
  }

  // Generate conversation ID from participants
  generateConversationId(participant1, participant2) {
    const sorted = [participant1, participant2].sort();
    return `conv_${sorted[0]}_${sorted[1]}`;
  }

  // Get conversation participants excluding the specified user
  getConversationParticipants(conversationId, excludeUser) {
    // Parse conversation ID to get participants
    const match = conversationId.match(/^conv_(.+)_(.+)$/);
    if (match) {
      const [, user1, user2] = match;
      return [user1, user2].filter(user => user !== excludeUser);
    }
    return [];
  }

  // Get connection statistics
  getStats() {
    const activeConnections = Array.from(this.clients.values()).filter(
      client => client.connection.readyState === client.connection.OPEN
    ).length;

    return {
      activeConnections,
      totalClients: this.clients.size,
      connectionsByToken: this.connectionsByToken.size
    };
  }

  // Broadcast message to all connected clients
  broadcast(message) {
    const wsMessage = new WSMessage('broadcast', {
      message,
      timestamp: new Date().toISOString()
    });

    this.clients.forEach(client => {
      if (client.connection.readyState === client.connection.OPEN) {
        client.connection.send(JSON.stringify(wsMessage.toJSON()));
      }
    });
  }

  // Shutdown the service
  shutdown() {
    console.log('Shutting down chat service...');

    // Close all connections
    this.clients.forEach(client => {
      client.connection.close(1001, 'Server shutting down');
    });

    // Close WebSocket server
    if (this.wss) {
      this.wss.close();
    }

    this.clients.clear();
    this.connectionsByToken.clear();

    console.log('Chat service shutdown complete');
  }
}

export default ChatService;
