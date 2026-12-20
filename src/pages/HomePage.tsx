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
  PencilLine,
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
  formatDateTimeSaoPauloBR,
  formatFullDateBR,
  classificarRegiaoSP,
  getMinActiveDateSaoPauloISO,
  isTorneioVigenteD1,
  matchesPeriodo,
  trackInscricaoClick,
  trackWhatsAppShare,
  type PeriodoFiltro,
  type RegiaoSP,
} from '@/lib/torneios';
import type { Torneio } from '@/types/database';
import { Navbar } from '@/components/Navbar';
import { TorneioCard } from '@/components/TorneioCard';
import { CalendarioMensal } from '@/components/CalendarioMensal';
import { ComoFuncionaSection } from '@/components/ComoFuncionaSection';
import { RadarAlertasSection } from '@/components/RadarAlertasSection';
import { OrganizadoresSection } from '@/components/OrganizadoresSection';
import { QuemSomosSection } from '@/components/QuemSomosSection';
import { EnvioRapidoTorneioModal } from '@/components/EnvioRapidoTorneioModal';
import { ConviteIaTorneioPanel } from '@/components/AssistenteGeminiSection';
import {
  formatPlatformDisplayBadge,
  isNonAutoReadableTournament,
} from '@/services/ingestion';
import { Logo } from '@/components/Logo';
import { Button } from '@/components/ui/button';
import { cn, sanitizeExternalUrl } from '@/lib/utils';

const CATEGORIAS_BUSCA = ['Iniciante', 'D', 'C', 'B', 'A', 'Open', 'Mista'];

const FORMATOS_TORNEIO = [
  'Todos',
  'Simples',
  'Dupla Masculina',
  'Dupla Feminina',
  'Mista',
  'Super 8',
  'Rei/Rainha da Praia',
] as const;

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

const ESTADO_PADRAO = 'SP';

const REGIOES_SP: { id: Exclude<RegiaoSP, ''>; label: string }[] = [
  { id: 'capital', label: 'Capital' },
  { id: 'litoral', label: 'Litoral' },
  { id: 'interior', label: 'Interior' },
];

const ZONAS_SP = [
  'Todas as zonas',
  'Zona Norte',
  'Zona Sul',
  'Zona Leste',
  'Zona Oeste',
  'Centro',
] as const;

