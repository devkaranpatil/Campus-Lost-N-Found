/**
 * TypeScript interface and type declarations used by the frontend.
 *
 * File: backend/src/types/express/index.d.ts
 */

import { IUser } from '../../models/User.model';

declare global {
  namespace Express {
    interface Request {
      /** Populated by the `protect` middleware after verifying the JWT. */
      user?: IUser;
      /** Populated by Multer on item image upload routes. */
      file?: Multer.File;
    }
  }
}

export {};
