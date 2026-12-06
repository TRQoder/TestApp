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
      default: null,
    },
  },
  { _id: true }
);

const pdfPaperSchema = new mongoose.Schema(
  {
    fileId: {
      type: mongoose.Schema.Types.ObjectId,
      default: null,
    },
    originalName: {
      type: String,
      trim: true,
      default: '',
    },
    mimeType: {
      type: String,
      default: '',
    },
    sizeBytes: {
      type: Number,
      default: 0,
    },
    uploadedAt: {
      type: Date,
      default: null,
    },
  },
  { _id: false }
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
    testType: {
      type: String,
      enum: ['MANUAL', 'PDF'],
      default: 'MANUAL',
      index: true,
    },
    pdf: {
      type: pdfPaperSchema,
      default: null,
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

testSchema.methods.getNormalizedTestType = function getNormalizedTestType() {
  return this.testType === 'PDF' ? 'PDF' : 'MANUAL';
};

testSchema.methods.hasPdfFile = function hasPdfFile() {
  return Boolean(this.pdf?.fileId);
};

testSchema.methods.toPdfMeta = function toPdfMeta() {
  if (!this.pdf?.fileId) return null;
  return {
    fileId: this.pdf.fileId.toString(),
    originalName: this.pdf.originalName || 'question-paper.pdf',
    mimeType: this.pdf.mimeType || 'application/pdf',
    sizeBytes: this.pdf.sizeBytes || 0,
    uploadedAt: this.pdf.uploadedAt ? this.pdf.uploadedAt.toISOString() : null,
  };
};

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
  const testType = this.getNormalizedTestType();
  return {
    id: this._id.toString(),
    classroomId: this.classroom?._id ? this.classroom._id.toString() : this.classroom.toString(),
    title: this.title,
    subject: this.subject || '',
    durationMinutes: this.durationMinutes,
    testType,
    hasPdf: this.hasPdfFile(),
    pdf: this.toPdfMeta(),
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
      correctOptionIndex:
        Number.isInteger(q.correctOptionIndex) && q.correctOptionIndex >= 0 && q.correctOptionIndex <= 3
          ? q.correctOptionIndex
          : null,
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
    testType: this.getNormalizedTestType(),
    hasPdf: this.hasPdfFile(),
    questionCount: this.questions.length,
    status: this.status,
    answerReleasePolicy,
    answersReleased,
    publishedAt: this.publishedAt,
  };
};

export const Test = mongoose.model('Test', testSchema);
