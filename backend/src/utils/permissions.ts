import type { Types } from 'mongoose';
import type { IUser } from '../models/User.model';

type RefOrPopulated = Types.ObjectId | { _id: unknown } | string;

/** Returns the id of a ref field whether or not it has been populated. */
export const refId = (ref: RefOrPopulated): string =>
  typeof ref === 'object' && ref !== null && '_id' in ref ? String(ref._id) : String(ref);

/** True when `user` is an admin or owns the resource identified by `ownerRef`. */
export const isOwnerOrAdmin = (
  ownerRef: RefOrPopulated,
  user: Pick<IUser, '_id' | 'role'>
): boolean => user.role === 'ADMIN' || refId(ownerRef) === String(user._id);
