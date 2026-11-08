import { MongoClient } from 'mongodb';
import { E2E_MONGO_URI } from './env';

/** Drops the throwaway e2e database after the run. */
export default async function globalTeardown() {
  const client = new MongoClient(E2E_MONGO_URI);
  try {
    await client.connect();
    await client.db().dropDatabase();
  } finally {
    await client.close();
  }
}
