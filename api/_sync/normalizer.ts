import type { EsporteSync, StatusTorneioSync, TorneioNormalizado } from './types.js';

const UFS_VALIDAS = new Set([
  'AC', 'AL', 'AP', 'AM', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MT', 'MS',
  'MG', 'PA', 'PB', 'PR', 'PE', 'PI', 'RJ', 'RN', 'RS', 'RO', 'RR', 'SC',
  'SP', 'SE', 'TO',
]);

const PALAVRAS_EXCLUIR = [
  'tenis de mesa',
  'tênis de mesa',
  'ping pong',
  'ping-pong',
  'stand-up',
  'stand up',
  'comedy',
  'forro',
  'forró',
  'baile',
  'oficina infantil',
  'colonia de ferias',
  'colônia de férias',
  'slime',
  'pintura',
  'teatro',
  'show solidario',
  'corrida de rua',
  'maratona',
  'mountain bike',
  'ciclismo',
  'triathlon',
  'acustico',
  'acústico',
  'recovery',
];

const PALAVRAS_TORNEIO = [
  'torneio',
  'campeonato',
  'open',
  'etapa',
  'copa',
  'circuito',
  'aberto',
  'ranking',
  'liga',
  'grand slam',
  'challenge',
  'cup',
  'master',
  'classic',
  'festival',
  'experience',
  'bt ',
];

export function normalizarTextoComparacao(str: string): string {
  return str
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

export function stripHtml(html: string): string {
  return html
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&nbsp;/g, ' ')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function normalizarUrlSegura(raw: string | null | undefined): string | null {
  if (!raw) return null;
  try {
    const u = new URL(raw.trim());
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
    for (const key of Array.from(u.searchParams.keys())) {
      if (key.toLowerCase().startsWith('utm_') || key.toLowerCase() === 'fbclid') {
        u.searchParams.delete(key);
      }
    }
    return u.toString().replace(/\/$/, '');
  } catch {
    return null;
  }
}

export function detectarPlataforma(url: string): string {
  let host = '';
  try {
    host = new URL(url.trim()).hostname.replace(/^www\./, '').toLowerCase();
  } catch {
    host = url.toLowerCase();
  }
  if (host.includes('sportscore')) return 'SportScore';
  if (host.includes('gripo') || host.includes('grippo')) return 'Gripo';
  if (host.includes('boraproplay')) return 'BoraProPlay';
  if (host.includes('placar.app') || host.includes('placarapp')) return 'Placar.app';
  if (host.includes('mundodoatleta') || host.includes('rankingbrasil')) return 'Ranking Brasil';
  if (host.includes('protorneios')) return 'Pró Torneios';
  if (host.includes('ticketsports')) return 'Ticket Sports';
  if (host.includes('cbbtennis') || host.includes('cbbt') || host.includes('spbttour') || host.includes('spbt')) {
    return 'CBBT / SPBT Tour';
  }
  if (host.includes('playtomic')) return 'Playtomic';
  if (host.includes('rankedin')) return 'RankedIn';
  if (host === 'letzplay.me' || host.endsWith('.letzplay.me') || host.includes('letzplay.')) {
    return 'LetzPlay';
  }
  if (host.includes('oticketplay') || host.includes('oticket')) return 'OTicket Play';
  if (host.includes('caasp')) return 'CAASP';
  if (host.includes('totalticket')) return 'Total Tickets';
  if (host.includes('torneiosja') || host.includes('torneioja')) return 'Torneios Já';
  if (host.includes('rankingbt')) return 'Ranking BT';
  if (host.includes('tenisintegrado')) return 'Tênis Integrado';
  if (host.includes('pickleballintegrado')) return 'Pickleball Integrado';
  if (host.includes('cobrapa')) return 'COBRAPA';
  if (host.includes('sympla')) return 'Sympla';
  if (host.includes('tournify')) return 'Tournify';
  if (host.includes('cbt-tenis') || host.includes('cbtenis')) return 'CBT';
  return 'Site Oficial';
}

const STOPWORDS_DEDUPE = new Set([
  'torneio',
  'campeonato',
  'etapa',
  'open',
  'copa',
  'circuito',
  'aberto',
  'de',
  'da',
  'do',
  'das',
  'dos',
  'em',
  'na',
  'no',
  'e',
  'beach',
  'tennis',
  'tenis',
  'padel',
  'pickleball',
  'bt',
]);

export function mapearSourcePlatform(plataformaOrigem: string, url = ''): string {
  const norm = normalizarTextoComparacao(`${plataformaOrigem} ${url}`);
  if (norm.includes('sportscore')) return 'sportscore';
  if (norm.includes('gripo') || norm.includes('grippo')) return 'gripo';
  if (norm.includes('boraproplay') || norm.includes('bora pro play')) return 'boraproplay';
  if (norm.includes('placar.app') || norm.includes('placar app') || norm.includes('placarapp')) return 'placar_app';
  if (norm.includes('ranking brasil') || norm.includes('mundo do atleta') || norm.includes('mundodoatleta')) return 'ranking_brasil';
  if (norm.includes('pro torneios') || norm.includes('protorneios')) return 'pro_torneios';
  if (norm.includes('ticket sports') || norm.includes('ticketsports')) return 'ticket_sports';
  if (norm.includes('cbbt') || norm.includes('spbt')) return 'cbbt_spbt';
  if (norm.includes('playtomic')) return 'playtomic';
  if (norm.includes('rankedin')) return 'rankedin';
  if (norm.includes('letzplay')) return 'letzplay';
  if (norm.includes('tenis integrado') || /\bcbt\b/.test(norm)) return 'tenis_integrado';
  if (norm.includes('torneios ja') || norm.includes('torneioja') || norm.includes('torneio ja')) return 'torneio_ja';
  if (norm.includes('cobrapa')) return 'cobrapa';
  if (norm.includes('itf')) return 'itf_bt';
  if (norm.includes('pickleball integrado')) return 'pickleball_integrado';
  if (norm.includes('oticket')) return 'oticket_play';
  if (norm.includes('ranking bt') || norm.includes('rankingbt')) return 'ranking_bt';
  if (norm.includes('sympla')) return 'sympla';
  if (norm.includes('caasp') || norm.includes('total ticket')) return 'caasp';
  if (norm.includes('tournify')) return 'tournify';
  return 'manual_form';
}

export function gerarDedupeKey(input: {
  esporte: string;
  data_inicio: string;
  cidade: string;
  estado: string;
  titulo: string;
  local_nome?: string | null;
}): string {
  const espSlug = normalizarTextoComparacao(input.esporte)
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  const dataSlug = (input.data_inicio || '').slice(0, 10);
  const ufSlug = (normalizarUFEstrita(input.estado) ?? 'SP').toLowerCase();
  const cidadeSlug = normalizarTextoComparacao(input.cidade || 'sp')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

  const baseTexto = normalizarTextoComparacao(input.titulo || input.local_nome || '')
    .replace(/[^a-z0-9\s]+/g, ' ')
    .split(/\s+/)
    .filter((tok) => tok.length > 1 && !STOPWORDS_DEDUPE.has(tok))
    .slice(0, 7)
    .join('-');

  const nomeCore =
    baseTexto ||
    normalizarTextoComparacao(input.titulo || input.local_nome || 'etapa')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 60);

  return `${espSlug}|${dataSlug}|${ufSlug}-${cidadeSlug}|${nomeCore}`.slice(0, 220);
}

