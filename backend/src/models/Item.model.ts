import mongoose, { Document, Model, Schema, Types } from 'mongoose';

export const ITEM_TYPES = ['LOST', 'FOUND'] as const;
export const ITEM_STATUSES = ['OPEN', 'CLAIMED', 'RETURNED', 'ARCHIVED'] as const;
export const ITEM_CUSTODY = ['WITH_REPORTER', 'AT_DESK'] as const;
export const DISPOSAL_OUTCOMES = ['DONATED', 'DISPOSED'] as const;
export const MAX_ITEM_IMAGES = 4;
export const ITEM_CATEGORIES = [
  'Electronics',
  'ID Cards',
  'Wallets',
  'Keys',
  'Books',
  'Study Material',
  'Stationery',
  'Bags',
  'Clothing',
  'Accessories',
  'Other',
] as const;
export const CAMPUS_LOCATIONS = [
  'Library',
  'Canteen',
  'Canteen Area',
  'Main Building',
  'Labs',
  'Computer Lab',
  'Auditorium',
  'Parking',
  'Parking Lot',
  'Sports Ground',
  'Sports Field',
  'Hostel',
  'Other',
] as const;

export type ItemType = (typeof ITEM_TYPES)[number];
export type ItemStatus = (typeof ITEM_STATUSES)[number];
export type ItemCustody = (typeof ITEM_CUSTODY)[number];
export type DisposalOutcome = (typeof DISPOSAL_OUTCOMES)[number];
export type ItemCategory = (typeof ITEM_CATEGORIES)[number];
export type CampusLocation = (typeof CAMPUS_LOCATIONS)[number];

export interface ItemImage {
  url: string;
  publicId: string;
  /** 64-bit perceptual hash (hex) used for visual matching, when computable. */
  hash?: string;
}

export interface IItem extends Document {
  title: string;
  description: string;
  type: ItemType;
  category: ItemCategory;
  location: CampusLocation;
  itemDate: Date;
  status: ItemStatus;
  contactInfo: string;
  /** First photo; kept in sync with images[0] for older clients. */
  image?: ItemImage;
  images: ItemImage[];
  /** Public question a claimant must answer (found reports). */
  verificationQuestion?: string;
  /** The expected answer - only the reporter and guards ever see it. */
  verificationSecret?: string;
  custody: ItemCustody;
  deskReceivedAt?: Date;
  deskReceivedBy?: Types.ObjectId;
  /** Renewing or reopening a report resets its expiry clock. */
  lastActiveAt?: Date;
  expiryReminderSentAt?: Date;
  archivedAt?: Date;
  disposal?: {
    outcome: DisposalOutcome;
    note?: string;
    at: Date;
    by: Types.ObjectId;
  };
  claimedBy?: {
    studentName: string;
    rollNumber?: string;
    studyYear?: string;
    contactNumber: string;
    claimedDate: Date;
  };
  returnedTo?: {
    name: string;
    email?: string;
    studentId?: string;
    phone?: string;
    returnDate: Date;
  };
  reporter: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const imageSchema = new Schema<ItemImage>(
  {
    url: { type: String, trim: true, required: true },
    publicId: { type: String, trim: true, required: true },
    hash: { type: String, trim: true },
  },
  { _id: false }
);

const itemSchema = new Schema<IItem>(
  {
    title: {
      type: String,
      required: [true, 'Title is required'],
      trim: true,
      minlength: [3, 'Title must be at least 3 characters'],
      maxlength: [100, 'Title cannot exceed 100 characters'],
    },
    description: {
      type: String,
      required: [true, 'Description is required'],
      trim: true,
      minlength: [10, 'Description must be at least 10 characters'],
      maxlength: [1000, 'Description cannot exceed 1000 characters'],
    },
    type: {
      type: String,
      enum: ITEM_TYPES,
      required: [true, 'Report type is required'],
    },
    category: {
      type: String,
      enum: ITEM_CATEGORIES,
      required: [true, 'Category is required'],
    },
    location: {
      type: String,
      enum: CAMPUS_LOCATIONS,
      required: [true, 'Campus location is required'],
    },
    itemDate: {
      type: Date,
      required: [true, 'Date is required'],
    },
    status: {
      type: String,
      enum: ITEM_STATUSES,
      default: 'OPEN',
    },
    contactInfo: {
      type: String,
      required: [true, 'Contact information is required'],
      trim: true,
      maxlength: [160, 'Contact information cannot exceed 160 characters'],
    },
    image: imageSchema,
    images: {
      type: [imageSchema],
      default: [],
      validate: {
        validator: (value: ItemImage[]) => value.length <= MAX_ITEM_IMAGES,
        message: `A report can have at most ${MAX_ITEM_IMAGES} photos`,
      },
    },
    verificationQuestion: {
      type: String,
      trim: true,
      maxlength: [200, 'Verification question cannot exceed 200 characters'],
    },
    verificationSecret: {
      type: String,
      trim: true,
      maxlength: [200, 'Verification answer cannot exceed 200 characters'],
    },
    custody: {
      type: String,
      enum: ITEM_CUSTODY,
      default: 'WITH_REPORTER',
    },
    deskReceivedAt: Date,
    deskReceivedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    lastActiveAt: Date,
    expiryReminderSentAt: Date,
    archivedAt: Date,
    disposal: {
      outcome: { type: String, enum: DISPOSAL_OUTCOMES },
      note: { type: String, trim: true, maxlength: [300, 'Note cannot exceed 300 characters'] },
      at: Date,
      by: { type: Schema.Types.ObjectId, ref: 'User' },
    },
    claimedBy: {
      studentName: {
        type: String,
        trim: true,
        maxlength: [80, 'Student name cannot exceed 80 characters'],
      },
      rollNumber: {
        type: String,
        trim: true,
        maxlength: [40, 'Roll number cannot exceed 40 characters'],
      },
      studyYear: {
        type: String,
        trim: true,
        maxlength: [40, 'Study year cannot exceed 40 characters'],
      },
      contactNumber: {
        type: String,
        trim: true,
        maxlength: [40, 'Contact number cannot exceed 40 characters'],
      },
      claimedDate: Date,
    },
    returnedTo: {
      name: {
        type: String,
        trim: true,
        maxlength: [80, 'Recipient name cannot exceed 80 characters'],
      },
      email: {
        type: String,
        lowercase: true,
        trim: true,
        maxlength: [120, 'Email cannot exceed 120 characters'],
      },
      studentId: {
        type: String,
        trim: true,
        maxlength: [40, 'Student ID cannot exceed 40 characters'],
      },
      phone: {
        type: String,
        trim: true,
        maxlength: [40, 'Phone cannot exceed 40 characters'],
      },
      returnDate: Date,
    },
    reporter: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
  },
  { timestamps: true }
);

itemSchema.index({ title: 'text', description: 'text' });
itemSchema.index({ type: 1, category: 1, location: 1, status: 1, itemDate: -1 });
itemSchema.index({ status: 1, lastActiveAt: 1 });

const Item: Model<IItem> = mongoose.model<IItem>('Item', itemSchema);

export default Item;
