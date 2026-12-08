import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  Bell,
  Calendar,
  CalendarDays,
  Check,
  ChevronDown,
  Copy,
  ExternalLink,
  Flame,
  LayoutGrid,
  Mail,
  MapPin,
  MessageCircle,
  RotateCcw,
  Search,
  Tag,
  Trophy,
  X,
} from 'lucide-react';
import { neon } from '@/lib/neon';
import { useToast } from '@/contexts/ToastContext';
import { ESPORTE_ESTILOS, ESPORTES, ESTADOS_BRASIL, type Esporte } from '@/lib/constants';
import {
  buildWhatsAppShareUrl,
  formatDateRange,
  formatFullDateBR,
  getTodayLocal,
  matchesPeriodo,
  parseLocalDate,
  trackInscricaoClick,
  trackWhatsAppShare,
  type PeriodoFiltro,
} from '@/lib/torneios';
import type { Torneio } from '@/types/database';
import { Navbar } from '@/components/Navbar';
import { CinematicOpening } from '@/components/CinematicOpening';
import { TorneioCard } from '@/components/TorneioCard';
import { CalendarioMensal } from '@/components/CalendarioMensal';
import { ComoFuncionaSection } from '@/components/ComoFuncionaSection';
import { RadarAlertasSection } from '@/components/RadarAlertasSection';
import { OrganizadoresSection } from '@/components/OrganizadoresSection';
import { WhatsAppButton } from '@/components/WhatsAppButton';
import { Logo } from '@/components/Logo';
import { Button } from '@/components/ui/button';
import { cn, sanitizeExternalUrl } from '@/lib/utils';

const CATEGORIAS_BUSCA = ['Iniciante', 'D', 'C', 'B', 'A', 'Open', 'Mista'];

const NOME_ESTADO_POR_UF = new Map(
  ESTADOS_BRASIL.map((e) => [e.uf.toUpperCase(), e.nome])
);

