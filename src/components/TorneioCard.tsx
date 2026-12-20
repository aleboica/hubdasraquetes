import type { MouseEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Calendar,
  ExternalLink,
  Eye,
  MapPin,
  MessageCircle,
  PencilLine,
  Tag,
  Trophy,
} from 'lucide-react';
import type { Torneio } from '@/types/database';
import { ESPORTE_ESTILOS } from '@/lib/constants';
import {
  buildWhatsAppShareUrl,
  formatCalendarBadge,
  getDaysUntil,
  trackInscricaoClick,
  trackWhatsAppShare,
} from '@/lib/torneios';
import { cn, sanitizeExternalUrl } from '@/lib/utils';
import {
  formatPlatformDisplayBadge,
  isNonAutoReadableTournament,
} from '@/services/ingestion';

interface TorneioCardProps {
  torneio: Torneio;
  previewMode?: boolean;
  onQuickView?: (torneio: Torneio) => void;
  onRequestUpdate?: (torneio: Torneio) => void;
  isDark?: boolean;
}

function formatDataBR(iso: string | null | undefined): string {
  if (!iso) return '';
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return '';
  return `${m[3]}/${m[2]}/${m[1]}`;
}

function formatCategoriaPill(cat: string): string {
  const clean = cat.trim();
  if (/^[A-D]$/i.test(clean)) return `Cat. ${clean.toUpperCase()}`;
  return clean;
}

