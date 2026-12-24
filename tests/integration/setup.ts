import dotenv from 'dotenv';

// Load the dedicated integration-test environment first, then fall back to .env.
// Existing shell/CI variables keep precedence because dotenv does not override by default.
dotenv.config({ path: '.env.test' });
dotenv.config();

const testDatabaseUrl = process.env.TEST_DATABASE_URL?.trim();

if (!testDatabaseUrl) {
  throw new Error(
    'TEST_DATABASE_URL is required for integration tests. Add it to .env.test (recommended) or .env. Use a dedicated PostgreSQL database whose name ends with _test.',
  );
}

let databaseName: string;
try {
  const parsed = new URL(testDatabaseUrl);
  databaseName = decodeURIComponent(parsed.pathname.split('/').filter(Boolean).join('/'));
} catch {
  throw new Error('TEST_DATABASE_URL must be a valid PostgreSQL connection URL.');
}

if (!/(?:^|[_-])test(?:$|[_-])/i.test(databaseName)) {
  throw new Error(
    'Refusing to run integration tests: TEST_DATABASE_URL database name must contain a standalone "test" segment.',
  );
}

// Prisma reads DATABASE_URL / DIRECT_URL when the singleton is imported.
// Override both before test modules import the Prisma client.
process.env.DATABASE_URL = testDatabaseUrl;
process.env.DIRECT_URL = testDatabaseUrl;
process.env.NODE_ENV = 'test';
process.env.BACKGROUND_JOBS_ENABLED = 'false';
process.env.EMAIL_FROM = '';
process.env.RESEND_API_KEY = '';
