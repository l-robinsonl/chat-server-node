import { migrate } from 'drizzle-orm/postgres-js/migrator';
import database from './connection.js';

async function runMigrations() {
  try {
    console.log('Running database migrations...');
    
    await database.connect();
    const db = database.getDb();
    
    await migrate(db, { migrationsFolder: './drizzle' });
    
    console.log('Migrations completed successfully');
    await database.disconnect();
    process.exit(0);
  } catch (error) {
    console.error('Migration failed:', error);
    process.exit(1);
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  runMigrations();
}
