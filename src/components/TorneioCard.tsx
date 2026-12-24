import type { MouseEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Calendar,
  ExternalLink,
  Eye,
  MapPin,
  MessageCircle,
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
import { fotoDoTorneio } from '@/lib/fotos-esporte';

interface TorneioCardProps {
  torneio: Torneio;
  previewMode?: boolean;
  onQuickView?: (torneio: Torneio) => void;
  onRequestUpdate?: (torneio: Torneio) => void;
  isDark?: boolean;
  /** Foto calculada pela lista (banco por estado, sem repetir vizinhos). */
  fotoSrc?: string;
}

function formatDataBR(iso: string | null | undefined): string {
  if (!iso) return '';
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return '';
  return `${m[3]}/${m[2]}/${m[1]}`;
}

/**
 * Período curto o bastante para caber numa linha só no celular:
 * mesmo mês/ano "18 a 20/12/2026", mesmo ano "28/11 a 02/12/2026",
 * anos diferentes mantém as duas datas completas.
 */
function formatPeriodoBR(
  inicioIso: string | null | undefined,
  fimIso: string | null | undefined
): string {
  const ini = inicioIso?.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!ini) return formatDataBR(fimIso);
  const fim = fimIso?.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!fim || (fim[1] === ini[1] && fim[2] === ini[2] && fim[3] === ini[3])) {
    return formatDataBR(inicioIso);
  }
  if (fim[1] === ini[1] && fim[2] === ini[2]) {
    return `${ini[3]} a ${fim[3]}/${fim[2]}/${fim[1]}`;
  }
  if (fim[1] === ini[1]) {
    return `${ini[3]}/${ini[2]} a ${fim[3]}/${fim[2]}/${fim[1]}`;
  }
  return `${formatDataBR(inicioIso)} a ${formatDataBR(fimIso)}`;
}

