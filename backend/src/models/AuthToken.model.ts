import mongoose, { Document, Model, Schema, Types } from 'mongoose';

export const AUTH_TOKEN_PURPOSES = ['VERIFY_EMAIL', 'RESET_PASSWORD'] as const;
export type AuthTokenPurpose = (typeof AUTH_TOKEN_PURPOSES)[number];

/**
 * Single-use tokens for email links. Only a SHA-256 hash is stored, so a
 * database leak doesn't hand out working reset links.
 */
export interface IAuthToken extends Document {
  user: Types.ObjectId;
  purpose: AuthTokenPurpose;
  tokenHash: string;
  expiresAt: Date;
  createdAt: Date;
}

const authTokenSchema = new Schema<IAuthToken>(
  {
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    purpose: { type: String, enum: AUTH_TOKEN_PURPOSES, required: true },
    tokenHash: { type: String, required: true, unique: true },
    // TTL index: MongoDB removes expired tokens automatically.
    expiresAt: { type: Date, required: true, index: { expires: 0 } },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

const AuthToken: Model<IAuthToken> = mongoose.model<IAuthToken>('AuthToken', authTokenSchema);

export default AuthToken;
