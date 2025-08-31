import axios from 'axios';
import config from '../config/index.js';
import workerPool, { TaskTypes } from '../workers/worker-pool.js';
import { VonageInboundMessage, VonageStatusUpdate } from '../models/index.js';

class VonageService {
  public apiKey: string;
  public apiSecret: string;
  public applicationId: string;
  public webhookSecret: string;
  public channels: any;
  public sandboxEndpoint: string;
  public productionEndpoint: string;
  public sandboxEnabled: boolean;

  constructor() {
    this.apiKey = config.vonage.apiKey;
    this.apiSecret = config.vonage.apiSecret;
    this.applicationId = config.vonage.applicationId;
    this.webhookSecret = config.vonage.webhookSecret;
    this.channels = config.vonage.channels;
    this.sandboxEndpoint = config.vonage.sandbox.endpoint;
    this.productionEndpoint = config.vonage.production.endpoint;
    this.sandboxEnabled = config.vonage.sandbox.enabled;
  }

  // Send message via Vonage API
  async sendMessage(messageData) {
    try {
      const { to, content, channel = 'sms', type = 'text', sandbox = this.sandboxEnabled } = messageData;

      // Validate channel
      if (!this.isChannelEnabled(channel)) {
        throw new Error(`Channel ${channel} is not enabled`);
      }

      // Prepare message payload
      const vonageMessage = this.prepareMessage(to, content, channel, type);

      // Use worker for API call to avoid blocking
      const result: any = await workerPool.executeTask(TaskTypes.VONAGE_API_CALL, {
        endpoint: sandbox ? this.sandboxEndpoint : this.productionEndpoint,
        method: 'POST',
        payload: vonageMessage,
        headers: {
          'Authorization': `Basic ${Buffer.from(`${this.apiKey}:${this.apiSecret}`).toString('base64')}`,
          'Content-Type': 'application/json'
        }
      });

      if (!result.success) {
        throw new Error(`Vonage API error: ${result.error}`);
      }

      return {
        messageUuid: result.data.message_uuid,
        status: 'sent',
        channel: channel,
        to: to,
        from: this.getChannelFrom(channel),
        timestamp: new Date().toISOString()
      };

    } catch (error) {
      console.error('Error sending message via Vonage:', error);
      throw error;
    }
  }

  // Process inbound message webhook
  async processInboundMessage(webhookData) {
    try {
      // Use worker to process webhook data
      const processed = await workerPool.executeTask(TaskTypes.PROCESS_WEBHOOK, {
        payload: webhookData,
        webhookType: 'vonage_inbound'
      });

      const inboundMessage = new VonageInboundMessage({
        message_uuid: webhookData.message_uuid,
        to: webhookData.to,
        from: webhookData.from,
        text: webhookData.text || '',
        type: webhookData.type || 'text',
        timestamp: webhookData.timestamp || new Date().toISOString()
      });

      return {
        processed: processed,
        message: inboundMessage
      };

    } catch (error) {
      console.error('Error processing inbound message:', error);
      throw error;
    }
  }

  // Process status update webhook
  async processStatusUpdate(webhookData) {
    try {
      const statusUpdate = new VonageStatusUpdate({
        message_uuid: webhookData.message_uuid,
        to: webhookData.to,
        from: webhookData.from,
        status: webhookData.status,
        timestamp: webhookData.timestamp || new Date().toISOString(),
        error_code: webhookData.error_code,
        error_text: webhookData.error_text
      });

      return statusUpdate;

    } catch (error) {
      console.error('Error processing status update:', error);
      throw error;
    }
  }

  // Prepare message based on channel
  prepareMessage(to, content, channel, type) {
    const from = this.getChannelFrom(channel);

    const baseMessage = {
      from: from,
      to: to,
      message_type: type
    };

    switch (channel) {
      case 'sms':
        return {
          ...baseMessage,
          text: content,
          channel: 'sms'
        };

      case 'whatsapp':
        return {
          ...baseMessage,
          text: content,
          channel: 'whatsapp'
        };

      case 'messenger':
        return {
          ...baseMessage,
          text: content,
          channel: 'messenger'
        };

      case 'instagram':
        return {
          ...baseMessage,
          text: content,
          channel: 'instagram'
        };

      case 'viber':
        return {
          ...baseMessage,
          text: content,
          channel: 'viber_service'
        };

      default:
        throw new Error(`Unsupported channel: ${channel}`);
    }
  }

