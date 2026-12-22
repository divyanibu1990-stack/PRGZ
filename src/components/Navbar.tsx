import { useState } from 'react';
import { Menu, X } from 'lucide-react';
import { BrandLogoMark } from './BrandLogo';

export type ActiveRoute = 'home' | 'portal' | 'owner';

interface NavbarProps {
  activeRoute: ActiveRoute;
  onNavigate: (route: ActiveRoute, sectionId?: string) => void;
  onStartProject: () => void;
}

export function Navbar({ activeRoute, onNavigate, onStartProject }: NavbarProps) {
  const [mobileOpen, setMobileOpen] = useState(false);

  const handleLink = (route: ActiveRoute, sectionId?: string) => {
    setMobileOpen(false);
    onNavigate(route, sectionId);
  };

  return (
    <header className="sticky top-0 z-40 border-b border-[rgba(148,163,184,0.12)] bg-[#06070b]/90 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-[1280px] items-center justify-between gap-8 px-5 sm:px-8">
        {/* Zone 1: Clean PRGZ SOLVEY logo mark & wordmark */}
        <button
          type="button"
          onClick={() => handleLink('home')}
          className="inline-flex items-center gap-2.5 text-[17px] font-bold tracking-[0.06em] text-[#f4f6fb] whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#7c3aed]"
          style={{ fontFamily: 'var(--font-display)' }}
        >
          <BrandLogoMark size={28} />
          PRGZ SOLVEY
        </button>

        {/* Zone 2: 5 concise single-line text links */}
        <nav
          aria-label="Primary"
          className="hidden md:flex items-center gap-7 text-sm font-medium text-[#98a2b8]"
        >
          <button
            type="button"
            onClick={() => handleLink('home', 'services')}
            className="hover:text-[#f4f6fb] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Services
          </button>
          <button
            type="button"
            onClick={() => handleLink('home', 'work')}
            className="hover:text-[#f4f6fb] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Work
          </button>
          <button
            type="button"
            onClick={() => handleLink('home', 'process')}
            className="hover:text-[#f4f6fb] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Process
          </button>
          <button
            type="button"
            onClick={() => handleLink('portal')}
            className={`transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeRoute === 'portal'
                ? 'text-[#c4b5fd] underline underline-offset-8 decoration-[#7c3aed]'
                : 'hover:text-[#f4f6fb]'
            }`}
          >
            Client Portal
          </button>
          <button
            type="button"
            onClick={() => handleLink('owner')}
            className={`transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeRoute === 'owner'
                ? 'text-[#93c5fd] underline underline-offset-8 decoration-[#2563eb]'
                : 'hover:text-[#f4f6fb]'
            }`}
          >
            Owner Login
          </button>
        </nav>

        {/* Zone 3: 1 primary action */}
        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => {
              setMobileOpen(false);
              onStartProject();
            }}
            className="brand-accent-gradient hidden sm:inline-flex items-center justify-center rounded-lg px-4 py-2 text-sm font-semibold text-white transition-all whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7c3aed]"
          >
            Start Project
          </button>
          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={mobileOpen}
            className="inline-flex md:hidden items-center justify-center rounded-lg border border-[rgba(148,163,184,0.2)] p-2 text-[#d8def0] hover:bg-[#101420]"
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {mobileOpen && (
        <nav
          aria-label="Mobile"
          className="md:hidden border-t border-[rgba(148,163,184,0.12)] bg-[#0a0d15] px-5 py-4"
        >
          <div className="flex flex-col gap-1">
            {[
              { label: 'Services', route: 'home' as const, section: 'services' },
              { label: 'Work', route: 'home' as const, section: 'work' },
              { label: 'Process', route: 'home' as const, section: 'process' },
              { label: 'Client Portal', route: 'portal' as const },
              { label: 'Owner Website', route: 'owner' as const },
            ].map((item) => (
              <button
                key={item.label}
                type="button"
                onClick={() => handleLink(item.route, item.section)}
                className="w-full rounded-lg px-3 py-3 text-left text-sm font-medium text-[#d8def0] hover:bg-[#141928]"
              >
                {item.label}
              </button>
            ))}
            <button
              type="button"
              onClick={() => {
                setMobileOpen(false);
                onStartProject();
              }}
              className="brand-accent-gradient mt-2 w-full rounded-lg px-4 py-3 text-sm font-semibold text-white"
            >
              Start Project
            </button>
          </div>
        </nav>
      )}
    </header>
  );
}
