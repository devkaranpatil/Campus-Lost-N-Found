import mongoose, { Document, Model, Schema, Types } from 'mongoose';

/** A message in the private thread between a claimant and the reporter. */
export interface IMessage extends Document {
  claim: Types.ObjectId;
  sender: Types.ObjectId;
  body: string;
  readAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const messageSchema = new Schema<IMessage>(
  {
    claim: { type: Schema.Types.ObjectId, ref: 'Claim', required: true },
    sender: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    body: {
      type: String,
      required: [true, 'Message cannot be empty'],
      trim: true,
      maxlength: [1000, 'Message cannot exceed 1000 characters'],
    },
    readAt: Date,
  },
  { timestamps: true }
);

messageSchema.index({ claim: 1, createdAt: 1 });

const Message: Model<IMessage> = mongoose.model<IMessage>('Message', messageSchema);

export default Message;
