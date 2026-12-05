import mongoose from 'mongoose';

const membershipSchema = new mongoose.Schema(
  {
    classroom: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Classroom',
      required: true,
    },
    student: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    status: {
      type: String,
      enum: ['pending', 'approved', 'rejected'],
      default: 'pending',
      required: true,
    },
    requestedAt: {
      type: Date,
      default: Date.now,
    },
    reviewedAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

membershipSchema.index({ classroom: 1, student: 1 }, { unique: true });
membershipSchema.index({ classroom: 1, status: 1 });
membershipSchema.index({ student: 1, status: 1 });

export const Membership = mongoose.model('Membership', membershipSchema);
