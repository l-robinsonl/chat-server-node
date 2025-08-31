import jwt, { SignOptions } from 'jsonwebtoken';
import config from '../config/index.js';
import database from '../database/index.js';
import workerPool, { TaskTypes } from '../workers/worker-pool.js';
import { User, ValidateTokenResponse, AuthResponse } from '../models/index.js';
import { v4 as uuidv4 } from 'uuid';
import { FastifyRequest, FastifyReply } from 'fastify';
import {
  type User as UserRecord,
  Platform,
} from '../database/schema.js';
import { identityRepository, userRepository } from '../database/repositories.js';

interface JwtPayload {
  sub: string;
  phone_number?: string;
  email?: string;
  auth0_user_id?: string;
  iss: string;
  aud: string;
  iat: number;
  exp: number;
}

class AuthService {
  private jwtSecret: string;
  private tokenExpiry: string;
  private issuer: string;
  private auth0Domain: string;
  private auth0Audience: string;

  constructor() {
    this.jwtSecret = config.auth.jwtSecret;
    this.tokenExpiry = config.auth.tokenExpiry;
    this.issuer = config.auth.issuer;
    this.auth0Domain = config.auth.auth0Domain;
    this.auth0Audience = config.auth.auth0Audience;
  }

  // Generate JWT token for phone number authentication
  async generateTokenForPhoneNumber(phoneNumber: string): Promise<AuthResponse> {
    try {
      // Check if user exists, create if not
      let user = await database.getUserByPhoneNumber(phoneNumber);

      if (!user) {
        user = await database.createUser({
          phoneNumber: phoneNumber,
          firstName: null,
          lastName: null,
          email: null
        });
      } else {
        // Update last login
        await database.updateUser((user as any).id!, { last_login_date: new Date() });
      }

      const payload = {
        sub: (user as any).id!,
        phone_number: phoneNumber,
        iss: this.issuer,
        aud: 'chat-widget',
        iat: Math.floor(Date.now() / 1000),
      };

      const token = jwt.sign(payload, this.jwtSecret, {
        expiresIn: this.tokenExpiry
      } as SignOptions);

      const expiresAt = new Date(Date.now() + this.parseTokenExpiry(this.tokenExpiry));

      return {
        token,
        expiresAt,
        user
      };
    } catch (error: unknown) {
      console.error('Error generating token for phone number:', error);
      throw error;
    }
  }

