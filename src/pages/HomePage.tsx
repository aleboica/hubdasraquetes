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
  SlidersHorizontal,
  Tag,
  Trophy,
  X,
} from 'lucide-react';
import { neon } from '@/lib/neon';
import { useToast } from '@/contexts/ToastContext';
import { useTheme } from '@/contexts/theme-context';
import { ESPORTE_ESTILOS, ESPORTES, ESTADOS_BRASIL, type Esporte } from '@/lib/constants';
import {
  buildWhatsAppShareUrl,
  formatDateRange,
  formatDateTimeSaoPauloBR,
  formatFullDateBR,
  getMinActiveDateSaoPauloISO,
  isTorneioVigenteD1,
  matchesPeriodo,
  parseLocalDate,
  trackInscricaoClick,
  trackWhatsAppShare,
  type PeriodoFiltro,
  limparDescricaoPublica
} from '@/lib/torneios';
import { fotosDaLista } from '@/lib/fotos-esporte';
import type { Torneio } from '@/types/database';
import { Navbar } from '@/components/Navbar';
import { TorneioCard } from '@/components/TorneioCard';
import { CalendarioMensal } from '@/components/CalendarioMensal';
import { ComoFuncionaSection } from '@/components/ComoFuncionaSection';
import { RadarAlertasSection } from '@/components/RadarAlertasSection';
import { OrganizadoresSection } from '@/components/OrganizadoresSection';
import { RodapeLegal } from '@/components/RodapeLegal';
import { DestaqueSemana } from '@/components/DestaqueSemana';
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

/** Fotos dos 4 esportes (hero em faixas diagonais, direção B). */
const FOTOS_ESPORTES: { esporte: Esporte; src: string; alt: string; posicao: string }[] = [
  {
    esporte: 'Beach Tennis',
    src: '/assets/img/esportes/beach-tennis.svg',
    alt: 'Jogador de Beach Tennis na areia',
    posicao: 'object-[50%_30%]',
  },
  {
    esporte: 'Tênis',
    src: '/assets/img/esportes/tenis.svg',
    alt: 'Jogador de Tênis no saibro',
    // No desktop a borda diagonal cortava a raquete: janela mais à
    // esquerda empurra a foto para a direita e a raquete aparece inteira.
    posicao: 'object-[38%_30%] lg:object-[16%_30%]',
  },
  {
    esporte: 'Padel',
    src: '/assets/img/esportes/padel.svg',
    alt: 'Jogador de Padel em quadra de vidro',
    // Raquete encostada na diagonal direita no desktop: janela mais à
    // direita traz a raquete para dentro da faixa.
    posicao: 'object-[55%_30%] lg:object-[74%_30%]',
  },
  {
    esporte: 'Pickleball',
    src: '/assets/img/esportes/pickleball.svg',
    alt: 'Jogador de Pickleball com a bola amarela',
    // Paddle na mão esquerda, baixo: janela à esquerda e um pouco
    // abaixo para ele ficar visível no desktop.
    posicao: 'object-[50%_35%] lg:object-[26%_44%]',
  },
];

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

/**
 * Divisão de São Paulo pedida pela usuária:
 * - Capital: somente a cidade de São Paulo (subdividida por zonas);
 * - Litoral Norte: Ubatuba, Caraguatatuba, São Sebastião e Ilhabela;
 * - Litoral Sul: Baixada Santista e litoral sul (Bertioga entra aqui,
 *   pois faz parte da Baixada Santista, junto de Guarujá e Santos);
 * - Interior: todo o restante do estado, incluindo a Grande SP fora da
 *   capital (Guarulhos, Osasco, ABC etc.).
 */
type RegiaoSPFiltro = '' | 'capital' | 'litoral-norte' | 'litoral-sul' | 'interior';

const REGIOES_SP: { id: Exclude<RegiaoSPFiltro, ''>; label: string }[] = [
  { id: 'capital', label: 'Capital' },
  { id: 'litoral-norte', label: 'Litoral Norte' },
  { id: 'litoral-sul', label: 'Litoral Sul' },
  { id: 'interior', label: 'Interior' },
];

const CIDADES_LITORAL_NORTE_SP = new Set(
  ['Ubatuba', 'Caraguatatuba', 'São Sebastião', 'Ilhabela'].map((c) =>
    c.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim()
  )
);

const CIDADES_LITORAL_SUL_SP = new Set(
  [
    'Bertioga',
    'Riviera de São Lourenço',
    'Guarujá',
    'Santos',
    'São Vicente',
    'Cubatão',
    'Praia Grande',
    'Mongaguá',
    'Itanhaém',
    'Peruíbe',
    'Iguape',
    'Ilha Comprida',
    'Cananéia',
  ].map((c) => c.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim())
);

/**
 * Grande SP (Região Metropolitana de São Paulo), só para o pool do
 * Destaque da semana. NÃO muda a classificação do filtro: no filtro,
 * Capital continua sendo só a cidade de São Paulo e a Grande SP
 * continua contando como Interior.
 */
const CIDADES_GRANDE_SP = new Set(
  [
    'São Paulo',
    'Arujá', 'Barueri', 'Biritiba Mirim', 'Caieiras', 'Cajamar',
    'Carapicuíba', 'Cotia', 'Diadema', 'Embu das Artes', 'Embu-Guaçu',
    'Ferraz de Vasconcelos', 'Francisco Morato', 'Franco da Rocha',
    'Guararema', 'Guarulhos', 'Itapecerica da Serra', 'Itapevi',
    'Itaquaquecetuba', 'Jandira', 'Juquitiba', 'Mairiporã', 'Mauá',
    'Mogi das Cruzes', 'Osasco', 'Pirapora do Bom Jesus', 'Poá',
    'Ribeirão Pires', 'Rio Grande da Serra', 'Salesópolis', 'Santa Isabel',
    'Santana de Parnaíba', 'Santo André', 'São Bernardo do Campo',
    'São Caetano do Sul', 'São Lourenço da Serra', 'Suzano',
    'Taboão da Serra', 'Vargem Grande Paulista',
  ].map((c) =>
    c.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim()
  )
);

function ehCapitalOuGrandeSP(cidade: string): boolean {
  const c = cidade
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
  return CIDADES_GRANDE_SP.has(c);
}

function classificarCidadeSP(cidade: string): Exclude<RegiaoSPFiltro, ''> {
  const c = cidade
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
  if (c === 'sao paulo') return 'capital';
  if (CIDADES_LITORAL_NORTE_SP.has(c)) return 'litoral-norte';
  if (CIDADES_LITORAL_SUL_SP.has(c)) return 'litoral-sul';
  return 'interior';
}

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

/** Hoje no fuso America/Sao_Paulo (data vigente do site). */
function hojeSaoPaulo(): Date {
  const partes = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
  const [ano, mes, dia] = partes.split('-').map(Number);
  return new Date(ano, mes - 1, dia);
}

