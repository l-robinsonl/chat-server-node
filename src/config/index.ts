import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import YAML from 'yaml';
import dotenv from 'dotenv';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load environment variables
dotenv.config({ path: path.join(__dirname, '../../.env') });

interface ServerConfig {
  host: string;
  port: number;
  logLevel: string;
  prettyPrint: boolean;
}

interface AuthConfig {
  jwtSecret: string;
  tokenExpiry: string;
  issuer: string;
  auth0Domain: string;
  auth0Audience: string;
}

interface VonageChannelConfig {
  enabled: boolean;
  from: string;
}

interface VonageChannelsConfig {
  sms: VonageChannelConfig;
  whatsapp: VonageChannelConfig;
  viber: VonageChannelConfig;
}

interface VonageEndpointConfig {
  endpoint: string;
  enabled: boolean;
}

interface VonageConfig {
  apiKey: string;
  apiSecret: string;
  applicationId: string;
  privateKeyPath: string;
  webhookSecret: string;
  channels: VonageChannelsConfig;
  sandbox: VonageEndpointConfig;
  production: VonageEndpointConfig;
}

interface DatabaseConfig {
  connectionString: string;
  maxConnections: number;
  idleTimeout: number;
  connectionTimeout: number;
  recreateTablesOnStartup: boolean;
}

interface WebSocketConfig {
  pingInterval: number;
  pongTimeout: number;
  maxConnections: number;
}

interface CorsConfig {
  origin: string[];
  credentials: boolean;
  allowedOrigins?: string[];
  allowedMethods?: string[];
  allowedHeaders?: string[];
  allowCredentials?: boolean;
}

interface AppConfig {
  name: string;
  version: string;
  environment: string;
  debug: boolean;
}

interface WorkersConfig {
  enabled: boolean;
  poolSize: number;
  maxQueueSize: number;
}

class Config {
  public server!: ServerConfig;
  public auth!: AuthConfig;
  public vonage!: VonageConfig;
  public database!: DatabaseConfig;
  public websocket!: WebSocketConfig;
  public cors!: CorsConfig;
  public app!: AppConfig;
  public workers!: WorkersConfig;
  constructor() {
    this.loadConfig();
  }

  loadConfig(): void {
    try {
      const configPath = path.join(__dirname, '../../config.yaml');
      const configFile = fs.readFileSync(configPath, 'utf8');
      const config = YAML.parse(configFile);
      
      // Merge with environment variables
      this.server = {
        host: process.env.HOST || config.server.host,
        port: parseInt(process.env.PORT || '0') || config.server.port,
        logLevel: process.env.LOG_LEVEL || config.server.logLevel,
        prettyPrint: config.server.prettyPrint
      };

      this.auth = {
        jwtSecret: process.env.JWT_SECRET || config.auth.jwtSecret,
        tokenExpiry: config.auth.tokenExpiry,
        issuer: config.auth.issuer,
        auth0Domain: process.env.AUTH0_DOMAIN || config.auth.auth0Domain,
        auth0Audience: process.env.AUTH0_AUDIENCE || config.auth.auth0Audience
      };

      this.vonage = {
        apiKey: process.env.VONAGE_API_KEY || config.vonage.apiKey,
        apiSecret: process.env.VONAGE_API_SECRET || config.vonage.apiSecret,
        applicationId: process.env.VONAGE_APPLICATION_ID || config.vonage.applicationId,
        privateKeyPath: config.vonage.privateKeyPath,
        webhookSecret: process.env.VONAGE_WEBHOOK_SECRET || config.vonage.webhookSecret,
        channels: config.vonage.channels,
        sandbox: config.vonage.sandbox,
        production: config.vonage.production
      };

      this.websocket = config.websocket;
      this.cors = config.cors;
      
      this.database = {
        connectionString: process.env.DATABASE_URL || config.database.connectionString,
        maxConnections: config.database.maxConnections,
        idleTimeout: this.parseTimeoutValue(config.database.idleTimeout),
        connectionTimeout: this.parseTimeoutValue(config.database.connectionTimeout),
        recreateTablesOnStartup: config.database.recreateTablesOnStartup
      };

      this.app = config.app;
      this.workers = config.workers;

    } catch (error: unknown) {
      const errorMessage = error instanceof Error ? error.message : 'Unknown error';
      throw new Error(`Failed to load configuration: ${errorMessage}`);
    }
  }

  // Validation methods
  validate(): void {
    const required = [
      'server.host',
      'server.port',
      'auth.jwtSecret',
      'database.connectionString'
    ];

    for (const field of required) {
      const value = this.getNestedValue(field);
      if (!value) {
        throw new Error(`Missing required configuration: ${field}`);
      }
    }
  }

  getNestedValue(path: string): any {
    return path.split('.').reduce((obj: any, key: string) => obj?.[key], this);
  }

  // Environment helpers
  isDevelopment(): boolean {
    return this.app.environment === 'development';
  }

  isProduction(): boolean {
    return this.app.environment === 'production';
  }

  isDebugEnabled(): boolean {
    return this.app.debug === true;
  }

  private parseTimeoutValue(value: any): number {
    if (typeof value === 'number') {
      return value;
    }
    if (typeof value === 'string') {
      // Remove 'ms' suffix and parse as number
      const cleanValue = value.replace(/ms$/, '');
      const parsed = parseInt(cleanValue, 10);
      return isNaN(parsed) ? 5000 : parsed; // Default to 5 seconds if parsing fails
    }
    return 5000; // Default timeout
  }
}

export default new Config();