export function normalizarEsporteExplicito(raw: string | null | undefined): EsporteSync | null {
  if (!raw) return null;
  const norm = normalizarTextoComparacao(raw).trim();
  if (!norm) return null;
  if (norm.includes('tenis de mesa') || norm.includes('ping pong') || norm.includes('ping-pong')) {
    return null;
  }
  if (
    norm === 'beach tennis' ||
    norm === 'beach tenis' ||
    norm === 'beachtennis' ||
    norm === 'bt' ||
    norm.includes('beach tennis') ||
    norm.includes('beach tenis') ||
    norm.includes('beachtennis')
  ) {
    return 'Beach Tennis';
  }
  if (norm.includes('pickleball') || norm.includes('pickle ball')) {
    return 'Pickleball';
  }
  if (norm === 'padel' || /\bpadel\b/.test(norm)) {
    return 'Padel';
  }
  if (norm === 'tenis' || norm === 'tennis' || /\btenis\b/.test(norm) || /\btennis\b/.test(norm)) {
    return 'Tênis';
  }
  return null;
}

export function classificarEsporte(titulo: string, descricao = ''): EsporteSync | null {
  const normTitulo = normalizarTextoComparacao(titulo);
  const normDesc = normalizarTextoComparacao(descricao);
  const normTudo = `${normTitulo} ${normDesc}`.trim();

  for (const termoExcluido of PALAVRAS_EXCLUIR) {
    const normExcluido = normalizarTextoComparacao(termoExcluido);
    if (normTitulo.includes(normExcluido)) return null;
  }

  // 1. Prioridade máxima: modalidade explícita no título
  if (
    normTitulo.includes('beach tennis') ||
    normTitulo.includes('beach tenis') ||
    normTitulo.includes('beachtennis') ||
    /\bbt\s*(open|cup|tour|etapa|circuito|stage)\b/.test(normTitulo)
  ) {
    return 'Beach Tennis';
  }

  if (normTitulo.includes('pickleball') || normTitulo.includes('pickle ball')) {
    return 'Pickleball';
  }

  if (/\bpadel\b/.test(normTitulo)) {
    return 'Padel';
  }

  if (/\btenis\b/.test(normTitulo) || /\btennis\b/.test(normTitulo)) {
    if (normTudo.includes('tenis de mesa')) return null;
    return 'Tênis';
  }

  // 2. Secundário: modalidade inequívoca na descrição (sem fallback automático)
  if (!normDesc) return null;

  if (
    normDesc.includes('beach tennis') ||
    normDesc.includes('beach tenis') ||
    normDesc.includes('beachtennis')
  ) {
    return 'Beach Tennis';
  }

  if (normDesc.includes('pickleball') || normDesc.includes('pickle ball')) {
    return 'Pickleball';
  }

  if (/\bpadel\b/.test(normDesc)) {
    return 'Padel';
  }

  if (
    !normTudo.includes('tenis de mesa') &&
    (/\b(?:torneio|campeonato|etapa|copa|circuito|open|aberto|ranking|liga|quadra|quadras|clube|federacao|cbt|itf)\s+(?:de\s+)?(?:tenis|tennis)\b/.test(
      normDesc
    ) ||
      /\b(?:tenis|tennis)\s+(?:de\s+campo|clube|club|simples|duplas|masculino|feminino|infantojuvenil|juvenil|senior|classes|open|pro)\b/.test(
        normDesc
      ))
  ) {
    return 'Tênis';
  }

  return null;
}

