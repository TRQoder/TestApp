# Architecture — ClassTest

## 1. High-Level Structure

ClassTest follows a simple, modular two-tier MERN architecture:

- **`client/`** — React 19 + Vite + Tailwind CSS v3 SPA (`react-router-dom` v7, `recharts` for analytics charts, lazy-loaded `pdfjs-dist` for PDF test viewing).
- **`server/`** — Node.js + Express REST API + Mongoose ODM connected to MongoDB (`multer` for multipart PDF upload validation, MongoDB GridFS `questionPapers` bucket for durable PDF storage, `pdfkit` and `exceljs` for dynamic in-memory report generation).
- No microservices, Redis, WebSockets, or Docker are used.

```text
client/src/
  api/client.js                  Fetch, multipart upload, PDF byte fetch & authenticated blob download wrappers
  context/AuthContext.jsx        Session state (/api/auth/me), login, register, logout
  components/
    AppHeader.jsx                Shared top header for dashboards
    ProtectedRoute.jsx           Client-side role guard (mirrored by server RBAC)
    QuestionWorkspace.jsx        Shared question navigator, stem & option tile renderer (manual attempt + review)
    PdfPaperViewer.jsx           Lazy-loaded PDF.js canvas viewer (scroll, zoom, pinch, page jump, fullscreen)
    PdfQuestionWorkspace.jsx     Responsive split-view PDF attempt & review workspace (resizable mobile divider)
    TopThreeLeaderboard.jsx      Top performers podium card (teacher + privacy-safe student views)
    Charts/                      Recharts Performance Trend & Answer Distribution components
  pages/                         Route-level pages for teacher & student workflows (including PdfTestEditorPage)

server/src/
  config/                        env.js, db.js
  models/                        User, Classroom, Membership, Test, Attempt
  middleware/                    auth.js, classroomAccess.js, rateLimit.js, errorHandler.js
  services/                      attemptScoring.js, answerReview.js, studentAnalytics.js, pdfStorage.js,
                                 testScheduling.js, ranking.js, resultExport.js, answerKeyExport.js
  controllers/                   auth, teacherClassroom, teacherTest, teacherAnalytics,
                                 studentClassroom, studentTest, studentAttempt
  routes/                        health, auth, teacherClassroom, teacherTest,
                                 studentClassroom, studentTest, studentAttempt
```

## 2. Authentication & Authorization Boundaries

- **Authentication**: Password hashing via `bcryptjs`; stateless signed JWT stored in an `httpOnly` cookie (`classtest_token`). `authenticate` verifies the JWT and reloads the user from MongoDB.
- **Role Enforcement**: `requireRole('teacher')` and `requireRole('student')` guard role-specific route trees.
- **Resource Ownership & Membership**:
  - `requireOwnedClassroom`: verifies `classroom.teacher === req.user.id`.
  - `requireOwnedTest`: verifies `test.teacher === req.user.id`.
  - `requireApprovedStudentMembership`: verifies `Membership` exists with `status: 'approved'`.
  - `requireApprovedStudentForTest`: verifies approved classroom membership and blocks `draft` tests.
  - **Attempt Ownership**: Student attempt/result/review endpoints enforce `attempt.student === req.user.id`.
  - **Cross-Classroom Analytics Isolation**: `teacherAnalytics.controller.js` verifies ownership of the entry classroom (`:classroomId`) and queries *only* classrooms where `teacher === req.user.id`, preventing any data leakage from other teachers' classrooms.

## 3. Server-Side Timer, Answer Persistence & Scoring

1. **Idempotent Attempt Start**: `POST /api/student/tests/:testId/attempts/start` creates an `Attempt` with unique `{ test, student }` index, `startedAt = now`, and `deadlineAt = now + durationMinutes * 60_000`. Concurrent start calls resolve to the same document.
2. **Clock-Skew Resilient Display**: Every attempt payload includes `serverNow`. The client computes `clockOffsetMs = serverNow - Date.now()` so local clock manipulation never alters the displayed deadline.
3. **Atomic Answer Writes**: `PUT /api/student/attempts/:attemptId/answers` executes `Attempt.findOneAndUpdate({ _id, student, status: 'in_progress', deadlineAt: { $gt: now } }, { $set: { 'answers.<qId>': optionIndex } })`, ensuring late or post-submission writes cannot mutate finalized attempts.
4. **Idempotent Finalization & Reconciliation**: `finalizeAttempt()` atomically transitions `status` from `'in_progress'` to `'submitted'` or `'expired'`, computes `score`, `totalQuestions`, `percentage`, `correctCount`, `incorrectCount`, and `skippedCount` from immutable `Test.questions`, and persists `scoredAt`. Background reconciliation runs on startup and every 30s, plus on-access checks whenever an attempt, result, review, or teacher results endpoint is queried.