/** Normaliza para comparar "Catanduva - SP" com cidade/UF sem acento/caixa. */
function normalizarLocal(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[-–—,/]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Linha de local sem duplicar a cidade: alguns registros trazem
 * local_nome já como "Cidade - UF" (ou só a cidade), e acrescentar
 * " · Cidade - UF" repetia. Arena de verdade mantém "Arena · Cidade - UF".
 */
function montarLinhaLocal(torneio: Torneio): { principal: string; complemento: string } {
  const localBruto = (torneio.local_nome ?? '').trim();
  // Nome interno de coleta (ex.: "Hub jasports") não é arena: não exibir.
  const local =
    /^brasil(\s*[-/]\s*[a-z]{2})?$/i.test(localBruto) || /^hub\s+[a-z0-9_-]+$/i.test(localBruto)
      ? ''
      : localBruto;
  // Algumas fontes (ex.: COBRAPA) gravam cidade genérica "Brasil"
  // quando não sabem a cidade: não mostrar "Brasil - PR". Sem cidade
  // real, vale o local/arena; sem local, só a UF. Não inventar cidade.
  const cidadeReal =
    torneio.cidade && normalizarLocal(torneio.cidade) !== 'brasil' ? torneio.cidade : '';
  const cidadeUf = cidadeReal
    ? `${cidadeReal}${torneio.estado ? ` - ${torneio.estado}` : ''}`
    : (torneio.estado ?? '');
  if (!local) return { principal: cidadeUf, complemento: '' };
  if (!cidadeUf) return { principal: local, complemento: '' };

  const localNorm = normalizarLocal(local);
  const cidadeUfNorm = normalizarLocal(cidadeUf);
  const cidadeNorm = normalizarLocal(cidadeReal);
  if (localNorm === cidadeUfNorm || localNorm === cidadeNorm) {
    return { principal: cidadeUf, complemento: '' };
  }
  if (localNorm.endsWith(` ${cidadeUfNorm}`)) {
    return { principal: local, complemento: '' };
  }
  return { principal: local, complemento: ` · ${cidadeUf}` };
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
  isDark = false,
  fotoSrc,
}: TorneioCardProps) {
  const estilo = ESPORTE_ESTILOS[torneio.esporte] ?? ESPORTE_ESTILOS['Beach Tennis'];
  const safeInscricaoUrl = sanitizeExternalUrl(torneio.link_inscricao);
  const whatsAppUrl = buildWhatsAppShareUrl(torneio);

  const dataFimRef = torneio.data_fim || torneio.data_inicio;
  const dataFimBR = formatDataBR(dataFimRef);
  const periodoBR = formatPeriodoBR(torneio.data_inicio, torneio.data_fim);
  const linhaLocal = montarLinhaLocal(torneio);
  const calBadge = torneio.data_inicio
    ? formatCalendarBadge(torneio.data_inicio, torneio.data_fim)
    : { dias: '--', mes: 'TBD' };

  const daysUntilStart = torneio.data_inicio ? getDaysUntil(torneio.data_inicio) : 99;
  const daysUntilDeadline = torneio.prazo_inscricao
    ? getDaysUntil(torneio.prazo_inscricao)
    : 99;
  const isUltimasVagas =
    (daysUntilDeadline >= 0 && daysUntilDeadline <= 3) ||
    (daysUntilStart >= 0 && daysUntilStart <= 5);

  // Até duas linhas de chips no card: formatos + categorias. A seleção
  // simula a quebra de linha com largura conservadora (a do card mais
  // estreito da grade) já contando o chip "+N", para ele nunca cair
  // numa terceira linha nem ficar cortado na borda.
  const chips = [
    ...(torneio.modalidades ?? []).map((fmt) => ({ rotulo: fmt, formato: true })),
    ...(torneio.categorias ?? []).map((cat) => ({
      rotulo: formatCategoriaPill(cat),
      formato: false,
    })),
  ];
  const LARGURA_CHIPS = 228;
  const larguraChip = (rotulo: string) => rotulo.length * 6.8 + 24;
  const cabeEmDuasLinhas = (rotulos: string[]) => {
    let linhas = 1;
    let usado = 0;
    for (const rotulo of rotulos) {
      const largura = Math.min(larguraChip(rotulo), LARGURA_CHIPS);
      if (usado > 0 && usado + 6 + largura > LARGURA_CHIPS) {
        linhas += 1;
        usado = largura;
      } else {
        usado += (usado > 0 ? 6 : 0) + largura;
      }
      if (linhas > 2) return false;
    }
    return true;
  };
  let totalVisiveis = Math.min(chips.length, 6);
  while (totalVisiveis > 1) {
    const extras = chips.length - totalVisiveis;
    const rotulos = chips.slice(0, totalVisiveis).map((chip) => chip.rotulo);
    if (extras > 0) rotulos.push(`+${extras}`);
    if (cabeEmDuasLinhas(rotulos)) break;
    totalVisiveis -= 1;
  }
  const chipsVisiveis = chips.slice(0, totalVisiveis);
  const chipsExtras = Math.max(0, chips.length - chipsVisiveis.length);

  function handleMouseMove(e: MouseEvent<HTMLElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * 100;
    const y = ((e.clientY - rect.top) / rect.height) * 100;
    e.currentTarget.style.setProperty('--mx', `${x.toFixed(1)}%`);
    e.currentTarget.style.setProperty('--my', `${y.toFixed(1)}%`);
  }

  return (
    <article
      data-card-3d
      onMouseMove={handleMouseMove}
      className={cn(
        'spotlight-card group relative flex h-full flex-col rounded-2xl border bg-[#141417] text-[#F8F7F4] shadow-lg transition-colors duration-200 hover:bg-[#1B1B1F]',
        isDark ? 'border-[#A3E635]/25' : 'border-[#3E7C0F]/30',
        isUltimasVagas && 'ring-1 ring-amber-400/50'
      )}
    >
      {/* Foto da modalidade (direção B) */}
      <div className="card-foto-3d tema-fixo-escuro relative h-24 shrink-0 overflow-hidden rounded-t-2xl bg-gradient-to-br from-[#1B2A12] to-[#0A0A0A] sm:h-28">
        <img
          src={fotoSrc ?? fotoDoTorneio(torneio)}
          alt=""
          loading="lazy"
          className="absolute inset-0 h-full w-full object-cover object-center transition-transform duration-300 group-hover:scale-105"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/10 to-transparent" />
        <span className="card-selo-esporte absolute bottom-2.5 left-4 inline-flex items-center gap-1.5 rounded-full bg-black/55 px-3 py-1 text-xs font-bold text-white backdrop-blur-sm">
          <span className={cn('h-2 w-2 rounded-full', estilo.dot)} />
          {torneio.esporte}
        </span>
        <span className={`card-selo-data absolute right-4 bottom-2.5 rounded-full bg-[#A3E635] ${isUltimasVagas ? 'card-selo-data--perto' : ''} px-2.5 py-1 font-mono text-[11px] font-bold tracking-wide text-[#0A0A0A] uppercase`}>
          {calBadge.dias} {calBadge.mes}
        </span>
      </div>

      {/* Corpo principal */}
      <div className="card-corpo-3d relative z-10 flex flex-1 flex-col p-4">
        {/* Linha superior: Status de Vagas */}
        <div className="mb-3 flex items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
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
          <div
            className={cn(
              'card-data-3d flex w-[68px] shrink-0 flex-col items-center justify-center rounded-2xl border-2 px-2 py-2 text-center',
              isDark
                ? 'border-[#A3E635]/40 bg-[#A3E635]/10'
                : 'border-[#3E7C0F]/35 bg-[#A3E635]/20'
            )}
          >
            <span
              className={cn(
                'font-display leading-none font-bold tracking-tight tabular-nums',
                calBadge.dias.length > 2 ? 'text-[19px]' : 'text-[26px]',
                isDark ? 'text-[#A3E635]' : 'text-[#2F5D0B]'
              )}
            >
              {calBadge.dias}
            </span>
            <span
              className={cn(
                'mt-1.5 font-mono text-xs font-bold tracking-[0.18em] uppercase',
                isDark ? 'text-[#D9F99D]' : 'text-[#3E7C0F]'
              )}
            >
              {calBadge.mes}
            </span>
          </div>

          <div className="min-w-0 flex-1">
            {previewMode ? (
              <h3 className="card-titulo-3d line-clamp-2 text-base font-bold leading-snug text-[#F8F7F4] sm:text-lg">
                {torneio.titulo}
              </h3>
            ) : onQuickView ? (
              <button
                type="button"
                onClick={() => onQuickView(torneio)}
                className="block text-left cursor-pointer"
              >
                <h3 className="card-titulo-3d line-clamp-2 text-base font-bold leading-snug text-[#F8F7F4] transition-colors group-hover:text-[#A3E635] sm:text-lg">
                  {torneio.titulo}
                </h3>
              </button>
            ) : (
              <Link to={`/torneio/${torneio.id}`} className="block">
                <h3 className="card-titulo-3d line-clamp-2 text-base font-bold leading-snug text-[#F8F7F4] transition-colors group-hover:text-[#A3E635] sm:text-lg">
                  {torneio.titulo}
                </h3>
              </Link>
            )}

            <p className="mt-1.5 flex items-start gap-1.5 text-sm text-[#A1A1AA]">
              <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[#A3E635]/85" />
              <span className="line-clamp-1">
                <strong className="font-medium text-[#E4E4E7]">{linhaLocal.principal}</strong>
                {linhaLocal.complemento}
              </span>
            </p>

            {dataFimBR && periodoBR && (
              <p className="mt-1.5 inline-flex items-center gap-1.5 font-mono text-[11px] font-semibold whitespace-nowrap text-[#A3E635] sm:text-xs">
                <Calendar className="h-3.5 w-3.5 shrink-0 text-[#A3E635]" />
                <span>DATA: {periodoBR}</span>
              </p>
            )}
          </div>
        </div>

        {/* Formatos & Categorias: até duas linhas, resto vira chip "+N".
            Altura reservada de duas linhas para os cards da grade
            ficarem alinhados sem espaço morto grande. */}
        {chipsVisiveis.length > 0 && (
          <div className="card-cats-3d mt-3 flex h-[54px] flex-wrap content-start items-start gap-1.5">
            {chipsVisiveis.map((chip) => (
              <span
                key={`${chip.formato ? 'fmt' : 'cat'}-${chip.rotulo}`}
                className={cn(
                  'max-w-full truncate rounded-md px-2.5 py-1 text-xs whitespace-nowrap',
                  chip.formato
                    ? cn(
                        'font-semibold',
                        isDark
                          ? 'border border-[#A3E635]/30 bg-[#A3E635]/12 text-[#A3E635]'
                          : 'bg-[#111111] text-[#A3E635]'
                      )
                    : cn(
                        'border font-medium',
                        isDark
                          ? 'border-white/10 bg-white/[0.04] text-[#D4D4D8]'
                          : 'border-zinc-200 bg-zinc-100 text-zinc-800'
                      )
                )}
              >
                {chip.rotulo}
              </span>
            ))}
            {chipsExtras > 0 && (
              <span
                title={`Mais ${chipsExtras} categorias/formatos na página do torneio`}
                className={cn(
                  'shrink-0 rounded-md border px-2.5 py-1 text-xs font-semibold whitespace-nowrap',
                  isDark
                    ? 'border-white/10 bg-white/[0.03] text-[#A1A1AA]'
                    : 'border-zinc-200 bg-zinc-50 text-zinc-600'
                )}
              >
                +{chipsExtras}
              </span>
            )}
          </div>
        )}
      </div>

      {/* Rodapé do Card */}
      <div className="card-rodape-3d relative z-10 mt-auto rounded-b-2xl border-t border-white/10 bg-[#0A0A0A]/80 px-4 py-3">

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <a
            href={whatsAppUrl}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => {
              if (!previewMode) void trackWhatsAppShare(torneio.id);
            }}
            className={cn('inline-flex min-h-[44px] items-center justify-center gap-1 rounded-xl border-2 px-1 text-[13px] font-bold whitespace-nowrap xl:text-sm transition-colors', isDark ? 'border-[#A3E635]/50 bg-[#A3E635]/10 text-[#F8F7F4] hover:bg-[#A3E635]/20' : 'border-[#3E7C0F]/45 bg-[#A3E635]/15 text-[#10231B] hover:bg-[#A3E635]/25')}
          >
            <MessageCircle className="h-3.5 w-3.5 shrink-0 text-[#A3E635]" />
            <span>Chamar Dupla</span>
          </a>

          {previewMode ? (
            <span className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-[#A3E635] shadow-[0_6px_18px_rgba(163,230,53,0.35)] px-2 text-[13px] font-bold whitespace-nowrap xl:text-sm text-[#0A0A0A]">
              <span>Inscrever-se</span>
              <ExternalLink className="h-4 w-4 shrink-0" />
            </span>
          ) : safeInscricaoUrl ? (
            <a
              href={safeInscricaoUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => void trackInscricaoClick(torneio.id)}
              className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-[#A3E635] shadow-[0_6px_18px_rgba(163,230,53,0.35)] px-2 text-[13px] font-bold whitespace-nowrap xl:text-sm text-[#0A0A0A] transition-colors hover:bg-[#84CC16]"
            >
              <span>Inscrever-se</span>
              <ExternalLink className="h-4 w-4 shrink-0" />
            </a>
          ) : (
            <Link
              to={`/torneio/${torneio.id}`}
              className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-[#A3E635] shadow-[0_6px_18px_rgba(163,230,53,0.35)] px-2 text-[13px] font-bold whitespace-nowrap xl:text-sm text-[#0A0A0A] transition-colors hover:bg-[#84CC16]"
            >
              <span>Ver informações</span>
              <ArrowRight className="h-4 w-4 shrink-0" />
            </Link>
          )}
        </div>
      </div>
    </article>
  );
}
