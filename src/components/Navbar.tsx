import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Calendar, Menu, X } from 'lucide-react';
import { Logo } from '@/components/Logo';

interface NavbarProps {
  totalTorneios?: number | null;
}

const NAV_LINKS = [
  { href: '#torneios', label: 'Calendário' },
  { href: '#como-funciona', label: 'Como Funciona' },
  { href: '#alertas', label: 'Radar de Alertas' },
  { href: '#organizadores', label: 'Organizadores' },
];

export function Navbar({ totalTorneios }: NavbarProps) {
  const location = useLocation();
  const isHome = location.pathname === '/';
  const [menuAberto, setMenuAberto] = useState(false);

  useEffect(() => {
    if (!menuAberto) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuAberto(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [menuAberto]);

  return (
    <header className="fixed inset-x-0 top-0 z-50 border-b border-white/10 bg-[#0A0A0A]/85 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-3 px-4 sm:h-[72px] sm:px-6 lg:px-8">
        <Link to="/" className="shrink-0" onClick={() => setMenuAberto(false)}>
          <Logo size="md" light />
        </Link>

        {isHome && (
          <nav
            className="hidden items-center gap-7 text-sm font-medium text-[#D4D4D8] lg:flex"
            aria-label="Seções"
          >
            {NAV_LINKS.map((item) => (
              <a
                key={item.href}
                href={item.href}
                className="transition-colors hover:text-[#A3E635]"
              >
                {item.label}
              </a>
            ))}
          </nav>
        )}

        <div className="flex items-center gap-2.5 sm:gap-3">
          {typeof totalTorneios === 'number' && totalTorneios > 0 && (
            <span className="hidden items-center gap-2 rounded-full border border-[#A3E635]/30 bg-[#A3E635]/10 px-3.5 py-1.5 font-mono text-xs font-semibold text-[#A3E635] md:inline-flex">
              <span className="h-2 w-2 rounded-full bg-[#A3E635]" />
              {totalTorneios} etapas abertas
            </span>
          )}

          {isHome ? (
            <a
              href="#torneios"
              className="inline-flex h-10 items-center gap-2 rounded-full bg-[#A3E635] px-4 text-sm font-bold text-[#0A0A0A] transition-colors hover:bg-[#84CC16] sm:px-5"
            >
              <Calendar className="h-4 w-4 shrink-0" />
              <span className="hidden xs:inline sm:inline">Ver Torneios</span>
              <span className="sm:hidden">Torneios</span>
            </a>
          ) : (
            <Link
              to="/"
              className="inline-flex h-10 items-center gap-2 rounded-full bg-[#A3E635] px-4 text-sm font-bold text-[#0A0A0A] transition-colors hover:bg-[#84CC16] sm:px-5"
            >
              <Calendar className="h-4 w-4 shrink-0" />
              Todos os Torneios
            </Link>
          )}

          {isHome && (
            <button
              type="button"
              onClick={() => setMenuAberto((prev) => !prev)}
              aria-expanded={menuAberto}
              aria-label={menuAberto ? 'Fechar menu' : 'Abrir menu de navegação'}
              className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-white/15 bg-white/5 text-[#F8F7F4] transition-colors hover:border-[#A3E635]/50 hover:text-[#A3E635] lg:hidden cursor-pointer"
            >
              {menuAberto ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          )}
        </div>
      </div>

      {/* Menu responsivo para celular e tablet */}
      {isHome && menuAberto && (
        <nav
          aria-label="Navegação móvel"
          className="border-t border-white/10 bg-[#0A0A0A]/98 px-4 py-4 backdrop-blur-xl lg:hidden"
        >
          <div className="mx-auto flex max-w-7xl flex-col gap-1">
            {NAV_LINKS.map((item) => (
              <a
                key={item.href}
                href={item.href}
                onClick={() => setMenuAberto(false)}
                className="flex min-h-[44px] items-center rounded-xl px-3.5 text-base font-semibold text-[#F8F7F4] transition-colors hover:bg-white/8 hover:text-[#A3E635]"
              >
                {item.label}
              </a>
            ))}
          </div>
        </nav>
      )}
    </header>
  );
}
