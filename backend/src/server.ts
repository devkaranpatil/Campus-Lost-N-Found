import dotenv from 'dotenv';
dotenv.config();

import app from './app';
import { connectDB } from './config/db';

const PORT = process.env.PORT || 5000;

const startServer = async () => {
  await connectDB();

  // Listen on 0.0.0.0 (implicit when only a port is passed) so the
  // server is reachable from other devices on the same network -
  // required for the two-laptop hackathon demo setup.
  app.listen(PORT, () => {
    console.log(`Server running on port ${PORT} (${process.env.NODE_ENV})`);
  });
};

startServer();
