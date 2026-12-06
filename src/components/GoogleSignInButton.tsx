import { Loader2, LogOut, RefreshCw } from "lucide-react";
import type { GoogleUserProfile } from "../types/question";

interface GoogleSignInButtonProps {
  user: GoogleUserProfile | null;
  hasAccessToken: boolean;
  isSigningIn: boolean;
  compact?: boolean;
  onLogin: (forceConsent?: boolean) => void;
  onLogout: () => void;
}

export function GoogleSignInButton({
  user,
  hasAccessToken,
  isSigningIn,
  compact = false,
  onLogin,
  onLogout,
}: GoogleSignInButtonProps) {
  if (!user) {
    return (
      <button
        type="button"
        onClick={() => onLogin(false)}
        disabled={isSigningIn}
        className={`inline-flex items-center justify-center gap-2.5 rounded-lg border border-slate-300 bg-white font-medium text-slate-800 shadow-xs transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60 whitespace-nowrap ${
          compact ? "px-3 py-1.5 text-xs" : "px-4 py-2.5 text-sm"
        }`}
      >
        {isSigningIn ? (
          <Loader2 className="h-4 w-4 animate-spin text-blue-600" />
        ) : (
          <svg
            className="h-4 w-4 shrink-0"
            viewBox="0 0 48 48"
            aria-hidden="true"
          >
            <path
              fill="#EA4335"
              d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
            />
            <path
              fill="#4285F4"
              d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
            />
            <path
              fill="#FBBC05"
              d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
            />
            <path
              fill="#34A853"
              d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
            />
          </svg>
        )}
        <span>{isSigningIn ? "Menghubungkan..." : "Login dengan Google"}</span>
      </button>
    );
  }

  const initials = (user.displayName || user.email || "G")
    .slice(0, 2)
    .toUpperCase();

  return (
    <div className="flex flex-wrap items-center gap-2.5">
      <div className="flex items-center gap-2.5 min-w-0">
        {user.photoURL ? (
          <img
            src={user.photoURL}
            alt={user.displayName}
            referrerPolicy="no-referrer"
            className="h-8 w-8 shrink-0 rounded-full border border-slate-200 object-cover"
          />
        ) : (
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-blue-600 text-xs font-bold text-white">
            {initials}
          </div>
        )}
        <div className="min-w-0 text-left">
          <p className="truncate text-xs font-semibold text-slate-900 max-w-[160px]">
            {user.displayName}
          </p>
          <p className="truncate text-[11px] text-slate-500 max-w-[180px]">
            {user.email}
          </p>
        </div>
      </div>

      {!hasAccessToken && (
        <button
          type="button"
          onClick={() => onLogin(true)}
          disabled={isSigningIn}
          className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-xs font-semibold text-amber-900 transition-colors hover:bg-amber-100 whitespace-nowrap"
        >
          {isSigningIn ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <RefreshCw className="h-3.5 w-3.5" />
          )}
          <span>Aktifkan Akses Forms &amp; Drive</span>
        </button>
      )}

      <button
        type="button"
        onClick={onLogout}
        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 hover:text-red-700 whitespace-nowrap"
        aria-label="Logout dari akun Google"
      >
        <LogOut className="h-3.5 w-3.5" />
        <span>Logout</span>
      </button>
    </div>
  );
}
