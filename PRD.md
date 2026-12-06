# Product Requirements Document — ClassTest (Simple Test App)

**Version:** 1.2 | **Status:** MVP + Review, Analytics, Scheduling, Rankings & Exports

## 1. Product overview
A mobile-first web application for school teachers to conduct MCQ tests and students to attempt them online. Prioritize ease of use, reliable submissions, immediate scoring, scheduled publishing, rank-wise leaderboards, dynamic PDF/Excel reporting, configurable answer review, and per-student performance analytics.

**Target:** School teachers and students (classes 6–12); 500 registered users and up to 100 concurrent users.

## 2. Technology stack
- Frontend: React, Vite, Tailwind CSS, Recharts, JavaScript.
- Backend: Node.js, Express, PDFKit, ExcelJS, JavaScript.
- Database: MongoDB with Mongoose.
- Architecture: One frontend, one modular backend and one database. REST APIs; no real-time infrastructure required.

## 3. Roles and features
| Feature | Teacher | Student |
|---|---|---|
| Register, log in, log out | Yes | Yes |
| Create classroom (with optional subject) and share join code | Yes | No |
| Request classroom membership | No | Yes |
| Approve/reject join requests | Own classrooms | No |
| Create/edit draft or scheduled MCQ tests (with subject, release policy, IST schedule) | Own classrooms | No |
| Configure duration, publish now / schedule publication, close tests, release/lock answers | Own classrooms | No |
| Attempt published tests | No | Approved classrooms only |
| View scores & rank-wise leaderboard (provisional/final) | Full class leaderboard | Own rank & Top 3 only |
| Export results PDF, results Excel, and official Answer Key PDF | Own classroom tests | No |
| Review detailed question-by-question answers | Own classroom attempts | Own finalized attempts when released |
| View individual student performance analytics & test history | Own classroom students | No |

## 4. Pages
| Page | Purpose |
|---|---|
| Login / Register | Authentication and role selection |
| Teacher dashboard | Classroom list, summary metrics and create classroom action |
| Teacher classroom | Join code, approved students (linked to analytics), pending requests, tests and release controls |
| Test editor (Manual & PDF) | Title, subject, duration, answer release policy, manual questions OR question paper PDF upload + dynamic A–D answer key, draft/schedule (IST)/publish actions |
| Test results | Top-3 podium, searchable rank-wise table (marks, %, correct/incorrect, time taken), export PDF/Excel/Answer Key, class average and release controls |
| Teacher student analytics | Student profile, summary metrics, accuracy, Recharts trend & distribution charts, subject breakdown, paginated test history |
| Teacher attempt review | Read-only question-by-question review (with PDF paper side-by-side for PDF tests) of any finalized attempt in teacher's classroom |
| Student dashboard | Available tests, joined classrooms and pending/declined requests |
| Student classroom | Available, in-progress, completed and closed tests |
| Test instructions | Duration, question count and Start/Resume/Result action |
| Test attempt | Countdown, questions (or split/resizable PDF paper + A–D answer panel for PDF tests), answer selection/clear, navigation, save status and submit |
| Student result | Animated score ring, total marks, percentage, release status and Review answers CTA |
| Student answer review | Read-only question-by-question review (with PDF paper alongside answers for PDF tests, green/red/skipped highlights) or locked state |

## 5. Core user journeys
**Teacher:** Register/login → create classroom → share join code → approve students → create draft test & choose answer release policy → publish → view results → release/lock answers → inspect student analytics and attempt reviews → close test when needed.

**Student:** Register/login → enter classroom code → await approval → open published test → start → answer questions → submit or time expires → view score → review answers when permitted by the teacher's release policy.

## 6. Business rules
### Classroom and access
- A classroom has one owning teacher, a unique join code, and optional `subject` metadata.
- A student may join multiple classrooms; duplicate requests must not create duplicate memberships.
- Membership states: pending, approved, rejected. Only approved students may access classroom tests. Rejected students may request again.
- Enforce role, ownership and membership checks on the server, not only in the UI.

