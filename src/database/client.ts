import { drizzle } from 'drizzle-orm/postgres-js';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import postgres from 'postgres';
import * as schema from './schema.js';
import config from '../config/index.js';

// Connection for queries
const queryClient = postgres(config.database.connectionString, {
  max: config.database.maxConnections || 20,
  idle_timeout: 20,
  connect_timeout: 10,
});

// Connection for migrations
const migrationClient = postgres(config.database.connectionString, {
  max: 1,
});

// Create the database instance
export const db = drizzle(queryClient, { schema });

// Migration function
export async function runMigrations() {
  try {
    console.log('Running database migrations...');
    await migrate(drizzle(migrationClient), {
      migrationsFolder: './drizzle',
    });
    console.log('Migrations completed successfully');
  } catch (error) {
    console.error('Migration failed:', error);
    throw error;
  } finally {
    await migrationClient.end();
  }
}

// Graceful shutdown
export async function closeDatabase() {
  await queryClient.end();
}

export default db;