export function pareceTorneioEsportivo(titulo: string, descricao = ''): boolean {
  const norm = normalizarTextoComparacao(`${titulo} ${descricao.slice(0, 600)}`);
  return PALAVRAS_TORNEIO.some((p) => norm.includes(p));
}

export function normalizarStatusTorneio(
  raw: string | null | undefined
): StatusTorneioSync | null {
  if (!raw) return null;
  const norm = normalizarTextoComparacao(raw).trim();
  if (!norm) return null;

  if (
    norm === 'publicado' ||
    norm === 'ativo' ||
    norm === 'aberto' ||
    norm === 'abertas' ||
    norm === 'confirmado' ||
    norm.includes('inscricoes abertas') ||
    norm.includes('inscricao aberta')
  ) {
    return 'publicado';
  }
  if (norm === 'rascunho' || norm === 'pendente' || norm === 'em breve' || norm === 'breve') {
    return 'rascunho';
  }
  if (
    norm === 'encerrado' ||
    norm === 'encerrada' ||
    norm === 'encerradas' ||
    norm === 'finalizado' ||
    norm === 'finalizada' ||
    norm === 'fechado' ||
    norm === 'concluido'
  ) {
    return 'encerrado';
  }
  if (
    norm === 'cancelado' ||
    norm === 'cancelada' ||
    norm === 'inativo' ||
    norm === 'adiado' ||
    norm === 'suspenso'
  ) {
    return 'cancelado';
  }
  return null;
}

export function normalizarUFEstrita(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const clean = raw.trim().toUpperCase();
  if (!clean) return null;
  if (UFS_VALIDAS.has(clean)) return clean;

  const mapaEstados: Record<string, string> = {
    'SAO PAULO': 'SP',
    'RIO DE JANEIRO': 'RJ',
    'MINAS GERAIS': 'MG',
    'SANTA CATARINA': 'SC',
    PARANA: 'PR',
    'RIO GRANDE DO SUL': 'RS',
    BAHIA: 'BA',
    CEARA: 'CE',
    PERNAMBUCO: 'PE',
    GOIAS: 'GO',
    'DISTRITO FEDERAL': 'DF',
    'ESPIRITO SANTO': 'ES',
    'MATO GROSSO': 'MT',
    'MATO GROSSO DO SUL': 'MS',
    PARA: 'PA',
    AMAZONAS: 'AM',
    MARANHAO: 'MA',
    PARAIBA: 'PB',
    'RIO GRANDE DO NORTE': 'RN',
    ALAGOAS: 'AL',
    SERGIPE: 'SE',
    PIAUI: 'PI',
    TOCANTINS: 'TO',
    RONDONIA: 'RO',
    ACRE: 'AC',
    AMAPA: 'AP',
    RORAIMA: 'RR',
  };

  const norm = normalizarTextoComparacao(raw).toUpperCase();
  return mapaEstados[norm] ?? null;
}

export function normalizarUF(raw: string | null | undefined): string {
  return normalizarUFEstrita(raw) ?? 'SP';
}

// Regra da usuária (20/12/2026): localização e data são vitais e
// obrigatórias em todo torneio; categoria pode faltar. Cidade genérica
// ("Brasil", "A confirmar", nome do estado) ou UF inválida/ausente NÃO é
// localização real: o torneio não publica até a fonte informar de verdade.
const CIDADES_GENERICAS = new Set([
  'brasil', 'brazil', 'a confirmar', 'a definir', 'local a definir',
  'online', 'virtual', 'santa catarina', 'sao paulo estado',
]);

export function temLocalizacaoReal(
  cidade: string | null | undefined,
  estado: string | null | undefined
): boolean {
  const c = normalizarTextoComparacao(cidade ?? '').trim();
  if (!c || c.length < 2 || CIDADES_GENERICAS.has(c)) return false;
  // Nome de estado sozinho como "cidade" também não é localização real,
  // exceto capitais homônimas tratadas abaixo.
  if (c === 'santa catarina' || c === 'parana' || c === 'bahia' || c === 'ceara' ||
      c === 'pernambuco' || c === 'goias' || c === 'maranhao' || c === 'paraiba' ||
      c === 'piaui' || c === 'sergipe' || c === 'alagoas' || c === 'rondonia' ||
      c === 'roraima' || c === 'amapa' || c === 'tocantins' || c === 'acre' ||
      c === 'amazonas' || c === 'mato grosso' || c === 'mato grosso do sul' ||
      c === 'minas gerais' || c === 'espirito santo' || c === 'rio grande do sul' ||
      c === 'rio grande do norte' || c === 'distrito federal') return false;
  return normalizarUFEstrita(estado) !== null;
}