function hojeSaoPauloISO(): string {
  const h = hojeSaoPaulo();
  const mm = String(h.getMonth() + 1).padStart(2, '0');
  const dd = String(h.getDate()).padStart(2, '0');
  return `${h.getFullYear()}-${mm}-${dd}`;
}

/**
 * Regra da vitrine: só torneio que ainda vai começar. Se já começou
 * (inclusive começando hoje), a inscrição já fechou e ele sai do site.
 * Também sai quem tem prazo de inscrição vencido.
 */
function inscricaoAberta(
  t: Pick<Torneio, 'data_inicio' | 'prazo_inscricao'>,
  today: Date
): boolean {
  if (parseLocalDate(t.data_inicio) <= today) return false;
  if (t.prazo_inscricao && parseLocalDate(t.prazo_inscricao) < today) return false;
  return true;
}

/** Rótulo da faixa de data: Hoje, Amanhã ou "sáb · 10 de jan". */
function rotuloFaixaData(dataISO: string, hoje: Date): string {
  const data = parseLocalDate(dataISO);
  const diffDias = Math.round((data.getTime() - hoje.getTime()) / 86_400_000);
  const formatado = new Intl.DateTimeFormat('pt-BR', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  })
    .format(data)
    .replace('.', '');
  if (diffDias === 0) return `Hoje · ${formatado}`;
  if (diffDias === 1) return `Amanhã · ${formatado}`;
  return formatado.charAt(0).toUpperCase() + formatado.slice(1);
}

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
  const [categoriasFiltro, setCategoriasFiltro] = useState<string[]>([]);
  const [formatosFiltro, setFormatosFiltro] = useState<string[]>([]);
  const { isDark, toggleTheme } = useTheme();
  const [estadoFiltro, setEstadoFiltro] = useState(() => {
    const uf = (searchParams.get('estado') || '').trim().toUpperCase();
    if (NOME_ESTADO_POR_UF.has(uf)) return uf;
    // Padrão de busca: São Paulo (a menos que a URL peça uma cidade específica sem estado)
    return searchParams.get('cidade') || searchParams.get('busca') ? '' : ESTADO_PADRAO;
  });
  const [regiaoFiltro, setRegiaoFiltro] = useState<RegiaoSPFiltro>('');
  const [zonaSpFiltro, setZonaSpFiltro] = useState<string>('Todas as zonas');
  const [visualizacao, setVisualizacao] = useState<'grid' | 'calendario'>('grid');
  const [filtroAvancadoAberto, setFiltroAvancadoAberto] = useState(false);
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
    const porEstado: Record<string, number> = {};
    const porRegiaoSP: Record<Exclude<RegiaoSPFiltro, ''>, number> = {
      capital: 0,
      'litoral-norte': 0,
      'litoral-sul': 0,
      interior: 0,
    };
    for (const t of ativos) {
      if (t.estado === ESTADO_PADRAO) {
        porRegiaoSP[classificarCidadeSP(t.cidade)] += 1;
      }
      if (t.esporte in porEsporte) {
        porEsporte[t.esporte] += 1;
      }
      // Contador por estado respeita a modalidade selecionada, na mesma
      // regra da lista (só torneio que ainda vai começar, inscrição aberta).
      if (esporteFiltro === 'Todos' || t.esporte === esporteFiltro) {
        const uf = (t.estado || '').toUpperCase();
        if (uf) porEstado[uf] = (porEstado[uf] ?? 0) + 1;
      }
    }

    return {
      totalAtivos: ativos.length,
      proximos7: proximos7.length,
      porEsporte,
      porEstado,
      porRegiaoSP,
      ultimaAtualizacao: ativos.reduce<string | null>((max, t) => {
        const v = t.ultima_sincronizacao;
        return v && (!max || v > max) ? v : max;
      }, null),
      cidadesLista: Array.from(cidadesFiltradasSet).sort((a, b) => a.localeCompare(b, 'pt-BR')),
      cidadesTodoBrasil: Array.from(cidades).sort((a, b) => a.localeCompare(b, 'pt-BR')),
      cidadesNomes,
      estadosLista: Array.from(estados).sort((a, b) => {
        if (a === ESTADO_PADRAO) return -1;
        if (b === ESTADO_PADRAO) return 1;
        return a.localeCompare(b, 'pt-BR');
      }),
    };
  }, [torneios, estadoFiltro, esporteFiltro]);

  // Destaque da semana: torneio da capital ou da Grande SP que ainda
  // vai começar, escolhido deterministicamente pela semana ISO (mesmo
  // torneio para todo mundo na semana, troca na seguinte). Entre os mais
  // completos (arena/endereço, categorias, premiação, imagem).
  const torneioDestaque = useMemo(() => {
    const today = hojeSaoPaulo();
    const elegiveis = torneios.filter((t) => {
      if (t.estado !== ESTADO_PADRAO) return false;
      if (!ehCapitalOuGrandeSP(t.cidade)) return false;
      return inscricaoAberta(t, today);
    });
    if (elegiveis.length === 0) return null;
    const completude = (t: Torneio) =>
      (t.local_nome &&
      t.local_nome.trim().toLowerCase() !== `${t.cidade} - ${t.estado}`.toLowerCase()
        ? 2
        : 0) +
      (t.endereco ? 2 : 0) +
      Math.min(t.categorias?.length ?? 0, 4) +
      (t.premiacao ? 2 : 0) +
      (t.imagem_url ? 2 : 0) +
      (t.prazo_inscricao ? 1 : 0);
    const pool = [...elegiveis]
      .sort(
        (a, b) =>
          completude(b) - completude(a) ||
          a.data_inicio.localeCompare(b.data_inicio) ||
          a.id.localeCompare(b.id)
      )
      .slice(0, 12);
    // Semana ISO em America/Sao_Paulo (hojeSaoPaulo já é a data local).
    const quinta = new Date(today);
    quinta.setDate(today.getDate() + 4 - (today.getDay() || 7));
    const inicioAno = new Date(quinta.getFullYear(), 0, 1);
    const semana = Math.ceil(((quinta.getTime() - inicioAno.getTime()) / 86_400_000 + 1) / 7);
    const seed = `${quinta.getFullYear()}-W${semana}`;
    let hash = 0;
    for (let i = 0; i < seed.length; i += 1) hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
    return pool[hash % pool.length];
  }, [torneios]);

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
        classificarCidadeSP(t.cidade) !== regiaoFiltro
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

      if (termoNome) {
        const nomeHaystack = normalizarBusca(
          `${t.titulo} ${t.local_nome} ${t.cidade}`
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

      if (categoriasFiltro.length > 0) {
        const bateAlguma = categoriasFiltro.some((catSel) => {
          const alvo = normalizarBusca(catSel);
          const bateCategoria = (t.categorias ?? []).some((c) => {
            const low = normalizarBusca(c);
            if (alvo.length === 1) return low === alvo;
            return low.includes(alvo);
          });
          const bateModalidade =
            alvo === 'mista' &&
            (t.modalidades ?? []).some((m) => normalizarBusca(m).includes('mista'));
          return bateCategoria || bateModalidade;
        });
        if (!bateAlguma) return false;
      }

      if (formatosFiltro.length > 0) {
        const textoModalidades = normalizarBusca((t.modalidades ?? []).join(' '));
        const textoTitulo = normalizarBusca(t.titulo);
        const textoCategorias = normalizarBusca((t.categorias ?? []).join(' '));
        const combinado = `${textoModalidades} ${textoTitulo} ${textoCategorias}`;
        if (!formatosFiltro.some((fmt) => combinado.includes(normalizarBusca(fmt)))) return false;
      }

      return true;
    });

    // Só os que ainda vão começar (D+1), do mais próximo para o mais distante.
    return [...filtrados].sort((a, b) => {
      if (termoNormalizado) {
        const aCidade = normalizarBusca(`${a.cidade} ${a.estado}`).includes(termoNormalizado) ? 0 : 1;
        const bCidade = normalizarBusca(`${b.cidade} ${b.estado}`).includes(termoNormalizado) ? 0 : 1;
        if (aCidade !== bCidade) return aCidade - bCidade;
      }
      const porInicio = a.data_inicio.localeCompare(b.data_inicio);
      if (porInicio !== 0) return porInicio;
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
    categoriasFiltro,
    formatosFiltro,
    estadoFiltro,
    regiaoFiltro,
    zonaSpFiltro,
  ]);

  const temFiltrosAtivos =
    Boolean(nomeFiltro.trim()) ||
    esporteFiltro !== 'Todos' ||
    Boolean(ondeFiltro.trim()) ||
    periodoFiltro !== 'todos' ||
    Boolean(dataDe) ||
    Boolean(dataAte) ||
    categoriasFiltro.length > 0 ||
    formatosFiltro.length > 0 ||
    estadoFiltro !== ESTADO_PADRAO ||
    Boolean(regiaoFiltro) ||
    (estadoFiltro === ESTADO_PADRAO && regiaoFiltro === 'capital' && zonaSpFiltro !== 'Todas as zonas');

  /**
   * Faixas horizontais por data de início, em ordem crescente, cards
   * lado a lado na faixa. Torneio que já começou não entra na lista,
   * então não existe faixa "Em andamento".
   */
  const gruposPorData = useMemo(() => {
    const hoje = hojeSaoPaulo();
    // Datas vizinhas com poucos torneios são juntadas numa faixa só até
    // pelo menos 8, para a grade de 4 cards não ficar com linha vazia
    // (ex.: Padel com 1 torneio por data). A data exata segue no card.
    // Depois, nenhum grupo pode terminar com 1 card isolado na última
    // linha do desktop (grupo de 9, 5, 1...): rebalanceia com o grupo
    // vizinho. Só o fim absoluto da lista pode terminar incompleto.
    const construirGrupos = (corte: number): Torneio[][] => {
      const porData: { data: string; torneios: Torneio[] }[] = [];
      for (const torneio of torneiosFiltrados.slice(0, corte)) {
        const ultimo = porData[porData.length - 1];
        if (ultimo && ultimo.data === torneio.data_inicio) {
          ultimo.torneios.push(torneio);
        } else {
          porData.push({ data: torneio.data_inicio, torneios: [torneio] });
        }
      }
      const grupos: Torneio[][] = [];
      for (const dia of porData) {
        const atual = grupos[grupos.length - 1];
        if (atual && atual.length < 8) {
          atual.push(...dia.torneios);
        } else {
          grupos.push([...dia.torneios]);
        }
      }
      // Grupo que deixaria 1 card isolado puxa 2 ou 3 cards do grupo
      // seguinte (mantendo a ordem por data); se o seguinte é pequeno
      // demais para ceder sem quebrar, os dois grupos viram um só.
      for (let i = 0; i < grupos.length - 1; i += 1) {
        if (grupos[i].length % 4 !== 1) continue;
        const seguinte = grupos[i + 1];
        const ceder = [2, 3].find(
          (n) => seguinte.length - n >= 4 && (seguinte.length - n) % 4 !== 1
        );
        if (ceder) {
          grupos[i].push(...seguinte.splice(0, ceder));
        } else {
          grupos[i].push(...seguinte);
          grupos.splice(i + 1, 1);
          i -= 1;
        }
      }
      // Último grupo isolado: puxa 2 ou 3 do anterior, se houver.
      if (grupos.length > 1) {
        const ultimo = grupos[grupos.length - 1];
        const anterior = grupos[grupos.length - 2];
        if (ultimo.length % 4 === 1) {
          const ceder = [2, 3].find(
            (n) => anterior.length - n >= 4 && (anterior.length - n) % 4 !== 1
          );
          if (ceder) {
            ultimo.unshift(...anterior.splice(anterior.length - ceder, ceder));
          }
        }
      }
      return grupos;
    };

    // Se ainda há torneios além do corte ("Carregar mais"), o último
    // grupo visível também não pode terminar isolado: mostra alguns a
    // mais até a última linha fechar sem card sozinho.
    let corte = limiteCards;
    let grupos = construirGrupos(corte);
    while (
      corte < torneiosFiltrados.length &&
      grupos.length > 0 &&
      grupos[grupos.length - 1].length % 4 === 1
    ) {
      corte = Math.min(torneiosFiltrados.length, corte + 3);
      grupos = construirGrupos(corte);
    }

    return grupos.map((torneios) => {
      const inicio = torneios[0].data_inicio;
      const fim = torneios[torneios.length - 1].data_inicio;
      return {
        chave: `${inicio}_${fim}_${torneios.length}`,
        rotulo:
          inicio === fim
            ? rotuloFaixaData(inicio, hoje)
            : `${rotuloFaixaData(inicio, hoje)} a ${rotuloFaixaData(fim, hoje)}`,
        torneios,
      };
    });
  }, [torneiosFiltrados, limiteCards]);

  /** Foto de cada card na ordem da grade (banco por estado, sem repetir vizinhos). */
  const fotosCards = useMemo(
    () => fotosDaLista(gruposPorData.flatMap((g) => g.torneios)),
    [gruposPorData]
  );

  // Pode passar um pouco do limite para a última linha não fechar com
  // card isolado; o botão "Carregar mais" conta a partir daqui.
  const totalMostrados = gruposPorData.reduce((soma, g) => soma + g.torneios.length, 0);

  /** Quantos filtros do painel avançado estão ativos (badge do botão). */
  const filtrosAvancadosAtivos =
    (periodoFiltro !== 'todos' ? 1 : 0) +
    categoriasFiltro.length +
    formatosFiltro.length;

  function limparFiltros() {
    setNomeFiltro('');
    setEsporteFiltro('Todos');
    setOndeFiltro('');
    setRegiaoFiltro('');
    setZonaSpFiltro('Todas as zonas');
    setPeriodoFiltro('todos');
    setDataDe('');
    setDataAte('');
    setCategoriasFiltro([]);
    setFormatosFiltro([]);
    setEstadoFiltro(ESTADO_PADRAO);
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


  return (
    <div
      className={cn(
        'flex min-h-[100dvh] flex-col transition-colors',
        isDark ? 'bg-[#0A0A0A] text-[#F8F7F4]' : 'bg-[#F8F9FA] text-[#111111]'
      )}
    >
      <Navbar
        totalTorneios={loading ? null : metricas.totalAtivos}
<<<<<<< HEAD
        ultimaAtualizacao={ultimaAtualizacao}
=======
        atualizadoEm={metricas.ultimaAtualizacao}
>>>>>>> 5cffb14d13fac125349c9f243421eb68ef1571f6
        isDark={isDark}
        onToggleTheme={toggleTheme}
        onEnviarTorneio={abrirNovoEnvioRapido}
      />

      {/* 01 · HERO DIREÇÃO B: FAIXAS DIAGONAIS DOS 4 ESPORTES */}
      <section
        className={cn(
          'relative overflow-hidden border-b pt-[7.5rem] sm:pt-24',
          isDark
            ? 'border-white/10 bg-[#0A0A0A] text-[#F8F7F4]'
            : 'border-[#10231B]/10 bg-[#EFF4E4] text-[#10231B]'
        )}
      >
        {/* Brilho limão de fundo */}
        <div
          className={cn(
            'pointer-events-none absolute -top-32 -left-32 h-80 w-80 rounded-full blur-3xl',
            isDark ? 'bg-[#A3E635]/14' : 'bg-[#A3E635]/35'
          )}
          aria-hidden="true"
        />
        <div className="relative mx-auto grid max-w-7xl lg:grid-cols-[0.7fr_1fr]">
          {/* Texto + logo */}
          <div className="flex flex-col justify-center gap-5 px-4 py-10 sm:px-6 sm:py-14 lg:px-8">
            <img
              src={
                isDark
                  ? '/assets/logo/logo-horizontal-escuro.svg'
                  : '/assets/logo/logo-horizontal-claro.svg'
              }
              alt="Hub das Raquetes"
              className="h-16 w-auto select-none self-start object-contain sm:h-20"
            />
            <h1 className="font-display max-w-xl text-4xl leading-[1.05] font-bold tracking-tight sm:text-6xl">
              Todos os torneios de raquete do Brasil em{' '}
              <span className={isDark ? 'text-[#A3E635]' : 'text-[#3E7C0F]'}>um só lugar.</span>
            </h1>
            <p
              className={cn(
                'max-w-lg text-base leading-relaxed sm:text-lg',
                isDark ? 'text-zinc-300' : 'text-[#3D5245]'
              )}
            >
              Beach Tennis, Tênis, Padel e Pickleball. Filtre por cidade, data e formato,
              chame sua dupla no WhatsApp e acesse a inscrição oficial.
            </p>
          </div>

          {/* Faixas diagonais com foto de cada esporte */}
          <div
            className="tema-fixo-escuro relative flex h-52 gap-1.5 overflow-hidden px-4 pb-6 sm:h-64 sm:px-6 lg:h-auto lg:min-h-[560px] lg:px-0 lg:py-0"
            aria-hidden="true"
          >
            {FOTOS_ESPORTES.map((foto, i) => (
              <div
                key={foto.esporte}
                className={cn(
                  'group relative flex-1 -skew-x-6 overflow-hidden rounded-xl bg-gradient-to-b from-[#1B2A12] to-[#0A0A0A] lg:rounded-none',
                  i === 0 && 'lg:-ml-6',
                  i === FOTOS_ESPORTES.length - 1 && 'lg:-mr-6'
                )}
              >
                <img
                  src={foto.src}
                  alt=""
                  loading={i === 0 ? 'eager' : 'lazy'}
                  className={cn(
                    'absolute inset-0 h-full w-full skew-x-6 scale-[1.15] object-cover opacity-90 lg:scale-[1.04]',
                    foto.posicao
                  )}
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-black/10" />
                <span
                  className={cn(
                    'absolute bottom-3 -translate-x-1/2 skew-x-6 rounded-full bg-black/55 px-1.5 py-1 text-center font-mono text-[9px] leading-tight font-bold tracking-wide sm:px-2.5 sm:text-xs sm:tracking-wider text-[#A3E635] uppercase backdrop-blur-sm sm:text-xs',
                    i === 0 ? 'left-[64%]' : 'left-1/2'
                  )}
                >
                  {foto.esporte}
                </span>
              </div>
            ))}
          </div>
        </div>
      </section>

      {torneioDestaque && (
        <DestaqueSemana torneio={torneioDestaque} hoje={hojeSaoPaulo()} isDark={isDark} />
      )}

      <main
        id="torneios"
        className={cn(
          'scroll-mt-14 py-6 sm:py-10',
          isDark ? 'bg-[#0A0A0A] text-[#F8F7F4]' : 'bg-[#F8F9FA] text-[#111111]'
        )}
      >
        <div className="mx-auto max-w-7xl space-y-3 px-4 sm:space-y-4 sm:px-6 lg:px-8">
          {/* Cabeçalho da Seção 02 */}
          <div className="flex flex-col justify-between gap-4 md:flex-row md:items-end">
            <div>
              <h2
                className={cn(
                  'mt-1.5 text-2xl font-bold tracking-[-0.025em] sm:text-4xl',
                  isDark ? 'text-[#F8F7F4]' : 'text-[#10231B]'
                )}
              >
                Torneios
              </h2>
              <p
                className={cn(
                  'mt-1.5 max-w-2xl text-sm leading-relaxed sm:text-base',
                  isDark ? 'text-[#A1A1AA]' : 'text-[#4C5F55]'
                )}
              >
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
                      : isDark
                        ? 'border-white/12 bg-[#18181B] text-[#F8F7F4] hover:border-white/25'
                        : 'border-[#10231B]/15 bg-white text-[#10231B] hover:border-[#10231B]/30'
                  )}
                >
                  <Flame className="h-4 w-4 text-[#A3E635]" />
                  Próximos 7 dias ({metricas.proximos7})
                </button>
              )}

              <div
                className={cn(
                  'inline-flex rounded-xl border p-1',
                  isDark
                    ? 'border-white/12 bg-[#18181B]'
                    : 'border-[#10231B]/15 bg-white'
                )}
              >
                <button
                  type="button"
                  onClick={() => setVisualizacao('grid')}
                  className={cn(
                    'inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold transition-colors cursor-pointer',
                    visualizacao === 'grid'
                      ? 'bg-[#A3E635] text-[#0A0A0A]'
                      : isDark
                        ? 'text-[#A1A1AA] hover:text-[#F8F7F4]'
                        : 'text-[#4C5F55] hover:text-[#10231B]'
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
                      : isDark
                        ? 'text-[#A1A1AA] hover:text-[#F8F7F4]'
                        : 'text-[#4C5F55] hover:text-[#10231B]'
                  )}
                >
                  <CalendarDays className="h-4 w-4" />
                  Calendário
                </button>
              </div>
            </div>
          </div>

          {/* Chips compactos de modalidade com contadores (direção B) */}
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {ESPORTES.map((esp) => {
              const active = esporteFiltro === esp;
              const estilo = ESPORTE_ESTILOS[esp];
              const count = metricas.porEsporte[esp];
              return (
                <button
                  key={esp}
                  type="button"
                  onClick={() => setEsporteFiltro(active ? 'Todos' : esp)}
                  aria-pressed={active}
                  className={cn(
                    'group flex min-h-[44px] items-center justify-between gap-1.5 rounded-xl border px-2.5 py-2 text-left transition-all duration-200 cursor-pointer sm:gap-2 sm:px-3',
                    active
                      ? 'border-[#A3E635] bg-[#A3E635]/15 shadow-[0_0_0_1px_rgba(163,230,53,0.35)]'
                      : isDark
                        ? 'border-white/10 bg-[#18181B] hover:border-[#A3E635]/50'
                        : 'border-[#10231B]/12 bg-white hover:border-[#3E7C0F]/50'
                  )}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 sm:gap-2">
                      <span
                        className={cn('h-2 w-2 shrink-0 rounded-full sm:h-2.5 sm:w-2.5', estilo.dot)}
                      />
                      <span
                        className={cn(
                          'font-display text-[13px] font-bold tracking-tight whitespace-nowrap sm:text-base',
                          isDark ? 'text-[#F8F7F4]' : 'text-[#10231B]'
                        )}
                      >
                        {esp}
                      </span>
                    </div>
                  </div>
                  <span
                    className={cn(
                      'shrink-0 font-display text-base font-bold tabular-nums sm:text-xl',
                      active
                        ? isDark
                          ? 'text-[#A3E635]'
                          : 'text-[#3E7C0F]'
                        : isDark
                          ? 'text-[#F8F7F4]'
                          : 'text-[#10231B]'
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
            className="space-y-1.5 rounded-xl border border-white/12 bg-[#18181B] p-2 shadow-lg shadow-black/25 sm:space-y-2 sm:p-3"
          >
            {/* Linha 1: Estado (SP primeiro e padrão) -> Região/Cidade -> Nome do torneio -> Buscar */}
            <div className="grid grid-cols-1 gap-1.5 sm:gap-2 md:grid-cols-12 md:items-stretch">
              <div className="rounded-lg border border-white/12 bg-[#0A0A0A]/80 px-3 py-1.5 transition-colors sm:py-2 focus-within:border-[#A3E635]/70 md:col-span-3">
                <label
                  htmlFor="filtro-estado"
                  className="block font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-[#A1A1AA]"
                >
                  Estado
                </label>
                <div className="relative mt-0.5 flex items-center">
                  <select
                    id="filtro-estado"
                    name="estado"
                    aria-label="Filtrar por estado"
                    value={estadoFiltro}
                    onChange={(e) => handleSelecionarEstado(e.target.value)}
                    className="w-full appearance-none bg-transparent pr-6 text-sm font-medium text-[#F8F7F4] focus:outline-none cursor-pointer [&>option]:bg-[#18181B] [&>option]:text-[#F8F7F4]"
                  >
                    <option value="SP">
                      SP — São Paulo ({metricas.porEstado.SP ?? 0})
                    </option>
                    <option value="">
                      Todos os estados (
                      {Object.values(metricas.porEstado).reduce((a, b) => a + b, 0)})
                    </option>
                    {ESTADOS_BRASIL.filter((e) => e.uf !== ESTADO_PADRAO).map((e) => {
                      const totalEstado = metricas.porEstado[e.uf] ?? 0;
                      return (
                        <option
                          key={e.uf}
                          value={e.uf}
                          disabled={totalEstado === 0 && estadoFiltro !== e.uf}
                        >
                          {e.uf} — {e.nome} ({totalEstado})
                        </option>
                      );
                    })}
                  </select>
                  <ChevronDown className="pointer-events-none absolute right-0 h-4 w-4 text-[#A3E635]" />
                </div>
              </div>

              {estadoFiltro === ESTADO_PADRAO ? (
                <div className="rounded-lg border border-white/12 bg-[#0A0A0A]/80 px-3 py-1.5 transition-colors sm:py-2 focus-within:border-[#A3E635]/70 md:col-span-3">
                  <label
                    htmlFor="filtro-regiao-sp"
                    className="block font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-[#A1A1AA]"
                  >
                    Cidade / Região (SP)
                  </label>
                  <div className="relative mt-1 flex items-center gap-2">
                    <MapPin className="h-4 w-4 shrink-0 text-[#A3E635]" />
                    <select
                      id="filtro-regiao-sp"
                      aria-label="Região de São Paulo"
                      value={regiaoFiltro}
                      onChange={(e) => setRegiaoFiltro(e.target.value as RegiaoSPFiltro)}
                      className="w-full appearance-none bg-transparent pr-6 text-sm font-medium text-[#F8F7F4] focus:outline-none cursor-pointer [&>option]:bg-[#18181B] [&>option]:text-[#F8F7F4]"
                    >
                      <option value="">Todas as regiões de SP</option>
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
                <div className="rounded-lg border border-white/12 bg-[#0A0A0A]/80 px-3 py-1.5 transition-colors sm:py-2 focus-within:border-[#A3E635]/70 md:col-span-3">
                  <label
                    htmlFor="busca-onde"
                    className="block font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-[#A1A1AA]"
                  >
                    Cidade
                  </label>
                  <div className="mt-0.5 flex items-center gap-2">
                    <MapPin className="h-4 w-4 shrink-0 text-[#A3E635]" />
                    <input
                      id="busca-onde"
                      type="text"
                      list="cidades-brasil-list"
                      value={ondeFiltro}
                      onChange={(e) => setOndeFiltro(e.target.value)}
                      placeholder="Digite uma cidade..."
                      className="w-full min-w-0 bg-transparent text-sm font-medium text-[#F8F7F4] placeholder:font-normal placeholder:text-white/40 focus:outline-none"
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

              <div className="rounded-lg border border-white/12 bg-[#0A0A0A]/80 px-3 py-1.5 transition-colors sm:py-2 focus-within:border-[#A3E635]/70 md:col-span-4">
                <label
                  htmlFor="busca-nome"
                  className="block font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-[#A1A1AA]"
                >
                  Torneio ou arena
                </label>
                <div className="mt-0.5 flex items-center gap-2">
                  <Search className="h-4 w-4 shrink-0 text-[#A3E635]" />
                  <input
                    id="busca-nome"
                    type="text"
                    value={nomeFiltro}
                    onChange={(e) => setNomeFiltro(e.target.value)}
                    placeholder="Buscar por nome, open ou clube..."
                    className="w-full min-w-0 bg-transparent text-sm font-medium text-[#F8F7F4] placeholder:font-normal placeholder:text-white/40 focus:outline-none"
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
                  className="h-full min-h-[44px] w-full rounded-lg bg-[#A3E635] text-sm font-bold text-[#0A0A0A] hover:bg-[#84CC16]"
                >
                  <Search className="h-4 w-4" />
                  Buscar
                </Button>
              </div>
            </div>

            {estadoFiltro === ESTADO_PADRAO && (
              <div className="flex flex-wrap items-center gap-1.5 border-t border-white/10 pt-2">
                <span className="mr-1 font-mono text-[11px] font-semibold uppercase tracking-wider text-[#A1A1AA]">
                  SP:
                </span>
                  <button
                    type="button"
                    aria-pressed={!regiaoFiltro}
                    onClick={() => setRegiaoFiltro('')}
                    className={cn(
                      'inline-flex min-h-[32px] items-center gap-1.5 rounded-full border px-2.5 text-xs font-semibold transition-colors cursor-pointer sm:min-h-[34px] sm:px-3',
                      !regiaoFiltro
                        ? 'border-[#A3E635] bg-[#A3E635] text-[#0A0A0A]'
                        : 'border-white/12 bg-[#0A0A0A]/60 text-[#D4D4D8] hover:border-[#A3E635]/60'
                    )}
                  >
                    Todo o estado
                  </button>
                  {REGIOES_SP.map((reg) => {
                    const ativo = regiaoFiltro === reg.id;
                    return (
                      <button
                        key={reg.id}
                        type="button"
                        aria-pressed={ativo}
                        onClick={() => setRegiaoFiltro(ativo ? '' : reg.id)}
                        className={cn(
                          'inline-flex min-h-[32px] items-center gap-1.5 rounded-full border px-2.5 text-xs font-semibold transition-colors cursor-pointer sm:min-h-[34px] sm:px-3',
                          ativo
                            ? 'border-[#A3E635] bg-[#A3E635] text-[#0A0A0A]'
                            : 'border-white/12 bg-[#0A0A0A]/60 text-[#D4D4D8] hover:border-[#A3E635]/60'
                        )}
                      >
                        {reg.label}
                        <span
                          className={cn(
                            'rounded-full px-1.5 py-px font-mono text-[11px] font-bold tabular-nums',
                            ativo ? 'bg-black/15 text-[#0A0A0A]' : 'bg-white/10 text-[#A3E635]'
                          )}
                        >
                          {loading ? '--' : metricas.porRegiaoSP[reg.id]}
                        </span>
                      </button>
                    );
                  })}
              </div>
            )}

            {estadoFiltro === ESTADO_PADRAO && regiaoFiltro === 'capital' && (
              <div className="border-t border-white/10 pt-2">
                <div className="flex flex-wrap items-center gap-1.5">
                <span className="mr-1 font-mono text-[11px] font-semibold uppercase tracking-wider text-[#A1A1AA]">
                  Zona:
                </span>
                {ZONAS_SP.map((zona) => {
                  const ativo = zonaSpFiltro === zona;
                  return (
                    <button
                      key={zona}
                      type="button"
                      aria-pressed={ativo}
                      onClick={() => setZonaSpFiltro(zona)}
                      className={cn(
                        'inline-flex min-h-[32px] items-center rounded-full border px-2.5 text-xs font-semibold transition-colors cursor-pointer',
                        ativo
                          ? 'border-[#A3E635] bg-[#A3E635] text-[#0A0A0A]'
                          : 'border-white/12 bg-[#0A0A0A]/60 text-[#D4D4D8] hover:border-[#A3E635]/60'
                      )}
                    >
                      {zona}
                    </button>
                  );
                })}
                </div>
                <p className="mt-1.5 text-[11px] leading-relaxed text-[#A1A1AA]">
                  A zona usa o bairro/endereço da arena quando informado. Torneios da Capital
                  sem bairro aparecem em “Todas as zonas”.
                </p>
              </div>
            )}

            {/* Botão do filtro avançado: todas as opções extras ficam aqui dentro */}
            <div className="flex flex-wrap items-center gap-2 border-t border-white/10 pt-2">
              <button
                type="button"
                aria-expanded={filtroAvancadoAberto}
                aria-controls="painel-filtro-avancado"
                onClick={() => setFiltroAvancadoAberto((v) => !v)}
                className={cn(
                  'inline-flex min-h-[36px] items-center gap-1.5 rounded-full border px-3.5 text-sm font-semibold transition-colors cursor-pointer',
                  filtroAvancadoAberto || filtrosAvancadosAtivos > 0
                    ? 'border-[#A3E635] bg-[#A3E635]/15 text-[#A3E635]'
                    : 'border-white/15 bg-[#0A0A0A]/60 text-[#F8F7F4] hover:border-[#A3E635]/60'
                )}
              >
                <SlidersHorizontal className="h-4 w-4" />
                Filtro avançado
                {filtrosAvancadosAtivos > 0 && (
                  <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-[#A3E635] px-1 font-mono text-[11px] font-bold text-[#0A0A0A]">
                    {filtrosAvancadosAtivos}
                  </span>
                )}
                <ChevronDown
                  className={cn(
                    'h-4 w-4 transition-transform duration-200',
                    filtroAvancadoAberto && 'rotate-180'
                  )}
                />
              </button>
              <p className="text-xs text-[#A1A1AA]">
                {filtrosAvancadosAtivos > 0
                  ? `${filtrosAvancadosAtivos} ${filtrosAvancadosAtivos === 1 ? 'filtro avançado ativo' : 'filtros avançados ativos'}`
                  : 'Categoria, data personalizada e formato'}
              </p>
            </div>

            {filtroAvancadoAberto && (
            <div
              id="painel-filtro-avancado"
              className="grid grid-cols-1 gap-2.5 rounded-xl border border-[#A3E635]/25 bg-[#0A0A0A]/45 p-3 sm:grid-cols-2 lg:grid-cols-3"
            >
              <div className="relative">
                <label
                  htmlFor="busca-quando"
                  className="mb-1 block font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-[#A1A1AA]"
                >
                  Data / período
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
                  className="h-10 w-full appearance-none rounded-lg border border-white/10 bg-[#0A0A0A]/55 pr-9 pl-3.5 text-sm font-medium text-[#F8F7F4] transition-colors focus:border-[#A3E635] focus:outline-none cursor-pointer [&>option]:bg-[#18181B]"
                >
                  <option value="todos">Qualquer data</option>
                  <option value="fim_de_semana">Este Fim de Semana</option>
                  <option value="proximos_7">Próximos 7 dias</option>
                  <option value="este_mes">Este Mês</option>
                  <option value="proximo_mes">Próximo Mês</option>
                  <option value="personalizado">Personalizado (escolher datas)</option>
                </select>
                <ChevronDown className="pointer-events-none absolute right-3 bottom-3 h-4 w-4 text-[#A3E635]" />
              </div>

              {periodoFiltro === 'personalizado' && (
                <>
                  <div className="flex h-10 items-center gap-2 self-end rounded-lg border border-[#A3E635]/35 bg-[#0A0A0A]/75 px-3.5">
                    <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[#A3E635]">
                      De
                    </span>
                    <input
                      id="busca-data-de"
                      type="date"
                      aria-label="Data inicial"
                      min={hojeSaoPauloISO()}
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

                  <div className="flex h-10 items-center gap-2 self-end rounded-lg border border-[#A3E635]/35 bg-[#0A0A0A]/75 px-3.5">
                    <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[#A3E635]">
                      Até
                    </span>
                    <input
                      id="busca-data-ate"
                      type="date"
                      aria-label="Data final"
                      min={dataDe || hojeSaoPauloISO()}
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

              <fieldset>
                <legend className="mb-1 block font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-[#A1A1AA]">
                  Categoria (pode marcar várias)
                </legend>
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {CATEGORIAS_BUSCA.map((cat) => {
                    const ativo = categoriasFiltro.includes(cat);
                    return (
                      <button
                        key={cat}
                        type="button"
                        aria-pressed={ativo}
                        onClick={() =>
                          setCategoriasFiltro((lista) =>
                            lista.includes(cat) ? lista.filter((c) => c !== cat) : [...lista, cat]
                          )
                        }
                        className={cn(
                          'inline-flex min-h-[34px] items-center rounded-full border px-3 text-xs font-semibold transition-colors cursor-pointer',
                          ativo
                            ? 'border-[#A3E635] bg-[#A3E635] text-[#0A0A0A]'
                            : 'border-white/12 bg-[#0A0A0A]/60 text-[#D4D4D8] hover:border-[#A3E635]/60'
                        )}
                      >
                        {cat.length === 1 ? `Cat. ${cat}` : cat}
                      </button>
                    );
                  })}
                </div>
              </fieldset>

              <fieldset>
                <legend className="mb-1 block font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-[#A1A1AA]">
                  Formato (pode marcar vários)
                </legend>
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {FORMATOS_TORNEIO.filter((fmt) => fmt !== 'Todos').map((fmt) => {
                    const ativo = formatosFiltro.includes(fmt);
                    return (
                      <button
                        key={fmt}
                        type="button"
                        aria-pressed={ativo}
                        onClick={() =>
                          setFormatosFiltro((lista) =>
                            lista.includes(fmt) ? lista.filter((f) => f !== fmt) : [...lista, fmt]
                          )
                        }
                        className={cn(
                          'inline-flex min-h-[34px] items-center rounded-full border px-3 text-xs font-semibold transition-colors cursor-pointer',
                          ativo
                            ? 'border-[#A3E635] bg-[#A3E635] text-[#0A0A0A]'
                            : 'border-white/12 bg-[#0A0A0A]/60 text-[#D4D4D8] hover:border-[#A3E635]/60'
                        )}
                      >
                        {fmt}
                      </button>
                    );
                  })}
                </div>
              </fieldset>

            </div>
            )}

          </form>

          {/* Lugares já procurados (só aparece após o usuário buscar algum lugar/estado — nenhum estado pré-exposto) */}
          <div id="resultados-torneios" className="space-y-2.5">
            {lugaresProcurados.length > 0 && (
              <div
                className={cn(
                  'flex flex-wrap items-center gap-1.5 rounded-xl border px-3 py-2',
                  isDark
                    ? 'border-white/10 bg-[#18181B]/70'
                    : 'border-[#10231B]/12 bg-white/80'
                )}
              >
                <span
                  className={cn(
                    'inline-flex items-center gap-1.5 text-xs font-semibold',
                    isDark ? 'text-[#A1A1AA]' : 'text-[#4C5F55]'
                  )}
                >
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
                            : isDark
                              ? 'border-white/12 bg-[#0A0A0A]/80 text-[#E4E4E7] hover:border-white/30'
                              : 'border-[#10231B]/15 bg-[#EDF2E9] text-[#10231B] hover:border-[#10231B]/30'
                        )}
                      >
                        <button
                          type="button"
                          onClick={() => aplicarLugarProcurado(lugar)}
                          className="inline-flex items-center gap-1.5 py-1 pr-1 pl-3 cursor-pointer"
                        >
                          <MapPin className="h-3.5 w-3.5 text-[#A3E635]" />
                          {lugar.label}
                        </button>
                        <button
                          type="button"
                          onClick={() => removerLugarProcurado(lugar.id)}
                          aria-label={`Remover ${lugar.label} dos lugares procurados`}
                          className={cn(
                            'rounded-full p-1.5 transition-colors cursor-pointer',
                            isDark
                              ? 'text-[#A1A1AA] hover:text-[#F8F7F4]'
                              : 'text-[#5F7166] hover:text-[#10231B]'
                          )}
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
                  className={cn(
                    'ml-auto text-xs font-medium transition-colors cursor-pointer',
                    isDark
                      ? 'text-[#A1A1AA] hover:text-[#F8F7F4]'
                      : 'text-[#4C5F55] hover:text-[#10231B]'
                  )}
                >
                  Limpar histórico
                </button>
              </div>
            )}

            {/* Contador + Botão limpar filtros ativos */}
            {!loading && !loadError && (
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <p
                    className={cn(
                      'text-sm font-medium sm:text-base',
                      isDark ? 'text-[#A1A1AA]' : 'text-[#4C5F55]'
                    )}
                  >
                    Mostrando{' '}
                    <strong
                      className={cn(
                        'font-semibold',
                        isDark ? 'text-[#F8F7F4]' : 'text-[#10231B]'
                      )}
                    >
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
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {estadoFiltro === ESTADO_PADRAO && !regiaoFiltro && (
                    <button
                      type="button"
                      onClick={() => handleSelecionarEstado('')}
                      className={cn(
                        'inline-flex h-10 items-center gap-1.5 rounded-xl border px-3.5 text-xs font-semibold transition-colors cursor-pointer',
                        isDark
                          ? 'border-white/12 bg-white/5 text-[#D4D4D8] hover:border-white/25 hover:text-[#F8F7F4]'
                          : 'border-[#10231B]/18 bg-white text-[#10231B] hover:border-[#10231B]/35'
                      )}
                    >
                      Ver todo o Brasil
                    </button>
                  )}
                  {temFiltrosAtivos && (
                    <button
                      type="button"
                      onClick={limparFiltros}
                      className={cn(
                        'inline-flex h-10 items-center gap-1.5 rounded-xl border px-4 text-sm font-semibold transition-colors cursor-pointer',
                        isDark
                          ? 'border-white/15 bg-white/6 text-[#A3E635] hover:bg-white/12'
                          : 'border-[#3E7C0F]/35 bg-[#A3E635]/20 text-[#2F5D0B] hover:bg-[#A3E635]/30'
                      )}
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
            <div
              className={cn(
                'flex flex-col items-center justify-center rounded-3xl border border-dashed px-6 py-14 text-center',
                isDark
                  ? 'border-white/15 bg-[#18181B]/70'
                  : 'border-[#10231B]/20 bg-white/80'
              )}
            >
              <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-white/6 text-[#A3E635]">
                <Calendar className="h-6 w-6" />
              </div>
              <h3
                className={cn(
                  'text-lg font-bold',
                  isDark ? 'text-[#F8F7F4]' : 'text-[#10231B]'
                )}
              >
                Nenhum torneio encontrado no calendário com esses filtros
              </h3>
              <p
                className={cn(
                  'mt-1 max-w-lg text-sm',
                  isDark ? 'text-[#A1A1AA]' : 'text-[#4C5F55]'
                )}
              >
                Tente ajustar os filtros de busca ou limpe os filtros para ver todas as etapas
                abertas. Só mostramos torneios de hoje em diante — os que já passaram não
                aparecem no site.
              </p>
              <div className="mt-5 flex flex-wrap justify-center gap-2.5">
                {temFiltrosAtivos && (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={limparFiltros}
                    className={cn(
                      isDark
                        ? 'border-white/18 bg-white/5 text-[#F8F7F4] hover:bg-white/12 hover:text-[#F8F7F4]'
                        : 'border-[#10231B]/20 bg-white text-[#10231B] hover:bg-[#EDF2E9] hover:text-[#10231B]'
                    )}
                  >
                    <RotateCcw className="h-4 w-4" />
                    Limpar filtros
                  </Button>
                )}
                <a href="#alertas">
                  <Button
                    variant="outline"
                    className={cn(
                      isDark
                        ? 'border-white/18 bg-white/5 text-[#F8F7F4] hover:bg-white/12 hover:text-[#F8F7F4]'
                        : 'border-[#10231B]/20 bg-white text-[#10231B] hover:bg-[#EDF2E9] hover:text-[#10231B]'
                    )}
                  >
                    <Bell className="h-4 w-4 text-[#A3E635]" />
                    Ativar alerta de vagas
                  </Button>
                </a>
              </div>
            </div>
          ) : visualizacao === 'grid' ? (
            <div className="space-y-8">
              {gruposPorData.map((grupo) => (
                <section key={grupo.chave} aria-label={`Torneios em ${grupo.rotulo}`}>
                  <div className="mb-3.5 flex items-center gap-3">
                    <span
                      className={cn(
                        'inline-flex items-center gap-2 rounded-full px-4 py-1.5 font-display text-sm font-bold tracking-tight sm:text-base',
                        isDark
                          ? 'bg-[#A3E635] text-[#0A0A0A]'
                          : 'bg-[#10231B] text-[#A3E635]'
                      )}
                    >
                      <CalendarDays className="h-4 w-4" />
                      {grupo.rotulo}
                    </span>
                    <span
                      className={cn(
                        'text-sm font-medium',
                        isDark ? 'text-[#A1A1AA]' : 'text-[#4C5F55]'
                      )}
                    >
                      {grupo.torneios.length}{' '}
                      {grupo.torneios.length === 1 ? 'torneio' : 'torneios'}
                    </span>
                    <span
                      className={cn(
                        'h-px flex-1',
                        isDark ? 'bg-white/10' : 'bg-[#10231B]/12'
                      )}
                      aria-hidden="true"
                    />
                  </div>
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                    {grupo.torneios.map((torneio) => (
                      <TorneioCard
                        key={torneio.id}
                        torneio={torneio}
                        fotoSrc={fotosCards.get(torneio.id)}
                        onQuickView={(t) => setTorneioAtivo(t)}
                        onRequestUpdate={abrirCorrecaoTorneio}
                        isDark={isDark}
                      />
                    ))}
                  </div>
                </section>
              ))}

              {torneiosFiltrados.length > totalMostrados && (
                <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
                  <Button
                    type="button"
                    variant="lime"
                    onClick={() => setLimiteCards((prev) => prev + 18)}
                    className="h-11 rounded-full bg-[#A3E635] px-7 font-bold text-[#0A0A0A] hover:bg-[#84CC16]"
                  >
                    Carregar mais torneios ({torneiosFiltrados.length - totalMostrados} restantes)
                  </Button>
                  <button
                    type="button"
                    onClick={() => setLimiteCards(torneiosFiltrados.length)}
                    className={cn(
                      'inline-flex h-11 items-center rounded-full border px-5 text-xs font-semibold transition-colors cursor-pointer',
                      isDark
                        ? 'border-white/15 bg-[#18181B] text-[#D4D4D8] hover:border-white/30 hover:text-[#F8F7F4]'
                        : 'border-[#10231B]/18 bg-white text-[#10231B] hover:border-[#10231B]/35'
                    )}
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

      <ComoFuncionaSection />

      {/* 04 · RADAR DE ALERTAS PARA ATLETAS (ARTE ATMOSFÉRICA DE FUNDO + FORMULÁRIO) */}
      <RadarAlertasSection />

      {/* 05 · PARA ORGANIZADORES E ARENAS (ARTE À ESQUERDA + CTA DIRETO) */}
      <OrganizadoresSection onEnviarTorneio={abrirNovoEnvioRapido} />

      {/* 05.5 · QUEM SOMOS */}
      <QuemSomosSection isDark={isDark} onEnviarTorneio={abrirNovoEnvioRapido} />

      {/* 06 · FOOTER EDITORIAL */}
      <footer className="tema-fixo-escuro relative z-10 border-t border-white/10 bg-[#0B1F1A] px-4 py-14 text-[#A1A1AA] sm:px-6 lg:px-8">
        <div className="mx-auto max-w-7xl">
          <div className="grid grid-cols-1 gap-10 pb-10 sm:grid-cols-2 lg:grid-cols-5">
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
                Institucional
              </p>
              <RodapeLegal />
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

            {limparDescricaoPublica(torneioAtivo.descricao) && (
              <p className="mt-4 text-sm leading-relaxed text-[#D4D4D8]">{limparDescricaoPublica(torneioAtivo.descricao)}</p>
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
                  Inscrever-se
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
