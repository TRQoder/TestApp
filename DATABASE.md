# Database Schema & Indexes — ClassTest (MongoDB / Mongoose)

All collections live in a single MongoDB database (`antigravTest` in dev/Atlas). Schemas are designed for backward compatibility with existing MVP documents without requiring destructive migrations.

## 1. `users` (`User`)

| Field | Type | Constraints / Notes |
|---|---|---|
| `name` | String | Required, trim, 2–80 chars |
| `email` | String | Required, unique, lowercase, trim |
| `passwordHash` | String | Required, `select: false` (bcryptjs hash) |
| `role` | String | Required, enum `['teacher', 'student']` |
| `createdAt`, `updatedAt` | Date | Managed by Mongoose `timestamps: true` |

**Indexes:** `{ email: 1 }` (unique).

---

## 2. `classrooms` (`Classroom`)

| Field | Type | Constraints / Notes |
|---|---|---|
| `name` | String | Required, trim, 2–100 chars |
| `subject` | String | Optional, trim, max 60 chars, default `''` (backward-compatible) |
| `teacher` | ObjectId (`User`) | Required |
| `joinCode` | String | Required, unique, uppercase, trim |
| `createdAt`, `updatedAt` | Date | Timestamps |

**Indexes:** `{ teacher: 1 }`, `{ joinCode: 1 }` (unique).

---

## 3. `memberships` (`Membership`)

| Field | Type | Constraints / Notes |
|---|---|---|
| `classroom` | ObjectId (`Classroom`) | Required |
| `student` | ObjectId (`User`) | Required |
| `status` | String | Enum `['pending', 'approved', 'rejected']`, default `'pending'` |
| `requestedAt` | Date | Default `Date.now` |
| `reviewedAt` | Date | Nullable |
| `createdAt`, `updatedAt` | Date | Timestamps |

**Indexes:**
- `{ classroom: 1, student: 1 }` (unique — prevents duplicate join requests)
- `{ classroom: 1, status: 1 }`
- `{ student: 1, status: 1 }`

---

## 4. `tests` (`Test`)

| Field | Type | Constraints / Notes |
|---|---|---|
| `classroom` | ObjectId (`Classroom`) | Required |
| `teacher` | ObjectId (`User`) | Required |
| `title` | String | Required, trim, 2–150 chars |
| `subject` | String | Optional, trim, max 60 chars, default `''` (falls back to `classroom.subject` when empty) |
| `durationMinutes` | Number | Required, integer `1..300` |
| `testType` | String | Enum `['MANUAL', 'PDF']`, default `'MANUAL'` (legacy docs resolve to `'MANUAL'`) |
| `pdf` | Subdoc / Null | Optional `{ fileId (ObjectId in GridFS), originalName, mimeType, sizeBytes, uploadedAt }` for `PDF` tests |
| `status` | String | Enum `['draft', 'scheduled', 'published', 'closed']`, default `'draft'` |
| `scheduledPublishAt` | Date | Nullable UTC timestamp for future scheduled auto-publish |
| `answerReleasePolicy` | String | Enum `['immediate', 'manual', 'disabled']`, default `'manual'` |
| `answersReleased` | Boolean | Default `false` (auto-treated as `true` when policy is `'immediate'`, `false` when `'disabled'`) |
| `answersReleasedAt` | Date | Nullable |
| `questions` | Array | Subdocuments `{ _id, text, options[4], correctOptionIndex (0..3 or null in PDF drafts) }`; immutable once `published` or `closed` |
| `publishedAt` | Date | Nullable |
| `closedAt` | Date | Nullable |
| `createdAt`, `updatedAt` | Date | Timestamps |

**Indexes:**
- `{ classroom: 1, status: 1, createdAt: -1 }`
- `{ status: 1, scheduledPublishAt: 1 }` (supports startup, periodic, and on-access scheduled publishing reconciliation)
- `{ testType: 1 }`

**GridFS Bucket (`questionPapers.files` / `questionPapers.chunks`):**
- Stores uploaded question paper PDFs durably in MongoDB GridFS rather than inside `Test` documents or ephemeral container disk storage.
- Referenced by `Test.pdf.fileId`. Cleaned up automatically when PDFs are replaced/removed or draft/scheduled tests are deleted.

**Backward Compatibility:** Existing `Test` documents without `testType`, `answerReleasePolicy`, or `answersReleased` resolve to `testType: 'MANUAL'`, `answerReleasePolicy: 'manual'`, and `answersReleased: false` (locked).

---

## 5. `attempts` (`Attempt`)

| Field | Type | Constraints / Notes |
|---|---|---|
| `test` | ObjectId (`Test`) | Required |
| `classroom` | ObjectId (`Classroom`) | Required |
| `student` | ObjectId (`User`) | Required |
| `status` | String | Enum `['in_progress', 'submitted', 'expired']`, default `'in_progress'` |
| `startedAt` | Date | Required, server clock |
| `deadlineAt` | Date | Required, `startedAt + durationMinutes * 60_000` |
| `submittedAt` | Date | Nullable |
| `answers` | Map\<String, Number\> | Keys are `question._id` strings, values are `0..3` |
| `score` | Number | Nullable until finalized |
| `totalQuestions` | Number | Nullable until finalized |
| `percentage` | Number | Nullable until finalized (`0..100`, rounded to 2 decimals) |
| `correctCount` | Number | Nullable for legacy docs; populated on finalization |
| `incorrectCount` | Number | Nullable for legacy docs; populated on finalization |
| `skippedCount` | Number | Nullable for legacy docs; populated on finalization |
| `scoredAt` | Date | Nullable until finalized |
| `createdAt`, `updatedAt` | Date | Timestamps |

**Indexes:**
- `{ test: 1, student: 1 }` (unique — enforces one attempt per student per test)
- `{ status: 1, deadlineAt: 1 }` (supports background & on-access expiry reconciliation)
- `{ test: 1, status: 1 }` (supports teacher test results summary)
- `{ classroom: 1, student: 1, status: 1, submittedAt: -1 }` (supports teacher student analytics and paginated test history)

**Backward Compatibility:** Legacy finalized `Attempt` documents lacking `correctCount`, `incorrectCount`, or `skippedCount` derive breakdown counts safely from stored `answers` against immutable `Test.questions` without fabricating missing data.
