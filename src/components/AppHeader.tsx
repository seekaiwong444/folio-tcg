import {
  BarChart3,
  BookOpen,
  Camera,
  FileSpreadsheet,
  Layers,
  Moon,
  Printer,
  Settings,
  Sun,
} from 'lucide-react';
import type { ThemePreference } from '../types/tcg';

export type AppTab = 'binders' | 'dashboard' | 'vault';

interface AppHeaderProps {
  activeTab: AppTab;
  onSelectTab: (tab: AppTab) => void;
  onOpenScanner: () => void;
  onOpenDataTransfer: () => void;
  onOpenBookletStudio: () => void;
  onOpenSettings: () => void;
  theme: ThemePreference;
  resolvedDark: boolean;
  onQuickToggleTheme: () => void;
  cardCount: number;
  binderCount: number;
}

export function AppHeader({
  activeTab,
  onSelectTab,
  onOpenScanner,
  onOpenDataTransfer,
  onOpenBookletStudio,
  onOpenSettings,
  resolvedDark,
  onQuickToggleTheme,
  cardCount,
  binderCount,
}: AppHeaderProps) {
  return (
    <header className="app-header">
      <div className="header-inner">
        <button
          type="button"
          className="brand-lockup"
          id="brand-home-btn"
          onClick={() => onSelectTab('binders')}
        >
          <span className="brand-emblem" aria-hidden="true">
            <BookOpen size={19} strokeWidth={2.1} />
          </span>
          <span>
            <div className="brand-name">FolioTCG</div>
            <div className="brand-tagline">Archival Card Studio</div>
          </span>
        </button>

        <nav className="header-nav" aria-label="Primary sections">
          <button
            type="button"
            id="nav-binders-btn"
            className="nav-tab"
            aria-current={activeTab === 'binders' ? 'page' : undefined}
            onClick={() => onSelectTab('binders')}
          >
            <BookOpen size={16} />
            <span>Binders ({binderCount})</span>
          </button>
          <button
            type="button"
            id="nav-dashboard-btn"
            className="nav-tab"
            aria-current={activeTab === 'dashboard' ? 'page' : undefined}
            onClick={() => onSelectTab('dashboard')}
          >
            <BarChart3 size={16} />
            <span>Dashboard</span>
          </button>
          <button
            type="button"
            id="nav-vault-btn"
            className="nav-tab"
            aria-current={activeTab === 'vault' ? 'page' : undefined}
            onClick={() => onSelectTab('vault')}
          >
            <Layers size={16} />
            <span>Card Vault ({cardCount})</span>
          </button>
        </nav>

        <div className="header-actions">
          <button
            type="button"
            id="open-scanner-btn"
            className="btn btn-primary"
            onClick={onOpenScanner}
          >
            <Camera size={16} />
            <span>Scan Cards</span>
          </button>

          <button
            type="button"
            id="open-data-transfer-btn"
            className="btn"
            onClick={onOpenDataTransfer}
            title="Import or Export Excel (.xlsx), CSV, and Notes"
          >
            <FileSpreadsheet size={16} />
            <span>Excel / Notes</span>
          </button>

          <button
            type="button"
            id="open-booklet-btn"
            className="btn"
            onClick={onOpenBookletStudio}
            title="Export Printable PDF Booklet"
          >
            <Printer size={16} />
            <span>PDF Booklet</span>
          </button>

          <button
            type="button"
            id="theme-toggle-btn"
            className="btn btn-icon"
            onClick={onQuickToggleTheme}
            aria-label={resolvedDark ? 'Switch to light archival theme' : 'Switch to dark walnut theme'}
            title={resolvedDark ? 'Switch to light theme' : 'Switch to dark theme'}
          >
            {resolvedDark ? <Sun size={17} /> : <Moon size={17} />}
          </button>

          <button
            type="button"
            id="open-settings-btn"
            className="btn btn-icon"
            onClick={onOpenSettings}
            aria-label="Open settings and backups"
            title="Settings, Gemini Vision & Backups"
          >
            <Settings size={17} />
          </button>
        </div>
      </div>
    </header>
  );
}
