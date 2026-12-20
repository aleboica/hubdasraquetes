import { ArrowRight, HeartHandshake, Send, Trophy } from 'lucide-react';
import { cn } from '@/lib/utils';

interface QuemSomosSectionProps {
  isDark?: boolean;
  onEnviarTorneio?: () => void;
}

export function QuemSomosSection({ isDark = false, onEnviarTorneio }: QuemSomosSectionProps) {
  return (
    <section
      id="quem-somos"
      className={cn(
        'relative z-10 border-t px-4 py-16 sm:px-6 sm:py-20 lg:px-8',
        isDark
          ? 'border-white/10 bg-[#0A0A0A] text-[#F8F7F4]'
          : 'border-zinc-200 bg-[#F8F9FA] text-[#111111]'
      )}
    >
      <div className="mx-auto max-w-7xl">
        <div className="grid gap-10 lg:grid-cols-12 lg:items-center">
          <div className="lg:col-span-7 space-y-5">
            <span
              className={cn(
                'inline-flex items-center gap-2 rounded-full border px-3.5 py-1 font-mono text-xs font-semibold uppercase tracking-wider',
                isDark
                  ? 'border-[#A3E635]/35 bg-[#A3E635]/10 text-[#A3E635]'
                  : 'border-zinc-300 bg-white text-[#111111]'
              )}
            >
              <HeartHandshake className="h-3.5 w-3.5 text-[#A3E635]" />
              Quem Somos
            </span>

            <h2 className="font-display text-3xl font-bold tracking-tight sm:text-4xl">
              Hub das Raquetes: todos os torneios de raquete em um só lugar.
            </h2>

            <p
              className={cn(
                'text-base leading-relaxed sm:text-lg',
                isDark ? 'text-[#D4D4D8]' : 'text-zinc-700'
              )}
            >
              O <strong>Hub das Raquetes</strong> nasceu da rotina real de quem
              joga Beach Tennis, Tênis, Padel e Pickleball e cansou de procurar etapas espalhadas em
              dezenas de lugares diferentes — LetzPlay, OTicket Play, Tênis Integrado, Grippo,
              RankedIn, Sympla, Ticket Sports, Tournify e federações estaduais.
            </p>

            <p
              className={cn(
                'text-base leading-relaxed',
                isDark ? 'text-[#A1A1AA]' : 'text-zinc-600'
              )}
            >
              Nosso objetivo é simples: ser um calendário <strong>100% gratuito</strong> para
              atletas encontrarem torneios por cidade, data, categoria e formato, fecharem dupla
              mais rápido pelo WhatsApp, e um canal aberto e gratuito para arenas e organizadores
              divulgarem suas etapas.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-2">
              {onEnviarTorneio ? (
                <button
                  type="button"
                  onClick={onEnviarTorneio}
                  className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#111111] px-5 py-2.5 text-sm font-bold text-[#A3E635] transition-colors hover:bg-zinc-800 cursor-pointer"
                >
                  <Send className="h-4 w-4" />
                  Enviar ou corrigir um torneio
                  <ArrowRight className="h-4 w-4" />
                </button>
              ) : (
                <a
                  href="#organizadores"
                  className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#111111] px-5 py-2.5 text-sm font-bold text-[#A3E635] transition-colors hover:bg-zinc-800"
                >
                  <Send className="h-4 w-4" />
                  Enviar ou corrigir um torneio
                  <ArrowRight className="h-4 w-4" />
                </a>
              )}
            </div>
          </div>

          <div className="lg:col-span-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-1">
            <div
              className={cn(
                'rounded-2xl border p-6',
                isDark
                  ? 'border-white/10 bg-[#18181B]'
                  : 'border-zinc-200 bg-white shadow-sm'
              )}
            >
              <div className="mb-3 inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[#A3E635] text-[#111111]">
                <Trophy className="h-5 w-5" />
              </div>
              <h3 className="text-lg font-bold">Para Atletas</h3>
              <p className={cn('mt-1.5 text-sm', isDark ? 'text-[#A1A1AA]' : 'text-zinc-600')}>
                Busca rápida sob o sol na quadra, filtros por formato (Simples, Duplas, Mista,
                Super 8, Rei/Rainha da Praia) e convite direto para sua dupla.
              </p>
            </div>

            <div
              className={cn(
                'rounded-2xl border p-6',
                isDark
                  ? 'border-white/10 bg-[#18181B]'
                  : 'border-zinc-200 bg-white shadow-sm'
              )}
            >
              <div className="mb-3 inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[#111111] text-[#A3E635]">
                <HeartHandshake className="h-5 w-5" />
              </div>
              <h3 className="text-lg font-bold">Para Arenas e Organizadores</h3>
              <p className={cn('mt-1.5 text-sm', isDark ? 'text-[#A1A1AA]' : 'text-zinc-600')}>
                Divulgação gratuita de etapas e links oficiais de inscrição, conectando sua arena a
                atletas de todo o Brasil.
              </p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
