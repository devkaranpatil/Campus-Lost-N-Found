import bcrypt from 'bcryptjs';
import User from '../models/User.model';

export const DEFAULT_GUARD_EMAIL = 'guard@pict.edu';
export const DEFAULT_GUARD_PASSWORD = 'pict123';

/**
 * Creates the demo guard account for local development only - it is skipped
 * unless NODE_ENV is exactly `development`, so a deploy that forgets to set
 * NODE_ENV never gets an admin with a published password. The raw MongoDB
 * insert deliberately avoids the general account password minimum because the
 * requested demo credential is seven characters long.
 */
export const ensureDefaultGuard = async (): Promise<void> => {
  if (process.env.NODE_ENV !== 'development') return;

  const existingGuard = await User.findOne({ email: DEFAULT_GUARD_EMAIL });
  if (existingGuard) return;

  const now = new Date();
  await User.collection.insertOne({
    name: 'PICT Guard Desk',
    email: DEFAULT_GUARD_EMAIL,
    password: await bcrypt.hash(DEFAULT_GUARD_PASSWORD, 10),
    role: 'ADMIN',
    tokenVersion: 0,
    emailVerified: true,
    createdAt: now,
    updatedAt: now,
  });

  console.log(`Development guard account created: ${DEFAULT_GUARD_EMAIL}`);
};
