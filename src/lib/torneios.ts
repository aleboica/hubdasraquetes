import { neon } from '@/lib/neon';
import { sanitizeExternalUrl } from '@/lib/utils';
import type { Torneio } from '@/types/database';

export function parseLocalDate(dateStr: string): Date {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

export function toISODateLocal(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getTodaySaoPauloISO(): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const y = parts.find((p) => p.type === 'year')?.value ?? '2026';
  const m = parts.find((p) => p.type === 'month')?.value ?? '01';
  const d = parts.find((p) => p.type === 'day')?.value ?? '01';
  return `${y}-${m}-${d}`;
}

/**
 * Data mínima vigente global (D+1 = amanhã no fuso America/Sao_Paulo) em YYYY-MM-DD.
 */
export function getMinActiveDateSaoPauloISO(todayIso = getTodaySaoPauloISO()): string {
  const [y, m, d] = todayIso.split('-').map(Number);
  const next = new Date(Date.UTC(y, (m || 1) - 1, (d || 1) + 1));
  const ny = next.getUTCFullYear();
  const nm = String(next.getUTCMonth() + 1).padStart(2, '0');
  const nd = String(next.getUTCDate()).padStart(2, '0');
  return `${ny}-${nm}-${nd}`;
}

/**
 * Regra global D+1 (America/Sao_Paulo):
 * Padrão estrito ('estrito_data_inicio'): exige `data_inicio >= hoje + 1` e `prazo_inscricao` não vencido.
 * Para flexibilizar no futuro para torneios de múltiplos dias já iniciados, basta trocar `torneio.data_inicio`
 * por `(torneio.data_fim || torneio.data_inicio)` na comparação com `minDateIso`.
 */
const UFS_VALIDAS = new Set([
  'AC', 'AL', 'AP', 'AM', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MT', 'MS',
  'MG', 'PA', 'PB', 'PR', 'PE', 'PI', 'RJ', 'RN', 'RS', 'RO', 'RR', 'SC',
  'SP', 'SE', 'TO',
]);
const CIDADES_GENERICAS = new Set([
  'brasil', 'brazil', 'a confirmar', 'a definir', 'local a definir',
  'online', 'virtual', 'santa catarina',
]);

/** Localização real: cidade de verdade + UF válida. Genérico não exibe. */
export function temLocalizacaoReal(
  torneio: Partial<Pick<Torneio, 'cidade' | 'estado'>>
): boolean {
  const cidade = (torneio.cidade ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
  if (!cidade || cidade.length < 2 || CIDADES_GENERICAS.has(cidade)) return false;
  return UFS_VALIDAS.has((torneio.estado ?? '').trim().toUpperCase());
}

export function isTorneioVigenteD1(
  torneio: Pick<Torneio, 'data_inicio' | 'data_fim' | 'prazo_inscricao'> &
    Partial<Pick<Torneio, 'cidade' | 'estado'>>,
  minDateIso = getMinActiveDateSaoPauloISO(),
  todayIso = getTodaySaoPauloISO()
): boolean {
  if (!torneio.data_inicio) return false;
  // Localização e data vitais: sem cidade/UF reais não aparece em lista,
  // calendário, contadores nem vitrine (categoria pode faltar).
  if (
    (torneio.cidade !== undefined || torneio.estado !== undefined) &&
    !temLocalizacaoReal(torneio)
  ) {
    return false;
  }
  if (torneio.data_inicio.slice(0, 10) < minDateIso) return false;
  if (torneio.prazo_inscricao && torneio.prazo_inscricao.slice(0, 10) < todayIso) return false;
  return true;
}

export function getTodayLocal(): Date {
  return parseLocalDate(getTodaySaoPauloISO());
}

const MESES_CURTOS = [
  'Jan',
  'Fev',
  'Mar',
  'Abr',
  'Mai',
  'Jun',
  'Jul',
  'Ago',
  'Set',
  'Out',
  'Nov',
  'Dez',
];

export function formatDateRange(dataInicio: string, dataFim?: string | null): string {
  const inicio = parseLocalDate(dataInicio);
  const diaIni = String(inicio.getDate()).padStart(2, '0');
  const mesIni = MESES_CURTOS[inicio.getMonth()];

  if (!dataFim || dataFim === dataInicio) {
    return `${diaIni} de ${mesIni}`;
  }

  const fim = parseLocalDate(dataFim);
  const diaFim = String(fim.getDate()).padStart(2, '0');
  const mesFim = MESES_CURTOS[fim.getMonth()];

  if (inicio.getMonth() === fim.getMonth() && inicio.getFullYear() === fim.getFullYear()) {
    return `${diaIni} a ${diaFim} de ${mesIni}`;
  }

  return `${diaIni} ${mesIni} a ${diaFim} ${mesFim}`;
}

export function formatCalendarBadge(
  dataInicio: string,
  dataFim?: string | null
): { dias: string; mes: string } {
  const inicio = parseLocalDate(dataInicio);
  const diaIni = String(inicio.getDate()).padStart(2, '0');
  const mesIni = MESES_CURTOS[inicio.getMonth()].toUpperCase();

  if (!dataFim || dataFim === dataInicio) {
    return { dias: diaIni, mes: mesIni };
  }

  const fim = parseLocalDate(dataFim);
  const diaFim = String(fim.getDate()).padStart(2, '0');
  if (inicio.getMonth() === fim.getMonth()) {
    return { dias: `${diaIni}-${diaFim}`, mes: mesIni };
  }

  const mesFim = MESES_CURTOS[fim.getMonth()].toUpperCase();
  // "30/SET a 03/OUT": o formato antigo ("30/03 SET-OUT") lia como
  // se o torneio fosse em 30 de março.
  return { dias: `${diaIni}/${mesIni} a ${diaFim}/${mesFim}`, mes: '' };
}

export function formatFullDateBR(dateStr: string): string {
  const date = parseLocalDate(dateStr);
  return new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(date);
}

export function formatTimestampBR(isoStr: string): string {
  const date = new Date(isoStr);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat('pt-BR', {
    timeZone: 'America/Sao_Paulo',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(date);
}

export function formatDateTimeSaoPauloBR(isoStr: string): string {
  const date = new Date(isoStr);
  if (Number.isNaN(date.getTime())) return '';
  const data = new Intl.DateTimeFormat('pt-BR', {
    timeZone: 'America/Sao_Paulo',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(date);
  const hora = new Intl.DateTimeFormat('pt-BR', {
    timeZone: 'America/Sao_Paulo',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
  return `${data} · ${hora}`;
}

export function getDaysUntil(dateStr: string): number {
  const today = getTodayLocal();
  const target = parseLocalDate(dateStr);
  const diffMs = target.getTime() - today.getTime();
  return Math.round(diffMs / (1000 * 60 * 60 * 24));
}

export type PeriodoFiltro =
  | 'todos'
  | 'fim_de_semana'
  | 'proximos_7'
  | 'este_mes'
  | 'proximo_mes'
  | 'proximos_30'
  | 'data_especifica'
  | 'personalizado';

export interface IntervaloPersonalizado {
  de?: string;
  ate?: string;
}

export type RegiaoSP = '' | 'capital' | 'litoral' | 'interior';

function normalizarCidade(cidade: string): string {
  return cidade
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

const CIDADES_CAPITAL_SP = new Set(
  [
    'Sao Paulo',
    'Barueri',
    'Santana de Parnaiba',
    'Osasco',
    'Guarulhos',
    'Sao Bernardo do Campo',
    'Santo Andre',
    'Sao Caetano do Sul',
    'Diadema',
    'Maua',
    'Carapicuiba',
    'Cotia',
    'Taboao da Serra',
    'Embu das Artes',
    'Itapevi',
    'Jandira',
    'Alphaville',
    'Mogi das Cruzes',
    'Suzano',
    'Biritiba Mirim',
    'Poa',
    'Itaquaquecetuba',
    'Ferraz de Vasconcelos',
    'Caieiras',
    'Franco da Rocha',
    'Mairipora',
    'Cajamar',
    'Ribeirao Pires',
    'Itapecerica da Serra',
  ].map(normalizarCidade)
);

const CIDADES_LITORAL_SP = new Set(
  [
    'Santos',
    'Sao Vicente',
    'Guaruja',
    'Praia Grande',
    'Cubatao',
    'Bertioga',
    'Riviera de Sao Lourenco',
    'Mongagua',
    'Itanhaem',
    'Peruibe',
    'Ubatuba',
    'Caraguatatuba',
    'Sao Sebastiao',
    'Ilhabela',
    'Cananeia',
    'Iguape',
    'Ilha Comprida',
  ].map(normalizarCidade)
);

/** Classifica uma cidade paulista em Capital (inclui Cotia e Grande SP), Litoral ou Interior. */
export function classificarRegiaoSP(cidade: string): Exclude<RegiaoSP, ''> {
  const c = normalizarCidade(cidade);
  if (CIDADES_CAPITAL_SP.has(c)) return 'capital';
  if (CIDADES_LITORAL_SP.has(c)) return 'litoral';
  return 'interior';
}

export function matchesPeriodo(
  torneio: Pick<Torneio, 'data_inicio' | 'data_fim' | 'prazo_inscricao'>,
  periodo: PeriodoFiltro,
  dataEspecifica?: string,
  intervalo?: IntervaloPersonalizado
): boolean {
  if (!isTorneioVigenteD1(torneio)) {
    return false;
  }

  const today = getTodayLocal();
  const minActiveDate = parseLocalDate(getMinActiveDateSaoPauloISO());
  const inicio = parseLocalDate(torneio.data_inicio);
  const fim = torneio.data_fim ? parseLocalDate(torneio.data_fim) : inicio;

  if (periodo === 'todos') {
    return inicio >= minActiveDate;
  }

  if (periodo === 'proximos_7') {
    const limite = new Date(today);
    limite.setDate(limite.getDate() + 7);
    return inicio >= minActiveDate && inicio <= limite;
  }

  if (periodo === 'fim_de_semana') {
    const dayOfWeek = today.getDay(); // 0=Dom, 5=Sex, 6=Sab
    const daysToFriday = dayOfWeek === 0 ? -2 : dayOfWeek === 6 ? -1 : 5 - dayOfWeek;
    const friday = new Date(today);
    friday.setDate(today.getDate() + daysToFriday);
    const sunday = new Date(friday);
    sunday.setDate(friday.getDate() + 2);
    return inicio <= sunday && fim >= friday;
  }

  if (periodo === 'proximos_30') {
    const limite = new Date(today);
    limite.setDate(limite.getDate() + 30);
    return inicio >= minActiveDate && inicio <= limite;
  }

  if (periodo === 'este_mes') {
    const first = new Date(today.getFullYear(), today.getMonth(), 1);
    const last = new Date(today.getFullYear(), today.getMonth() + 1, 0);
    return inicio <= last && fim >= first && fim >= today;
  }

  if (periodo === 'proximo_mes') {
    const first = new Date(today.getFullYear(), today.getMonth() + 1, 1);
    const last = new Date(today.getFullYear(), today.getMonth() + 2, 0);
    return inicio <= last && fim >= first;
  }

  if (periodo === 'personalizado') {
    const de = intervalo?.de ? parseLocalDate(intervalo.de) : null;
    const ate = intervalo?.ate ? parseLocalDate(intervalo.ate) : null;
    if (!de && !ate) return fim >= today;
    if (de && fim < de) return false;
    if (ate && inicio > ate) return false;
    return true;
  }

  if (periodo === 'data_especifica' && dataEspecifica) {
    const target = parseLocalDate(dataEspecifica);
    return inicio <= target && fim >= target;
  }

  return true;
}

const NOMES_FONTE_RE =
  /letzplay|oticket|sympla|torneioj[aá]|t[eê]nis integrado|pickleball integrado|ranking bt|cobrapa|tournify|rankedin|gripo|boraproplay|ticket sports|sportscore|playtomic|\bITF\b|\bFIP\b|\bCBP\b|\bCBT\b/i;

/**
 * Descrição pública sem marca de origem nem jargão de coleta:
 * frases que citam o site de onde o torneio veio (ou como foi
 * importado) saem da exibição; o restante fica.
 */
export function limparDescricaoPublica(descricao: string | null | undefined): string | null {
  if (!descricao) return null;
  const frases = descricao
    .split(/(?<=[.!?])\s+/)
    .map((f) => f.trim())
    .filter(
      (f) =>
        f &&
        !NOMES_FONTE_RE.test(f) &&
        !/importad|html local|sincroniz|listado n|publicad[oa] n|calend[aá]rio p[uú]blico|plataforma/i.test(f)
    );
  const limpa = frases.join(' ').trim();
  return limpa || null;
}

export function buildWhatsAppMessage(
  torneio: Pick<
    Torneio,
    'id' | 'titulo' | 'esporte' | 'data_inicio' | 'data_fim' | 'local_nome' | 'cidade' | 'estado' | 'categorias' | 'link_inscricao'
  >,
  originUrl?: string
): string {
  const datas = formatDateRange(torneio.data_inicio, torneio.data_fim);
  const categoriasTxt =
    torneio.categorias && torneio.categorias.length > 0
      ? torneio.categorias.slice(0, 6).join(', ')
      : 'Diversas categorias';
  const safeInscricao = sanitizeExternalUrl(torneio.link_inscricao);
  const pageLink =
    originUrl && torneio.id ? `${originUrl}/torneio/${torneio.id}` : null;

  const lines = [
    `🎾 *Bora jogar esse torneio juntos?*`,
    ``,
    `🏆 *${torneio.titulo}*`,
    `🏅 Esporte: ${torneio.esporte}`,
    `📅 Data: ${datas}`,
    `📍 Local: ${torneio.local_nome} — ${torneio.cidade}/${torneio.estado}`,
    `🎯 Categorias: ${categoriasTxt}`,
    `🎟️ Inscrição: ${safeInscricao || 'Ver no HUB das Raquetes'}`,
  ];

  if (pageLink) {
    lines.push(`🔗 Detalhes no HUB das Raquetes: ${pageLink}`);
  }

  return lines.join('\n');
}

export function buildWhatsAppShareUrl(
  torneio: Pick<
    Torneio,
    'id' | 'titulo' | 'esporte' | 'data_inicio' | 'data_fim' | 'local_nome' | 'cidade' | 'estado' | 'categorias' | 'link_inscricao'
  >
): string {
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const message = buildWhatsAppMessage(torneio, origin);
  return `https://wa.me/?text=${encodeURIComponent(message)}`;
}

export function detectarPlataformaPorUrl(url: string): string {
  const trimmed = url.trim();
  if (!trimmed) return 'Site Oficial';
  try {
    const hostname = new URL(trimmed).hostname.replace(/^www\./, '').toLowerCase();
    if (hostname.includes('sportscore')) return 'SportScore';
    if (hostname.includes('gripo') || hostname.includes('grippo')) return 'Gripo';
    if (hostname.includes('boraproplay')) return 'BoraProPlay';
    if (hostname.includes('placar.app') || hostname.includes('placarapp')) return 'Placar.app';
    if (hostname.includes('mundodoatleta') || hostname.includes('rankingbrasil')) return 'Ranking Brasil';
    if (hostname.includes('protorneios')) return 'Pró Torneios';
    if (hostname.includes('ticketsports')) return 'Ticket Sports';
    if (hostname.includes('cbbtennis') || hostname.includes('cbbt') || hostname.includes('spbttour') || hostname.includes('spbt')) return 'CBBT / SPBT Tour';
    if (hostname.includes('playtomic')) return 'Playtomic';
    if (hostname.includes('rankedin')) return 'RankedIn';
    if (hostname.includes('letzplay')) return 'LetzPlay';
    if (hostname.includes('oticketplay') || hostname.includes('oticket')) return 'OTicket Play';
    if (hostname.includes('caasp')) return 'CAASP';
    if (hostname.includes('totalticket')) return 'Total Tickets';
    if (hostname.includes('torneiosja') || hostname.includes('torneioja')) return 'Torneios Já';
    if (hostname.includes('rankingbt')) return 'Ranking BT';
    if (hostname.includes('tenisintegrado')) return 'Tênis Integrado';
    if (hostname.includes('pickleballintegrado')) return 'Pickleball Integrado';
    if (hostname.includes('cobrapa')) return 'COBRAPA';
    if (hostname.includes('sympla')) return 'Sympla';
    if (hostname.includes('tournify')) return 'Tournify';
    if (hostname.includes('cbt-tenis') || hostname === 'cbt.org.br') return 'CBT';
    return hostname || 'Site Oficial';
  } catch {
    return 'Site Oficial';
  }
}

export async function trackInscricaoClick(torneioId: string): Promise<number | null> {
  try {
    const { data, error } = await neon.rpc('incrementar_clique_inscricao', {
      p_torneio_id: torneioId,
    });
    if (error) {
      console.warn('[HubRaquets] Falha ao contabilizar clique:', error);
      return null;
    }
    return typeof data === 'number' ? data : null;
  } catch {
    return null;
  }
}

export async function trackWhatsAppShare(torneioId: string): Promise<number | null> {
  try {
    const { data, error } = await neon.rpc('incrementar_compartilhamento_whatsapp', {
      p_torneio_id: torneioId,
    });
    if (error) {
      console.warn('[HubRaquets] Falha ao contabilizar compartilhamento:', error);
      return null;
    }
    return typeof data === 'number' ? data : null;
  } catch {
    return null;
  }
}
