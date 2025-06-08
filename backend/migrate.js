import { drizzle } from 'drizzle-orm/postgres-js';
import { migrate } from 'drizzle-orm/postgres-js/migrator';
import postgres from 'postgres';
import dotenv from 'dotenv';

dotenv.config({ path: '.env' });

const runMigrations = async () => {
  if (!process.env.DB_URL) {
    console.error('DB_URL environment variable is not set. Trying individual DB params.');
    if (!process.env.DB_HOST || !process.env.DB_USER || !process.env.DB_PASSWORD || !process.env.DB_NAME) {
      console.error('Database connection parameters (DB_HOST, DB_USER, DB_PASSWORD, DB_NAME) are not fully set.');
      process.exit(1);
    }
  }

  const connectionString = process.env.DB_URL ||
    `postgres://${process.env.DB_USER}:${process.env.DB_PASSWORD}@${process.env.DB_HOST}:${process.env.DB_PORT || 5432}/${process.env.DB_NAME}`;

  try {
    console.log('Connecting to database for migration...');
    const sql = postgres(connectionString, { max: 1 });
    const db = drizzle(sql);

    console.log('Running migrations...');
    await migrate(db, { migrationsFolder: './db/migrations' });

    console.log('Migrations applied successfully!');
    await sql.end();
    process.exit(0);
  } catch (error) {
    console.error('Error running migrations:', error);
    process.exit(1);
  }
};

runMigrations();