### Tests and answer release controls
- A test belongs to one classroom and has a title, optional `subject`, positive whole-minute duration, `answerReleasePolicy`, and at least one valid question.
- MVP format: four options per question, exactly one correct option, one mark per correct answer, no negative marking.
- Test states: draft → (optional scheduled) → published → closed. Draft and scheduled tests are editable/reschedulable/cancellable; published question content and duration are immutable. Scheduled publication timestamps are persisted in UTC and displayed/picked in IST.
- Answer release policy options:
  - `immediate`: students can review answers immediately after their attempt is finalized.
  - `manual` (default for new and legacy tests): students can review answers only after the teacher explicitly sets `answersReleased = true`.
  - `disabled`: answer review is disabled for students.
- Teachers may update the answer release policy or toggle `answersReleased` even after a test is published or closed (without modifying question content or duration).
- Publishing makes a test available immediately. Closing prevents new attempts; already-started attempts may finish within their original deadline.
- Correct answers must never be included in student responses while an attempt is in progress or when answer review is not permitted.

### Attempts and timer
- One attempt per student per test.
- Starting creates a persisted attempt with server-generated start time and deadline. Deadline = start time + configured duration.
- Repeated start requests return the existing attempt; refreshing, reconnecting or changing devices never resets the deadline.
- The frontend displays remaining time using server time offset. The server rejects answer changes at or after the deadline.
- Save each answer change to the backend and display saving/saved/failed status. Retry failed saves before expiry where possible.
- Resume an unfinished attempt with previously acknowledged answers and remaining time.

### Submission, scoring and answer review
- Manual submission requires confirmation; expiry does not.
- At expiry, finalize using the last answers successfully accepted by the server. Periodic server reconciliation and on-access expiry checks handle disconnected students and server restarts.
- Submission and scoring are idempotent: repeated requests return the same finalized result.
- Score = number of correct answers; unanswered and incorrect answers earn zero. Percentage = score / total questions × 100.
- Finalized attempts record `correctCount`, `incorrectCount`, and `skippedCount` (and legacy attempts derive counts safely from persisted `answers` without fabricating data).
- Results become immutable after finalization. Students see their own scores immediately.
- Detailed student answer review is strictly read-only (no timer, no editable controls, no submit button) and enforces ownership and release policy on the backend.

### Individual student performance analytics
- Teachers may view analytics for any student enrolled in or having attempts within classrooms owned by that teacher.
- Analytics aggregate only across classrooms owned by the requesting teacher (preventing cross-classroom/cross-teacher exposure).
- Average percentage is calculated as the mean of finalized test percentages (`null` when 0 completed tests).
- Overall answer accuracy is calculated as `correctCount / (correctCount + incorrectCount) * 100` (`null` when 0 questions answered).
- Subject-wise performance is computed when `Test.subject` or `Classroom.subject` metadata exists.
- Teachers may open any finalized attempt belonging to a student in their authorized classrooms for full question-by-question review.

## 7. Important edge cases
| Scenario | Expected behavior |
|---|---|
| Invalid classroom code | Show clear error; no membership created |
| Pending/rejected student opens test URL | Deny access server-side (`403`) |
| Empty or invalid test | Prevent publishing (`400`) |
| Double-click Start Test | Return same attempt and deadline |
| Refresh/browser crash | Restore saved answers and original timer |
| Internet disconnects | Show offline warning; retry saves; timer continues |
| Student stays offline past deadline | Finalize last server-saved answers |
| Answer save races with submission | Atomic conditional update accepts only writes before finalization and deadline |
| Duplicate submit requests | Return existing score without duplicate results |
| Student requests answer review before submission | Deny (`409`); never expose `correctOptionIndex` |
| Student requests answer review while policy is `manual` (locked) or `disabled` | Return locked status with zero question/answer data |
| Student requests another student's review | Deny (`403`) |
| Teacher requests analytics for student in another teacher's classroom | Deny (`403`) and never include other teachers' classrooms |
| Student has 0 completed tests or 0 answered questions | Return `null` averages/accuracy cleanly without division-by-zero |

## 8. Non-functional requirements
- Mobile-first responsive UI, readable text, clear controls, accessible form labels, and `prefers-reduced-motion` support.
- Support 100 concurrent active users; validate with load tests.
- Hash passwords, use HTTPS in production, secure cookie/JWT auth, validate inputs and rate-limit authentication/join endpoints.
- Persist attempts and answers in MongoDB; configure backups and test restoration before production use.
- Log server errors without passwords, tokens or unnecessary student data.

## 9. MVP exclusions
No admin dashboard, live proctoring, AI question generation, payments, chat, notifications, question bank, descriptive questions, offline exam mode, microservices, Redis or WebSockets.
