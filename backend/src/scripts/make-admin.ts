/**
 * Script used for project maintenance or administrative tasks.
 *
 * File: backend/src/scripts/make-admin.ts
 */

import dotenv from 'dotenv';
import mongoose from 'mongoose';
import User from '../models/User.model';

dotenv.config();

const email = process.argv[2]?.trim().toLowerCase();
const mongoUri = process.env.MONGO_URI;

const makeAdmin = async () => {
  if (!email) {
    throw new Error('Usage: npm run make-admin -- <email>');
  }

  if (!mongoUri) {
    throw new Error('MONGO_URI is not defined in backend/.env');
  }

  await mongoose.connect(mongoUri);

  const user = await User.findOneAndUpdate(
    { email },
    { $set: { role: 'ADMIN' } },
    { new: true },
  );

  if (!user) {
    throw new Error(`No account exists for ${email}. Register it first.`);
  }

  console.log(`${user.email} is now an ADMIN.`);
};

makeAdmin()
  .catch((error: unknown) => {
    console.error((error as Error).message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await mongoose.disconnect();
  });
