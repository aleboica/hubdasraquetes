import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Calendar,
  Check,
  Clock,
  Copy,
  ExternalLink,
  Loader2,
  MapPin,
  MessageCircle,
  PencilLine,
  Trophy,
} from 'lucide-react';
import { useToast } from '@/contexts/ToastContext';
import { useTheme } from '@/contexts/theme-context';
import { neon } from '@/lib/neon';
import { ESPORTE_ESTILOS } from '@/lib/constants';
import {
  buildWhatsAppShareUrl,
  formatDateRange,
  formatFullDateBR,
  formatTimestampBR,
  trackInscricaoClick,
  trackWhatsAppShare,
  limparDescricaoPublica
} from '@/lib/torneios';
import { cn, sanitizeExternalUrl } from '@/lib/utils';
import type { Torneio } from '@/types/database';
import { Navbar } from '@/components/Navbar';
import { TorneioCard } from '@/components/TorneioCard';
import { EnvioRapidoTorneioModal } from '@/components/EnvioRapidoTorneioModal';
import { Button } from '@/components/ui/button';
import {
  formatPlatformDisplayBadge,
  isNonAutoReadableTournament,
} from '@/services/ingestion';

export default function TorneioDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { showToast } = useToast();
  const { isDark, toggleTheme } = useTheme();

  const [torneio, setTorneio] = useState<Torneio | null>(null);
  const [relacionados, setRelacionados] = useState<Torneio[]>([]);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [copied, setCopied] = useState(false);
  const [modalCorrecaoAberto, setModalCorrecaoAberto] = useState(false);

  const loadData = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    setNotFound(false);

    try {
      const { data, error } = await neon
        .from('torneios')
        .select('*')
        .eq('id', id)
        .maybeSingle();

      if (error || !data) {
        setNotFound(true);
        setTorneio(null);
        return;
      }

      const loaded = data as Torneio;
      setTorneio(loaded);

      const { data: relData } = await neon
        .from('torneios')
        .select('*')
        .eq('status', 'publicado')
        .neq('id', loaded.id)
        .order('data_inicio', { ascending: true })
        .limit(12);

      if (relData) {
        // Só torneios que ainda vão começar: se já começou (inclusive
        // hoje), a inscrição fechou e ele não aparece como relacionado.
        const hojeISO = new Intl.DateTimeFormat('en-CA', {
          timeZone: 'America/Sao_Paulo',
          year: 'numeric',
          month: '2-digit',
          day: '2-digit',
        }).format(new Date());
        const all = (relData as Torneio[]).filter((t) => {
          if (t.data_inicio <= hojeISO) return false;
          if (t.prazo_inscricao && t.prazo_inscricao < hojeISO) return false;
          return true;
        });
        const prioritized = [
          ...all.filter((t) => t.esporte === loaded.esporte || t.estado === loaded.estado),
          ...all.filter((t) => t.esporte !== loaded.esporte && t.estado !== loaded.estado),
        ];
        setRelacionados(prioritized.slice(0, 3));
      }
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  async function handleInscricao() {
    if (!torneio) return;
    const updated = await trackInscricaoClick(torneio.id);
    if (updated !== null) {
      setTorneio((prev) => (prev ? { ...prev, cliques_inscricao: updated } : prev));
    }
  }

  async function handleWhatsApp() {
    if (!torneio) return;
    const updated = await trackWhatsAppShare(torneio.id);
    if (updated !== null) {
      setTorneio((prev) =>
        prev ? { ...prev, compartilhamentos_whatsapp: updated } : prev
      );
    }
  }

  async function handleCopyLink() {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      showToast('Link do torneio copiado!', 'success');
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      showToast('Não foi possível copiar o link automaticamente.', 'error');
    }
  }

  if (loading) {
    return (
      <div className="min-h-[100dvh] bg-[#0A0A0A] text-[#F8F7F4]">
        <Navbar isDark={isDark} onToggleTheme={toggleTheme} />
        <main className="mx-auto flex max-w-6xl items-center justify-center px-4 py-32">
          <Loader2 className="h-8 w-8 animate-spin text-[#A3E635]" />
        </main>
      </div>
    );
  }

  if (notFound || !torneio) {
    return (
      <div className="min-h-[100dvh] bg-[#0A0A0A] text-[#F8F7F4]">
        <Navbar isDark={isDark} onToggleTheme={toggleTheme} />
        <main className="mx-auto max-w-xl px-4 py-28 text-center">
          <h1 className="text-2xl font-bold text-[#F8F7F4]">Torneio não encontrado</h1>
          <p className="mt-2 text-sm text-[#A1A1AA]">
            Este campeonato pode ter sido encerrado ou removido.
          </p>
          <Link to="/" className="mt-6 inline-block">
            <Button variant="lime" className="bg-[#A3E635] text-[#0A0A0A] hover:bg-[#84CC16]">
              <ArrowLeft className="h-4 w-4" />
              Voltar aos torneios
            </Button>
          </Link>
        </main>
      </div>
    );
  }

  const estilo = ESPORTE_ESTILOS[torneio.esporte] ?? ESPORTE_ESTILOS['Beach Tennis'];
  const FOTOS_MODALIDADE: Record<string, string> = {
    'Beach Tennis': '/assets/img/esportes/beach-tennis.svg',
    'Tênis': '/assets/img/esportes/tenis.svg',
    Padel: '/assets/img/esportes/padel.svg',
    Pickleball: '/assets/img/esportes/pickleball.svg',
  };
  const safeBanner =
    sanitizeExternalUrl(torneio.imagem_url) ??
    FOTOS_MODALIDADE[torneio.esporte] ??
    FOTOS_MODALIDADE['Beach Tennis'];
  const safeInscricaoUrl = sanitizeExternalUrl(torneio.link_inscricao);
  const whatsAppUrl = buildWhatsAppShareUrl(torneio);
  const mapsQuery = encodeURIComponent(
    `${torneio.local_nome} ${torneio.endereco || ''} ${torneio.cidade} ${torneio.estado} Brasil`
  );
  const mapsUrl = `https://www.google.com/maps/search/?api=1&query=${mapsQuery}`;
  const hojeDetalheISO = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
  // Cidade genérica "Brasil" (ex.: COBRAPA sem cidade na fonte) não é
  // cidade: mostra só a UF, sem inventar. Local "Brasil - UF" idem.
  const cidadeReal =
    torneio.cidade && torneio.cidade.trim().toLowerCase() !== 'brasil' ? torneio.cidade : '';
  const cidadeUf = cidadeReal ? `${cidadeReal} - ${torneio.estado}` : torneio.estado;
  const localBruto = (torneio.local_nome || '').trim();
  const localEfetivo =
    /^brasil(\s*[-/]\s*[a-z]{2})?$/i.test(localBruto) || /^hub\s+[a-z0-9_-]+$/i.test(localBruto)
      ? ''
      : localBruto;
  const localNorm = localEfetivo.toLowerCase();
  const localSemDuplicarCidade =
    !localEfetivo ||
    localNorm === cidadeUf.toLowerCase() ||
    (cidadeReal && localNorm === cidadeReal.trim().toLowerCase())
      ? cidadeUf
      : localEfetivo;
  const cidadeLinha =
    localSemDuplicarCidade === cidadeUf ||
    (cidadeReal && localNorm.includes(cidadeReal.trim().toLowerCase()))
      ? ''
      : cidadeUf;
  // Já começou (inclusive hoje) = inscrição encerrada: banner no topo
  // e sem botão de inscrição, mesmo acessando por link direto.
  const inscricaoEncerrada =
    torneio.status !== 'publicado' ||
    torneio.data_inicio <= hojeDetalheISO ||
    Boolean(torneio.prazo_inscricao && torneio.prazo_inscricao < hojeDetalheISO);

  return (
    <div className={cn(
        'min-h-[100dvh] pt-24 pb-24 transition-colors lg:pb-14',
        isDark ? 'bg-[#0A0A0A] text-[#F8F7F4]' : 'bg-[#F6F7F2] text-[#10231B]'
      )}>
      <Navbar isDark={isDark} onToggleTheme={toggleTheme} />

      <main className="mx-auto max-w-7xl space-y-8 px-4 py-6 sm:px-6 lg:px-8">
        <div>
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#A1A1AA] transition-colors hover:text-[#A3E635]"
          >
            <ArrowLeft className="h-4 w-4" />
            Voltar para o calendário
          </Link>
        </div>

        {inscricaoEncerrada && (
          <p role="status" className="rounded-2xl border border-red-400/35 bg-red-500/12 px-4 py-3 text-sm font-semibold text-red-300">
            Inscrições encerradas para este torneio. Veja outros torneios abertos no calendário.
          </p>
        )}

        <div className="grid gap-6 lg:grid-cols-12">
          {/* Coluna principal */}
          <div className="space-y-6 lg:col-span-8">
            <div className="overflow-hidden rounded-3xl border border-white/12 bg-[#18181B]">
              <div
                className={cn(
                  'tema-fixo-escuro relative min-h-[210px] w-full overflow-hidden bg-[#0A0A0A] p-6 text-[#F8F7F4] sm:p-8',
                )}
              >
                <img
                  src={safeBanner}
                  alt={`Foto de ${torneio.esporte}`}
                  className="absolute inset-0 h-full w-full object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#0A0A0A] via-[#0A0A0A]/65 to-[#0A0A0A]/30" />

                <div className="relative z-10 flex h-full flex-col justify-between gap-6">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-[#0A0A0A]/80 px-3 py-1 text-xs font-semibold text-[#F8F7F4]">
                      <span className={cn('h-2 w-2 rounded-full', estilo.dot)} />
                      {torneio.esporte}
                    </span>
                    <span className="rounded-full border border-[#A3E635]/35 bg-[#A3E635]/12 px-3 py-1 text-xs font-semibold text-[#A3E635]">
                      Via {formatPlatformDisplayBadge(torneio.plataforma_origem)}
                    </span>
                  </div>

                  <div>
                    <h1 className="text-2xl font-bold leading-tight tracking-tight text-[#F8F7F4] sm:text-4xl">
                      {torneio.titulo}
                    </h1>
                    <p className="mt-2 inline-flex items-center gap-1.5 font-mono text-xs text-[#A1A1AA]">
                      <Clock className="h-3.5 w-3.5 text-[#A3E635]" />
                      Atualizado em {formatTimestampBR(torneio.ultima_sincronizacao)}
                    </p>
                  </div>
                </div>
              </div>

              <div className="grid gap-4 p-5 sm:grid-cols-2 sm:p-6">
                <div className="flex items-start gap-3 rounded-2xl border border-white/10 bg-[#0A0A0A]/75 p-4">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-[#18181B] text-[#A3E635]">
                    <Calendar className="h-5 w-5" />
                  </div>
                  <div>
                    <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#71717A]">
                      Datas do Torneio
                    </p>
                    <p className="mt-0.5 text-sm font-semibold text-[#F8F7F4]">
                      {formatDateRange(torneio.data_inicio, torneio.data_fim)}
                    </p>
                    {torneio.prazo_inscricao && (
                      <p className="mt-0.5 text-xs text-[#A1A1AA]">
                        Inscrições até{' '}
                        <strong className="text-[#F8F7F4]">
                          {formatFullDateBR(torneio.prazo_inscricao)}
                        </strong>
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex items-start gap-3 rounded-2xl border border-white/10 bg-[#0A0A0A]/75 p-4">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-[#18181B] text-[#A3E635]">
                    <MapPin className="h-5 w-5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#71717A]">
                      Local e Cidade
                    </p>
                    <p className="mt-0.5 text-sm font-semibold text-[#F8F7F4]">
                      {localSemDuplicarCidade}
                    </p>
                    {cidadeLinha && (
                      <p className="text-xs text-[#A1A1AA]">
                        {cidadeLinha}
                        {torneio.endereco ? ` · ${torneio.endereco}` : ''}
                      </p>
                    )}
                    <a
                      href={mapsUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-1.5 inline-flex items-center gap-1 text-xs font-semibold text-[#A3E635] hover:underline"
                    >
                      Ver no Google Maps
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  </div>
                </div>


                {torneio.premiacao && (
                  <div className="flex items-start gap-3 rounded-2xl border border-white/10 bg-[#0A0A0A]/75 p-4">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-[#18181B] text-[#A3E635]">
                      <Trophy className="h-5 w-5" />
                    </div>
                    <div>
                      <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#71717A]">
                        Premiação e Kits
                      </p>
                      <p className="mt-0.5 text-sm font-semibold text-[#F8F7F4]">
                        {torneio.premiacao}
                      </p>
                    </div>
                  </div>
                )}
              </div>
            </div>

            <div className="space-y-5 rounded-3xl border border-white/12 bg-[#18181B] p-6">
              {torneio.categorias && torneio.categorias.length > 0 && (
                <div>
                  <h2 className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[#71717A]">
                    Categorias disponíveis
                  </h2>
                  <div className="mt-2.5 flex flex-wrap gap-2">
                    {torneio.categorias.map((cat) => (
                      <span
                        key={cat}
                        className="rounded-md border border-white/12 bg-[#0A0A0A] px-3 py-1 text-xs font-medium text-[#F8F7F4]"
                      >
                        {cat}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {torneio.modalidades && torneio.modalidades.length > 0 && (
                <div>
                  <h2 className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[#71717A]">
                    Modalidades
                  </h2>
                  <div className="mt-2.5 flex flex-wrap gap-2">
                    {torneio.modalidades.map((mod) => (
                      <span
                        key={mod}
                        className="rounded-md border border-[#A3E635]/30 bg-[#A3E635]/10 px-3 py-1 text-xs font-medium text-[#A3E635]"
                      >
                        {mod}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              <div>
                <h2 className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[#71717A]">
                  Sobre o torneio
                </h2>
                <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-[#D4D4D8]">
                  {limparDescricaoPublica(torneio.descricao) ||
                    'Consulte o regulamento completo, horários das chaves e demais informações diretamente na página oficial de inscrição.'}
                </p>
              </div>
            </div>
          </div>

          {/* Card lateral sticky de ação */}
          <aside className="lg:col-span-4">
            <div className="sticky top-22 rounded-3xl border border-white/12 bg-[#18181B] p-6 space-y-4">
              <div>
                <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#71717A]">
                  Inscrição oficial
                </p>
                <p className="mt-1 text-base font-bold text-[#F8F7F4]">
                  Confira valores e regulamento na página oficial
                </p>
              </div>

              <div className="space-y-2.5">
                {safeInscricaoUrl && !inscricaoEncerrada ? (
                  <>
                    <a
                      href={safeInscricaoUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => void handleInscricao()}
                      className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[#A3E635] px-4 text-sm font-bold text-[#0A0A0A] transition-colors hover:bg-[#84CC16]"
                    >
                      Inscrição oficial
                      <ExternalLink className="h-4 w-4" />
                    </a>
                    <p className="text-center text-[11px] leading-relaxed text-[#71717A]">
                      Abre a página oficial de inscrição do torneio.
                    </p>
                  </>
                ) : (
                  <Button className="h-12 w-full" disabled>
                    {inscricaoEncerrada ? 'Inscrições encerradas' : 'Link indisponível'}
                  </Button>
                )}

                <a
                  href={whatsAppUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => void handleWhatsApp()}
                  className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/5 px-4 text-sm font-semibold text-[#F8F7F4] transition-colors hover:bg-white/12"
                >
                  <MessageCircle className="h-4 w-4 text-[#A3E635]" />
                  Chamar dupla no WhatsApp
                </a>

                <button
                  type="button"
                  onClick={() => void handleCopyLink()}
                  className="flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl border border-white/12 bg-[#0A0A0A]/70 px-4 text-xs font-semibold text-[#D4D4D8] transition-colors hover:bg-white/10 cursor-pointer"
                >
                  {copied ? (
                    <>
                      <Check className="h-4 w-4 text-[#A3E635]" />
                      Link copiado
                    </>
                  ) : (
                    <>
                      <Copy className="h-4 w-4" />
                      Copiar link do torneio
                    </>
                  )}
                </button>

                {isNonAutoReadableTournament(torneio) && (
                  <button
                    type="button"
                    onClick={() => setModalCorrecaoAberto(true)}
                    className="flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl border border-[#A3E635]/35 bg-[#A3E635]/10 px-4 text-xs font-semibold text-[#A3E635] transition-colors hover:bg-[#A3E635]/20 cursor-pointer"
                  >
                    <PencilLine className="h-3.5 w-3.5" />
                    Atualizar informações deste torneio
                  </button>
                )}
              </div>

            </div>
          </aside>
        </div>

        {/* Outros torneios relacionados */}
        {relacionados.length > 0 && (
          <section className="space-y-4 pt-4">
            <div className="flex items-center justify-between">
              <h2 className="text-xl font-bold text-[#F8F7F4]">
                Outros torneios no radar
              </h2>
              <Link to="/" className="text-xs font-semibold text-[#A3E635] hover:underline">
                Ver todos →
              </Link>
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 sm:gap-5 lg:grid-cols-3">
              {relacionados.map((rel) => (
                <TorneioCard key={rel.id} torneio={rel} isDark={isDark} />
              ))}
            </div>
          </section>
        )}
      </main>

      {/* Barra fixa inferior no Mobile */}
      <div className="safe-bottom fixed right-0 bottom-0 left-0 z-30 border-t border-white/12 bg-[#0A0A0A]/95 px-3 pt-3 backdrop-blur-md lg:hidden">
        <div className="mx-auto grid max-w-lg grid-cols-2 gap-2">
          <a
            href={whatsAppUrl}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => void handleWhatsApp()}
            className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-[#18181B] px-3 text-xs font-semibold text-[#F8F7F4]"
          >
            <MessageCircle className="h-4 w-4 text-[#A3E635]" />
            Chamar Dupla
          </a>
          {safeInscricaoUrl && !inscricaoEncerrada && (
            <a
              href={safeInscricaoUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => void handleInscricao()}
              className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-[#A3E635] px-3 text-xs font-bold text-[#0A0A0A]"
            >
              Inscrição oficial
              <ExternalLink className="h-4 w-4" />
            </a>
          )}
        </div>
      </div>

      <EnvioRapidoTorneioModal
        aberto={modalCorrecaoAberto}
        onFechar={() => setModalCorrecaoAberto(false)}
        torneioParaAtualizar={torneio}
        onSucesso={() => void loadData()}
      />
    </div>
  );
}
