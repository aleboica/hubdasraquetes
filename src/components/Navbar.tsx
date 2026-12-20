import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Calendar, Menu, Moon, Plus, Sun, X } from 'lucide-react';
import { Logo } from '@/components/Logo';
import { cn } from '@/lib/utils';

interface NavbarProps {
  totalTorneios?: number | null;
  ultimaAtualizacao?: string | null;
  isDark?: boolean;
  onToggleTheme?: () => void;
  onEnviarTorneio?: () => void;
}

const NAV_LINKS = [
  { href: '#torneios', label: 'Calendário' },
  { href: '#como-funciona', label: 'Como Funciona' },
  { href: '#alertas', label: 'Radar de Alertas' },
  { href: '#organizadores', label: 'Organizadores' },
  { href: '#quem-somos', label: 'Quem Somos' },
];

export function Navbar({
  totalTorneios,
  ultimaAtualizacao,
  isDark = false,
  onToggleTheme,
  onEnviarTorneio,
}: NavbarProps) {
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
    <header
      className={cn(
        'fixed inset-x-0 top-0 z-50 border-b backdrop-blur-md transition-colors',
        isDark
          ? 'border-white/10 bg-[#0A0A0A]/90 text-[#F8F7F4]'
          : 'border-zinc-200 bg-white/95 text-[#111111]'
      )}
    >
      <div className="mx-auto flex h-20 max-w-7xl items-center justify-between gap-3 px-4 sm:h-[84px] sm:px-6 lg:px-8">
        <Link to="/" className="shrink-0" onClick={() => setMenuAberto(false)}>
          <Logo size="lg" light={isDark} />
        </Link>

        {isHome && (
          <nav
            className={cn(
              'hidden items-center gap-6 text-sm font-medium lg:flex',
              isDark ? 'text-[#D4D4D8]' : 'text-zinc-700'
            )}
            aria-label="Seções"
          >
            {NAV_LINKS.map((item) => (
              <a
                key={item.href}
                href={item.href}
                className={cn(
                  'transition-colors',
                  isDark ? 'hover:text-[#A3E635]' : 'hover:text-[#111111] hover:underline'
                )}
              >
                {item.label}
              </a>
            ))}
          </nav>
        )}

        <div className="flex items-center gap-2 sm:gap-2.5">
          {onToggleTheme && (
            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={isDark ? 'Ativar modo claro' : 'Ativar modo escuro'}
              title={isDark ? 'Modo Claro' : 'Modo Escuro'}
              className={cn(
                'inline-flex h-10 w-10 items-center justify-center rounded-xl border transition-colors cursor-pointer',
                isDark
                  ? 'border-white/15 bg-white/5 text-[#F8F7F4] hover:border-[#A3E635]/50 hover:text-[#A3E635]'
                  : 'border-zinc-200 bg-zinc-100 text-[#111111] hover:bg-zinc-200'
              )}
            >
              {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
          )}
          {typeof totalTorneios === 'number' && totalTorneios > 0 && (
            <span className="hidden items-center gap-2 rounded-full border border-[#A3E635]/30 bg-[#A3E635]/10 px-3.5 py-1.5 font-mono text-xs font-semibold text-[#A3E635] md:inline-flex">
              <span className="h-2 w-2 rounded-full bg-[#A3E635]" />
              {totalTorneios} etapas abertas
            </span>
          )}

          {onEnviarTorneio && (
            <button
              type="button"
              onClick={onEnviarTorneio}
              className="hidden h-10 items-center gap-1.5 rounded-full bg-[#A3E635] px-4 text-xs font-bold text-[#0A0A0A] transition-colors hover:bg-[#84CC16] sm:inline-flex cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              Enviar torneio
            </button>
          )}

          {isHome ? (
            <span
              className={cn(
                'hidden h-10 items-center rounded-full border px-3.5 font-mono text-[11px] font-semibold xl:inline-flex',
                isDark
                  ? 'border-white/15 bg-white/5 text-[#D4D4D8]'
                  : 'border-zinc-200 bg-zinc-100 text-[#111111]'
              )}
            >
              Atualizado em{' '}
              {ultimaAtualizacao ||
                new Intl.DateTimeFormat('pt-BR', {
                  timeZone: 'America/Sao_Paulo',
                  day: '2-digit',
                  month: '2-digit',
                  year: 'numeric',
                }).format(new Date())}
            </span>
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
            {onEnviarTorneio && (
              <button
                type="button"
                onClick={() => {
                  setMenuAberto(false);
                  onEnviarTorneio();
                }}
                className="mt-2 flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#A3E635] px-4 text-sm font-bold text-[#0A0A0A] cursor-pointer"
              >
                <Plus className="h-4 w-4" />
                Enviar torneio (30s)
              </button>
            )}
          </div>
        </nav>
      )}
    </header>
  );
}
