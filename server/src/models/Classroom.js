import mongoose from 'mongoose';

const classroomSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Classroom name is required'],
      trim: true,
      minlength: [2, 'Classroom name must be at least 2 characters'],
      maxlength: [100, 'Classroom name must be at most 100 characters'],
    },
    subject: {
      type: String,
      trim: true,
      maxlength: [60, 'Subject must be at most 60 characters'],
      default: '',
    },
    teacher: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    joinCode: {
      type: String,
      required: true,
      unique: true,
      uppercase: true,
      trim: true,
    },
  },
  {
    timestamps: true,
  }
);

classroomSchema.methods.toSummary = function toSummary() {
  return {
    id: this._id.toString(),
    name: this.name,
    subject: this.subject || '',
    joinCode: this.joinCode,
    teacherId: this.teacher?._id ? this.teacher._id.toString() : this.teacher.toString(),
    createdAt: this.createdAt,
  };
};

export const Classroom = mongoose.model('Classroom', classroomSchema);
