import { memo, useMemo, useState } from 'react';
import { Check } from 'lucide-react';
import type { CaseNotification } from '../types/index.ts';

interface NotificationsPanelProps {
  notifications: CaseNotification[];
  onMarkAllRead: () => void;
}

export const NotificationsPanel = memo(function NotificationsPanel({
  notifications,
  onMarkAllRead,
}: NotificationsPanelProps) {
  const [role, setRole] = useState<'all' | 'owner' | 'finder'>('all');

  const filtered = useMemo(
    () =>
      notifications.filter(
        (n) => role === 'all' || n.recipient === role || n.recipient === 'both',
      ),
    [notifications, role],
  );

  const unread = notifications.filter((n) => !n.read).length;

  return (
    <section
      aria-labelledby="notifications-heading"
      className="bg-[var(--ink-surface)] border border-[var(--ink-border)] rounded-lg p-5 sm:p-6 space-y-4"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-3 pb-4 border-b border-[var(--ink-border)]">
        <h3 id="notifications-heading" className="font-display text-xl font-semibold text-[var(--paper)]">
          Notifier Agent Dispatch
        </h3>

        {unread > 0 && (
          <button
            type="button"
            onClick={onMarkAllRead}
            className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 text-xs font-medium rounded-md border border-[var(--ink-border)] text-[var(--paper-muted)] hover:text-[var(--paper)] cursor-pointer"
          >
            <Check className="w-3.5 h-3.5" aria-hidden="true" />
            Mark read ({unread})
          </button>
        )}
      </div>

      <div role="group" aria-label="Filter notifications by party" className="inline-flex gap-1 p-1 rounded-md bg-[var(--ink)] border border-[var(--ink-border)]">
        {(
          [
            { id: 'all', label: 'Both parties' },
            { id: 'owner', label: 'Owner' },
            { id: 'finder', label: 'Finder' },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setRole(tab.id)}
            aria-pressed={role === tab.id}
            className={`px-3 py-1.5 min-h-[36px] text-xs font-medium rounded-xs transition-colors cursor-pointer ${
              role === tab.id
                ? 'bg-[var(--ink-panel)] text-[var(--paper)]'
                : 'text-[var(--paper-muted)] hover:text-[var(--paper)]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <div className="divide-y divide-[var(--ink-border)] max-h-[420px] overflow-y-auto pr-1">
        {filtered.length === 0 ? (
          <p className="text-sm text-[var(--paper-muted)] py-4">No notifications for this party yet.</p>
        ) : (
          filtered.map((item) => (
            <article key={item.id} className="py-3.5 first:pt-1 last:pb-0 space-y-1">
              <div className="flex flex-wrap items-center gap-x-2 text-xs text-[var(--paper-muted)]">
                <span className="font-semibold text-[var(--paper)] capitalize">
                  {item.recipient === 'both' ? 'Owner & Finder' : item.recipient}
                </span>
                <span aria-hidden="true">·</span>
                <span className={item.includesContact ? 'text-[var(--emerald)]' : 'text-[var(--paper-muted)]'}>
                  {item.includesContact ? 'Contact unlocked' : 'Finder contact hidden'}
                </span>
                {!item.read && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="text-[var(--amber)] font-medium">Unread</span>
                  </>
                )}
              </div>
              <p className="text-sm font-medium text-[var(--paper)]">{item.title}</p>
              <p className="text-xs sm:text-sm text-[var(--paper-muted)] leading-relaxed">
                {item.body}
              </p>
            </article>
          ))
        )}
      </div>
    </section>
  );
});