export function temDataInicioReal(dataInicio: string | null | undefined): boolean {
  const iso = normalizarDataISO(dataInicio ?? '');
  if (!iso) return false;
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

/**
 * Localização e data são vitais (regra da usuária, 2026-12-20): torneio só
 * entra no Hub com cidade real + UF válida + data de início. Sem categoria,
 * formato ou prazo tudo bem. Cidade genérica ('A confirmar', 'Brasil',
 * 'Online' etc.) não é localização — é ausência dela.
 */
const CIDADES_GENERICAS_EXTRA = new Set([
  '',
  'a confirmar',
  'brasil',
  'online',
  'remoto',
  'virtual',
  'nacional',
  'a definir',
  'definir',
  'tbd',
  '-',
  'hub',
]);

export function cidadeRealValida(raw: string | null | undefined): boolean {
  if (!raw) return false;
  const norm = normalizarTextoComparacao(raw).trim();
  if (CIDADES_GENERICAS.has(norm) || CIDADES_GENERICAS_EXTRA.has(norm)) return false;
  if (/^hub\b/.test(norm)) return false; // slug interno tipo "Hub jasports"
  if (norm.length < 2) return false;
  return true;
}

export function temLocalizacaoEData(t: {
  cidade?: string | null;
  estado?: string | null;
  data_inicio?: string | null;
}): boolean {
  if (!cidadeRealValida(t.cidade)) return false;
  if (!normalizarUFEstrita(t.estado)) return false;
  const data = normalizarDataISO(t.data_inicio);
  if (!data) return false;
  const [y, m, d] = data.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

/**
 * Busca aprofundada de cidade/UF num texto confiável da fonte (endereço,
 * descrição, página de detalhe): só aceita padrão explícito
 * "Cidade - UF", "Cidade/UF" ou "Cidade, UF" (com ou sem ", Brasil").
 * Nunca inventa: sem padrão explícito, retorna null.
 */
export function extrairCidadeUfTexto(
  texto: string | null | undefined
): { cidade: string; estado: string } | null {
  if (!texto) return null;
  const limpo = stripHtml(texto).replace(/\s+/g, ' ').trim();
  const padroes = [
    /,\s*([A-ZÀ-Ú][\wÀ-ÿ' .-]{1,50}?),\s*([A-Z]{2})\s*(?:,\s*(?:Brasil|Brazil)\b|\b)/,
    /\b([A-ZÀ-Ú][\wÀ-ÿ' .-]{1,50}?)\s*[-/]\s*(AC|AL|AP|AM|BA|CE|DF|ES|GO|MA|MT|MS|MG|PA|PB|PR|PE|PI|RJ|RN|RS|RO|RR|SC|SP|SE|TO)\b/,
    /\b([A-ZÀ-Ú][\wÀ-ÿ' .-]{1,50}?),\s*(AC|AL|AP|AM|BA|CE|DF|ES|GO|MA|MT|MS|MG|PA|PB|PR|PE|PI|RJ|RN|RS|RO|RR|SC|SP|SE|TO)\b/,
  ];
  for (const re of padroes) {
    const m = limpo.match(re);
    if (!m) continue;
    const cidade = m[1].trim().replace(/^(?:em|no|na|de)\s+/i, '').trim();
    const estado = normalizarUFEstrita(m[2]);
    if (estado && temLocalizacaoReal(cidade, estado)) return { cidade, estado };
  }
  return null;
}

/**
 * Procura "Cidade - UF", "Cidade/UF" ou "Cidade, UF" num texto livre
 * (título, descrição, endereço, slug já decodificado). Só retorna com UF
 * válida e cidade plausível; nunca inventa.
 */
export function extrairCidadeUfDeTexto(
  texto: string | null | undefined
): { cidade: string; estado: string } | null {
  if (!texto) return null;
  const limpo = stripHtml(texto).replace(/\s+/g, ' ');
  const re =
    /([A-ZÀ-Ú][A-Za-zÀ-ú'.]+(?:\s+(?:de|do|da|dos|das|e)\s+[A-ZÀ-Ú][A-Za-zÀ-ú'.]+|\s+[A-ZÀ-Ú][A-Za-zÀ-ú'.]+){0,3})\s*[-–\/,]\s*([A-Z]{2})\b/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(limpo)) !== null) {
    const uf = normalizarUFEstrita(m[2]);
    const cidade = m[1].trim().replace(/^(em|no|na|de)\s+/i, '');
    if (uf && cidadeRealValida(cidade) && cidade.length <= 60) {
      return { cidade, estado: uf };
    }
  }
  return null;
}

export function normalizarDataISO(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const s = raw.trim();

  // YYYY-MM-DD ou YYYY-MM-DD HH:mm:ss ou ISO
  const isoMatch = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (isoMatch) {
    return `${isoMatch[1]}-${isoMatch[2]}-${isoMatch[3]}`;
  }

  // DD/MM/YYYY
  const brMatch = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (brMatch) {
    const d = brMatch[1].padStart(2, '0');
    const m = brMatch[2].padStart(2, '0');
    return `${brMatch[3]}-${m}-${d}`;
  }

  return null;
}

export function getTodayISO(): string {
  // Fuso oficial único para todas as 21 fontes: America/Sao_Paulo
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
 * Retorna a data mínima vigente (D+1 = amanhã no fuso America/Sao_Paulo) no formato YYYY-MM-DD.
 */
export function getMinActiveDateISO(hojeSaoPauloISO = getTodayISO()): string {
  const [y, m, d] = hojeSaoPauloISO.split('-').map(Number);
  const next = new Date(Date.UTC(y, (m || 1) - 1, (d || 1) + 1));
  const ny = next.getUTCFullYear();
  const nm = String(next.getUTCMonth() + 1).padStart(2, '0');
  const nd = String(next.getUTCDate()).padStart(2, '0');
  return `${ny}-${nm}-${nd}`;
}

/**
 * Modo da regra de vigência D+1:
 * - 'estrito_data_inicio': exige `data_inicio >= hoje + 1` (torneios que começam hoje ou antes já fecharam inscrições e são descartados).
 * - Para flexibilizar no futuro para torneios multi-dia em andamento, basta alterar para comparar `(dataFim || dataInicio) >= minDate`.
 */
export const MODO_VIGENCIA_D1: 'estrito_data_inicio' | 'multidia_data_fim' = 'estrito_data_inicio';

export function isTorneioVigenteD1(
  dataInicio: string | null | undefined,
  dataFim?: string | null,
  minDateISO = getMinActiveDateISO()
): boolean {
  if (!dataInicio) return false;
  const ref = MODO_VIGENCIA_D1 === 'estrito_data_inicio' ? dataInicio : dataFim || dataInicio;
  return ref.slice(0, 10) >= minDateISO;
}

export function normalizarNomePlataforma(plataformaRaw: string, url = ''): string {
  const trimmed = (plataformaRaw || '').trim();
  const norm = normalizarTextoComparacao(trimmed);
  if (!norm) return detectarPlataforma(url);
  if (norm === 'bora pro play' || norm === 'boraproplay') return 'BoraProPlay';
  if (norm === 'grippo' || norm === 'gripo') return 'Gripo';
  if (norm === 'spbt tour' || norm === 'cbbt' || norm === 'cbbt / spbt tour') return 'CBBT / SPBT Tour';
  if (norm === 'torneioja' || norm === 'torneio ja' || norm === 'torneios ja') return 'Torneios Já';
  if (norm === 'placar app' || norm === 'placar.app') return 'Placar.app';
  if (norm === 'pro torneios') return 'Pró Torneios';
  if (norm === 'mundo do atleta' || norm === 'ranking brasil / mundo do atleta') return 'Ranking Brasil';
  return trimmed;
}

export function normalizarModalidadesPadrao(
  rawModalidades: readonly string[] | null | undefined,
  esporte?: EsporteSync | null
): string[] {
  const entrada = (rawModalidades ?? []).map((m) => m.trim()).filter(Boolean);
  if (entrada.length === 0) {
    return esporte === 'Tênis'
      ? ['Simples', 'Dupla Masculina', 'Dupla Feminina']
      : ['Dupla Masculina', 'Dupla Feminina', 'Mista'];
  }

  const out: string[] = [];
  for (const item of entrada) {
    const norm = normalizarTextoComparacao(item);
    if (norm.includes('rei da praia') || norm.includes('rainha da praia') || norm.includes('rei/rainha')) {
      out.push('Rei/Rainha da Praia');
    } else if (norm.includes('super 8') || norm.includes('super8')) {
      out.push('Super 8');
    } else if (norm.includes('mist')) {
      out.push('Mista');
    } else if (norm.includes('simples')) {
      out.push('Simples');
    } else if (norm.includes('masculin')) {
      out.push('Dupla Masculina');
    } else if (norm.includes('feminin')) {
      out.push('Dupla Feminina');
    } else if (norm === 'duplas' || norm === 'dupla') {
      out.push('Dupla Masculina', 'Dupla Feminina');
    } else {
      out.push(item);
    }
  }

  return Array.from(new Set(out));
}

export function extrairCategorias(texto: string, opcoes: { semPadrao?: boolean } = {}): string[] {
  const norm = normalizarTextoComparacao(texto);
  const cats: string[] = [];

  if (/\biniciante|fun\b/.test(norm)) cats.push('Iniciante');
  if (/\b(?:cat(?:egoria)?\.?\s*d|nivel d|\bd\b(?=\s*[,/|&-]\s*c))\b/.test(norm)) cats.push('D');
  if (/\b(?:cat(?:egoria)?\.?\s*c|nivel c|\bc\b(?=\s*[,/|&-]\s*b))\b/.test(norm)) cats.push('C');
  if (/\b(?:cat(?:egoria)?\.?\s*b|nivel b|\bb\b(?=\s*[,/|&-]\s*a))\b/.test(norm)) cats.push('B');
  if (/\b(?:cat(?:egoria)?\.?\s*a|nivel a)\b/.test(norm)) cats.push('A');
  if (/\bopen\b|\bpro\b/.test(norm)) cats.push('Open');
  if (/\b40\+|master\s*40\b/.test(norm)) cats.push('40+');
  if (/\b50\+|master\s*50\b/.test(norm)) cats.push('50+');

  if (cats.length > 0) return Array.from(new Set(cats));
  return opcoes.semPadrao ? [] : ['Iniciante', 'C', 'B', 'Open'];
}

export function extrairModalidades(
  texto: string,
  esporte?: EsporteSync | null,
  opcoes: { semPadrao?: boolean } = {}
): string[] {
  const norm = normalizarTextoComparacao(texto);
  const mods: string[] = [];
  if (norm.includes('simples')) mods.push('Simples');
  if (norm.includes('dupla masculina') || norm.includes('duplas masculinas') || norm.includes('masculin')) {
    mods.push('Dupla Masculina');
  }
  if (norm.includes('dupla feminina') || norm.includes('duplas femininas') || norm.includes('feminin')) {
    mods.push('Dupla Feminina');
  }
  if (norm.includes('mist')) mods.push('Mista');
  if (norm.includes('super 8') || norm.includes('super8')) mods.push('Super 8');
  if (norm.includes('rei da praia') || norm.includes('rainha da praia') || norm.includes('rei/rainha')) {
    mods.push('Rei/Rainha da Praia');
  }
  if (mods.length === 0 && norm.includes('dupla')) mods.push('Dupla Masculina', 'Dupla Feminina');
  if (mods.length > 0) return Array.from(new Set(mods));
  if (opcoes.semPadrao) return [];
  if (esporte === 'Tênis') {
    return ['Simples', 'Dupla Masculina', 'Dupla Feminina'];
  }
  return ['Dupla Masculina', 'Dupla Feminina', 'Mista'];
}

export function extrairValorInscricao(texto: string): string | null {
  const match = texto.match(/R\$\s*\d{2,4}(?:[.,]\d{2})?/i);
  if (match) return match[0].replace(/\s+/g, ' ').trim();
  if (/\bgratuit[oa]\b/i.test(texto)) return 'Gratuito';
  return null;
}

export function gerarExternalKey(fonte: string, identificador: string): string {
  const f = normalizarTextoComparacao(fonte).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const id = identificador.trim().toLowerCase().replace(/\/$/, '');
  return `${f}:${id}`.slice(0, 240);
}

/**
 * Parser CSV compatível com Google Sheets e Excel PT-BR (suporta ',' e ';', aspas e BOM UTF-8).
 */
export function parseCsvRows(csvText: string): Record<string, string>[] {
  const clean = csvText.replace(/^\uFEFF/, '').trim();
  if (!clean) return [];

  const firstLine = clean.split(/\r?\n/, 1)[0] ?? '';
  const semiCount = (firstLine.match(/;/g) ?? []).length;
  const commaCount = (firstLine.match(/,/g) ?? []).length;
  const delimiter = semiCount > commaCount ? ';' : ',';

  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    const next = clean[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(cell.trim());
      cell = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && next === '\n') i++;
      row.push(cell.trim());
      if (row.some((v) => v.length > 0)) rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }
  row.push(cell.trim());
  if (row.some((v) => v.length > 0)) rows.push(row);

  if (rows.length < 2) return [];

  const headers = rows[0].map((h) =>
    normalizarTextoComparacao(h).replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '')
  );

  return rows.slice(1).map((cols) => {
    const obj: Record<string, string> = {};
    headers.forEach((h, idx) => {
      if (h) obj[h] = (cols[idx] ?? '').trim();
    });
    return obj;
  });
}

export interface OpcoesNormalizacaoCsv {
  /** Quando true, exige a coluna esporte preenchida explicitamente (sem inferência pelo título) */
  exigirEsporteExplicito?: boolean;
  /** Quando true, exige a coluna cidade preenchida (sem fallback para São Paulo) */
  exigirCidade?: boolean;
  /** Quando true, gera external_key estável pela URL canônica (evita duplicatas ao alterar datas) */
  chavePorUrl?: boolean;
}

export type ResultadoNormalizacaoCsv =
  | { ok: true; torneio: TorneioNormalizado }
  | { ok: false; motivo: string };

export function resolverEsporteLinhaCsv(
  raw: Record<string, string>,
  exigirEsporteExplicito = false
): EsporteSync | null {
  const esporteRaw = (raw.esporte || raw.modalidade || '').trim();
  if (esporteRaw) {
    return normalizarEsporteExplicito(esporteRaw);
  }
  if (exigirEsporteExplicito) {
    return null;
  }
  const titulo =
    raw.nome_torneio || raw.titulo || raw.nome || raw.torneio || raw.evento || '';
  return classificarEsporte(titulo, raw.descricao || '');
}

export function gerarChaveExternaUrl(fonte: string, linkSeguro: string): string {
  const letzTourney = linkSeguro.match(
    /^https?:\/\/(?:[^/]+\.)?letzplay\.me\/[^/]+\/tourneys\/(\d+)/i
  );
  if (letzTourney) {
    return gerarExternalKey(fonte, `letzplay-tourney-${letzTourney[1]}`);
  }
  return gerarExternalKey(fonte, linkSeguro);
}

export function normalizarLinhaCsvDetalhada(
  raw: Record<string, string>,
  fonte = 'csv',
  opcoes: OpcoesNormalizacaoCsv = {}
): ResultadoNormalizacaoCsv {
  const titulo = (
    raw.nome_torneio ||
    raw.titulo ||
    raw.nome ||
    raw.torneio ||
    raw.evento ||
    ''
  ).trim();
  const linkRaw = (
    raw.url_torneio ||
    raw.link_inscricao ||
    raw.link ||
    raw.url ||
    raw.inscricao ||
    ''
  ).trim();
  const linkSeguro = normalizarUrlSegura(linkRaw);
  const dataInicio = normalizarDataISO(raw.data_inicio || raw.data || raw.inicio);

  if (!titulo) {
    return { ok: false, motivo: 'nome_torneio/titulo ausente' };
  }
  if (!linkSeguro) {
    return { ok: false, motivo: 'url_torneio/link_inscricao inválida ou ausente' };
  }
  if (!dataInicio) {
    return { ok: false, motivo: 'data_inicio inválida ou ausente' };
  }

  const esporte = resolverEsporteLinhaCsv(raw, Boolean(opcoes.exigirEsporteExplicito));
  if (!esporte) {
    return {
      ok: false,
      motivo: 'esporte obrigatório ausente ou não reconhecido (use Tênis ou Beach Tennis)',
    };
  }

  const cidadeInformada = (raw.cidade || '').trim();
  const estadoStr = (raw.estado || raw.uf || '').trim();
  const estadoNormalizado = normalizarUFEstrita(estadoStr);
  // Localização vital: sem cidade/UF reais a linha não entra (nada de
  // São Paulo/SP padrão). Busca aprofundada: tenta endereço/local/descrição.
  const aprofundada =
    !temLocalizacaoReal(cidadeInformada, estadoNormalizado)
      ? extrairCidadeUfTexto(
          [raw.endereco, raw.local_nome, raw.local, raw.arena, raw.descricao]
            .filter(Boolean)
            .join(' · ')
        )
      : null;
  const cidade = aprofundada?.cidade ?? cidadeInformada;
  const estado = aprofundada?.estado ?? estadoNormalizado ?? '';
  if (!temLocalizacaoReal(cidade, estado)) {
    return { ok: false, motivo: 'cidade/UF reais ausentes (localização obrigatória)' };
  }

  const dataFimInformada = normalizarDataISO(raw.data_fim || raw.fim);
  const dataFim = dataFimInformada ?? (opcoes.chavePorUrl ? null : dataInicio);
  const prazo = normalizarDataISO(raw.prazo_inscricao || raw.prazo);

  const localInformado = (
    raw.local_nome ||
    raw.local ||
    raw.arena ||
    raw.clube ||
    raw.organizador ||
    ''
  ).trim();
  const localNome = localInformado || `${cidade} - ${estado}`;

  const plataformaDetectada = detectarPlataforma(linkSeguro);
  const plataformaRaw = (raw.plataforma_origem || raw.plataforma || '').trim();
  // Regra 3: se a URL pertence à LetzPlay, plataforma_origem deve ser sempre LetzPlay
  const plataforma =
    plataformaDetectada === 'LetzPlay'
      ? 'LetzPlay'
      : plataformaRaw || plataformaDetectada;

  const statusRaw = (raw.status || '').trim();
  let statusNormalizado: StatusTorneioSync | null = null;
  if (statusRaw) {
    statusNormalizado = normalizarStatusTorneio(statusRaw);
    if (!statusNormalizado) {
      return {
        ok: false,
        motivo: `status inválido ("${statusRaw}"); use publicado, rascunho, encerrado ou cancelado`,
      };
    }
  }

  const categoriasInformadas = Boolean((raw.categorias || '').trim());
  const categorias = categoriasInformadas
    ? raw.categorias
        .split(/[|;,]/)
        .map((s) => s.trim())
        .filter(Boolean)
    : extrairCategorias(`${titulo} ${raw.descricao || ''}`, { semPadrao: true });

  const modalidadesInformadas = Boolean((raw.modalidades || '').trim());
  const modalidades = modalidadesInformadas
    ? raw.modalidades
        .split(/[|;,]/)
        .map((s) => s.trim())
        .filter(Boolean)
    : extrairModalidades(`${titulo} ${raw.descricao || ''}`, esporte, { semPadrao: true });

  const externalKey = opcoes.chavePorUrl
    ? gerarChaveExternaUrl(fonte, linkSeguro)
    : gerarExternalKey(fonte, `${linkSeguro}|${dataInicio}`);

  return {
    ok: true,
    torneio: {
      external_key: externalKey,
      titulo,
      esporte,
      data_inicio: dataInicio,
      data_fim: dataFim,
      prazo_inscricao: prazo,
      cidade,
      estado,
      local_nome: localNome,
      endereco: raw.endereco ? raw.endereco.trim() : null,
      categorias,
      modalidades,
      plataforma_origem: plataforma,
      link_inscricao: linkSeguro,
      valor_inscricao: (raw.valor_inscricao || raw.valor || '').trim() || null,
      premiacao: (raw.premiacao || '').trim() || null,
      descricao: (raw.descricao || '').trim() || null,
      imagem_url: normalizarUrlSegura(raw.imagem_url || raw.imagem),
      status: statusNormalizado,
      campos_explicitos: {
        estado: Boolean(estado),
        local_nome: Boolean(localInformado),
        categorias: categoriasInformadas,
        modalidades: modalidadesInformadas,
        status: Boolean(statusNormalizado),
      },
    },
  };
}

export function normalizarLinhaCsv(
  raw: Record<string, string>,
  fonte = 'csv',
  opcoes: OpcoesNormalizacaoCsv = {}
): TorneioNormalizado | null {
  const res = normalizarLinhaCsvDetalhada(raw, fonte, opcoes);
  return res.ok ? res.torneio : null;
}

export type ResultadoPreparacaoManual =
  | { ok: true; torneio: TorneioNormalizado }
  | { ok: false; code: 'campos_obrigatorios' | 'esporte_obrigatorio'; error: string };

export function prepararTorneioManual(t: Record<string, unknown>): ResultadoPreparacaoManual {
  const titulo = String(t.titulo ?? '').trim();
  const linkSeguro = normalizarUrlSegura(String(t.link_inscricao ?? ''));
  const dataInicio = normalizarDataISO(String(t.data_inicio ?? ''));

  if (!titulo || !linkSeguro || !dataInicio) {
    return {
      ok: false,
      code: 'campos_obrigatorios',
      error: 'Preencha pelo menos título, link válido (https://) e data de início.',
    };
  }

  const esporteInput = typeof t.esporte === 'string' ? t.esporte.trim() : '';
  const esporte = normalizarEsporteExplicito(esporteInput);

  if (!esporte) {
    return {
      ok: false,
      code: 'esporte_obrigatorio',
      error:
        'Selecione a modalidade do torneio (Beach Tennis, Tênis, Padel ou Pickleball).',
    };
  }

  const dataFim = normalizarDataISO(String(t.data_fim ?? '')) ?? dataInicio;
  const prazo = normalizarDataISO(String(t.prazo_inscricao ?? ''));
  const cidade = String(t.cidade ?? '').trim();
  const estado = normalizarUF(String(t.estado ?? ''));
  const localNome = String(t.local_nome ?? '').trim() || `${cidade} - ${estado}`;
  const plataforma = normalizarNomePlataforma(
    String(t.plataforma_origem ?? '').trim() || detectarPlataforma(linkSeguro),
    linkSeguro
  );

  const categorias = Array.isArray(t.categorias)
    ? t.categorias.map((c) => String(c).trim()).filter(Boolean)
    : String(t.categorias ?? '')
        .split(/[,|;]/)
        .map((c) => c.trim())
        .filter(Boolean);

  const modalidadesBrutas = Array.isArray(t.modalidades)
    ? t.modalidades.map((m) => String(m).trim()).filter(Boolean)
    : [];
  const modalidades = modalidadesBrutas.length > 0 ? normalizarModalidadesPadrao(modalidadesBrutas, esporte) : [];

  const explicitKey = typeof t.external_key === 'string' ? t.external_key.trim().toLowerCase() : '';
  const letzIdMatch = linkSeguro.match(/letzplay\.me\/[^/]+\/(?:tourneys|tournaments)\/(\d+)/i);
  const externalKey = /^letzplay:[a-z0-9_-]+$/i.test(explicitKey)
    ? explicitKey
    : letzIdMatch
      ? gerarExternalKey('letzplay', letzIdMatch[1])
      : gerarExternalKey('manual', `${linkSeguro}|${dataInicio}`);

  return {
    ok: true,
    torneio: {
      external_key: externalKey,
      titulo,
      esporte,
      data_inicio: dataInicio,
      data_fim: dataFim,
      prazo_inscricao: prazo,
      cidade,
      estado,
      local_nome: localNome,
      endereco: String(t.endereco ?? '').trim() || null,
      categorias,
      modalidades,
      plataforma_origem: plataforma,
      link_inscricao: linkSeguro,
      valor_inscricao: String(t.valor_inscricao ?? '').trim() || null,
      premiacao: String(t.premiacao ?? '').trim() || null,
      descricao: String(t.descricao ?? '').trim() || null,
      imagem_url: normalizarUrlSegura(String(t.imagem_url ?? '')),
    },
  };
}
