import { Link, useLocation } from 'react-router-dom';
import { Calendar } from 'lucide-react';
import { Logo } from '@/components/Logo';

interface NavbarProps {
  totalTorneios?: number | null;
}

export function Navbar({ totalTorneios }: NavbarProps) {
  const location = useLocation();
  const isHome = location.pathname === '/';

  return (
    <header className="fixed inset-x-0 top-0 z-50 border-b border-white/10 bg-[#0A0A0A]/80 backdrop-blur-md">
      <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-4 px-4 sm:h-16 sm:px-6 lg:px-8">
        <Link to="/" className="shrink-0">
          <Logo size="md" light />
        </Link>

        {isHome && (
          <nav
            className="hidden items-center gap-6 text-xs font-medium text-[#A1A1AA] lg:flex"
            aria-label="Seções"
          >
            <a href="#torneios" className="transition-colors hover:text-[#F8F7F4]">
              Calendário
            </a>
            <a href="#como-funciona" className="transition-colors hover:text-[#F8F7F4]">
              Como Funciona
            </a>
            <a href="#alertas" className="transition-colors hover:text-[#F8F7F4]">
              Radar de Alertas
            </a>
            <a href="#organizadores" className="transition-colors hover:text-[#F8F7F4]">
              Organizadores
            </a>
          </nav>
        )}

        <div className="flex items-center gap-2.5">
          {typeof totalTorneios === 'number' && totalTorneios > 0 && (
            <span className="hidden items-center gap-1.5 rounded-full border border-[#A3E635]/30 bg-[#A3E635]/10 px-3 py-1 font-mono text-[11px] font-semibold text-[#A3E635] sm:inline-flex">
              <span className="h-1.5 w-1.5 rounded-full bg-[#A3E635]" />
              {totalTorneios} etapas abertas
            </span>
          )}

          {isHome ? (
            <a
              href="#torneios"
              className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[#A3E635] px-4 text-xs font-bold text-[#0A0A0A] transition-colors hover:bg-[#84CC16] sm:text-sm"
            >
              <Calendar className="h-3.5 w-3.5" />
              Ver Torneios
            </a>
          ) : (
            <Link
              to="/"
              className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[#A3E635] px-4 text-xs font-bold text-[#0A0A0A] transition-colors hover:bg-[#84CC16] sm:text-sm"
            >
              <Calendar className="h-3.5 w-3.5" />
              Todos os Torneios
            </Link>
          )}
        </div>
      </div>
    </header>
  );
}
