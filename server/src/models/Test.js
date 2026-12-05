import mongoose from 'mongoose';

const questionSchema = new mongoose.Schema(
  {
    text: {
      type: String,
      trim: true,
      default: '',
    },
    options: {
      type: [String],
      default: ['', '', '', ''],
    },
    correctOptionIndex: {
      type: Number,
      default: 0,
    },
  },
  { _id: true }
);

const testSchema = new mongoose.Schema(
  {
    classroom: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Classroom',
      required: true,
      index: true,
    },
    teacher: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    title: {
      type: String,
      required: [true, 'Test title is required'],
      trim: true,
      minlength: [2, 'Test title must be at least 2 characters'],
      maxlength: [150, 'Test title must be at most 150 characters'],
    },
    subject: {
      type: String,
      trim: true,
      maxlength: [60, 'Subject must be at most 60 characters'],
      default: '',
    },
    durationMinutes: {
      type: Number,
      required: [true, 'Duration is required'],
      min: [1, 'Duration must be at least 1 minute'],
      max: [300, 'Duration must be at most 300 minutes'],
    },
    status: {
      type: String,
      enum: ['draft', 'scheduled', 'published', 'closed'],
      default: 'draft',
      required: true,
      index: true,
    },
    scheduledPublishAt: {
      type: Date,
      default: null,
    },
    answerReleasePolicy: {
      type: String,
      enum: ['immediate', 'manual', 'disabled'],
      default: 'manual',
    },
    answersReleased: {
      type: Boolean,
      default: false,
    },
    answersReleasedAt: {
      type: Date,
      default: null,
    },
    questions: {
      type: [questionSchema],
      default: [],
    },
    publishedAt: {
      type: Date,
      default: null,
    },
    closedAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

testSchema.index({ classroom: 1, status: 1, createdAt: -1 });
testSchema.index({ status: 1, scheduledPublishAt: 1 });

testSchema.methods.getEffectiveReleaseState = function getEffectiveReleaseState() {
  const policy = this.answerReleasePolicy || 'manual';
  const released =
    policy === 'immediate' ? true : policy === 'disabled' ? false : Boolean(this.answersReleased);
  return {
    answerReleasePolicy: policy,
    answersReleased: released,
  };
};

testSchema.methods.toTeacherSummary = function toTeacherSummary() {
  const { answerReleasePolicy, answersReleased } = this.getEffectiveReleaseState();
  return {
    id: this._id.toString(),
    classroomId: this.classroom?._id ? this.classroom._id.toString() : this.classroom.toString(),
    title: this.title,
    subject: this.subject || '',
    durationMinutes: this.durationMinutes,
    questionCount: this.questions.length,
    status: this.status,
    scheduledPublishAt: this.scheduledPublishAt ? this.scheduledPublishAt.toISOString() : null,
    answerReleasePolicy,
    answersReleased,
    answersReleasedAt: this.answersReleasedAt,
    publishedAt: this.publishedAt,
    closedAt: this.closedAt,
    updatedAt: this.updatedAt,
  };
};

testSchema.methods.toTeacherDetail = function toTeacherDetail() {
  return {
    ...this.toTeacherSummary(),
    questions: this.questions.map((q) => ({
      id: q._id.toString(),
      text: q.text,
      options: [...q.options],
      correctOptionIndex: q.correctOptionIndex,
    })),
  };
};

testSchema.methods.toStudentSummary = function toStudentSummary() {
  const { answerReleasePolicy, answersReleased } = this.getEffectiveReleaseState();
  return {
    id: this._id.toString(),
    classroomId: this.classroom?._id ? this.classroom._id.toString() : this.classroom.toString(),
    title: this.title,
    subject: this.subject || '',
    durationMinutes: this.durationMinutes,
    questionCount: this.questions.length,
    status: this.status,
    answerReleasePolicy,
    answersReleased,
    publishedAt: this.publishedAt,
  };
};

export const Test = mongoose.model('Test', testSchema);
