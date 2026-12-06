import { Menu, Plus } from "lucide-react";
import type { GoogleUserProfile, NavPage } from "../types/question";
import { GoogleSignInButton } from "./GoogleSignInButton";

interface TopBarProps {
  activePage: NavPage;
  onOpenMobileMenu: () => void;
  onQuickCreate: () => void;
  googleUser: GoogleUserProfile | null;
  hasAccessToken: boolean;
  isSigningIn: boolean;
  onLoginGoogle: (forceConsent?: boolean) => void;
  onLogoutGoogle: () => void;
}

const PAGE_LABELS: Record<NavPage, { title: string; section: string }> = {
  dashboard: { title: "Dashboard", section: "Ringkasan" },
  generate: { title: "Generate Soal AI", section: "Pembuatan Soal" },
  import: { title: "Import Dokumen", section: "Ekstraksi Soal" },
  bank: { title: "Bank Soal", section: "Koleksi Lokal" },
  preview: { title: "Preview & Editor Soal", section: "Lembar Kerja" },
  "google-form": {
    title: "Buat Google Form · Folder Terpilih",
    section: "Google Forms",
  },
  "google-form-personal": {
    title: "Buat Google Form · Drive Sendiri",
    section: "Google Forms",
  },
  history: { title: "Riwayat Google Form", section: "Google Forms" },
  share: { title: "Berbagi Aplikasi", section: "Kolaborasi Guru" },
  settings: { title: "Pengaturan", section: "Preferensi" },
};

export function TopBar({
  activePage,
  onOpenMobileMenu,
  onQuickCreate,
  googleUser,
  hasAccessToken,
  isSigningIn,
  onLoginGoogle,
  onLogoutGoogle,
}: TopBarProps) {
  const current = PAGE_LABELS[activePage];

  return (
    <header className="no-print sticky top-0 z-30 flex min-h-16 flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-white/95 px-4 py-2 backdrop-blur-sm sm:px-6 lg:px-8">
      <div className="flex min-w-0 items-center gap-3">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          className="rounded-lg p-2 text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 lg:hidden"
          aria-label="Buka menu navigasi"
        >
          <Menu className="h-5 w-5" />
        </button>
        <div className="flex min-w-0 items-center gap-2 text-sm">
          <span className="hidden text-slate-400 sm:inline whitespace-nowrap">
            {current.section}
          </span>
          <span className="hidden text-slate-300 sm:inline" aria-hidden="true">
            /
          </span>
          <h1 className="truncate font-display text-base font-bold text-slate-900 sm:text-lg">
            {current.title}
          </h1>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3 shrink-0">
        <GoogleSignInButton
          user={googleUser}
          hasAccessToken={hasAccessToken}
          isSigningIn={isSigningIn}
          compact
          onLogin={onLoginGoogle}
          onLogout={onLogoutGoogle}
        />
        {activePage !== "generate" && (
          <button
            type="button"
            onClick={onQuickCreate}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-blue-700 whitespace-nowrap shrink-0"
          >
            <Plus className="h-3.5 w-3.5 shrink-0" />
            <span>Buat Soal</span>
          </button>
        )}
      </div>
    </header>
  );
}
