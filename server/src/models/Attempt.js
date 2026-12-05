import mongoose from 'mongoose';

const attemptSchema = new mongoose.Schema(
  {
    test: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Test',
      required: true,
    },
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
      enum: ['in_progress', 'submitted', 'expired'],
      default: 'in_progress',
      required: true,
    },
    startedAt: {
      type: Date,
      required: true,
    },
    deadlineAt: {
      type: Date,
      required: true,
    },
    submittedAt: {
      type: Date,
      default: null,
    },
    answers: {
      type: Map,
      of: Number,
      default: () => new Map(),
    },
    score: {
      type: Number,
      default: null,
    },
    totalQuestions: {
      type: Number,
      default: null,
    },
    percentage: {
      type: Number,
      default: null,
    },
    correctCount: {
      type: Number,
      default: null,
    },
    incorrectCount: {
      type: Number,
      default: null,
    },
    skippedCount: {
      type: Number,
      default: null,
    },
    scoredAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

attemptSchema.index({ test: 1, student: 1 }, { unique: true });
attemptSchema.index({ status: 1, deadlineAt: 1 });
attemptSchema.index({ test: 1, status: 1 });
attemptSchema.index({ classroom: 1, student: 1, status: 1, submittedAt: -1 });

attemptSchema.methods.answersToPlainObject = function answersToPlainObject() {
  const result = {};
  if (this.answers instanceof Map) {
    for (const [key, value] of this.answers.entries()) {
      result[key] = value;
    }
  } else if (this.answers && typeof this.answers === 'object') {
    for (const [key, value] of Object.entries(this.answers)) {
      result[key] = value;
    }
  }
  return result;
};

attemptSchema.methods.toStudentAttemptPayload = function toStudentAttemptPayload(serverNow = new Date()) {
  return {
    id: this._id.toString(),
    testId: this.test?._id ? this.test._id.toString() : this.test.toString(),
    classroomId: this.classroom?._id ? this.classroom._id.toString() : this.classroom.toString(),
    status: this.status,
    startedAt: this.startedAt.toISOString(),
    deadlineAt: this.deadlineAt.toISOString(),
    submittedAt: this.submittedAt ? this.submittedAt.toISOString() : null,
    serverNow: serverNow.toISOString(),
    answers: this.answersToPlainObject(),
    score: this.status === 'in_progress' ? null : this.score,
    totalQuestions: this.status === 'in_progress' ? null : this.totalQuestions,
    percentage: this.status === 'in_progress' ? null : this.percentage,
    correctCount: this.status === 'in_progress' ? null : this.correctCount,
    incorrectCount: this.status === 'in_progress' ? null : this.incorrectCount,
    skippedCount: this.status === 'in_progress' ? null : this.skippedCount,
  };
};

export const Attempt = mongoose.model('Attempt', attemptSchema);