  // Get the 'from' identifier for a channel
  getChannelFrom(channel) {
    const channelConfig = this.channels[channel];
    if (!channelConfig || !channelConfig.enabled) {
      throw new Error(`Channel ${channel} is not configured or enabled`);
    }
    return channelConfig.from;
  }

  // Check if channel is enabled
  isChannelEnabled(channel) {
    return this.channels[channel] && this.channels[channel].enabled;
  }

  // Get supported channels
  getSupportedChannels() {
    return Object.keys(this.channels).filter(channel => this.channels[channel].enabled);
  }

  // Validate webhook signature (for security)
  validateWebhookSignature(payload, signature) {
    try {
      // In a real implementation, you would verify the webhook signature
      // using the webhook secret and the payload
      return true; // Simplified for this example
    } catch (error) {
      console.error('Error validating webhook signature:', error);
      return false;
    }
  }

  // Get delivery report for a message
  async getMessageStatus(messageUuid) {
    try {
      const result: any = await workerPool.executeTask(TaskTypes.VONAGE_API_CALL, {
        endpoint: `${this.productionEndpoint}/${messageUuid}`,
        method: 'GET',
        headers: {
          'Authorization': `Basic ${Buffer.from(`${this.apiKey}:${this.apiSecret}`).toString('base64')}`,
        }
      });

      if (!result.success) {
        throw new Error(`Failed to get message status: ${result.error}`);
      }

      return result.data;

    } catch (error) {
      console.error('Error getting message status:', error);
      throw error;
    }
  }

  // Send rich media message
  async sendRichMessage(messageData) {
    try {
      const { to, channel, mediaType, mediaUrl, caption = '' } = messageData;

      if (!this.isChannelEnabled(channel)) {
        throw new Error(`Channel ${channel} is not enabled`);
      }

      let message;

      switch (mediaType) {
        case 'image':
          message = {
            from: this.getChannelFrom(channel),
            to: to,
            channel: channel,
            message_type: 'image',
            image: {
              url: mediaUrl,
              caption: caption
            }
          };
          break;

        case 'file':
          message = {
            from: this.getChannelFrom(channel),
            to: to,
            channel: channel,
            message_type: 'file',
            file: {
              url: mediaUrl,
              caption: caption
            }
          };
          break;

        default:
          throw new Error(`Unsupported media type: ${mediaType}`);
      }

      const result: any = await workerPool.executeTask(TaskTypes.VONAGE_API_CALL, {
        endpoint: this.sandboxEnabled ? this.sandboxEndpoint : this.productionEndpoint,
        method: 'POST',
        payload: message,
        headers: {
          'Authorization': `Basic ${Buffer.from(`${this.apiKey}:${this.apiSecret}`).toString('base64')}`,
          'Content-Type': 'application/json'
        }
      });

      if (!result.success) {
        throw new Error(`Vonage API error: ${result.error}`);
      }

      return {
        messageUuid: result.data.message_uuid,
        status: 'sent',
        channel: channel,
        mediaType: mediaType,
        timestamp: new Date().toISOString()
      };

    } catch (error) {
      console.error('Error sending rich message:', error);
      throw error;
    }
  }

  // Validate phone number format for different channels
  validatePhoneNumber(phoneNumber, channel) {
    const phoneRegex = /^\+[1-9]\d{1,14}$/;

    if (!phoneRegex.test(phoneNumber)) {
      return false;
    }

    // Channel-specific validation
    switch (channel) {
      case 'whatsapp':
        // WhatsApp requires specific number format
        return phoneNumber.length >= 10 && phoneNumber.length <= 15;
      case 'sms':
        return phoneNumber.length >= 10 && phoneNumber.length <= 15;
      default:
        return true;
    }
  }

  // Get account information
  async getAccountInfo() {
    try {
      const result = await workerPool.executeTask(TaskTypes.VONAGE_API_CALL, {
        endpoint: 'https://rest.nexmo.com/account/get-balance',
        method: 'POST',
        payload: {
          api_key: this.apiKey,
          api_secret: this.apiSecret
        }
      });

      return result;
    } catch (error) {
      console.error('Error getting account info:', error);
      throw error;
    }
  }
}

export default VonageService;