const BAIRROS_POR_ZONA_SP: Record<Exclude<(typeof ZONAS_SP)[number], 'Todas as zonas'>, string[]> = {
  'Zona Norte': [
    'santana', 'tucuruvi', 'casa verde', 'vila maria', 'freguesia do o', 'jaragua',
    'limao', 'cachoeirinha', 'tremembe', 'pirituba', 'perus', 'parque sao domingos',
    'zona norte',
  ],
  'Zona Sul': [
    'moema', 'vila mariana', 'itaim bibi', 'brooklin', 'campo belo', 'santo amaro',
    'morumbi', 'interlagos', 'ipiranga', 'jabaquara', 'saude', 'vila olimpia',
    'chacara flora', 'socorro', 'cidade dutra', 'grajau', 'jardim sao luis',
    'campo limpo', 'vila andrade', 'zona sul',
  ],
  'Zona Leste': [
    'tatuape', 'mooca', 'analia franco', 'penha', 'itaquera', 'vila prudente',
    'sapopemba', 'sao mateus', 'aricanduva', 'vila matilde', 'carrao', 'agua rasa',
    'belem', 'ermelino matarazzo', 'sao miguel', 'itaim paulista', 'guaianases',
    'zona leste',
  ],
  'Zona Oeste': [
    'pinheiros', 'perdizes', 'lapa', 'pompeia', 'barra funda', 'butanta',
    'jaguare', 'vila leopoldina', 'alto de pinheiros', 'jardim paulista',
    'sumare', 'rio pequeno', 'raposo tavares', 'vila sonia', 'zona oeste',
  ],
  Centro: [
    'centro', 'bela vista', 'consolacao', 'higienopolis', 'republica', 'liberdade',
    'santa cecilia', 'cambuci', 'aclimacao', 'bom retiro', 'bras', 'pari',
  ],
};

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
  const [ultimaAtualizacao, setUltimaAtualizacao] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [torneioAtivo, setTorneioAtivo] = useState<Torneio | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [envioRapidoAberto, setEnvioRapidoAberto] = useState(false);
  const [torneioParaAtualizar, setTorneioParaAtualizar] = useState<Torneio | null>(null);

  function abrirNovoEnvioRapido() {
    setTorneioParaAtualizar(null);
    setEnvioRapidoAberto(true);
  }

  function abrirCorrecaoTorneio(torneio: Torneio) {
    setTorneioAtivo(null);
    setTorneioParaAtualizar(torneio);
    setEnvioRapidoAberto(true);
  }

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
  const [dataDe, setDataDe] = useState('');
  const [dataAte, setDataAte] = useState('');
  const [categoriaFiltro, setCategoriaFiltro] = useState('');
  const [formatoFiltro, setFormatoFiltro] = useState('Todos');
  const [isDark, setIsDark] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return window.localStorage.getItem('racketon_theme') === 'dark';
  });

  function toggleTheme() {
    setIsDark((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem('racketon_theme', next ? 'dark' : 'light');
      } catch {
        // ignora
      }
      return next;
    });
  }
  const [estadoFiltro, setEstadoFiltro] = useState(() => {
    const uf = (searchParams.get('estado') || '').trim().toUpperCase();
    if (NOME_ESTADO_POR_UF.has(uf)) return uf;
    // Padrão de busca: São Paulo (a menos que a URL peça uma cidade específica sem estado)
    return searchParams.get('cidade') || searchParams.get('busca') ? '' : ESTADO_PADRAO;
  });
  const [regiaoFiltro, setRegiaoFiltro] = useState<RegiaoSP>('');
  const [zonaSpFiltro, setZonaSpFiltro] = useState<string>('Todas as zonas');
  const [filtrosAvancadosAberto, setFiltrosAvancadosAberto] = useState(false);
  const [plataformaFiltro, setPlataformaFiltro] = useState('');
  const [visualizacao, setVisualizacao] = useState<'grid' | 'calendario'>('grid');
  const [limiteCards, setLimiteCards] = useState(18);
  const [lugaresProcurados, setLugaresProcurados] = useState<LugarProcurado[]>(() =>
    carregarLugaresProcurados()
  );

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
      const minDateD1 = getMinActiveDateSaoPauloISO();
      const [{ data, error }, logRes] = await Promise.all([
        neon
          .from('torneios')
          .select('*')
          .eq('status', 'publicado')
          .gte('data_inicio', minDateD1)
          .order('data_inicio', { ascending: true }),
        neon
          .from('ingestion_logs')
          .select('created_at')
          .order('created_at', { ascending: false })
          .limit(1),
      ]);

      if (error) {
        console.error('[Hub das Raquetes] Erro ao buscar torneios:', error);
        setLoadError('Não foi possível carregar os torneios no momento. Tente novamente.');
      } else {
        const lista = ((data as Torneio[]) ?? []).filter((t) => isTorneioVigenteD1(t, minDateD1));
        setTorneios(lista);

        const lastLogIso = (logRes.data as { created_at?: string }[] | null)?.[0]?.created_at;
        const maxTorneioSync = lista.reduce<string>(
          (max, item) => (item.ultima_sincronizacao > max ? item.ultima_sincronizacao : max),
          ''
        );
        const bestTimestamp =
          lastLogIso && maxTorneioSync
            ? lastLogIso > maxTorneioSync
              ? lastLogIso
              : maxTorneioSync
            : lastLogIso || maxTorneioSync;
        if (bestTimestamp) {
          setUltimaAtualizacao(formatDateTimeSaoPauloBR(bestTimestamp));
        }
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
    const minDateD1 = getMinActiveDateSaoPauloISO();
    const ativos = torneios.filter((t) => isTorneioVigenteD1(t, minDateD1));
    const proximos7 = ativos.filter((t) => matchesPeriodo(t, 'proximos_7'));
    const cidades = new Set(ativos.map((t) => `${t.cidade} - ${t.estado}`));
    const cidadesNomes = Array.from(new Set(ativos.map((t) => t.cidade))).sort((a, b) =>
      a.localeCompare(b, 'pt-BR')
    );
    const estados = new Set(ativos.map((t) => t.estado));
    estados.add(ESTADO_PADRAO);
    const cidadesPorEstado = ativos
      .filter((t) => !estadoFiltro || t.estado === estadoFiltro)
      .map((t) => `${t.cidade} - ${t.estado}`);
    const cidadesFiltradasSet = new Set(cidadesPorEstado);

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
      const platCanonica = formatPlatformDisplayBadge(t.plataforma_origem);
      porPlataforma[platCanonica] = (porPlataforma[platCanonica] ?? 0) + 1;
    }

    return {
      totalAtivos: ativos.length,
      proximos7: proximos7.length,
      porEsporte,
      porPlataforma,
      cidadesLista: Array.from(cidadesFiltradasSet).sort((a, b) => a.localeCompare(b, 'pt-BR')),
      cidadesTodoBrasil: Array.from(cidades).sort((a, b) => a.localeCompare(b, 'pt-BR')),
      cidadesNomes,
      estadosLista: Array.from(estados).sort((a, b) => {
        if (a === ESTADO_PADRAO) return -1;
        if (b === ESTADO_PADRAO) return 1;
        return a.localeCompare(b, 'pt-BR');
      }),
    };
  }, [torneios, estadoFiltro]);

  const torneiosFiltrados = useMemo(() => {
    const termoNome = normalizarBusca(nomeFiltro);
    const termoOnde = normalizarBusca(ondeFiltro);
    const termoNormalizado = termoOnde.replace(/\s*-\s*/g, ' ').replace(/\s+/g, ' ');

    const minDateD1 = getMinActiveDateSaoPauloISO();
    const filtrados = torneios.filter((t) => {
      if (!isTorneioVigenteD1(t, minDateD1)) return false;
      if (esporteFiltro !== 'Todos' && t.esporte !== esporteFiltro) return false;
      if (estadoFiltro && t.estado !== estadoFiltro) return false;
      if (
        estadoFiltro === ESTADO_PADRAO &&
        regiaoFiltro &&
        classificarRegiaoSP(t.cidade) !== regiaoFiltro
      ) {
        return false;
      }
      if (
        estadoFiltro === ESTADO_PADRAO &&
        regiaoFiltro === 'capital' &&
        zonaSpFiltro !== 'Todas as zonas'
      ) {
        const bairros =
          BAIRROS_POR_ZONA_SP[zonaSpFiltro as Exclude<(typeof ZONAS_SP)[number], 'Todas as zonas'>];
        if (bairros) {
          const textoLocal = normalizarBusca(
            `${t.endereco || ''} ${t.local_nome || ''} ${t.titulo || ''}`
          );
          if (!bairros.some((b) => textoLocal.includes(b))) return false;
        }
      }
      if (
        plataformaFiltro &&
        formatPlatformDisplayBadge(t.plataforma_origem) !==
          formatPlatformDisplayBadge(plataformaFiltro)
      ) {
        return false;
      }

      if (termoNome) {
        const nomeHaystack = normalizarBusca(
          `${t.titulo} ${t.local_nome} ${t.cidade} ${t.descricao || ''} ${t.plataforma_origem}`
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

      if (!matchesPeriodo(t, periodoFiltro, undefined, { de: dataDe, ate: dataAte })) {
        return false;
      }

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

      if (formatoFiltro && formatoFiltro !== 'Todos') {
        const alvoFmt = normalizarBusca(formatoFiltro);
        const textoModalidades = normalizarBusca((t.modalidades ?? []).join(' '));
        const textoTitulo = normalizarBusca(t.titulo);
        const textoCategorias = normalizarBusca((t.categorias ?? []).join(' '));
        const combinado = `${textoModalidades} ${textoTitulo} ${textoCategorias}`;
        if (!combinado.includes(alvoFmt)) return false;
      }

      return true;
    });

    return [...filtrados].sort((a, b) => {
      if (termoNormalizado) {
        const aCidade = normalizarBusca(`${a.cidade} ${a.estado}`).includes(termoNormalizado) ? 0 : 1;
        const bCidade = normalizarBusca(`${b.cidade} ${b.estado}`).includes(termoNormalizado) ? 0 : 1;
        if (aCidade !== bCidade) return aCidade - bCidade;
      }
      return (a.data_fim || a.data_inicio).localeCompare(b.data_fim || b.data_inicio);
    });
  }, [
    torneios,
    nomeFiltro,
    esporteFiltro,
    ondeFiltro,
    periodoFiltro,
    dataDe,
    dataAte,
    categoriaFiltro,
    formatoFiltro,
    estadoFiltro,
    regiaoFiltro,
    zonaSpFiltro,
    plataformaFiltro,
  ]);

  const qtdFiltrosAvancadosAtivos =
    (periodoFiltro !== 'todos' ? 1 : 0) +
    (categoriaFiltro ? 1 : 0) +
    (formatoFiltro !== 'Todos' ? 1 : 0) +
    (estadoFiltro === ESTADO_PADRAO && regiaoFiltro === 'capital' && zonaSpFiltro !== 'Todas as zonas'
      ? 1
      : 0);

  const temFiltrosAtivos =
    Boolean(nomeFiltro.trim()) ||
    esporteFiltro !== 'Todos' ||
    Boolean(ondeFiltro.trim()) ||
    periodoFiltro !== 'todos' ||
    Boolean(dataDe) ||
    Boolean(dataAte) ||
    Boolean(categoriaFiltro) ||
    formatoFiltro !== 'Todos' ||
    estadoFiltro !== ESTADO_PADRAO ||
    Boolean(regiaoFiltro) ||
    (estadoFiltro === ESTADO_PADRAO && regiaoFiltro === 'capital' && zonaSpFiltro !== 'Todas as zonas') ||
    Boolean(plataformaFiltro);

  function limparFiltros() {
    setNomeFiltro('');
    setEsporteFiltro('Todos');
    setOndeFiltro('');
    setRegiaoFiltro('');
    setZonaSpFiltro('Todas as zonas');
    setPeriodoFiltro('todos');
    setDataDe('');
    setDataAte('');
    setCategoriaFiltro('');
    setFormatoFiltro('Todos');
    setEstadoFiltro(ESTADO_PADRAO);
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
    const rotuloCidade =
      estadoFiltro === ESTADO_PADRAO
        ? REGIOES_SP.find((r) => r.id === regiaoFiltro)?.label ?? ''
        : ondeFiltro;
    registrarLugarProcurado(rotuloCidade, estadoFiltro);
    const target = document.getElementById('resultados-torneios');
    if (target) {
      target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }

  function handleSelecionarEstado(uf: string) {
    setEstadoFiltro(uf);
    if (uf === ESTADO_PADRAO) {
      setOndeFiltro('');
    } else {
      setRegiaoFiltro('');
      setZonaSpFiltro('Todas as zonas');
    }
    if (uf) {
      registrarLugarProcurado(uf === ESTADO_PADRAO ? '' : ondeFiltro, uf);
    }
  }

  function aplicarLugarProcurado(lugar: LugarProcurado) {
    const regiaoId = REGIOES_SP.find(
      (r) => normalizarBusca(r.label) === normalizarBusca(lugar.cidade ?? '')
    )?.id;
    const isSpRegiao = (lugar.estado ?? '') === ESTADO_PADRAO && Boolean(regiaoId);

    const jaAtivo = isSpRegiao
      ? estadoFiltro === ESTADO_PADRAO && regiaoFiltro === regiaoId
      : normalizarBusca(ondeFiltro) === normalizarBusca(lugar.cidade ?? '') &&
        estadoFiltro === (lugar.estado ?? '');

    if (jaAtivo) {
      setOndeFiltro('');
      setRegiaoFiltro('');
      setEstadoFiltro(ESTADO_PADRAO);
      return;
    }

    if (isSpRegiao && regiaoId) {
      setEstadoFiltro(ESTADO_PADRAO);
      setRegiaoFiltro(regiaoId);
      setOndeFiltro('');
    } else if ((lugar.estado ?? '') === ESTADO_PADRAO && !lugar.cidade) {
      setEstadoFiltro(ESTADO_PADRAO);
      setRegiaoFiltro('');
      setOndeFiltro('');
    } else {
      setEstadoFiltro(lugar.estado ?? '');
      setRegiaoFiltro('');
      setOndeFiltro(lugar.cidade ?? '');
    }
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
    setRegiaoFiltro('');
    setZonaSpFiltro('Todas as zonas');
    setPeriodoFiltro('todos');
    setDataDe('');
    setDataAte('');
    setCategoriaFiltro('');
    setEstadoFiltro('');
    setPlataformaFiltro(plataforma);
    setLimiteCards(18);
    scrollToCalendario();
  }

  return (
    <div
      className={cn(
        'flex min-h-[100dvh] flex-col transition-colors',
        isDark ? 'bg-[#0A0A0A] text-[#F8F7F4]' : 'bg-[#F8F9FA] text-[#111111]'
      )}
    >
      <Navbar
        totalTorneios={loading ? null : metricas.totalAtivos}
        ultimaAtualizacao={ultimaAtualizacao}
        isDark={isDark}
        onToggleTheme={toggleTheme}
        onEnviarTorneio={abrirNovoEnvioRapido}
      />

      {/* 01 · HERO FOTOGRÁFICO COMPACTO E ELEGANTE */}
      <section className="relative overflow-hidden border-b border-zinc-200 bg-[#0A0A0A] pt-24 pb-10 text-[#F8F7F4] sm:pt-28 sm:pb-12">
        <img
          src="/assets/video/hero-poster.webp"
          alt="Quadra de esportes de raquete"
          className="pointer-events-none absolute inset-0 h-full w-full select-none object-cover object-center opacity-80 brightness-110"
        />
        <div
          className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#0A0A0A]/80 via-[#0A0A0A]/45 to-[#0A0A0A]/15"
          aria-hidden="true"
        />
        <div className="relative z-10 mx-auto flex max-w-7xl flex-col items-start gap-6 px-4 sm:px-6 md:flex-row md:items-center md:justify-between lg:px-8">
          <div className="max-w-2xl space-y-3">
            <h1 className="font-display text-3xl font-bold tracking-tight text-white drop-shadow-sm sm:text-5xl">
              Todos os torneios de raquete do Brasil em um só lugar.
            </h1>
            <p className="text-base text-zinc-100 drop-shadow-sm sm:text-lg">
              Beach Tennis, Tênis, Padel e Pickleball. Filtre por cidade, data e formato,
              chame sua dupla no WhatsApp e acesse a inscrição oficial.
            </p>
          </div>
          <div className="flex w-full justify-center md:w-auto md:shrink-0 md:justify-end">
            <img
              src="/assets/logo-hr.jpg"
              alt="Hub das Raquetes"
              className="h-24 w-auto select-none object-contain mix-blend-screen drop-shadow-[0_4px_24px_rgba(0,0,0,0.6)] sm:h-28 md:h-36 lg:h-44"
            />
          </div>
        </div>
      </section>

      {/* 02 · CALENDÁRIO & VITRINE INTERATIVA DE TORNEIOS */}
      <main
        id="torneios"
        className={cn(
          'scroll-mt-14 py-12 sm:py-16',
          isDark ? 'bg-[#0A0A0A] text-[#F8F7F4]' : 'bg-[#F8F9FA] text-[#111111]'
        )}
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

          {/* 4 Seletores Compactos de Modalidade */}
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 sm:gap-3">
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
                    'group flex items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-left transition-all duration-200 cursor-pointer',
                    active
                      ? 'border-[#A3E635] bg-[#A3E635]/15'
                      : 'border-white/10 bg-[#18181B] hover:border-white/25'
                  )}
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <span className={cn('h-2.5 w-2.5 shrink-0 rounded-full', estilo.dot)} />
                    <span className="truncate font-display text-sm font-bold tracking-tight text-[#F8F7F4] sm:text-base">
                      {esp}
                    </span>
                  </div>
                  <span
                    className={cn(
                      'shrink-0 font-mono text-xs font-semibold',
                      active ? 'text-[#A3E635]' : 'text-[#A1A1AA]'
                    )}
                  >
                    {loading ? '--' : count}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Barra de Busca Editorial & Enxuta */}
          <form
            onSubmit={handleSearchSubmit}
            className="space-y-2.5 rounded-2xl border border-white/12 bg-[#18181B] p-3.5 shadow-xl shadow-black/30 sm:p-4"
          >
            {/* Linha 1: Estado (SP primeiro e padrão) -> Região/Cidade -> Nome do torneio -> Buscar */}
            <div className="grid grid-cols-1 gap-3 md:grid-cols-12 md:items-stretch">
              <div className="rounded-xl border border-white/12 bg-[#0A0A0A]/80 px-4 py-3 transition-colors focus-within:border-[#A3E635]/70 md:col-span-3">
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
                    <option value="SP">SP — São Paulo</option>
                    <option value="">Todos os estados</option>
                    {metricas.estadosLista
                      .filter((uf) => uf.toUpperCase() !== ESTADO_PADRAO)
                      .map((uf) => {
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

              {estadoFiltro === ESTADO_PADRAO ? (
                <div className="rounded-xl border border-white/12 bg-[#0A0A0A]/80 px-4 py-3 transition-colors focus-within:border-[#A3E635]/70 md:col-span-3">
                  <label
                    htmlFor="filtro-regiao-sp"
                    className="block font-mono text-xs font-semibold uppercase tracking-[0.14em] text-[#A1A1AA]"
                  >
                    Cidade / Região (SP)
                  </label>
                  <div className="relative mt-1 flex items-center gap-2">
                    <MapPin className="h-4 w-4 shrink-0 text-[#A3E635]" />
                    <select
                      id="filtro-regiao-sp"
                      aria-label="Região de São Paulo"
                      value={regiaoFiltro}
                      onChange={(e) => setRegiaoFiltro(e.target.value as RegiaoSP)}
                      className="w-full appearance-none bg-transparent pr-6 text-base font-medium text-[#F8F7F4] focus:outline-none cursor-pointer [&>option]:bg-[#18181B] [&>option]:text-[#F8F7F4]"
                    >
                      <option value="">Todas (Capital, Litoral e Interior)</option>
                      {REGIOES_SP.map((reg) => (
                        <option key={reg.id} value={reg.id}>
                          {reg.label}
                        </option>
                      ))}
                    </select>
                    <ChevronDown className="pointer-events-none absolute right-0 h-4 w-4 text-[#A3E635]" />
                  </div>
                </div>
              ) : (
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
              )}

              <div className="rounded-xl border border-white/12 bg-[#0A0A0A]/80 px-4 py-3 transition-colors focus-within:border-[#A3E635]/70 md:col-span-4">
                <label
                  htmlFor="busca-nome"
                  className="block font-mono text-xs font-semibold uppercase tracking-[0.14em] text-[#A1A1AA]"
                >
                  Torneio ou arena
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

            {/* Botão expansível "+ Filtros avançados" */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-2.5">
              <button
                type="button"
                onClick={() => setFiltrosAvancadosAberto((prev) => !prev)}
                aria-expanded={filtrosAvancadosAberto}
                className={cn(
                  'inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-semibold transition-colors cursor-pointer',
                  qtdFiltrosAvancadosAtivos > 0 || filtrosAvancadosAberto
                    ? 'border-[#A3E635]/50 bg-[#A3E635]/12 text-[#A3E635]'
                    : 'border-white/12 bg-[#0A0A0A]/60 text-[#D4D4D8] hover:border-white/25 hover:text-white'
                )}
              >
                <span>{filtrosAvancadosAberto ? '− Ocultar filtros avançados' : '+ Filtros avançados'}</span>
                {qtdFiltrosAvancadosAtivos > 0 && (
                  <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-[#A3E635] px-1.5 font-mono text-[11px] font-bold text-[#0A0A0A]">
                    {qtdFiltrosAvancadosAtivos}
                  </span>
                )}
              </button>

              {temFiltrosAtivos && (
                <button
                  type="button"
                  onClick={limparFiltros}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-[#A1A1AA] transition-colors hover:text-[#A3E635] cursor-pointer"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Limpar filtros
                </button>
              )}
            </div>

            {filtrosAvancadosAberto && (
              <div className="space-y-3 border-t border-white/10 pt-3 animate-in fade-in duration-200">
                {estadoFiltro === ESTADO_PADRAO && regiaoFiltro === 'capital' && (
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-semibold uppercase tracking-wider text-[#A1A1AA]">
                      Zona de SP:
                    </span>
                    {ZONAS_SP.map((zona) => {
                      const ativo = zonaSpFiltro === zona;
                      return (
                        <button
                          key={zona}
                          type="button"
                          onClick={() => setZonaSpFiltro(zona)}
                          className={cn(
                            'rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer',
                            ativo
                              ? 'border-[#A3E635] bg-[#A3E635] text-[#0A0A0A]'
                              : 'border-white/12 bg-[#0A0A0A]/60 text-[#D4D4D8] hover:border-white/25'
                          )}
                        >
                          {zona}
                        </button>
                      );
                    })}
                  </div>
                )}

                {/* Linha 2: Filtros Avançados (Data/período, Categoria, Formato) distribuídos uniformemente */}
                <div
                  className={cn(
                    'grid grid-cols-1 gap-2.5',
                    periodoFiltro === 'personalizado'
                      ? 'sm:grid-cols-2 lg:grid-cols-5'
                      : 'sm:grid-cols-3'
                  )}
                >
              <div className="relative">
                <label htmlFor="busca-quando" className="sr-only">
                  Quando
                </label>
                <select
                  id="busca-quando"
                  value={periodoFiltro}
                  onChange={(e) => {
                    const novo = e.target.value as PeriodoFiltro;
                    setPeriodoFiltro(novo);
                    if (novo !== 'personalizado') {
                      setDataDe('');
                      setDataAte('');
                    }
                  }}
                  className="h-11 w-full appearance-none rounded-xl border border-white/10 bg-[#0A0A0A]/55 pr-9 pl-3.5 text-sm font-medium text-[#F8F7F4] transition-colors focus:border-[#A3E635] focus:outline-none cursor-pointer [&>option]:bg-[#18181B]"
                >
                  <option value="todos">Qualquer data</option>
                  <option value="fim_de_semana">Este Fim de Semana</option>
                  <option value="proximos_7">Próximos 7 dias</option>
                  <option value="este_mes">Este Mês</option>
                  <option value="proximo_mes">Próximo Mês</option>
                  <option value="personalizado">Personalizado (escolher datas)</option>
                </select>
                <ChevronDown className="pointer-events-none absolute top-1/2 right-3 h-4 w-4 -translate-y-1/2 text-[#A3E635]" />
              </div>

              {periodoFiltro === 'personalizado' && (
                <>
                  <div className="flex h-11 items-center gap-2 rounded-xl border border-[#A3E635]/35 bg-[#0A0A0A]/75 px-3.5">
                    <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[#A3E635]">
                      De
                    </span>
                    <input
                      id="busca-data-de"
                      type="date"
                      aria-label="Data inicial"
                      value={dataDe}
                      onChange={(e) => {
                        const novaDe = e.target.value;
                        setDataDe(novaDe);
                        if (dataAte && novaDe && dataAte < novaDe) {
                          setDataAte(novaDe);
                        }
                      }}
                      className="w-full min-w-0 bg-transparent text-sm font-medium text-[#F8F7F4] [color-scheme:dark] focus:outline-none"
                    />
                    {dataDe && (
                      <button
                        type="button"
                        onClick={() => setDataDe('')}
                        aria-label="Limpar data inicial"
                        className="text-white/45 hover:text-white cursor-pointer"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>

                  <div className="flex h-11 items-center gap-2 rounded-xl border border-[#A3E635]/35 bg-[#0A0A0A]/75 px-3.5">
                    <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[#A3E635]">
                      Até
                    </span>
                    <input
                      id="busca-data-ate"
                      type="date"
                      aria-label="Data final"
                      min={dataDe || undefined}
                      value={dataAte}
                      onChange={(e) => setDataAte(e.target.value)}
                      className="w-full min-w-0 bg-transparent text-sm font-medium text-[#F8F7F4] [color-scheme:dark] focus:outline-none"
                    />
                    {dataAte && (
                      <button
                        type="button"
                        onClick={() => setDataAte('')}
                        aria-label="Limpar data final"
                        className="text-white/45 hover:text-white cursor-pointer"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </>
              )}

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
                <label htmlFor="busca-formato" className="sr-only">
                  Formato do torneio
                </label>
                <select
                  id="busca-formato"
                  value={formatoFiltro}
                  onChange={(e) => setFormatoFiltro(e.target.value)}
                  className="h-11 w-full appearance-none rounded-xl border border-white/10 bg-[#0A0A0A]/55 pr-9 pl-3.5 text-sm font-medium text-[#F8F7F4] transition-colors focus:border-[#A3E635] focus:outline-none cursor-pointer [&>option]:bg-[#18181B]"
                >
                  {FORMATOS_TORNEIO.map((fmt) => (
                    <option key={fmt} value={fmt}>
                      {fmt === 'Todos' ? 'Todos os formatos' : fmt}
                    </option>
                  ))}
                </select>
                <ChevronDown className="pointer-events-none absolute top-1/2 right-3 h-4 w-4 -translate-y-1/2 text-[#A3E635]" />
              </div>
            </div>
              </div>
            )}

          </form>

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
                    const regId = REGIOES_SP.find(
                      (r) => normalizarBusca(r.label) === normalizarBusca(lugar.cidade ?? '')
                    )?.id;
                    const ativo =
                      (lugar.estado ?? '') === ESTADO_PADRAO && regId
                        ? estadoFiltro === ESTADO_PADRAO && regiaoFiltro === regId
                        : (lugar.estado ?? '') === ESTADO_PADRAO && !lugar.cidade
                          ? estadoFiltro === ESTADO_PADRAO && !regiaoFiltro
                          : normalizarBusca(ondeFiltro) === normalizarBusca(lugar.cidade ?? '') &&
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
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-sm font-medium text-[#A1A1AA] sm:text-base">
                    Mostrando{' '}
                    <strong className="font-semibold text-[#F8F7F4]">
                      {torneiosFiltrados.length}
                    </strong>{' '}
                    {torneiosFiltrados.length === 1 ? 'torneio' : 'torneios'}
                    {estadoFiltro === ESTADO_PADRAO
                      ? regiaoFiltro
                        ? ` em São Paulo (${REGIOES_SP.find((r) => r.id === regiaoFiltro)?.label})`
                        : ' em São Paulo'
                      : estadoFiltro
                        ? ` em ${estadoFiltro}`
                        : ' em todo o Brasil'}
                  </p>
                  {plataformaFiltro && (
                    <button
                      type="button"
                      onClick={() => setPlataformaFiltro('')}
                      className="inline-flex items-center gap-1.5 rounded-full border border-[#A3E635]/40 bg-[#A3E635]/12 px-3 py-1 text-xs font-semibold text-[#A3E635] hover:bg-[#A3E635]/20 cursor-pointer"
                    >
                      Via {plataformaFiltro}
                      <X className="h-3 w-3" />
                    </button>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {estadoFiltro === ESTADO_PADRAO && !regiaoFiltro && (
                    <button
                      type="button"
                      onClick={() => handleSelecionarEstado('')}
                      className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-white/12 bg-white/5 px-3.5 text-xs font-semibold text-[#D4D4D8] transition-colors hover:border-white/25 hover:text-[#F8F7F4] cursor-pointer"
                    >
                      Ver todo o Brasil
                    </button>
                  )}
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
                Tente ajustar os filtros de busca ou limpe os filtros para ver todas as etapas abertas.
              </p>
              <div className="mt-5 flex flex-wrap justify-center gap-2.5">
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
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                {torneiosFiltrados.slice(0, limiteCards).map((torneio) => (
                  <TorneioCard
                    key={torneio.id}
                    torneio={torneio}
                    onQuickView={(t) => setTorneioAtivo(t)}
                    onRequestUpdate={abrirCorrecaoTorneio}
                    isDark={isDark}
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
      <OrganizadoresSection onEnviarTorneio={abrirNovoEnvioRapido} />

      {/* 05.5 · QUEM SOMOS */}
      <QuemSomosSection isDark={isDark} onEnviarTorneio={abrirNovoEnvioRapido} />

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
                <li>
                  <Link
                    to="/admin/fontes"
                    className="text-[#D4D4D8] transition-colors hover:text-[#A3E635]"
                  >
                    Status das 21 Fontes
                  </Link>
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
                  Via {formatPlatformDisplayBadge(torneioAtivo.plataforma_origem)}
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

              {isNonAutoReadableTournament(torneioAtivo) && (
                <button
                  type="button"
                  onClick={() => abrirCorrecaoTorneio(torneioAtivo)}
                  className="inline-flex h-10 w-full items-center justify-center gap-1.5 rounded-xl border border-white/12 bg-[#0A0A0A]/75 px-3.5 text-xs font-semibold text-[#D4D4D8] transition-colors hover:border-[#A3E635]/50 hover:text-[#A3E635] cursor-pointer"
                >
                  <PencilLine className="h-3.5 w-3.5 text-[#A3E635]" />
                  Atualizar informações deste torneio
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      <EnvioRapidoTorneioModal
        aberto={envioRapidoAberto}
        onFechar={() => {
          setEnvioRapidoAberto(false);
          setTorneioParaAtualizar(null);
        }}
        torneioParaAtualizar={torneioParaAtualizar}
        onSucesso={() => void fetchTorneios()}
      />
    </div>
  );
}
