import { parentPort } from 'worker_threads';
import axios from 'axios';
import bcrypt from 'bcrypt';
import { createRemoteJWKSet, jwtVerify } from 'jose';

// Worker message handler
parentPort.on('message', async (message) => {
  const { type, data, taskId } = message;
  
  try {
    let result;
    
    switch (type) {
      case 'verify_token':
        result = await verifyToken(data);
        break;
        
      case 'hash_password':
        result = await hashPassword(data);
        break;
        
      case 'process_webhook':
        result = await processWebhook(data);
        break;
        
      case 'vonage_api_call':
        result = await makeVonageApiCall(data);
        break;
        
      case 'auth0_validation':
        result = await validateAuth0Token(data);
        break;
        
      default:
        throw new Error(`Unknown task type: ${type}`);
    }
    
    parentPort.postMessage({
      taskId,
      success: true,
      data: result
    });
    
  } catch (error) {
    parentPort.postMessage({
      taskId,
      success: false,
      error: error.message,
      stack: error.stack
    });
  }
});

// Task implementations
async function verifyToken(data) {
  const { token, secret } = data;
  
  try {
    // Basic token validation logic
    const parts = token.split('.');
    if (parts.length !== 3) {
      throw new Error('Invalid token format');
    }
    
    const payload = JSON.parse(Buffer.from(parts[1], 'base64').toString());
    
    if (payload.exp && payload.exp < Date.now() / 1000) {
      throw new Error('Token expired');
    }
    
    return { valid: true, payload };
  } catch (error) {
    return { valid: false, error: error.message };
  }
}

async function hashPassword(data) {
  const { password, rounds = 12 } = data;
  
  const hash = await bcrypt.hash(password, rounds);
  return { hash };
}

async function processWebhook(data) {
  const { payload, headers, webhookType } = data;
  
  const processed = {
    id: generateId(),
    type: webhookType,
    timestamp: new Date().toISOString(),
    payload,
    headers,
    processed: true,
    actions: []
  };
  
  // Add specific processing based on webhook type
  if (webhookType === 'vonage_inbound') {
    processed.actions.push('store_message');
    processed.actions.push('notify_websocket_clients');
  }
  
  return processed;
}

async function makeVonageApiCall(data) {
  const { endpoint, method, payload, headers } = data;
  
  try {
    const response = await axios({
      method: method || 'POST',
      url: endpoint,
      data: payload,
      headers: headers || { 'Content-Type': 'application/json' },
      timeout: 10000
    });
    
    return {
      success: true,
      status: response.status,
      data: response.data,
      headers: response.headers
    };
  } catch (error) {
    return {
      success: false,
      error: error.message,
      status: error.response?.status,
      data: error.response?.data
    };
  }
}

async function validateAuth0Token(data) {
  const { token, domain, audience } = data;
  
  try {
    const JWKS = createRemoteJWKSet(new URL(`https://${domain}/.well-known/jwks.json`));
    
    const { payload } = await jwtVerify(token, JWKS, {
      issuer: `https://${domain}/`,
      audience: audience,
    });
    
    return {
      valid: true,
      payload,
      subject: payload.sub,
      expiresAt: new Date(payload.exp * 1000).toISOString()
    };
  } catch (error) {
    return {
      valid: false,
      error: error.message
    };
  }
}

// Helper functions
function generateId() {
  return Math.random().toString(36).substr(2, 9) + Date.now().toString(36);
}
