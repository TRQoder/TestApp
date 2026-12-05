const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

export const formatRelativeTime = (value) => {
  if (!value) return '';
  const date = new Date(value);
  const diffSeconds = Math.max(0, Math.floor((Date.now() - date.getTime()) / 1000));

  if (diffSeconds < 60) return 'Just now';
  const diffMinutes = Math.floor(diffSeconds / 60);
  if (diffMinutes < 60) return `${diffMinutes} ${diffMinutes === 1 ? 'min' : 'mins'} ago`;
  const diffHours = Math.floor(diffMinutes / 60);
  if (diffHours < 24) return `${diffHours} ${diffHours === 1 ? 'hr' : 'hrs'} ago`;
  const diffDays = Math.floor(diffHours / 24);
  return `${diffDays} ${diffDays === 1 ? 'day' : 'days'} ago`;
};

export const formatISTDateTime = (value) => {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';

  const formatted = new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  }).format(date);

  return `${formatted} IST`;
};

export const utcToISTInputValue = (value) => {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const istShifted = new Date(date.getTime() + IST_OFFSET_MS);
  return istShifted.toISOString().slice(0, 16);
};

export const istInputValueToUTC = (istLocalValue) => {
  if (!istLocalValue || typeof istLocalValue !== 'string') return '';
  const normalized = istLocalValue.trim();
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(normalized)) {
    return '';
  }
  const date = new Date(`${normalized}:00+05:30`);
  if (Number.isNaN(date.getTime())) return '';
  return date.toISOString();
};

export const getDefaultISTScheduleValue = (offsetMinutes = 60) => {
  const future = new Date(Date.now() + offsetMinutes * 60 * 1000);
  return utcToISTInputValue(future);
};

export const formatDurationSeconds = (seconds) => {
  if (!Number.isFinite(seconds) || seconds < 0) return '—';
  const total = Math.round(seconds);
  const hours = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  if (hours > 0) {
    return `${hours}h ${String(mins).padStart(2, '0')}m`;
  }
  return `${mins}m ${String(secs).padStart(2, '0')}s`;
};
