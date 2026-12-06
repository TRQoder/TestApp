import { Link } from 'react-router-dom';
import { formatDurationSeconds } from '../utils/time';

const RANK_STYLES = {
  1: {
    card: 'bg-warning-container/40 border-warning',
    badge: 'bg-warning text-light-surface',
    label: '1st Place',
  },
  2: {
    card: 'bg-light-primary-tint/60 border-light-primary/50',
    badge: 'bg-light-primary text-light-on-primary',
    label: '2nd Place',
  },
  3: {
    card: 'bg-light-surface-container-low border-light-outline-variant',
    badge: 'bg-light-on-surface-variant text-light-surface',
    label: '3rd Place',
  },
};

export default function TopThreeLeaderboard({
  topThree = [],
  rankingStatus = 'provisional',
  mode = 'student',
  classroomId = '',
  totalParticipants = null,
}) {
  const isFinal = rankingStatus === 'final';
  const safeEntries = Array.isArray(topThree) ? topThree : [];

  return (
    <section
      aria-label="Top performers leaderboard"
      className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-4 sm:p-5 flex flex-col gap-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="material-symbols-outlined text-title-lg text-light-primary" aria-hidden="true">
            leaderboard
          </span>
          <div className="flex flex-col">
            <h2 className="font-title text-title-md text-light-on-surface">
              Top performers
            </h2>
            {Number.isFinite(totalParticipants) && (
              <span className="font-body text-body-sm text-light-on-surface-variant">
                {totalParticipants} {totalParticipants === 1 ? 'participant' : 'participants'} ranked
              </span>
            )}
          </div>
        </div>

        <span
          className={`inline-flex items-center px-2.5 py-0.5 rounded-full font-label text-label-md ${
            isFinal
              ? 'bg-success-container text-on-success-container'
              : 'bg-warning-container text-on-warning-container'
          }`}
        >
          {isFinal ? 'Final rankings' : 'Provisional — test open'}
        </span>
      </div>

      {safeEntries.length === 0 ? (
        <p className="font-body text-body-md text-light-on-surface-variant py-2">
          Rankings will appear once at least one student completes the test.
        </p>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {safeEntries.map((entry, idx) => {
            if (!entry) return null;
            const style = RANK_STYLES[entry.rank] || RANK_STYLES[3];
            const displayName = entry.studentName || entry.name || 'Student';
            const totalMarks = entry.totalMarks ?? entry.totalQuestions ?? 0;

            return (
              <div
                key={`${entry.rank}-${entry.studentId || displayName}-${idx}`}
                className={`rounded-md border p-3.5 flex flex-col gap-2 transition-colors ${style.card} ${
                  entry.isCurrentStudent ? 'ring-2 ring-light-primary' : ''
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full font-label text-label-md tabular-nums ${style.badge}`}
                  >
                    <span>#{entry.rank}</span>
                    <span className="hidden xs:inline">· {style.label}</span>
                  </span>

                  {entry.isCurrentStudent && (
                    <span className="px-2 py-0.5 rounded-full bg-light-primary text-light-on-primary font-label text-label-sm">
                      You
                    </span>
                  )}
                </div>

                <div className="min-w-0">
                  {mode === 'teacher' && classroomId && entry.studentId ? (
                    <Link
                      to={`/teacher/classrooms/${classroomId}/students/${entry.studentId}`}
                      className="font-title text-title-md text-light-on-surface hover:text-light-primary truncate block"
                    >
                      {displayName}
                    </Link>
                  ) : (
                    <p className="font-title text-title-md text-light-on-surface truncate">
                      {displayName}
                    </p>
                  )}
                </div>

                <div className="flex items-baseline justify-between gap-2 pt-1 border-t border-light-outline-variant/60">
                  <span className="font-mono text-mono-md text-light-on-surface tabular-nums font-medium">
                    {entry.score} / {totalMarks}
                  </span>
                  <span className="font-body text-body-sm text-light-primary tabular-nums font-medium">
                    {entry.percentage}%
                  </span>
                </div>

                {mode === 'teacher' && Number.isFinite(entry.timeTakenSeconds) && (
                  <span className="font-body text-body-sm text-light-on-surface-variant tabular-nums">
                    Time: {formatDurationSeconds(entry.timeTakenSeconds)}
                  </span>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
