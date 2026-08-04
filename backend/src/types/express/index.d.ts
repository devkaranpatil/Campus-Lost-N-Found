import { IUser } from '../../models/User.model';

declare global {
  namespace Express {
    interface Request {
      /** Populated by the `protect` middleware after verifying the JWT. */
      user?: IUser;
    }
  }
}

export {};
