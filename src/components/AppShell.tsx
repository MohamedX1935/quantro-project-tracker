import React, { useState, ReactNode } from 'react';
import { LogOut, Menu, X } from 'lucide-react';
import { QuantroBrand } from '@/components/QuantroMark';
import type { User } from '@/contexts/AuthContext';

export interface NavItem {
  id: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  badge?: number;
}

interface AppShellProps {
  user: User;
  onLogout: () => void;
  navItems: NavItem[];
  activeNavId: string;
  onSelectNav: (id: string) => void;
  pageTitle: string;
  pageSubtitle?: string;
  headerActions?: ReactNode;
  children: ReactNode;
}

const ROLE_LABELS: Record<User['role'], string> = {
  root: 'Super-Admin',
  admin: 'Direction',
  employee: 'Collaborateur',
};

export const AppShell = ({
  user,
  onLogout,
  navItems,
  activeNavId,
  onSelectNav,
  pageTitle,
  pageSubtitle,
  headerActions,
  children,
}: AppShellProps) => {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const displayName =
    user.firstName && user.lastName
      ? `${user.firstName} ${user.lastName}`
      : user.username;

  const initials = displayName
    .split(/\s+/)
    .map((part) => part[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  const todayFormatted = new Date().toLocaleDateString('fr-FR', {
    weekday: 'short',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });

  const renderSidebarContent = () => (
    <div className="flex h-full flex-col bg-[#161513] text-[#D7D2CA]">
      {/* Brand header */}
      <div className="flex h-16 items-center justify-between border-b border-[#262421] px-5">
        <QuantroBrand variant="dark" subtitle="Opérations" />
        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          className="rounded p-1 text-[#8E8982] hover:bg-[#24221F] hover:text-[#F6F4EF] lg:hidden"
          aria-label="Fermer le menu"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {/* Navigation */}
      <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-5" aria-label="Navigation principale">
        <p className="mb-2.5 px-3 font-mono text-[10px] font-medium uppercase tracking-[0.14em] text-[#6E6963]">
          Espace de travail
        </p>
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive = item.id === activeNavId;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onSelectNav(item.id);
                setMobileMenuOpen(false);
              }}
              className={`group relative flex w-full items-center justify-between rounded-[5px] px-3 py-2.5 text-left text-[13.5px] font-medium transition-colors ${
                isActive
                  ? 'bg-[#24221F] text-[#F6F4EF]'
                  : 'text-[#A8A29A] hover:bg-[#1E1C19] hover:text-[#F6F4EF]'
              }`}
            >
              {isActive && (
                <span
                  className="absolute left-0 top-1.5 bottom-1.5 w-[3px] rounded-r bg-[#C84B31]"
                  aria-hidden="true"
                />
              )}
              <span className="flex items-center gap-3">
                <Icon
                  className={`h-4 w-4 shrink-0 transition-colors ${
                    isActive ? 'text-[#C84B31]' : 'text-[#7C7770] group-hover:text-[#D7D2CA]'
                  }`}
                />
                <span>{item.label}</span>
              </span>
              {typeof item.badge === 'number' && item.badge > 0 && (
                <span className="rounded bg-[#C84B31] px-1.5 py-0.5 font-mono text-[11px] font-medium text-[#F6F4EF]">
                  {item.badge}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Account footer */}
      <div className="border-t border-[#262421] p-4">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[5px] border border-[#34312C] bg-[#24221F] font-mono text-xs font-semibold text-[#F6F4EF]">
            {initials}
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium text-[#F6F4EF]">{displayName}</p>
            <p className="font-mono text-[10.5px] uppercase tracking-[0.08em] text-[#8E8982]">
              {ROLE_LABELS[user.role]}
            </p>
          </div>
          <button
            type="button"
            onClick={onLogout}
            title="Déconnexion"
            className="rounded-[5px] p-2 text-[#8E8982] transition-colors hover:bg-[#24221F] hover:text-[#C84B31]"
            aria-label="Déconnexion"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-[#F6F4EF] text-[#181715]">
      {/* Desktop Sidebar */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-[248px] border-r border-[#262421] lg:block">
        {renderSidebarContent()}
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div
            className="fixed inset-0 bg-[#161513]/60"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="fixed inset-y-0 left-0 z-50 w-[264px] border-r border-[#262421]">
            {renderSidebarContent()}
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col lg:pl-[248px]">
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between border-b border-[#E3DFD7] bg-[#F6F4EF]/95 px-4 sm:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="rounded-[5px] border border-[#DDD8CE] bg-white p-2 text-[#181715] hover:bg-[#EFECE6] lg:hidden"
              aria-label="Ouvrir le menu"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="min-w-0">
              <h1 className="truncate font-display text-lg font-semibold text-[#181715] sm:text-xl">
                {pageTitle}
              </h1>
              {pageSubtitle && (
                <p className="hidden truncate text-xs text-[#6E6963] sm:block">
                  {pageSubtitle}
                </p>
              )}
            </div>
          </div>

          <div className="flex items-center gap-3">
            {headerActions}
            <span className="hidden border-l border-[#DDD8CE] pl-3 font-mono text-xs uppercase tracking-wider text-[#6E6963] md:inline-block">
              {todayFormatted}
            </span>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1360px] flex-1 px-4 py-7 sm:px-8">
          {children}
        </main>
      </div>
    </div>
  );
};
