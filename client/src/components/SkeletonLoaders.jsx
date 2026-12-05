export function PageSkeleton() {
  return (
    <div className="min-h-dvh flex flex-col bg-light-background animate-pulse">
      <div className="h-16 bg-light-surface border-b border-light-outline-variant px-page-margin flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded bg-light-surface-container" />
          <div className="w-24 h-5 rounded bg-light-surface-container" />
        </div>
        <div className="w-10 h-10 rounded bg-light-surface-container" />
      </div>
      <div className="w-full max-w-4xl mx-auto px-page-margin py-6 flex flex-col gap-5">
        <div className="h-8 w-48 rounded bg-light-surface-container" />
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="h-24 rounded-md bg-light-surface-container-lowest border border-light-outline-variant" />
          <div className="h-24 rounded-md bg-light-surface-container-lowest border border-light-outline-variant" />
          <div className="h-24 rounded-md bg-light-surface-container-lowest border border-light-outline-variant" />
        </div>
        <div className="h-44 rounded-md bg-light-surface-container-lowest border border-light-outline-variant" />
      </div>
    </div>
  );
}

export function CardListSkeleton({ count = 3 }) {
  return (
    <div className="flex flex-col gap-3 animate-pulse" aria-hidden="true">
      {Array.from({ length: count }, (_, idx) => (
        <div
          key={idx}
          className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md p-4 flex flex-col gap-2.5"
        >
          <div className="h-4 w-28 rounded bg-light-surface-container" />
          <div className="h-5 w-3/5 rounded bg-light-surface-container" />
          <div className="h-4 w-2/5 rounded bg-light-surface-container" />
        </div>
      ))}
    </div>
  );
}
