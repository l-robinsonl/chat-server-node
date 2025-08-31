import Joi from 'joi';
import AuthService from '../services/auth.js';
import { FastifyRequest, FastifyReply } from 'fastify';
// import { HttpError } from '../utils/errors.js';
// import { TokenRequest, Auth0TokenRequest, ValidateTokenRequest } from '../models/index.js';

// Local type definitions to bypass module import issues
interface TokenRequest {
  phoneNumber: string;
}

interface Auth0TokenRequest {
  accessToken: string;
}

interface ValidateTokenRequest {
  token: string;
}

const authService = new AuthService();

// Validation schemas
const phoneTokenSchema = Joi.object({
  phone_number: Joi.string().pattern(/^\+?[1-9]\d{1,14}$/).required()
});

const auth0TokenSchema = Joi.object({
  auth0_token: Joi.string().required(),
  user: Joi.object({
    email: Joi.string().email().required(),
    given_name: Joi.string().optional(),
    family_name: Joi.string().optional(),
    name: Joi.string().optional(),
    picture: Joi.string().optional(),
    sub: Joi.string().optional(),
    nickname: Joi.string().optional(),
    updated_at: Joi.string().optional(),
    email_verified: Joi.boolean().optional()
  }).required()
});

const validateTokenSchema = Joi.object({
  token: Joi.string().required()
});

// Generate token for phone number
export async function generatePhoneToken(request, reply) {
  try {
    const { error, value } = phoneTokenSchema.validate(request.body);
    if (error) {
      return reply.status(400).send({
        error: 'Validation error',
        details: error.details[0].message
      });
    }

    const { phone_number } = value;

    if (!authService.isValidPhoneNumber(phone_number)) {
      return reply.status(400).send({
        error: 'Invalid phone number format'
      });
    }

    const tokenResponse = await authService.generateTokenForPhoneNumber(phone_number);

    reply.send(tokenResponse);
  } catch (error) {
    console.error('Error generating phone token:', error);
    reply.status(500).send({
      error: 'Internal server error',
      message: error.message
    });
  }
}

// Handle Auth0 login
export async function handleAuth0Login(request, reply) {
  try {
    // Log the incoming request body for debugging
    request.log.info({ body: request.body }, 'Auth0 login request received');

    const { error, value } = auth0TokenSchema.validate(request.body);
    if (error) {
      request.log.warn({
        error: error.details[0].message,
        body: request.body
      }, 'Auth0 validation failed');

      return reply.status(400).send({
        error: 'Validation error',
        details: error.details[0].message,
        expectedFormat: {
          auth0_token: 'string (required)',
          user: {
            email: 'string (required)',
            given_name: 'string (optional)',
            family_name: 'string (optional)',
            name: 'string (optional)',
            picture: 'string (optional)',
            sub: 'string (optional)',
            nickname: 'string (optional)',
            updated_at: 'string (optional)',
            email_verified: 'boolean (optional)'
          }
        }
      });
    }

    const { auth0_token, user } = value;

    const tokenResponse = await authService.handleAuth0Login(auth0_token, user);

    reply.send(tokenResponse);
  } catch (error) {
    console.error('Error handling Auth0 login:', error);

    if (error.message.includes('Invalid Auth0 token')) {
      return reply.status(401).send({
        error: 'Invalid or expired Auth0 token'
      });
    }

    reply.status(500).send({
      error: 'Internal server error',
      message: error.message
    });
  }
}

// Validate token
export async function validateToken(request, reply) {
  try {
    const { error, value } = validateTokenSchema.validate(request.body);
    if (error) {
      return reply.status(400).send({
        error: 'Validation error',
        details: error.details[0].message
      });
    }

    const { token } = value;

    const validationResponse = await authService.validateToken(token);

    reply.send(validationResponse);
  } catch (error) {
    console.error('Error validating token:', error);
    reply.status(500).send({
      error: 'Internal server error',
      message: error.message
    });
  }
}

// Token endpoint (legacy support)
export async function generateToken(request, reply) {
  // This handles both phone number and Auth0 token generation
  // based on the request body structure
  try {
    const body = request.body;

    if (body.phone_number) {
      return generatePhoneToken(request, reply);
    } else if (body.auth0_token) {
      return handleAuth0Login(request, reply);
    } else {
      return reply.status(400).send({
        error: 'Invalid request format',
        message: 'Request must contain either phone_number or auth0_token'
      });
    }
  } catch (error) {
    console.error('Error in generateToken:', error);
    reply.status(500).send({
      error: 'Internal server error',
      message: error.message
    });
  }
}