export function TorneioCard({
  torneio,
  previewMode = false,
  onQuickView,
  onRequestUpdate,
  isDark = false,
}: TorneioCardProps) {
  const estilo = ESPORTE_ESTILOS[torneio.esporte] ?? ESPORTE_ESTILOS['Beach Tennis'];
  const safeInscricaoUrl = sanitizeExternalUrl(torneio.link_inscricao);
  const whatsAppUrl = buildWhatsAppShareUrl(torneio);
  const platformLabel = formatPlatformDisplayBadge(torneio.plataforma_origem);
  const permiteCorrecaoRapida = isNonAutoReadableTournament(torneio);

  const dataFimRef = torneio.data_fim || torneio.data_inicio;
  const dataFimBR = formatDataBR(dataFimRef);
  const calBadge = dataFimRef
    ? formatCalendarBadge(dataFimRef, dataFimRef)
    : { dias: '--', mes: 'TBD' };

  const daysUntilStart = torneio.data_inicio ? getDaysUntil(torneio.data_inicio) : 99;
  const daysUntilDeadline = torneio.prazo_inscricao
    ? getDaysUntil(torneio.prazo_inscricao)
    : 99;
  const isUltimasVagas =
    (daysUntilDeadline >= 0 && daysUntilDeadline <= 3) ||
    (daysUntilStart >= 0 && daysUntilStart <= 5);

  const categoriasVisiveis = (torneio.categorias ?? []).slice(0, 4);
  const categoriasExtras = Math.max(0, (torneio.categorias?.length ?? 0) - 4);
  const formatosVisiveis = (torneio.modalidades ?? []).slice(0, 3);

  function handleMouseMove(e: MouseEvent<HTMLElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * 100;
    const y = ((e.clientY - rect.top) / rect.height) * 100;
    e.currentTarget.style.setProperty('--mx', `${x.toFixed(1)}%`);
    e.currentTarget.style.setProperty('--my', `${y.toFixed(1)}%`);
  }

  return (
    <article
      onMouseMove={handleMouseMove}
      className={cn(
        'spotlight-card group flex h-full flex-col overflow-hidden rounded-2xl border border-white/10 bg-[#141417] text-[#F8F7F4] shadow-lg transition-all duration-200 hover:-translate-y-1 hover:bg-[#1B1B1F] hover:shadow-2xl',
        isUltimasVagas && 'ring-1 ring-amber-400/50'
      )}
    >
      {/* Corpo principal */}
      <div className="relative z-10 flex flex-1 flex-col p-5 sm:p-6">
        {/* Linha superior: Modalidade + Status de Vagas */}
        <div className="mb-4 flex items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={cn(
                'inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold',
                isDark
                  ? 'border-white/12 bg-white/6 text-[#F8F7F4]'
                  : 'border-zinc-200 bg-zinc-100 text-[#111111]'
              )}
            >
              <span className={cn('h-2 w-2 rounded-full', estilo.dot)} />
              {torneio.esporte}
            </span>

            {isUltimasVagas ? (
              <span
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold',
                  isDark
                    ? 'border-amber-400/35 bg-amber-500/15 text-amber-200'
                    : 'border-amber-300 bg-amber-100 text-amber-900'
                )}
              >
                <span className="h-2 w-2 animate-pulse rounded-full bg-amber-500" />
                Encerrando
              </span>
            ) : (
              <span
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold',
                  isDark
                    ? 'border-[#A3E635]/35 bg-[#A3E635]/12 text-[#A3E635]'
                    : 'border-[#111111]/15 bg-[#A3E635]/25 text-[#111111]'
                )}
              >
                <span className="h-2 w-2 rounded-full bg-[#111111]" />
                Inscrições Abertas
              </span>
            )}
          </div>

          {!previewMode && onQuickView && (
            <button
              type="button"
              onClick={() => onQuickView(torneio)}
              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-white/10 bg-white/5 text-[#A1A1AA] transition-colors hover:border-[#A3E635]/50 hover:bg-[#A3E635]/15 hover:text-[#A3E635] cursor-pointer"
              title="Prévia rápida do torneio"
              aria-label="Abrir prévia rápida do torneio"
            >
              <Eye className="h-4 w-4" />
            </button>
          )}
        </div>

        {/* Data + Título + Arena/Cidade */}
        <div className="flex items-start gap-4">
          <div className="flex w-16 shrink-0 flex-col items-center justify-center rounded-xl border border-white/12 bg-[#0A0A0A] px-2 py-2.5 text-center">
            <span className="font-display text-base font-bold leading-none tracking-tight text-[#A3E635]">
              {calBadge.dias}
            </span>
            <span className="mt-1 font-mono text-xs font-semibold tracking-wider text-[#A1A1AA] uppercase">
              {calBadge.mes}
            </span>
          </div>

          <div className="min-w-0 flex-1">
            {previewMode ? (
              <h3 className="text-base font-bold leading-snug text-[#F8F7F4] sm:text-lg">
                {torneio.titulo}
              </h3>
            ) : onQuickView ? (
              <button
                type="button"
                onClick={() => onQuickView(torneio)}
                className="block text-left cursor-pointer"
              >
                <h3 className="text-base font-bold leading-snug text-[#F8F7F4] transition-colors group-hover:text-[#A3E635] sm:text-lg">
                  {torneio.titulo}
                </h3>
              </button>
            ) : (
              <Link to={`/torneio/${torneio.id}`} className="block">
                <h3 className="text-base font-bold leading-snug text-[#F8F7F4] transition-colors group-hover:text-[#A3E635] sm:text-lg">
                  {torneio.titulo}
                </h3>
              </Link>
            )}

            <p className="mt-2 flex items-start gap-1.5 text-sm text-[#A1A1AA]">
              <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[#A3E635]/85" />
              <span className="line-clamp-2">
                <strong className="font-medium text-[#E4E4E7]">{torneio.local_nome}</strong>
                {torneio.cidade ? ` · ${torneio.cidade} - ${torneio.estado}` : ''}
              </span>
            </p>

            {dataFimBR && (
              <p className="mt-1.5 inline-flex items-center gap-1.5 font-mono text-xs font-semibold text-[#A3E635]">
                <Calendar className="h-3.5 w-3.5 shrink-0 text-[#A3E635]" />
                <span>DATA: {dataFimBR}</span>
              </p>
            )}
          </div>
        </div>

        {/* Formatos & Categorias */}
        {(formatosVisiveis.length > 0 || categoriasVisiveis.length > 0) && (
          <div className="mt-4 flex flex-wrap gap-1.5">
            {formatosVisiveis.map((fmt) => (
              <span
                key={fmt}
                className={cn(
                  'rounded-md px-2.5 py-1 text-xs font-semibold',
                  isDark
                    ? 'border border-[#A3E635]/30 bg-[#A3E635]/12 text-[#A3E635]'
                    : 'bg-[#111111] text-[#A3E635]'
                )}
              >
                {fmt}
              </span>
            ))}
            {categoriasVisiveis.map((cat) => (
              <span
                key={cat}
                className={cn(
                  'rounded-md border px-2.5 py-1 text-xs font-medium',
                  isDark
                    ? 'border-white/10 bg-white/[0.04] text-[#D4D4D8]'
                    : 'border-zinc-200 bg-zinc-100 text-zinc-800'
                )}
              >
                {formatCategoriaPill(cat)}
              </span>
            ))}
            {categoriasExtras > 0 && (
              <span
                className={cn(
                  'rounded-md border px-2.5 py-1 text-xs font-medium',
                  isDark
                    ? 'border-white/10 bg-white/[0.03] text-[#A1A1AA]'
                    : 'border-zinc-200 bg-zinc-50 text-zinc-600'
                )}
              >
                +{categoriasExtras}
              </span>
            )}
          </div>
        )}

        {/* Valor & Premiação */}
        {(torneio.valor_inscricao || torneio.premiacao) && (
          <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-sm text-[#A1A1AA]">
            {torneio.valor_inscricao && (
              <span className="inline-flex items-center gap-1.5 font-semibold text-[#F8F7F4]">
                <Tag className="h-4 w-4 text-[#A3E635]" />
                {torneio.valor_inscricao}
              </span>
            )}
            {torneio.premiacao && (
              <span className="inline-flex items-center gap-1.5 font-medium text-[#D4D4D8]">
                <Trophy className="h-4 w-4 text-[#A1A1AA]" />
                <span className="line-clamp-1">{torneio.premiacao}</span>
              </span>
            )}
          </div>
        )}
      </div>

      {/* Rodapé do Card */}
      <div className="relative z-10 mt-auto border-t border-white/10 bg-[#0A0A0A]/80 px-5 py-4">
        <div className="mb-3 flex items-center justify-between gap-2 text-xs">
          <span className="inline-flex items-center gap-1.5 truncate rounded-full border border-white/12 bg-white/[0.04] px-2.5 py-0.5 font-mono text-[11px] font-medium text-[#D4D4D8]">
            Via <strong className="font-semibold text-[#A3E635]">{platformLabel}</strong>
          </span>

          {!previewMode && permiteCorrecaoRapida && onRequestUpdate && (
            <button
              type="button"
              onClick={() => onRequestUpdate(torneio)}
              title="Atualizar informações deste torneio"
              className="inline-flex shrink-0 items-center gap-1 text-[11px] font-medium text-[#A1A1AA] transition-colors hover:text-[#A3E635] cursor-pointer"
            >
              <PencilLine className="h-3 w-3" />
              Atualizar info
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <a
            href={whatsAppUrl}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => {
              if (!previewMode) void trackWhatsAppShare(torneio.id);
            }}
            className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 text-sm font-semibold text-[#F8F7F4] transition-colors hover:border-white/30 hover:bg-white/10"
          >
            <MessageCircle className="h-4 w-4 shrink-0 text-[#A3E635]" />
            <span className="truncate">Chamar Dupla</span>
          </a>

          {previewMode ? (
            <span className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-[#A3E635] px-3 text-sm font-bold text-[#0A0A0A]">
              <span className="truncate">Inscrever-se</span>
              <ExternalLink className="h-4 w-4 shrink-0" />
            </span>
          ) : safeInscricaoUrl ? (
            <a
              href={safeInscricaoUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => void trackInscricaoClick(torneio.id)}
              className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-[#A3E635] px-3 text-sm font-bold text-[#0A0A0A] transition-colors hover:bg-[#84CC16]"
            >
              <span className="truncate">Inscrever-se</span>
              <ExternalLink className="h-4 w-4 shrink-0" />
            </a>
          ) : (
            <Link
              to={`/torneio/${torneio.id}`}
              className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-[#A3E635] px-3 text-sm font-bold text-[#0A0A0A] transition-colors hover:bg-[#84CC16]"
            >
              <span className="truncate">Ver informações</span>
              <ArrowRight className="h-4 w-4 shrink-0" />
            </Link>
          )}
        </div>
      </div>
    </article>
  );
}
