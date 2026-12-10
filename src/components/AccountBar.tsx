import type { User } from 'firebase/auth';
import { Cloud, CloudOff, LogIn, LogOut } from 'lucide-react';

interface AccountBarProps {
  user: User | null;
  authReady: boolean;
  syncing: boolean;
  authError: string | null;
  onSignIn: () => Promise<void>;
  onSignOut: () => Promise<void>;
}

/**
 * Compact Detective Account & Cloud Sync toolbar control.
 * Placed cleanly inside the Detective Board workspace header (outside the 3-zone top nav).
 */
export function AccountBar({
  user,
  authReady,
  syncing,
  authError,
  onSignIn,
  onSignOut,
}: AccountBarProps) {
  if (!authReady) {
    return (
      <div className="inline-flex items-center gap-2 min-h-[40px] px-3.5 py-2 rounded-md border border-[var(--ink-border)] bg-[var(--ink-surface)] text-xs text-[var(--paper-muted)]">
        <Cloud className="w-3.5 h-3.5 text-[var(--cyan)]" aria-hidden="true" />
        <span>Checking cloud session...</span>
      </div>
    );
  }

  return (
    <div className="flex flex-col items-start sm:items-end gap-1.5">
      {user ? (
        <div className="inline-flex flex-wrap items-center gap-2.5 min-h-[40px] px-3 py-1.5 rounded-md border border-[var(--cyan)]/35 bg-[var(--ink-surface)]">
          {user.photoURL ? (
            <img
              src={user.photoURL}
              alt=""
              referrerPolicy="no-referrer"
              className="w-6 h-6 rounded-full object-cover border border-[var(--ink-border)]"
            />
          ) : (
            <span className="w-6 h-6 rounded-full bg-[var(--cyan)]/20 text-[var(--cyan)] text-xs font-semibold flex items-center justify-center">
              {(user.displayName || user.email || 'D').charAt(0).toUpperCase()}
            </span>
          )}
          <div className="text-left leading-tight">
            <p className="text-xs font-semibold text-[var(--paper)] max-w-[160px] truncate">
              {user.displayName || user.email || 'Detective Account'}
            </p>
            <p className="text-[11px] text-[var(--emerald)] inline-flex items-center gap-1">
              <Cloud className="w-3 h-3" aria-hidden="true" />
              <span>{syncing ? 'Syncing to cloud...' : 'Cloud storage synced'}</span>
            </p>
          </div>
          <button
            type="button"
            onClick={() => void onSignOut()}
            className="inline-flex items-center gap-1.5 min-h-[32px] px-2.5 py-1 text-xs font-medium rounded-sm border border-[var(--ink-border)] text-[var(--paper-muted)] hover:text-[var(--paper)] hover:border-[var(--paper)]/40 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Sign out</span>
          </button>
        </div>
      ) : (
        <div className="inline-flex flex-wrap items-center gap-2.5">
          <span className="inline-flex items-center gap-1.5 text-xs text-[var(--paper-muted)]">
            <CloudOff className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Local mode</span>
          </span>
          <button
            type="button"
            onClick={() => void onSignIn()}
            className="inline-flex items-center gap-2 min-h-[40px] px-3.5 py-2 text-xs sm:text-sm font-semibold rounded-md border border-[var(--cyan)]/50 bg-[var(--ink-surface)] text-[var(--cyan)] hover:bg-[var(--cyan)] hover:text-[var(--ink)] transition-colors cursor-pointer whitespace-nowrap"
          >
            <LogIn className="w-4 h-4" aria-hidden="true" />
            <span>Sign in with Google</span>
          </button>
        </div>
      )}

      {authError && (
        <p role="alert" className="text-xs text-[var(--red)] max-w-xs text-left sm:text-right">
          {authError}
        </p>
      )}
    </div>
  );
}
