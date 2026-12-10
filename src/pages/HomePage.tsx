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
  History,
  LayoutGrid,
  Mail,
  MapPin,
  MessageCircle,
  RotateCcw,
  Search,
  Sparkles,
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
import {
  AssistenteGeminiSection,
  ConviteIaTorneioPanel,
} from '@/components/AssistenteGeminiSection';
import { WhatsAppButton } from '@/components/WhatsAppButton';
import { Logo } from '@/components/Logo';
import { Button } from '@/components/ui/button';
import { cn, sanitizeExternalUrl } from '@/lib/utils';

const CATEGORIAS_BUSCA = ['Iniciante', 'D', 'C', 'B', 'A', 'Open', 'Mista'];

const LUGARES_STORAGE_KEY = 'hub_raquetes_lugares_procurados_v1';

interface LugarProcurado {
  id: string;
  label: string;
  cidade?: string;
  estado?: string;
}

function carregarLugaresProcurados(): LugarProcurado[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(LUGARES_STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is LugarProcurado =>
          Boolean(item) &&
          typeof item === 'object' &&
          typeof (item as LugarProcurado).id === 'string' &&
          typeof (item as LugarProcurado).label === 'string'
      )
      .slice(0, 8);
  } catch {
    return [];
  }
}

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
  const [nomeFiltro, setNomeFiltro] = useState(() => searchParams.get('nome') || '');
  const [esporteFiltro, setEsporteFiltro] = useState<Esporte | 'Todos'>(() => {
    const param = searchParams.get('esporte');
    return ESPORTES.includes(param as Esporte) ? (param as Esporte) : 'Todos';
  });
  const [ondeFiltro, setOndeFiltro] = useState(() => {
    const cidade = searchParams.get('cidade');
    return cidade || searchParams.get('busca') || '';
  });
  const [periodoFiltro, setPeriodoFiltro] = useState<PeriodoFiltro>('todos');
  const [categoriaFiltro, setCategoriaFiltro] = useState('');
  const [estadoFiltro, setEstadoFiltro] = useState(() => {
    const uf = (searchParams.get('estado') || '').trim().toUpperCase();
    return NOME_ESTADO_POR_UF.has(uf) ? uf : '';
  });
  const [plataformaFiltro, setPlataformaFiltro] = useState('');
  const [visualizacao, setVisualizacao] = useState<'grid' | 'calendario'>('grid');
  const [limiteCards, setLimiteCards] = useState(18);
  const [lugaresProcurados, setLugaresProcurados] = useState<LugarProcurado[]>(() =>
    carregarLugaresProcurados()
  );

  // Assistente Gemini IA (busca na web quando não encontrar na lupa + extração de texto)
  const [painelIaAberto, setPainelIaAberto] = useState(false);
  const [abaIaInicial, setAbaIaInicial] = useState<'buscar' | 'extrair'>('buscar');
  const [dispararBuscaIaSeq, setDispararBuscaIaSeq] = useState(0);

  const registrarLugarProcurado = useCallback((cidadeRaw: string, estadoRaw: string) => {
    const cidade = cidadeRaw.trim();
    const estado = estadoRaw.trim().toUpperCase();
    if (!cidade && !estado) return;

    const nomeEstado = estado ? NOME_ESTADO_POR_UF.get(estado) ?? estado : '';
    const label =
      cidade && estado
        ? `${cidade} (${estado})`
        : estado
          ? `${nomeEstado} (${estado})`
          : cidade;
    const id = normalizarBusca(`${cidade}|${estado}`);

    setLugaresProcurados((prev) => {
      const novo: LugarProcurado = {
        id,
        label,
        ...(cidade ? { cidade } : {}),
        ...(estado ? { estado } : {}),
      };
      const atualizados = [novo, ...prev.filter((item) => item.id !== id)].slice(0, 8);
      try {
        window.localStorage.setItem(LUGARES_STORAGE_KEY, JSON.stringify(atualizados));
      } catch {
        // ignora erro de quota do localStorage
      }
      return atualizados;
    });
  }, []);

  function removerLugarProcurado(id: string) {
    setLugaresProcurados((prev) => {
      const atualizados = prev.filter((item) => item.id !== id);
      try {
        window.localStorage.setItem(LUGARES_STORAGE_KEY, JSON.stringify(atualizados));
      } catch {
        // ignora
      }
      return atualizados;
    });
  }

  function limparHistoricoLugares() {
    setLugaresProcurados([]);
    try {
      window.localStorage.removeItem(LUGARES_STORAGE_KEY);
    } catch {
      // ignora
    }
  }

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
    const termoNome = normalizarBusca(nomeFiltro);
    const termoOnde = normalizarBusca(ondeFiltro);
    const termoNormalizado = termoOnde.replace(/\s*-\s*/g, ' ').replace(/\s+/g, ' ');

    const filtrados = torneios.filter((t) => {
      if (esporteFiltro !== 'Todos' && t.esporte !== esporteFiltro) return false;
      if (estadoFiltro && t.estado !== estadoFiltro) return false;
      if (plataformaFiltro && t.plataforma_origem !== plataformaFiltro) return false;

      if (termoNome) {
        const nomeHaystack = normalizarBusca(
          `${t.titulo} ${t.local_nome} ${t.descricao || ''} ${t.plataforma_origem}`
        );
        if (!nomeHaystack.includes(termoNome)) {
          return false;
        }
      }

      if (termoOnde) {
        const nomeEstado = NOME_ESTADO_POR_UF.get(t.estado.toUpperCase()) ?? '';
        const haystack = normalizarBusca(
          `${t.cidade} ${t.estado} ${nomeEstado} ${t.cidade} - ${t.estado} ${nomeEstado} - ${t.estado} ${t.local_nome} ${t.endereco || ''}`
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

    // Prioriza resultados cuja cidade bate exatamente com o termo buscado
    return [...filtrados].sort((a, b) => {
      const aCidade = normalizarBusca(`${a.cidade} ${a.estado}`).includes(termoNormalizado) ? 0 : 1;
      const bCidade = normalizarBusca(`${b.cidade} ${b.estado}`).includes(termoNormalizado) ? 0 : 1;
      if (aCidade !== bCidade) return aCidade - bCidade;
      return a.data_inicio.localeCompare(b.data_inicio);
    });
  }, [
    torneios,
    nomeFiltro,
    esporteFiltro,
    ondeFiltro,
    periodoFiltro,
    categoriaFiltro,
    estadoFiltro,
    plataformaFiltro,
  ]);

  const temFiltrosAtivos =
    Boolean(nomeFiltro.trim()) ||
    esporteFiltro !== 'Todos' ||
    Boolean(ondeFiltro.trim()) ||
    periodoFiltro !== 'todos' ||
    Boolean(categoriaFiltro) ||
    Boolean(estadoFiltro) ||
    Boolean(plataformaFiltro);

  function limparFiltros() {
    setNomeFiltro('');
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
    registrarLugarProcurado(ondeFiltro, estadoFiltro);
    const target = document.getElementById('resultados-torneios');
    if (target) {
      target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }

  function handleSelecionarEstado(uf: string) {
    setEstadoFiltro(uf);
    if (uf) {
      registrarLugarProcurado(ondeFiltro, uf);
    }
  }

  function aplicarLugarProcurado(lugar: LugarProcurado) {
    const jaAtivo =
      normalizarBusca(ondeFiltro) === normalizarBusca(lugar.cidade ?? '') &&
      estadoFiltro === (lugar.estado ?? '');
    if (jaAtivo) {
      setOndeFiltro('');
      setEstadoFiltro('');
      return;
    }
    setOndeFiltro(lugar.cidade ?? '');
    setEstadoFiltro(lugar.estado ?? '');
    setLimiteCards(18);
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
    setNomeFiltro('');
    setEsporteFiltro('Todos');
    setOndeFiltro('');
    setPeriodoFiltro('todos');
    setCategoriaFiltro('');
    setEstadoFiltro('');
    setPlataformaFiltro(plataforma);
    setLimiteCards(18);
    scrollToCalendario();
  }

  function abrirBuscaGeminiIA(dispararImediatamente: boolean, aba: 'buscar' | 'extrair' = 'buscar') {
    setAbaIaInicial(aba);
    setPainelIaAberto(true);
    if (dispararImediatamente && aba === 'buscar') {
      setDispararBuscaIaSeq((prev) => prev + 1);
    }
    window.setTimeout(() => {
      const el = document.getElementById('radar-gemini-ia');
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }, 60);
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
              <span className="inline-flex items-center gap-2 font-mono text-xs font-semibold tracking-[0.22em] text-[#A3E635] uppercase sm:text-sm">
                02 · Calendário & Vitrine Interativa
              </span>
              <h2 className="mt-2.5 text-3xl font-bold tracking-[-0.025em] text-[#F8F7F4] sm:text-5xl">
                Torneios com inscrições abertas
              </h2>
              <p className="mt-2.5 max-w-2xl text-base leading-relaxed text-[#A1A1AA] sm:text-lg">
                Calendário público atualizado diariamente. Busque pelo nome do torneio, cidade ou
                estado, chame sua dupla no WhatsApp e acesse a inscrição oficial.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              {metricas.proximos7 > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    setPeriodoFiltro((prev) => (prev === 'proximos_7' ? 'todos' : 'proximos_7'))
                  }
                  className={cn(
                    'inline-flex h-11 items-center gap-2 rounded-xl border px-4 text-sm font-semibold transition-all cursor-pointer',
                    periodoFiltro === 'proximos_7'
                      ? 'border-[#A3E635] bg-[#A3E635]/15 text-[#A3E635]'
                      : 'border-white/12 bg-[#18181B] text-[#F8F7F4] hover:border-white/25'
                  )}
                >
                  <Flame className="h-4 w-4 text-[#A3E635]" />
                  Próximos 7 dias ({metricas.proximos7})
                </button>
              )}

              <div className="inline-flex rounded-xl border border-white/12 bg-[#18181B] p-1">
                <button
                  type="button"
                  onClick={() => setVisualizacao('grid')}
                  className={cn(
                    'inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold transition-colors cursor-pointer',
                    visualizacao === 'grid'
                      ? 'bg-[#A3E635] text-[#0A0A0A]'
                      : 'text-[#A1A1AA] hover:text-[#F8F7F4]'
                  )}
                >
                  <LayoutGrid className="h-4 w-4" />
                  Cards
                </button>
                <button
                  type="button"
                  onClick={() => setVisualizacao('calendario')}
                  className={cn(
                    'inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold transition-colors cursor-pointer',
                    visualizacao === 'calendario'
                      ? 'bg-[#A3E635] text-[#0A0A0A]'
                      : 'text-[#A1A1AA] hover:text-[#F8F7F4]'
                  )}
                >
                  <CalendarDays className="h-4 w-4" />
                  Calendário
                </button>
              </div>
            </div>
          </div>

          {/* 4 Cards Interativos de Modalidade com Contagem Real */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 sm:gap-4">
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
                    'group flex flex-col items-start justify-between rounded-2xl border p-4 text-left transition-all duration-200 sm:p-5 cursor-pointer',
                    active
                      ? 'border-[#A3E635] bg-[#A3E635]/12'
                      : 'border-white/10 bg-[#18181B] hover:border-white/25'
                  )}
                >
                  <div className="flex w-full items-center justify-between gap-2">
                    <span className={cn('h-2.5 w-2.5 rounded-full', estilo.dot)} />
                    <span
                      className={cn(
                        'font-mono text-xs font-semibold sm:text-sm',
                        active ? 'text-[#A3E635]' : 'text-[#A1A1AA]'
                      )}
                    >
                      {loading ? '--' : `${count} ${count === 1 ? 'etapa' : 'etapas'}`}
                    </span>
                  </div>
                  <span className="mt-3 font-display text-lg font-bold tracking-tight text-[#F8F7F4] sm:text-xl">
                    {esp}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Barra de Busca Clean & Responsiva (Nome + Cidade + Estado + Refinamentos) */}
          <form
            onSubmit={handleSearchSubmit}
            className="space-y-3 rounded-2xl border border-white/12 bg-[#18181B] p-4 shadow-2xl shadow-black/40 sm:rounded-3xl sm:p-5"
          >
            {/* Linha 1: Busca principal por Nome, Cidade e Estado */}
            <div className="grid grid-cols-1 gap-3 md:grid-cols-12 md:items-stretch">
              <div className="rounded-xl border border-white/12 bg-[#0A0A0A]/80 px-4 py-3 transition-colors focus-within:border-[#A3E635]/70 md:col-span-5">
                <label
                  htmlFor="busca-nome"
                  className="block font-mono text-xs font-semibold uppercase tracking-[0.14em] text-[#A1A1AA]"
                >
                  Nome do torneio
                </label>
                <div className="mt-1 flex items-center gap-2">
                  <Search className="h-4 w-4 shrink-0 text-[#A3E635]" />
                  <input
                    id="busca-nome"
                    type="text"
                    value={nomeFiltro}
                    onChange={(e) => setNomeFiltro(e.target.value)}
                    placeholder="Buscar por nome, open ou clube..."
                    className="w-full min-w-0 bg-transparent text-base font-medium text-[#F8F7F4] placeholder:font-normal placeholder:text-white/40 focus:outline-none"
                  />
                  {nomeFiltro && (
                    <button
                      type="button"
                      onClick={() => setNomeFiltro('')}
                      className="rounded p-1 text-white/50 hover:text-white cursor-pointer"
                      aria-label="Limpar busca por nome"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  )}
                </div>
              </div>

              <div className="rounded-xl border border-white/12 bg-[#0A0A0A]/80 px-4 py-3 transition-colors focus-within:border-[#A3E635]/70 md:col-span-3">
                <label
                  htmlFor="busca-onde"
                  className="block font-mono text-xs font-semibold uppercase tracking-[0.14em] text-[#A1A1AA]"
                >
                  Cidade
                </label>
                <div className="mt-1 flex items-center gap-2">
                  <MapPin className="h-4 w-4 shrink-0 text-[#A3E635]" />
                  <input
                    id="busca-onde"
                    type="text"
                    list="cidades-brasil-list"
                    value={ondeFiltro}
                    onChange={(e) => setOndeFiltro(e.target.value)}
                    placeholder="Digite uma cidade..."
                    className="w-full min-w-0 bg-transparent text-base font-medium text-[#F8F7F4] placeholder:font-normal placeholder:text-white/40 focus:outline-none"
                  />
                  {ondeFiltro && (
                    <button
                      type="button"
                      onClick={() => setOndeFiltro('')}
                      className="rounded p-1 text-white/50 hover:text-white cursor-pointer"
                      aria-label="Limpar busca por cidade"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  )}
                  <datalist id="cidades-brasil-list">
                    {metricas.cidadesLista.map((cidadeUf) => (
                      <option key={cidadeUf} value={cidadeUf} />
                    ))}
                  </datalist>
                </div>
              </div>

              <div className="rounded-xl border border-white/12 bg-[#0A0A0A]/80 px-4 py-3 transition-colors focus-within:border-[#A3E635]/70 md:col-span-2">
                <label
                  htmlFor="filtro-estado"
                  className="block font-mono text-xs font-semibold uppercase tracking-[0.14em] text-[#A1A1AA]"
                >
                  Estado
                </label>
                <div className="relative mt-1 flex items-center">
                  <select
                    id="filtro-estado"
                    name="estado"
                    aria-label="Filtrar por estado"
                    value={estadoFiltro}
                    onChange={(e) => handleSelecionarEstado(e.target.value)}
                    className="w-full appearance-none bg-transparent pr-6 text-base font-medium text-[#F8F7F4] focus:outline-none cursor-pointer [&>option]:bg-[#18181B] [&>option]:text-[#F8F7F4]"
                  >
                    <option value="">Todos</option>
                    {metricas.estadosLista.map((uf) => {
                      const nomeEst = NOME_ESTADO_POR_UF.get(uf.toUpperCase());
                      return (
                        <option key={uf} value={uf}>
                          {nomeEst ? `${uf} — ${nomeEst}` : uf}
                        </option>
                      );
                    })}
                  </select>
                  <ChevronDown className="pointer-events-none absolute right-0 h-4 w-4 text-[#A3E635]" />
                </div>
              </div>

              <div className="md:col-span-2">
                <Button
                  type="submit"
                  variant="lime"
                  size="lg"
                  className="h-full min-h-[54px] w-full rounded-xl bg-[#A3E635] text-base font-bold text-[#0A0A0A] hover:bg-[#84CC16]"
                >
                  <Search className="h-4 w-4" />
                  Buscar
                </Button>
              </div>
            </div>

            {/* Linha 2: Refinamentos secundários minimalistas */}
            <div className="grid grid-cols-1 gap-2.5 border-t border-white/10 pt-3 sm:grid-cols-2 lg:grid-cols-4">
              <div className="relative">
                <label htmlFor="busca-esporte" className="sr-only">
                  Esporte
                </label>
                <select
                  id="busca-esporte"
                  value={esporteFiltro}
                  onChange={(e) => setEsporteFiltro(e.target.value as Esporte | 'Todos')}
                  className="h-11 w-full appearance-none rounded-xl border border-white/10 bg-[#0A0A0A]/55 pr-9 pl-3.5 text-sm font-medium text-[#F8F7F4] transition-colors focus:border-[#A3E635] focus:outline-none cursor-pointer [&>option]:bg-[#18181B]"
                >
                  <option value="Todos">Todos os esportes</option>
                  {ESPORTES.map((esp) => (
                    <option key={esp} value={esp}>
                      {esp}
                    </option>
                  ))}
                </select>
                <ChevronDown className="pointer-events-none absolute top-1/2 right-3 h-4 w-4 -translate-y-1/2 text-[#A3E635]" />
              </div>

              <div className="relative">
                <label htmlFor="busca-quando" className="sr-only">
                  Quando
                </label>
                <select
                  id="busca-quando"
                  value={periodoFiltro}
                  onChange={(e) => setPeriodoFiltro(e.target.value as PeriodoFiltro)}
                  className="h-11 w-full appearance-none rounded-xl border border-white/10 bg-[#0A0A0A]/55 pr-9 pl-3.5 text-sm font-medium text-[#F8F7F4] transition-colors focus:border-[#A3E635] focus:outline-none cursor-pointer [&>option]:bg-[#18181B]"
                >
                  <option value="todos">Qualquer data</option>
                  <option value="fim_de_semana">Este Fim de Semana</option>
                  <option value="proximos_7">Próximos 7 dias</option>
                  <option value="este_mes">Este Mês</option>
                  <option value="proximo_mes">Próximo Mês</option>
                </select>
                <ChevronDown className="pointer-events-none absolute top-1/2 right-3 h-4 w-4 -translate-y-1/2 text-[#A3E635]" />
              </div>

              <div className="relative">
                <label htmlFor="busca-categoria" className="sr-only">
                  Categoria
                </label>
                <select
                  id="busca-categoria"
                  value={categoriaFiltro}
                  onChange={(e) => setCategoriaFiltro(e.target.value)}
                  className="h-11 w-full appearance-none rounded-xl border border-white/10 bg-[#0A0A0A]/55 pr-9 pl-3.5 text-sm font-medium text-[#F8F7F4] transition-colors focus:border-[#A3E635] focus:outline-none cursor-pointer [&>option]:bg-[#18181B]"
                >
                  <option value="">Todas as categorias</option>
                  {CATEGORIAS_BUSCA.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat.length === 1 ? `Cat. ${cat}` : cat}
                    </option>
                  ))}
                </select>
                <ChevronDown className="pointer-events-none absolute top-1/2 right-3 h-4 w-4 -translate-y-1/2 text-[#A3E635]" />
              </div>

              <div className="relative">
                <label htmlFor="filtro-plataforma" className="sr-only">
                  Plataforma
                </label>
                <select
                  id="filtro-plataforma"
                  name="plataforma"
                  aria-label="Filtrar por plataforma de inscrição"
                  value={plataformaFiltro}
                  onChange={(e) => setPlataformaFiltro(e.target.value)}
                  className="h-11 w-full appearance-none rounded-xl border border-white/10 bg-[#0A0A0A]/55 pr-9 pl-3.5 text-sm font-medium text-[#F8F7F4] transition-colors focus:border-[#A3E635] focus:outline-none cursor-pointer [&>option]:bg-[#18181B]"
                >
                  <option value="">Todas as plataformas</option>
                  {metricas.plataformasLista.map((plat) => (
                    <option key={plat} value={plat}>
                      Via {plat}
                    </option>
                  ))}
                </select>
                <ChevronDown className="pointer-events-none absolute top-1/2 right-3 h-4 w-4 -translate-y-1/2 text-[#A3E635]" />
              </div>
            </div>

            {/* Linha 3: Atalhos diretos para Gemini IA (busca na web ou extração de divulgação) */}
            <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-white/10 pt-3">
              <p className="text-xs text-[#A1A1AA]">
                Procurando um torneio específico que ainda não está no calendário?
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    abrirBuscaGeminiIA(
                      Boolean(
                        nomeFiltro.trim() ||
                          ondeFiltro.trim() ||
                          estadoFiltro ||
                          esporteFiltro !== 'Todos'
                      ),
                      'buscar'
                    )
                  }
                  className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[#A3E635]/40 bg-[#A3E635]/12 px-3.5 text-xs font-semibold text-[#A3E635] transition-colors hover:bg-[#A3E635]/20 cursor-pointer"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  Buscar na web com Gemini IA
                </button>
                <button
                  type="button"
                  onClick={() => abrirBuscaGeminiIA(false, 'extrair')}
                  className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-white/12 bg-white/5 px-3.5 text-xs font-semibold text-[#E4E4E7] transition-colors hover:border-white/25 hover:bg-white/10 cursor-pointer"
                >
                  Colar texto de WhatsApp / Instagram
                </button>
              </div>
            </div>
          </form>

          {/* Painel Interativo Gemini IA (Busca Web + Extrator de Texto + Editor Editável) */}
          <AssistenteGeminiSection
            aberto={painelIaAberto}
            abaInicial={abaIaInicial}
            contextoBusca={{
              consulta: nomeFiltro.trim(),
              esporte: esporteFiltro,
              cidade: ondeFiltro.trim(),
              estado: estadoFiltro,
              categoria: categoriaFiltro,
              periodo: periodoFiltro,
            }}
            dispararBuscaSeq={dispararBuscaIaSeq}
            onFechar={() => setPainelIaAberto(false)}
            onTorneioSalvo={fetchTorneios}
          />

          {/* Lugares já procurados (só aparece após o usuário buscar algum lugar/estado — nenhum estado pré-exposto) */}
          <div id="resultados-torneios" className="space-y-3">
            {lugaresProcurados.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-white/10 bg-[#18181B]/70 px-4 py-3">
                <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#A1A1AA]">
                  <History className="h-4 w-4 text-[#A3E635]" />
                  Lugares procurados:
                </span>

                <div className="flex flex-wrap items-center gap-2">
                  {lugaresProcurados.map((lugar) => {
                    const ativo =
                      normalizarBusca(ondeFiltro) === normalizarBusca(lugar.cidade ?? '') &&
                      estadoFiltro === (lugar.estado ?? '');
                    return (
                      <span
                        key={lugar.id}
                        className={cn(
                          'inline-flex items-center rounded-full border text-sm font-medium transition-all',
                          ativo
                            ? 'border-[#A3E635] bg-[#A3E635]/15 text-[#A3E635]'
                            : 'border-white/12 bg-[#0A0A0A]/80 text-[#E4E4E7] hover:border-white/30'
                        )}
                      >
                        <button
                          type="button"
                          onClick={() => aplicarLugarProcurado(lugar)}
                          className="inline-flex items-center gap-1.5 py-1.5 pr-1.5 pl-3.5 cursor-pointer"
                        >
                          <MapPin className="h-3.5 w-3.5 text-[#A3E635]" />
                          {lugar.label}
                        </button>
                        <button
                          type="button"
                          onClick={() => removerLugarProcurado(lugar.id)}
                          aria-label={`Remover ${lugar.label} dos lugares procurados`}
                          className="rounded-full p-1.5 text-[#A1A1AA] transition-colors hover:text-[#F8F7F4] cursor-pointer"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </span>
                    );
                  })}
                </div>

                <button
                  type="button"
                  onClick={limparHistoricoLugares}
                  className="ml-auto text-xs font-medium text-[#A1A1AA] transition-colors hover:text-[#F8F7F4] cursor-pointer"
                >
                  Limpar histórico
                </button>
              </div>
            )}

            {/* Contador + Botão limpar filtros ativos */}
            {!loading && !loadError && (
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-sm font-medium text-[#A1A1AA] sm:text-base">
                  Mostrando{' '}
                  <strong className="font-semibold text-[#F8F7F4]">
                    {torneiosFiltrados.length}
                  </strong>{' '}
                  {torneiosFiltrados.length === 1 ? 'torneio' : 'torneios'} — clique em qualquer
                  etapa para ver detalhes ou ir à inscrição oficial.
                </p>

                {temFiltrosAtivos && (
                  <button
                    type="button"
                    onClick={limparFiltros}
                    className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-white/15 bg-white/6 px-4 text-sm font-semibold text-[#A3E635] transition-colors hover:bg-white/12 cursor-pointer"
                  >
                    <RotateCcw className="h-4 w-4" />
                    Limpar filtros
                  </button>
                )}
              </div>
            )}
          </div>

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
                Nenhum torneio encontrado no calendário com esses filtros
              </h3>
              <p className="mt-1 max-w-lg text-sm text-[#A1A1AA]">
                Use o <strong className="text-[#F8F7F4]">Gemini IA</strong> para pesquisar este
                torneio na web em tempo real (LetzPlay, Tênis Integrado, OTicket Play, federações e
                arenas) ou limpe os filtros para ver todas as etapas abertas.
              </p>
              <div className="mt-5 flex flex-wrap justify-center gap-2.5">
                <Button
                  type="button"
                  variant="lime"
                  onClick={() => abrirBuscaGeminiIA(true, 'buscar')}
                  className="bg-[#A3E635] font-bold text-[#0A0A0A] hover:bg-[#84CC16]"
                >
                  <Sparkles className="h-4 w-4" />
                  Pesquisar na web com Gemini IA
                </Button>
                {temFiltrosAtivos && (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={limparFiltros}
                    className="border-white/18 bg-white/5 text-[#F8F7F4] hover:bg-white/12 hover:text-[#F8F7F4]"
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
              <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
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

            {/* Assistente Gemini IA para criar convite de WhatsApp + checklist pré-etapa */}
            <ConviteIaTorneioPanel torneio={torneioAtivo} />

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