  // Handle Auth0 login token validation
  async handleAuth0Login(auth0Token: string, userPayload: any): Promise<AuthResponse> {
    try {
      // Validate Auth0 token with worker pool
      const validationResult = await workerPool.executeTask(TaskTypes.AUTH0_VALIDATION, {
        token: auth0Token,
        domain: this.auth0Domain,
        audience: this.auth0Audience
      }) as any;

      if (!validationResult.valid) {
        throw new Error('Invalid Auth0 token');
      }

      const auth0UserId = validationResult.subject;

      // Check if user exists by Auth0 ID
      let user = await database.getUserByAuth0Id(auth0UserId);

      if (!user) {
        // Check for existing identities with the same email (identity resolution)
        const existingIdentities = await identityRepository.findByEmail(userPayload.email);

        if (existingIdentities.length > 0) {
          // Use the existing user from the first identity found
          const existingIdentity = existingIdentities[0];
          const existingUser = await userRepository.findById(existingIdentity.userId);

          if (existingUser) {
            console.log(`Identity resolution: Found existing user ${existingUser.id} for email ${userPayload.email}`);

            // Update the existing user with Auth0 details
            user = await database.updateUser(existingUser.id, {
              auth0UserId: auth0UserId, // Link the Auth0 ID to existing user
              email: userPayload.email,
              first_name: userPayload.given_name,
              last_name: userPayload.family_name,
              oauth_provider: 'auth0',
              last_login_date: new Date()
            });
          }
        }

        if (!user) {
          // No existing user found, create new user
          user = await database.createUser({
            auth0UserId: auth0UserId,
            email: userPayload.email,
            firstName: userPayload.given_name,
            lastName: userPayload.family_name,
            oauthProvider: 'auth0'
          });
        }
      } else {
        // Update existing user
        user = await database.updateUser((user as any).id!, {
          email: userPayload.email,
          first_name: userPayload.given_name,
          last_name: userPayload.family_name,
          last_login_date: new Date()
        });
      }

      if (!user) {
        throw new Error('Failed to create or update user');
      }

      // Create or update Auth0 identity record
      try {
        const existingIdentity = await identityRepository.findByUserAndPlatform(
          (user as any).id!,
          Platform.AUTH0
        );

        if (!existingIdentity) {
          // Create new identity record for Auth0
          await identityRepository.create({
            userId: (user as any).id!,
            platform: Platform.AUTH0,
            platformUserId: auth0UserId,
            email: userPayload.email,
            emailVerified: userPayload.email_verified || false,
            metadata: JSON.stringify({
              sub: userPayload.sub,
              name: userPayload.name,
              nickname: userPayload.nickname,
              picture: userPayload.picture,
              updatedAt: userPayload.updated_at
            })
          } as any);
        } else {
          // Update existing identity record
          await identityRepository.update(existingIdentity.id, {
            email: userPayload.email,
            emailVerified: userPayload.email_verified || false,
            metadata: JSON.stringify({
              sub: userPayload.sub,
              name: userPayload.name,
              nickname: userPayload.nickname,
              picture: userPayload.picture,
              updatedAt: userPayload.updated_at
            })
          } as any);
        }
      } catch (identityError) {
        console.warn('Failed to create/update identity record:', identityError);
        // Don't fail the entire auth process if identity creation fails
      }

      // Generate our own JWT token
      const payload = {
        sub: (user as any).id!,
        iss: this.issuer,
        email: (user as any).email!,
        phone_number: (user as any).phoneNumber!,
        aud: 'chat-widget',
        iat: Math.floor(Date.now() / 1000),
      };

      const token = jwt.sign(payload, this.jwtSecret, {
        expiresIn: this.tokenExpiry
      } as SignOptions);

      const expiresAt = new Date(Date.now() + this.parseTokenExpiry(this.tokenExpiry));

      return {
        token,
        expiresAt,
        user
      };
    } catch (error: unknown) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      console.error('Error handling Auth0 login:', errorMessage);
      throw error;
    }
  }

  // Validate JWT token
  async validateToken(token: string): Promise<ValidateTokenResponse> {
    try {
      // Use worker for CPU-intensive token verification
      const result = await workerPool.executeTask(TaskTypes.VERIFY_TOKEN, {
        token: token,
        secret: this.jwtSecret
      }) as any;

      if (!result.valid) {
        return { valid: false };
      }

      const payload = result.payload as JwtPayload;

      return {
        valid: true,
        phoneNumber: payload.phone_number,
        error: undefined
      };
    } catch (error: unknown) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      console.error('Error validating token:', errorMessage);
      return { valid: false, error: errorMessage };
    }
  }

  // Middleware for Fastify
  createAuthMiddleware() {
    return async (request: FastifyRequest, reply: FastifyReply) => {
      try {
        const authHeader = request.headers.authorization;

        if (!authHeader || !authHeader.startsWith('Bearer ')) {
          reply.status(401).send({ error: 'Missing or invalid authorization header' });
          return;
        }

        const token = authHeader.substring(7);
        const validation = await this.validateToken(token);

        if (!validation.valid) {
          reply.status(401).send({ error: 'Invalid or expired token' });
          return;
        }

        // Add user info to request
        request.user = {
          phoneNumber: validation.phoneNumber,
          token: token
        };

      } catch (error) {
        console.error('Auth middleware error:', error);
        reply.status(500).send({ error: 'Internal server error' });
      }
    };
  }

  // Extract user from token for WebSocket connections
  async extractUserFromToken(token: string): Promise<{ id?: string; phoneNumber?: string; email?: string; auth0UserId?: string } | null> {
    try {
      const decoded = jwt.verify(token, this.jwtSecret) as JwtPayload;
      return {
        id: decoded.sub,
        phoneNumber: decoded.phone_number,
        email: decoded.email,
        auth0UserId: decoded.auth0_user_id
      };
    } catch (error: unknown) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      console.error('Error extracting user from token:', errorMessage);
      return null;
    }
  }

  // Helper method to parse token expiry
  parseTokenExpiry(expiry: string): number {
    const unit = expiry.slice(-1);
    const value = parseInt(expiry.slice(0, -1));

    switch (unit) {
      case 's': return value * 1000;
      case 'm': return value * 60 * 1000;
      case 'h': return value * 60 * 60 * 1000;
      case 'd': return value * 24 * 60 * 60 * 1000;
      default: return 24 * 60 * 60 * 1000; // default to 24 hours
    }
  }

  // Verify phone number format
  isValidPhoneNumber(phoneNumber: string): boolean {
    // Basic phone number validation
    const phoneRegex = /^\+?[1-9]\d{1,14}$/;
    return phoneRegex.test(phoneNumber);
  }

  // Generate secure random token
  generateSecureToken() {
    return uuidv4();
  }

  // Hash sensitive data using worker
  async hashData(data: string, rounds: number = 12): Promise<string> {
    try {
      const result = await workerPool.executeTask(TaskTypes.HASH_PASSWORD, {
        data,
        rounds
      }) as any;

      return result.hash;
    } catch (error: unknown) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      console.error('Error hashing data:', errorMessage);
      throw error;
    }
  }
}

export default AuthService;