## 4. Answer Release Policy Enforcement

- Policy lives on `Test`: `answerReleasePolicy` (`'immediate' | 'manual' | 'disabled'`, default `'manual'`) and `answersReleased` (`Boolean`, default `false`).
- `canStudentReviewAttempt(test, attempt)` returns `true` only when `attempt.status !== 'in_progress'` and either `answerReleasePolicy === 'immediate'` or (`answerReleasePolicy === 'manual'` and `answersReleased === true`).
- `GET /api/student/attempts/:attemptId/review` returns `{ canReview: false, ... }` with zero question stems or `correctOptionIndex` whenever review is not permitted.

## 5. Student Performance Analytics Aggregation

- Teacher analytics aggregate across authorized classrooms (`Classroom.find({ teacher: req.user.id })`) where the student has a `Membership` or `Attempt`.
- `Attempt` aggregation computes completed counts, average percentage (mean of finalized `percentage` values), highest/lowest percentages, and `correctCount` / `incorrectCount` / `skippedCount`.
- Accuracy is `correctCount / (correctCount + incorrectCount) * 100` (returning `null` when answered count is `0`).
- **Subject-wise stats** group tests/attempts by normalized `Test.subject || Classroom.subject` only when non-empty subject metadata is present.
- Test history is paginated (`page`, `limit`) and links directly to `GET /api/teacher/attempts/:attemptId/review` for any finalized attempt.

## 6. Scheduled Test Publishing

- Tests support `scheduled` state with `scheduledPublishAt` stored as UTC in MongoDB (`{ status: 1, scheduledPublishAt: 1 }` index) and formatted in IST (`Asia/Kolkata`) on the frontend.
- `testScheduling.js` performs atomic `findOneAndUpdate` transitions from `'scheduled'` to `'published'` on server startup, via a 30-second periodic timer, and lazily on classroom/test reads (`requireOwnedTest`, `requireApprovedStudentForTest`, classroom list/detail endpoints) so scheduled tests publish reliably across restarts without Redis or external job queues.
- Student endpoints strictly reject (`404`) and filter out `scheduled` tests before `scheduledPublishAt`. Once started by a student after publication, the independent `durationMinutes` timer still starts from that student's `startedAt`.

## 7. Competition Rankings & Dynamic Exports

- `ranking.js` (`computeTestRankings`) calculates standard competition rankings (`1, 1, 3, 4`) descending by `score` with deterministic tie-breakers, deduplicated by `studentId`.
- `rankingStatus` is `'provisional'` while a test is `'published'` and `'final'` when `'closed'`. Student result endpoints expose only the student's own `rank`, `totalParticipants`, `rankingStatus`, and a sanitized `topThree` array via `toPublicLeaderboard()` (zero emails, student IDs, or class lists).
- `resultExport.js` and `answerKeyExport.js` stream `pdfkit` PDFs and `exceljs` `.xlsx` workbooks dynamically in memory without saving temporary files on disk, guarded by `requireRole('teacher')` and `requireOwnedTest`.

## 8. PDF-Based MCQ Tests & Durable Storage

- **Backward-Compatible Model**: `Test.testType` (`'MANUAL' | 'PDF'`, default `'MANUAL'`) distinguishes manual tests from PDF-paper tests. Legacy documents lacking `testType` resolve to `'MANUAL'`.
- **Durable GridFS Storage (`pdfStorage.js`)**: Uploaded question paper PDFs are validated for actual `%PDF-` signature, structural integrity, non-encryption (rejecting password-protected PDFs), and configurable size (`PDF_MAX_SIZE_MB`, default `20` MB), then stored in MongoDB GridFS (`questionPapers` bucket) and referenced by `Test.pdf.fileId`.
- **Authorized Streaming**:
  - Teachers stream their own test PDFs via `GET /api/teacher/tests/:testId/pdf` (`requireOwnedTest`).
  - Students stream PDFs only via `GET /api/student/attempts/:attemptId/pdf` after starting an attempt (approved classroom membership + attempt ownership verified) while `in_progress`, or after finalization only when `canStudentReviewAttempt(test, attempt)` permits answer review.
- **Lazy-Loaded Client PDF.js Viewer**: `PdfPaperViewer.jsx` (`pdfjs-dist`) is code-split via `React.lazy` so manual tests never download PDF.js assets. During attempts and reviews, `PdfQuestionWorkspace.jsx` keeps `PdfPaperViewer` mounted across question switches so scroll position and zoom are preserved.
- **Answer Clearing**: `PUT /api/student/attempts/:attemptId/answers` accepts `selectedOptionIndex: null` (atomically `$unset`ting `answers.<questionId>`) alongside `0..3` so students can clear selections during PDF attempts.
