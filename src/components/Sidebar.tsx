import {
  BookOpenCheck,
  Database,
  FileSpreadsheet,
  FileText,
  FileUp,
  GraduationCap,
  HardDrive,
  History,
  LayoutDashboard,
  Settings,
  Share2,
  Wand2,
  X,
} from "lucide-react";
import type { NavPage } from "../types/question";

interface SidebarProps {
  activePage: NavPage;
  onNavigate: (page: NavPage) => void;
  bankCount: number;
  draftCount: number;
  formHistoryCount: number;
  showSelectedFolderMenu?: boolean;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

const NAV_ITEMS: Array<{
  id: NavPage;
  label: string;
  icon: typeof LayoutDashboard;
}> = [
  { id: "dashboard", label: "Dashboard", icon: LayoutDashboard },
  { id: "generate", label: "Generate Soal", icon: Wand2 },
  { id: "import", label: "Import Soal", icon: FileUp },
  { id: "bank", label: "Bank Soal", icon: Database },
  { id: "preview", label: "Preview & Editor", icon: FileText },
  { id: "google-form", label: "Form · Folder Terpilih", icon: FileSpreadsheet },
  {
    id: "google-form-personal",
    label: "Form · Drive Sendiri",
    icon: HardDrive,
  },
  { id: "history", label: "Riwayat Form", icon: History },
  { id: "share", label: "Berbagi Aplikasi", icon: Share2 },
  { id: "settings", label: "Pengaturan", icon: Settings },
];

export function Sidebar({
  activePage,
  onNavigate,
  bankCount,
  draftCount,
  formHistoryCount,
  showSelectedFolderMenu = true,
  mobileOpen,
  onCloseMobile,
}: SidebarProps) {
  const visibleNavItems = showSelectedFolderMenu
    ? NAV_ITEMS
    : NAV_ITEMS.filter((item) => item.id !== "google-form");

  const handleSelect = (page: NavPage) => {
    onNavigate(page);
    onCloseMobile();
  };

  const navContent = (
    <div className="flex h-full flex-col bg-[#0B192C] text-slate-100">
      <div className="flex items-center justify-between border-b border-slate-800/80 px-5 py-4">
        <button
          type="button"
          onClick={() => handleSelect("dashboard")}
          className="flex items-center gap-3 text-left"
        >
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-blue-600 text-white">
            <GraduationCap className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <span className="block truncate font-display text-sm font-bold tracking-tight text-white">
              AI Question Generator
            </span>
            <span className="block truncate text-xs text-slate-400">
              Google Form Creator
            </span>
          </div>
        </button>
        <button
          type="button"
          onClick={onCloseMobile}
          className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white lg:hidden"
          aria-label="Tutup menu"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <nav className="flex-1 space-y-1 px-3 py-4" aria-label="Navigasi utama">
        {visibleNavItems.map((item) => {
          const Icon = item.icon;
          const isActive = activePage === item.id;
          const count =
            item.id === "bank"
              ? bankCount
              : item.id === "preview"
                ? draftCount
                : item.id === "history"
                  ? formHistoryCount
                  : null;

          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleSelect(item.id)}
              className={`flex w-full items-center justify-between gap-3 rounded-lg px-3.5 py-2.5 text-sm font-medium transition-colors whitespace-nowrap ${
                isActive
                  ? "bg-blue-600 text-white"
                  : "text-slate-300 hover:bg-slate-800/70 hover:text-white"
              }`}
            >
              <span className="flex items-center gap-3 truncate">
                <Icon
                  className={`h-4 w-4 shrink-0 ${
                    isActive ? "text-white" : "text-slate-400"
                  }`}
                />
                <span className="truncate">{item.label}</span>
              </span>
              {count !== null && count > 0 && (
                <span
                  className={`font-mono text-xs tabular-nums ${
                    isActive ? "text-blue-100" : "text-slate-400"
                  }`}
                >
                  {count}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <div className="border-t border-slate-800/80 p-4">
        <div className="flex items-center gap-2.5 text-xs text-slate-400">
          <BookOpenCheck className="h-4 w-4 shrink-0 text-blue-400" />
          <span className="truncate">Terhubung Google Forms &amp; Drive</span>
        </div>
      </div>
    </div>
  );

  return (
    <>
      <aside className="no-print hidden w-64 shrink-0 border-r border-slate-800 lg:block">
        <div className="sticky top-0 h-screen">{navContent}</div>
      </aside>

      {mobileOpen && (
        <div
          className="no-print fixed inset-0 z-40 flex lg:hidden"
          role="dialog"
          aria-modal="true"
        >
          <div
            className="fixed inset-0 bg-slate-950/60"
            onClick={onCloseMobile}
          />
          <aside className="relative z-50 h-full w-64 shrink-0">
            {navContent}
          </aside>
        </div>
      )}
    </>
  );
}
