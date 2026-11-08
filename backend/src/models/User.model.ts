import mongoose, { Document, Model, Schema } from 'mongoose';
import bcrypt from 'bcryptjs';

export type UserRole = 'USER' | 'ADMIN';

export interface IUser extends Document {
  name: string;
  email: string;
  password: string;
  role: UserRole;
  tokenVersion: number;
  /** false until the address is confirmed; missing on legacy accounts (treated as verified). */
  emailVerified?: boolean;
  /** Set by a guard; suspended accounts cannot sign in. */
  suspendedAt?: Date;
  suspendedReason?: string;
  /** Per alert type: false turns that channel off. Missing = on. */
  emailAlerts?: Map<string, boolean>;
  pushAlerts?: Map<string, boolean>;
  createdAt: Date;
  updatedAt: Date;
  comparePassword(candidate: string): Promise<boolean>;
}

const userSchema = new Schema<IUser>(
  {
    name: {
      type: String,
      required: [true, 'Name is required'],
      trim: true,
      maxlength: [60, 'Name cannot exceed 60 characters'],
    },
    email: {
      type: String,
      required: [true, 'Email is required'],
      unique: true,
      lowercase: true,
      trim: true,
      match: [/^[^\s@]+@[^\s@]+\.[^\s@]+$/, 'Please provide a valid email'],
    },
    password: {
      type: String,
      required: [true, 'Password is required'],
      minlength: [8, 'Password must be at least 8 characters'],
      select: false, // never returned by default in queries
    },
    role: {
      type: String,
      enum: ['USER', 'ADMIN'],
      default: 'USER',
    },
    // Embedded in every JWT; incrementing it revokes all issued tokens.
    tokenVersion: {
      type: Number,
      default: 0,
    },
    // No default on purpose: accounts created before verification existed
    // have no value and are treated as verified (see isEmailVerified).
    emailVerified: Boolean,
    suspendedAt: Date,
    suspendedReason: {
      type: String,
      trim: true,
      maxlength: [300, 'Reason cannot exceed 300 characters'],
    },
    emailAlerts: { type: Map, of: Boolean },
    pushAlerts: { type: Map, of: Boolean },
  },
  { timestamps: true }
);

// Hash the password before saving, only when it's new or changed.
// This Mongoose version uses async-only pre('save') hooks: no `next`
// callback - throwing/rejecting aborts the save, returning resolves it.
userSchema.pre('save', async function () {
  if (!this.isModified('password')) return;

  const salt = await bcrypt.genSalt(10);
  this.password = await bcrypt.hash(this.password, salt);
});

userSchema.methods.comparePassword = async function (
  candidate: string
): Promise<boolean> {
  return bcrypt.compare(candidate, this.password);
};

/** Legacy accounts (no emailVerified field) count as verified. */
export const isEmailVerified = (user: Pick<IUser, 'emailVerified'>) =>
  user.emailVerified !== false;

const User: Model<IUser> = mongoose.model<IUser>('User', userSchema);

export default User;
