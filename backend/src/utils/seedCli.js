import 'dotenv/config';
import { connectDatabase, disconnectDatabase } from '../config/db.js';
import { seedDemoData } from './seed.js';

async function main() {
  await connectDatabase();
  await seedDemoData();
  await disconnectDatabase();
  console.log('[Seed CLI] Complete.');
}

main().catch((err) => {
  console.error('[Seed CLI] Failed:', err);
  process.exit(1);
});