function normalizarBusca(texto: string): string {
  return texto
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

const WHATSAPP_RODAPE = `https://wa.me/5511930911488?text=${encodeURIComponent(
  'Olá! Vim pelo site do Hub das Raquetes e gostaria de falar sobre torneios ou divulgação de evento.'
)}`;

export default function HomePage() {
  const { showToast } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();

  const [torneios, setTorneios] = useState<Torneio[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [torneioAtivo, setTorneioAtivo] = useState<Torneio | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Filtros sincronizados entre o Hero e o Calendário
  const [esporteFiltro, setEsporteFiltro] = useState<Esporte | 'Todos'>(() => {
    const param = searchParams.get('esporte');
    return ESPORTES.includes(param as Esporte) ? (param as Esporte) : 'Todos';
  });
  const [ondeFiltro, setOndeFiltro] = useState(() => {
    const cidade = searchParams.get('cidade');
    const estado = searchParams.get('estado');
    if (cidade && estado) return `${cidade} - ${estado}`;
    return cidade || estado || searchParams.get('busca') || '';
  });
  const [periodoFiltro, setPeriodoFiltro] = useState<PeriodoFiltro>('todos');
  const [categoriaFiltro, setCategoriaFiltro] = useState('');
  const [estadoFiltro, setEstadoFiltro] = useState('');
  const [plataformaFiltro, setPlataformaFiltro] = useState('');
  const [visualizacao, setVisualizacao] = useState<'grid' | 'calendario'>('grid');
  const [limiteCards, setLimiteCards] = useState(18);

  const fetchTorneios = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const { data, error } = await neon
        .from('torneios')
        .select('*')
        .eq('status', 'publicado')
        .order('data_inicio', { ascending: true });

      if (error) {
        console.error('[Hub das Raquetes] Erro ao buscar torneios:', error);
        setLoadError('Não foi possível carregar os torneios no momento. Tente novamente.');
      } else {
        setTorneios((data as Torneio[]) ?? []);
      }
    } catch (err) {
      console.error('[Hub das Raquetes] Exceção ao carregar torneios:', err);
      setLoadError('Erro de conexão ao buscar torneios.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchTorneios();
  }, [fetchTorneios]);

  useEffect(() => {
    if (!torneioAtivo) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setTorneioAtivo(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [torneioAtivo]);

  const metricas = useMemo(() => {
    const today = getTodayLocal();
    const ativos = torneios.filter((t) => {
      const fim = t.data_fim ? parseLocalDate(t.data_fim) : parseLocalDate(t.data_inicio);
      return fim >= today;
    });
    const proximos7 = ativos.filter((t) => matchesPeriodo(t, 'proximos_7'));
    const cidades = new Set(ativos.map((t) => `${t.cidade} - ${t.estado}`));
    const cidadesNomes = Array.from(new Set(ativos.map((t) => t.cidade))).sort((a, b) =>
      a.localeCompare(b, 'pt-BR')
    );
    const estados = new Set(ativos.map((t) => t.estado));
    const plataformas = new Set(ativos.map((t) => t.plataforma_origem));

    const porEsporte: Record<Esporte, number> = {
      'Beach Tennis': 0,
      Tênis: 0,
      Padel: 0,
      Pickleball: 0,
    };
    const porPlataforma: Record<string, number> = {};
    for (const t of ativos) {
      if (t.esporte in porEsporte) {
        porEsporte[t.esporte] += 1;
      }
      porPlataforma[t.plataforma_origem] = (porPlataforma[t.plataforma_origem] ?? 0) + 1;
    }

    return {
      totalAtivos: ativos.length,
      proximos7: proximos7.length,
      porEsporte,
      porPlataforma,
      cidadesLista: Array.from(cidades).sort((a, b) => a.localeCompare(b, 'pt-BR')),
      cidadesNomes,
      estadosLista: Array.from(estados).sort(),
      plataformasLista: Array.from(plataformas).sort((a, b) => a.localeCompare(b, 'pt-BR')),
    };
  }, [torneios]);

  const torneiosFiltrados = useMemo(() => {
    const termoOnde = normalizarBusca(ondeFiltro);
    const termoNormalizado = termoOnde.replace(/\s*-\s*/g, ' ').replace(/\s+/g, ' ');

    const filtrados = torneios.filter((t) => {
      if (esporteFiltro !== 'Todos' && t.esporte !== esporteFiltro) return false;
      if (estadoFiltro && t.estado !== estadoFiltro) return false;
      if (plataformaFiltro && t.plataforma_origem !== plataformaFiltro) return false;

      if (termoOnde) {
        const nomeEstado = NOME_ESTADO_POR_UF.get(t.estado.toUpperCase()) ?? '';
        const haystack = normalizarBusca(
          `${t.cidade} ${t.estado} ${nomeEstado} ${t.cidade} - ${t.estado} ${nomeEstado} - ${t.estado} ${t.local_nome} ${t.endereco || ''} ${t.titulo} ${t.plataforma_origem}`
        ).replace(/\s*-\s*/g, ' ');

        if (!haystack.includes(termoOnde) && !haystack.includes(termoNormalizado)) {
          return false;
        }
      }

      if (!matchesPeriodo(t, periodoFiltro)) return false;

      if (categoriaFiltro) {
        const alvo = normalizarBusca(categoriaFiltro);
        const bateCategoria = (t.categorias ?? []).some((c) => {
          const low = normalizarBusca(c);
          if (alvo.length === 1) return low === alvo;
          return low.includes(alvo);
        });
        const bateModalidade =
          alvo === 'mista' &&
          (t.modalidades ?? []).some((m) => normalizarBusca(m).includes('mista'));
        if (!bateCategoria && !bateModalidade) return false;
      }

      return true;
    });

    if (!termoNormalizado) return filtrados;

    // Prioriza resultados cuja cidade bate exatamente com o termo buscado (ex.: capital primeiro, depois demais cidades do estado)
    return [...filtrados].sort((a, b) => {
      const aCidade = normalizarBusca(`${a.cidade} ${a.estado}`).includes(termoNormalizado) ? 0 : 1;
      const bCidade = normalizarBusca(`${b.cidade} ${b.estado}`).includes(termoNormalizado) ? 0 : 1;
      if (aCidade !== bCidade) return aCidade - bCidade;
      return a.data_inicio.localeCompare(b.data_inicio);
    });
  }, [
    torneios,
    esporteFiltro,
    ondeFiltro,
    periodoFiltro,
    categoriaFiltro,
    estadoFiltro,
    plataformaFiltro,
  ]);

  const temFiltrosAtivos =
    esporteFiltro !== 'Todos' ||
    Boolean(ondeFiltro.trim()) ||
    periodoFiltro !== 'todos' ||
    Boolean(categoriaFiltro) ||
    Boolean(estadoFiltro) ||
    Boolean(plataformaFiltro);

  function limparFiltros() {
    setEsporteFiltro('Todos');
    setOndeFiltro('');
    setPeriodoFiltro('todos');
    setCategoriaFiltro('');
    setEstadoFiltro('');
    setPlataformaFiltro('');
    setLimiteCards(18);
    if (searchParams.toString()) {
      setSearchParams({});
    }
  }

  function scrollToCalendario() {
    const target = document.getElementById('torneios');
    if (target) {
      target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }

  function handleSearchSubmit(e: FormEvent) {
    e.preventDefault();
    const target = document.getElementById('resultados-torneios');
    if (target) {
      target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }

  function filtrarEsportePeloRodape(esp: Esporte) {
    setEsporteFiltro(esp);
    scrollToCalendario();
  }

  async function handleCopyQuickLink(torneio: Torneio) {
    try {
      const url = `${window.location.origin}/torneio/${torneio.id}`;
      await navigator.clipboard.writeText(url);
      setCopiedId(torneio.id);
      showToast('Link do torneio copiado!', 'success');
      window.setTimeout(() => setCopiedId(null), 2200);
    } catch {
      showToast('Não foi possível copiar o link.', 'error');
    }
  }

  function filtrarPlataformaPeloDiretorio(plataforma: string) {
    setEsporteFiltro('Todos');
    setOndeFiltro('');
    setPeriodoFiltro('todos');
    setCategoriaFiltro('');
    setEstadoFiltro('');
    setPlataformaFiltro(plataforma);
    setLimiteCards(18);
    scrollToCalendario();
  }

  return (
    <div className="flex min-h-[100dvh] flex-col bg-[#0A0A0A] text-[#F8F7F4]">
      <Navbar totalTorneios={loading ? null : metricas.totalAtivos} />

      {/* 01 · HERO EM VÍDEO LOOP CONTÍNUO FIXO NO SCROLL ATÉ A ÁREA DE PESQUISA */}
      <CinematicOpening totalTorneios={loading ? null : metricas.totalAtivos} />

      {/* 02 · CALENDÁRIO & VITRINE INTERATIVA DE TORNEIOS (SOBE COMO CORTINA SOBRE O VÍDEO) */}
      <main
        id="torneios"
        className="curtain-main court-grid-bg scroll-mt-14 border-t border-white/10 py-16 sm:py-24"
      >
        <div className="mx-auto max-w-7xl space-y-7 px-4 sm:px-6 lg:px-8">
          {/* Cabeçalho da Seção 02 */}
          <div className="flex flex-col justify-between gap-4 md:flex-row md:items-end">
            <div>
              <span className="inline-flex items-center gap-2 font-mono text-[11px] font-semibold tracking-[0.24em] text-[#A3E635] uppercase">
                02 · Calendário & Vitrine Interativa
              </span>
              <h2 className="mt-2.5 text-3xl font-bold tracking-[-0.025em] text-[#F8F7F4] sm:text-5xl">
                Torneios com inscrições abertas
              </h2>
              <p className="mt-2 max-w-2xl text-sm leading-relaxed text-[#A1A1AA]">
                Calendário público atualizado diariamente. Filtre por modalidade, cidade, data ou
                categoria, chame sua dupla no WhatsApp e acesse a inscrição oficial.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {metricas.proximos7 > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    setPeriodoFiltro((prev) => (prev === 'proximos_7' ? 'todos' : 'proximos_7'))
                  }
                  className={cn(
                    'inline-flex h-10 items-center gap-1.5 rounded-xl border px-3.5 text-xs font-semibold transition-all cursor-pointer',
                    periodoFiltro === 'proximos_7'
                      ? 'border-[#A3E635] bg-[#A3E635]/15 text-[#A3E635]'
                      : 'border-white/12 bg-[#18181B] text-[#F8F7F4] hover:border-white/25'
                  )}
                >
                  <Flame className="h-3.5 w-3.5 text-[#A3E635]" />
                  Próximos 7 dias ({metricas.proximos7})
                </button>
              )}

              <div className="inline-flex rounded-xl border border-white/12 bg-[#18181B] p-1">
                <button
                  type="button"
                  onClick={() => setVisualizacao('grid')}
                  className={cn(
                    'inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer',
                    visualizacao === 'grid'
                      ? 'bg-[#A3E635] text-[#0A0A0A]'
                      : 'text-[#A1A1AA] hover:text-[#F8F7F4]'
                  )}
                >
                  <LayoutGrid className="h-3.5 w-3.5" />
                  Cards
                </button>
                <button
                  type="button"
                  onClick={() => setVisualizacao('calendario')}
                  className={cn(
                    'inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer',
                    visualizacao === 'calendario'
                      ? 'bg-[#A3E635] text-[#0A0A0A]'
                      : 'text-[#A1A1AA] hover:text-[#F8F7F4]'
                  )}
                >
                  <CalendarDays className="h-3.5 w-3.5" />
                  Calendário
                </button>
              </div>
            </div>
          </div>

          {/* 4 Cards Interativos de Modalidade com Contagem Real */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {ESPORTES.map((esp) => {
              const active = esporteFiltro === esp;
              const estilo = ESPORTE_ESTILOS[esp];
              const count = metricas.porEsporte[esp];
              return (
                <button
                  key={esp}
                  type="button"
                  onClick={() => setEsporteFiltro(active ? 'Todos' : esp)}
                  className={cn(
                    'group flex flex-col items-start justify-between rounded-2xl border p-4 text-left transition-all duration-200 cursor-pointer',
                    active
                      ? 'border-[#A3E635] bg-[#A3E635]/12'
                      : 'border-white/10 bg-[#18181B] hover:border-white/25'
                  )}
                >
                  <div className="flex w-full items-center justify-between gap-2">
                    <span className={cn('h-2 w-2 rounded-full', estilo.dot)} />
                    <span
                      className={cn(
                        'font-mono text-xs font-semibold',
                        active ? 'text-[#A3E635]' : 'text-[#A1A1AA]'
                      )}
                    >
                      {loading ? '--' : `${count} ${count === 1 ? 'etapa' : 'etapas'}`}
                    </span>
                  </div>
                  <span className="mt-3 font-display text-base font-bold tracking-tight text-[#F8F7F4] sm:text-lg">
                    {esp}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Barra de Busca Editorial */}
          <form
            onSubmit={handleSearchSubmit}
            className="rounded-2xl border border-white/12 bg-[#18181B] p-3 shadow-2xl shadow-black/40 sm:rounded-3xl lg:p-2.5"
          >
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-12 lg:items-center lg:gap-0">
              <div className="relative rounded-xl border border-white/10 bg-[#0A0A0A]/60 px-3.5 py-2.5 transition-colors focus-within:border-[#A3E635]/60 lg:col-span-3 lg:rounded-none lg:rounded-l-2xl lg:border-0 lg:border-r lg:border-white/10 lg:bg-transparent lg:hover:bg-white/[0.03]">
                <label
                  htmlFor="busca-esporte"
                  className="block font-mono text-[10px] font-semibold uppercase tracking-[0.18em] text-[#71717A]"
                >
                  Esporte
                </label>
                <div className="relative mt-0.5 flex items-center">
                  <select
                    id="busca-esporte"
                    value={esporteFiltro}
                    onChange={(e) => setEsporteFiltro(e.target.value as Esporte | 'Todos')}
                    className="w-full appearance-none bg-transparent pr-6 text-base font-semibold text-[#F8F7F4] focus:outline-none sm:text-sm cursor-pointer [&>option]:bg-[#18181B] [&>option]:text-[#F8F7F4]"
                  >
                    <option value="Todos">Todos os esportes</option>
                    {ESPORTES.map((esp) => (
                      <option key={esp} value={esp}>
                        {esp}
                      </option>
                    ))}
                  </select>
                  <ChevronDown className="pointer-events-none absolute right-0 h-4 w-4 text-[#A3E635]" />
                </div>
              </div>

              <div className="rounded-xl border border-white/10 bg-[#0A0A0A]/60 px-3.5 py-2.5 transition-colors focus-within:border-[#A3E635]/60 lg:col-span-3 lg:rounded-none lg:border-0 lg:border-r lg:border-white/10 lg:bg-transparent lg:hover:bg-white/[0.03]">
                <label
                  htmlFor="busca-onde"
                  className="block font-mono text-[10px] font-semibold uppercase tracking-[0.18em] text-[#71717A]"
                >
                  Cidade, Arena ou Site
                </label>
                <div className="mt-0.5 flex items-center gap-1.5">
                  <MapPin className="h-4 w-4 shrink-0 text-[#A3E635]" />
                  <input
                    id="busca-onde"
                    type="text"
                    list="cidades-brasil-list"
                    value={ondeFiltro}
                    onChange={(e) => setOndeFiltro(e.target.value)}
                    placeholder="São Paulo, Floripa, LetzPlay..."
                    className="w-full min-w-0 bg-transparent text-base font-semibold text-[#F8F7F4] placeholder:font-normal placeholder:text-white/35 focus:outline-none sm:text-sm"
                  />
                  {ondeFiltro && (
                    <button
                      type="button"
                      onClick={() => setOndeFiltro('')}
                      className="rounded p-0.5 text-white/50 hover:text-white cursor-pointer"
                      aria-label="Limpar busca"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  )}
                  <datalist id="cidades-brasil-list">
                    <option value="Vila Leopoldina" />
                    {metricas.cidadesLista.map((cidadeUf) => (
                      <option key={cidadeUf} value={cidadeUf} />
                    ))}
                  </datalist>
                </div>
              </div>

              <div className="relative rounded-xl border border-white/10 bg-[#0A0A0A]/60 px-3.5 py-2.5 transition-colors focus-within:border-[#A3E635]/60 lg:col-span-2 lg:rounded-none lg:border-0 lg:border-r lg:border-white/10 lg:bg-transparent lg:hover:bg-white/[0.03]">
                <label
                  htmlFor="busca-quando"
                  className="block font-mono text-[10px] font-semibold uppercase tracking-[0.18em] text-[#71717A]"
                >
                  Quando
                </label>
                <div className="relative mt-0.5 flex items-center">
                  <select
                    id="busca-quando"
                    value={periodoFiltro}
                    onChange={(e) => setPeriodoFiltro(e.target.value as PeriodoFiltro)}
                    className="w-full appearance-none bg-transparent pr-6 text-base font-semibold text-[#F8F7F4] focus:outline-none sm:text-sm cursor-pointer [&>option]:bg-[#18181B] [&>option]:text-[#F8F7F4]"
                  >
                    <option value="todos">Qualquer data</option>
                    <option value="fim_de_semana">Este Fim de Semana</option>
                    <option value="proximos_7">Próximos 7 dias</option>
                    <option value="este_mes">Este Mês</option>
                    <option value="proximo_mes">Próximo Mês</option>
                  </select>
                  <ChevronDown className="pointer-events-none absolute right-0 h-4 w-4 text-[#A3E635]" />
                </div>
              </div>

              <div className="relative rounded-xl border border-white/10 bg-[#0A0A0A]/60 px-3.5 py-2.5 transition-colors focus-within:border-[#A3E635]/60 lg:col-span-2 lg:rounded-none lg:border-0 lg:bg-transparent lg:hover:bg-white/[0.03]">
                <label
                  htmlFor="busca-categoria"
                  className="block font-mono text-[10px] font-semibold uppercase tracking-[0.18em] text-[#71717A]"
                >
                  Categoria
                </label>
                <div className="relative mt-0.5 flex items-center">
                  <select
                    id="busca-categoria"
                    value={categoriaFiltro}
                    onChange={(e) => setCategoriaFiltro(e.target.value)}
                    className="w-full appearance-none bg-transparent pr-6 text-base font-semibold text-[#F8F7F4] focus:outline-none sm:text-sm cursor-pointer [&>option]:bg-[#18181B] [&>option]:text-[#F8F7F4]"
                  >
                    <option value="">Todas</option>
                    {CATEGORIAS_BUSCA.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat.length === 1 ? `Cat. ${cat}` : cat}
                      </option>
                    ))}
                  </select>
                  <ChevronDown className="pointer-events-none absolute right-0 h-4 w-4 text-[#A3E635]" />
                </div>
              </div>

              <div className="sm:col-span-2 lg:col-span-2 lg:pl-2">
                <Button
                  type="submit"
                  variant="lime"
                  size="lg"
                  className="h-12 w-full rounded-xl bg-[#A3E635] text-sm font-bold text-[#0A0A0A] hover:bg-[#84CC16] sm:rounded-2xl"
                >
                  <Search className="h-4 w-4" />
                  Buscar
                </Button>
              </div>
            </div>
          </form>

          {/* Barra Interativa de Cidades Rápidas + UF + Site */}
          <div
            id="resultados-torneios"
            className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between"
          >
            <div className="no-scrollbar -mx-4 flex items-center gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 sm:pb-0">
              <button
                type="button"
                onClick={() => setOndeFiltro('')}
                className={cn(
                  'inline-flex h-8 shrink-0 items-center rounded-full border px-3 text-xs font-semibold transition-all cursor-pointer',
                  !ondeFiltro
                    ? 'border-[#A3E635] bg-[#A3E635] text-[#0A0A0A]'
                    : 'border-white/12 bg-[#18181B] text-[#A1A1AA] hover:border-white/25 hover:text-[#F8F7F4]'
                )}
              >
                Todo o Brasil
              </button>
              {metricas.cidadesNomes.slice(0, 8).map((cidade) => {
                const active = ondeFiltro.toLowerCase() === cidade.toLowerCase();
                return (
                  <button
                    key={cidade}
                    type="button"
                    onClick={() => setOndeFiltro(active ? '' : cidade)}
                    className={cn(
                      'inline-flex h-8 shrink-0 items-center rounded-full border px-3 text-xs font-medium transition-all cursor-pointer',
                      active
                        ? 'border-[#A3E635] bg-[#A3E635]/15 text-[#A3E635]'
                        : 'border-white/12 bg-[#18181B] text-[#A1A1AA] hover:border-white/25 hover:text-[#F8F7F4]'
                    )}
                  >
                    {cidade}
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">
              <div className="relative">
                <select
                  id="filtro-estado"
                  name="estado"
                  aria-label="Filtrar por estado"
                  value={estadoFiltro}
                  onChange={(e) => setEstadoFiltro(e.target.value)}
                  className="h-9 w-full appearance-none rounded-xl border border-white/12 bg-[#18181B] pr-8 pl-3 text-base font-medium text-[#F8F7F4] focus:border-[#A3E635] focus:outline-none sm:w-auto sm:text-xs cursor-pointer [&>option]:bg-[#18181B]"
                >
                  <option value="">Todos estados (UF)</option>
                  {metricas.estadosLista.map((uf) => (
                    <option key={uf} value={uf}>
                      Estado: {uf}
                    </option>
                  ))}
                </select>
                <ChevronDown className="pointer-events-none absolute top-1/2 right-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[#A3E635]" />
              </div>

              <div className="relative">
                <select
                  id="filtro-plataforma"
                  name="plataforma"
                  aria-label="Filtrar por plataforma de inscrição"
                  value={plataformaFiltro}
                  onChange={(e) => setPlataformaFiltro(e.target.value)}
                  className="h-9 w-full appearance-none rounded-xl border border-white/12 bg-[#18181B] pr-8 pl-3 text-base font-medium text-[#F8F7F4] focus:border-[#A3E635] focus:outline-none sm:w-auto sm:text-xs cursor-pointer [&>option]:bg-[#18181B]"
                >
                  <option value="">Todas as plataformas</option>
                  {metricas.plataformasLista.map((plat) => (
                    <option key={plat} value={plat}>
                      Via {plat}
                    </option>
                  ))}
                </select>
                <ChevronDown className="pointer-events-none absolute top-1/2 right-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[#A3E635]" />
              </div>

              {temFiltrosAtivos && (
                <button
                  type="button"
                  onClick={limparFiltros}
                  className="col-span-2 inline-flex h-9 items-center justify-center gap-1.5 rounded-xl border border-white/12 bg-white/6 px-3 text-xs font-semibold text-[#A3E635] transition-colors hover:bg-white/12 sm:col-span-1 cursor-pointer"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Limpar
                </button>
              )}
            </div>
          </div>

          {/* Contador */}
          {!loading && !loadError && (
            <p className="text-xs font-medium text-[#A1A1AA]">
              Mostrando <strong className="font-semibold text-[#F8F7F4]">{torneiosFiltrados.length}</strong>{' '}
              {torneiosFiltrados.length === 1 ? 'torneio' : 'torneios'} — selecione qualquer etapa
              para abrir a prévia rápida ou ir direto à inscrição oficial.
            </p>
          )}

          {/* Lista / Calendário */}
          {loadError ? (
            <div className="rounded-2xl border border-red-400/30 bg-red-500/15 p-8 text-center">
              <p className="text-sm font-semibold text-red-200">{loadError}</p>
              <Button
                variant="lime"
                size="sm"
                className="mt-4 bg-[#A3E635] text-[#0A0A0A] hover:bg-[#84CC16]"
                onClick={() => void fetchTorneios()}
              >
                Tentar novamente
              </Button>
            </div>
          ) : loading ? (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {Array.from({ length: 6 }).map((_, idx) => (
                <div
                  key={idx}
                  className="h-68 animate-pulse rounded-2xl border border-white/10 bg-[#18181B] p-5"
                >
                  <div className="h-5 w-36 rounded-full bg-white/10" />
                  <div className="mt-5 flex gap-3">
                    <div className="h-14 w-14 rounded-xl bg-white/10" />
                    <div className="flex-1 space-y-2">
                      <div className="h-5 w-4/5 rounded bg-white/10" />
                      <div className="h-4 w-2/3 rounded bg-white/5" />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          ) : torneiosFiltrados.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-3xl border border-dashed border-white/15 bg-[#18181B]/70 px-6 py-14 text-center">
              <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-white/6 text-[#A3E635]">
                <Calendar className="h-6 w-6" />
              </div>
              <h3 className="text-lg font-bold text-[#F8F7F4]">
                Nenhum torneio encontrado com esses filtros
              </h3>
              <p className="mt-1 max-w-md text-sm text-[#A1A1AA]">
                Limpe os filtros para ver todo o calendário ou ative o radar de alertas abaixo para
                ser avisado quando abrir etapa nessa região.
              </p>
              <div className="mt-5 flex flex-wrap justify-center gap-2.5">
                {temFiltrosAtivos && (
                  <Button
                    variant="lime"
                    onClick={limparFiltros}
                    className="bg-[#A3E635] text-[#0A0A0A] hover:bg-[#84CC16]"
                  >
                    <RotateCcw className="h-4 w-4" />
                    Limpar filtros
                  </Button>
                )}
                <a href="#alertas">
                  <Button
                    variant="outline"
                    className="border-white/18 bg-white/5 text-[#F8F7F4] hover:bg-white/12 hover:text-[#F8F7F4]"
                  >
                    <Bell className="h-4 w-4 text-[#A3E635]" />
                    Ativar alerta de vagas
                  </Button>
                </a>
              </div>
            </div>
          ) : visualizacao === 'grid' ? (
            <div className="space-y-6">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 sm:gap-5 lg:grid-cols-3">
                {torneiosFiltrados.slice(0, limiteCards).map((torneio) => (
                  <TorneioCard
                    key={torneio.id}
                    torneio={torneio}
                    onQuickView={(t) => setTorneioAtivo(t)}
                  />
                ))}
              </div>

              {torneiosFiltrados.length > limiteCards && (
                <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
                  <Button
                    type="button"
                    variant="lime"
                    onClick={() => setLimiteCards((prev) => prev + 18)}
                    className="h-11 rounded-full bg-[#A3E635] px-7 font-bold text-[#0A0A0A] hover:bg-[#84CC16]"
                  >
                    Carregar mais torneios ({torneiosFiltrados.length - limiteCards} restantes)
                  </Button>
                  <button
                    type="button"
                    onClick={() => setLimiteCards(torneiosFiltrados.length)}
                    className="inline-flex h-11 items-center rounded-full border border-white/15 bg-[#18181B] px-5 text-xs font-semibold text-[#D4D4D8] transition-colors hover:border-white/30 hover:text-[#F8F7F4] cursor-pointer"
                  >
                    Ver todos ({torneiosFiltrados.length})
                  </button>
                </div>
              )}
            </div>
          ) : (
            <CalendarioMensal
              torneios={torneiosFiltrados}
              onQuickView={(t) => setTorneioAtivo(t)}
            />
          )}
        </div>
      </main>

      {/* 03 · O FIM DA BUSCA FRAGMENTADA + DIRETÓRIO DAS 17 PLATAFORMAS */}
      <ComoFuncionaSection
        contagemPorPlataforma={metricas.porPlataforma}
        onFiltrarPlataforma={filtrarPlataformaPeloDiretorio}
      />

      {/* 04 · RADAR DE ALERTAS PARA ATLETAS (ARTE ATMOSFÉRICA DE FUNDO + FORMULÁRIO) */}
      <RadarAlertasSection />

      {/* 05 · PARA ORGANIZADORES E ARENAS (ARTE À ESQUERDA + CTA DIRETO) */}
      <OrganizadoresSection />

      {/* 06 · FOOTER EDITORIAL */}
      <footer className="relative z-10 border-t border-white/10 bg-[#0A0A0A] px-4 py-14 text-[#A1A1AA] sm:px-6 lg:px-8">
        <div className="mx-auto max-w-7xl">
          <div className="grid grid-cols-1 gap-10 pb-10 sm:grid-cols-2 lg:grid-cols-4">
            <div className="space-y-3 sm:col-span-2 lg:col-span-1">
              <Logo size="md" light />
              <p className="text-xs leading-relaxed text-[#A1A1AA]">
                Calendário público e gratuito com os torneios de esportes de raquete do Brasil em um
                só lugar.
              </p>
            </div>

            <div>
              <p className="font-mono text-[10px] font-semibold tracking-[0.2em] text-[#71717A] uppercase">
                Modalidades
              </p>
              <ul className="mt-3 space-y-2 text-xs">
                {ESPORTES.map((esp) => (
                  <li key={esp}>
                    <button
                      type="button"
                      onClick={() => filtrarEsportePeloRodape(esp)}
                      className="text-[#D4D4D8] transition-colors hover:text-[#A3E635] cursor-pointer"
                    >
                      {esp}
                    </button>
                  </li>
                ))}
              </ul>
            </div>

            <div>
              <p className="font-mono text-[10px] font-semibold tracking-[0.2em] text-[#71717A] uppercase">
                Navegação
              </p>
              <ul className="mt-3 space-y-2 text-xs">
                <li>
                  <a href="#torneios" className="text-[#D4D4D8] transition-colors hover:text-[#A3E635]">
                    Calendário de Torneios
                  </a>
                </li>
                <li>
                  <a
                    href="#como-funciona"
                    className="text-[#D4D4D8] transition-colors hover:text-[#A3E635]"
                  >
                    Como Funciona
                  </a>
                </li>
                <li>
                  <a href="#alertas" className="text-[#D4D4D8] transition-colors hover:text-[#A3E635]">
                    Radar de Alertas
                  </a>
                </li>
                <li>
                  <a
                    href="#organizadores"
                    className="text-[#D4D4D8] transition-colors hover:text-[#A3E635]"
                  >
                    Para Organizadores e Arenas
                  </a>
                </li>
              </ul>
            </div>

            <div>
              <p className="font-mono text-[10px] font-semibold tracking-[0.2em] text-[#71717A] uppercase">
                Contato
              </p>
              <ul className="mt-3 space-y-2.5 text-xs">
                <li>
                  <a
                    href="mailto:ale.boica@outlook.com.br"
                    className="inline-flex items-center gap-2 text-[#D4D4D8] transition-colors hover:text-[#A3E635]"
                  >
                    <Mail className="h-3.5 w-3.5 text-[#A3E635]" />
                    ale.boica@outlook.com.br
                  </a>
                </li>
                <li>
                  <a
                    href={WHATSAPP_RODAPE}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-2 text-[#D4D4D8] transition-colors hover:text-[#A3E635]"
                  >
                    <MessageCircle className="h-3.5 w-3.5 text-[#A3E635]" />
                    (11) 93091-1488
                  </a>
                </li>
              </ul>
            </div>
          </div>

          <div className="flex flex-col items-center justify-between gap-3 border-t border-white/10 pt-6 text-[11px] text-[#71717A] sm:flex-row">
            <p>© {new Date().getFullYear()} Hub das Raquetes · São Paulo, Brasil</p>
            <p>Beach Tennis · Tênis · Padel · Pickleball</p>
          </div>
        </div>
      </footer>

      {/* BOTÃO FLUTUANTE DE WHATSAPP */}
      <WhatsAppButton />

      {/* MODAL INTERATIVO DE PRÉVIA RÁPIDA DO TORNEIO */}
      {torneioAtivo && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 p-0 backdrop-blur-sm sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="quick-view-title"
          onClick={() => setTorneioAtivo(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="max-h-[90dvh] w-full max-w-2xl overflow-y-auto rounded-t-3xl border border-white/12 bg-[#18181B] p-6 text-[#F8F7F4] shadow-2xl sm:rounded-3xl sm:p-7"
          >
            <div className="flex items-start justify-between gap-4">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-white/12 bg-white/8 px-3 py-1 text-xs font-semibold text-[#F8F7F4]">
                  <span
                    className={cn(
                      'h-2 w-2 rounded-full',
                      (ESPORTE_ESTILOS[torneioAtivo.esporte] ?? ESPORTE_ESTILOS['Beach Tennis']).dot
                    )}
                  />
                  {torneioAtivo.esporte}
                </span>
                <span className="rounded-full border border-[#A3E635]/35 bg-[#A3E635]/12 px-3 py-1 text-xs font-semibold text-[#A3E635]">
                  via {torneioAtivo.plataforma_origem}
                </span>
              </div>

              <button
                type="button"
                onClick={() => setTorneioAtivo(null)}
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-white/12 bg-white/6 text-[#F8F7F4] hover:bg-white/14 cursor-pointer"
                aria-label="Fechar prévia"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <h3
              id="quick-view-title"
              className="mt-4 text-2xl font-bold leading-tight text-[#F8F7F4] sm:text-3xl"
            >
              {torneioAtivo.titulo}
            </h3>

            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              <div className="rounded-2xl border border-white/10 bg-[#0A0A0A]/70 p-3.5">
                <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#71717A]">
                  Datas
                </p>
                <p className="mt-1 text-sm font-semibold text-[#F8F7F4]">
                  {formatDateRange(torneioAtivo.data_inicio, torneioAtivo.data_fim)}
                </p>
                {torneioAtivo.prazo_inscricao && (
                  <p className="mt-0.5 text-xs text-[#A1A1AA]">
                    Inscrições até {formatFullDateBR(torneioAtivo.prazo_inscricao)}
                  </p>
                )}
              </div>

              <div className="rounded-2xl border border-white/10 bg-[#0A0A0A]/70 p-3.5">
                <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#71717A]">
                  Local
                </p>
                <p className="mt-1 text-sm font-semibold text-[#F8F7F4]">{torneioAtivo.local_nome}</p>
                <p className="mt-0.5 text-xs text-[#A1A1AA]">
                  {torneioAtivo.cidade} - {torneioAtivo.estado}
                  {torneioAtivo.endereco ? ` · ${torneioAtivo.endereco}` : ''}
                </p>
              </div>
            </div>

            {(torneioAtivo.valor_inscricao || torneioAtivo.premiacao) && (
              <div className="mt-3 flex flex-wrap gap-4 rounded-2xl border border-white/10 bg-[#0A0A0A]/70 px-4 py-3 text-xs">
                {torneioAtivo.valor_inscricao && (
                  <span className="inline-flex items-center gap-1.5 font-semibold text-[#F8F7F4]">
                    <Tag className="h-3.5 w-3.5 text-[#A3E635]" />
                    {torneioAtivo.valor_inscricao}
                  </span>
                )}
                {torneioAtivo.premiacao && (
                  <span className="inline-flex items-center gap-1.5 font-medium text-[#D4D4D8]">
                    <Trophy className="h-3.5 w-3.5 text-[#A1A1AA]" />
                    {torneioAtivo.premiacao}
                  </span>
                )}
              </div>
            )}

            {torneioAtivo.categorias && torneioAtivo.categorias.length > 0 && (
              <div className="mt-4">
                <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#71717A]">
                  Categorias
                </p>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {torneioAtivo.categorias.map((c) => (
                    <span
                      key={c}
                      className="rounded-md border border-white/10 bg-white/[0.05] px-2.5 py-1 text-xs font-medium text-[#F8F7F4]"
                    >
                      {c}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {torneioAtivo.descricao && (
              <p className="mt-4 text-sm leading-relaxed text-[#D4D4D8]">{torneioAtivo.descricao}</p>
            )}

            <div className="mt-6 flex flex-wrap items-center gap-2.5 border-t border-white/10 pt-5">
              {sanitizeExternalUrl(torneioAtivo.link_inscricao) && (
                <a
                  href={sanitizeExternalUrl(torneioAtivo.link_inscricao)!}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => void trackInscricaoClick(torneioAtivo.id)}
                  className="inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-[#A3E635] px-5 text-sm font-bold text-[#0A0A0A] transition-colors hover:bg-[#84CC16]"
                >
                  Página oficial ({torneioAtivo.plataforma_origem})
                  <ExternalLink className="h-4 w-4" />
                </a>
              )}

              <a
                href={buildWhatsAppShareUrl(torneioAtivo)}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => void trackWhatsAppShare(torneioAtivo.id)}
                className="inline-flex h-11 items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/6 px-4 text-xs font-semibold text-[#F8F7F4] transition-colors hover:bg-white/12"
              >
                <MessageCircle className="h-4 w-4 text-[#A3E635]" />
                Chamar Dupla
              </a>

              <button
                type="button"
                onClick={() => void handleCopyQuickLink(torneioAtivo)}
                className="inline-flex h-11 items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-white/6 px-3.5 text-xs font-semibold text-[#F8F7F4] transition-colors hover:bg-white/12 cursor-pointer"
              >
                {copiedId === torneioAtivo.id ? (
                  <>
                    <Check className="h-4 w-4 text-[#A3E635]" />
                    Copiado
                  </>
                ) : (
                  <>
                    <Copy className="h-4 w-4" />
                    Copiar link
                  </>
                )}
              </button>

              <Link
                to={`/torneio/${torneioAtivo.id}`}
                className="inline-flex h-11 items-center justify-center rounded-xl px-3 text-xs font-semibold text-[#A3E635] hover:underline"
              >
                Página completa →
              </Link>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
