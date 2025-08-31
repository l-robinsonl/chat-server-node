# Node.js API with Fastify, TypeScript, and Drizzle ORM

This is a modern Node.js API built with Fastify, TypeScript, and Drizzle ORM, featuring worker processes for CPU-intensive tasks.

## 🚀 Features

- ✅ **Fastify Framework**: High-performance web framework
- ✅ **TypeScript**: Full TypeScript support with strict type checking
- ✅ **Drizzle ORM**: Modern TypeScript ORM with PostgreSQL
- ✅ **Worker Processes**: CPU-intensive tasks handled by worker threads
- ✅ **Authentication**: JWT + Auth0 integration
- ✅ **WebSocket Support**: Real-time communication
- ✅ **Database Migrations**: Schema versioning with Drizzle Kit
- ✅ **Comprehensive Logging**: Structured logging with Pino
- ✅ **CORS & Rate Limiting**: Production-ready security features

## 📊 Database Schema

### Tables

1. **users** - User accounts with Auth0 integration
2. **identities** - Platform-specific user identities (WhatsApp, Viber, etc.)
   - Foreign key relationship to users table
   - Supports multiple platforms per user
3. **messages** - Chat messages across all platforms
4. **webhook_logs** - Webhook processing logs

### 🔑 Key Features
- Foreign key constraints ensuring data integrity
- Indexes for optimal query performance
- Timestamp tracking for all entities
- Platform abstraction for multi-channel support

## 🏃 Quick Start

### 1. Install Dependencies
```bash
npm install
```

### 2. Environment Setup
```bash
cp .env.example .env
# Edit .env with your configuration
```

### 3. Database Setup
```bash
# Generate migration files
npm run db:generate

# Run migrations
npm run db:migrate

# Optional: Open Drizzle Studio to explore database
npm run db:studio
```

### 4. Development
```bash
# Type checking
npm run type-check

# Start development server
npm run dev
```

## 🗂️ Project Structure

```
src/
├── config/           # Configuration management
├── database/         # Database schema, client, and repositories
│   ├── schema.ts     # Drizzle schema definitions
│   ├── client.ts     # Database client setup
│   └── repositories.ts # Repository pattern implementations
├── handlers/         # Route handlers
├── services/         # Business logic services
├── workers/          # Worker thread implementations
└── main.ts          # Application entry point

drizzle/             # Database migrations
```

## 🌟 Identities Table - Key Feature

The identities table stores platform-specific user identities with foreign key relationship to users:

```sql
CREATE TABLE identities (
  id UUID PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  platform VARCHAR(50) NOT NULL, -- 'whatsapp', 'viber', 'facebook', 'instagram', 'sms'
  platform_user_id VARCHAR(255) NOT NULL,
  platform_username VARCHAR(255),
  is_active BOOLEAN DEFAULT true,
  metadata TEXT, -- JSON for platform-specific data
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);
```

**Features:**
- Foreign key relationship to users table with CASCADE delete
- Support for multiple platforms per user
- Unique constraint on platform + platform_user_id combination
- Active/inactive status for managing connections
- Flexible metadata field for platform-specific data

## 🔧 Migration from Go API

Successfully migrated from Go to Node.js with:
- All endpoints preserved
- Enhanced with TypeScript
- Modern Drizzle ORM integration
- Worker processes for performance
- Improved error handling
