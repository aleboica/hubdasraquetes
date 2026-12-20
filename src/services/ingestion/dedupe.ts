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

const AUTO_READABLE_SOURCES = new Set([
  'tenis_integrado',
  'torneio_ja',
  'cobrapa',
  'itf_bt',
  'pickleball_integrado',
  'oticket_play',
  'ranking_bt',
  'sympla',
]);

export function normalizeCompareText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

export function resolveSourcePlatformSlug(plataformaOrigem: string, url = ''): string {
  const norm = normalizeCompareText(`${plataformaOrigem} ${url}`);
  if (norm.includes('sportscore')) return 'sportscore';
  if (norm.includes('gripo') || norm.includes('grippo')) return 'gripo';
  if (norm.includes('boraproplay') || norm.includes('bora pro play')) return 'boraproplay';
  if (norm.includes('placar.app') || norm.includes('placar app') || norm.includes('placarapp')) return 'placar_app';
  if (norm.includes('ranking brasil') || norm.includes('mundo do atleta') || norm.includes('mundodoatleta')) {
    return 'ranking_brasil';
  }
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

export function buildDedupeKey(input: {
  esporte: string;
  data_inicio: string;
  cidade: string;
  estado: string;
  titulo: string;
  local_nome?: string | null;
}): string {
  const espSlug = normalizeCompareText(input.esporte)
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  const dataSlug = (input.data_inicio || '').slice(0, 10);
  const ufSlug = (input.estado || 'SP').trim().slice(0, 2).toLowerCase() || 'sp';
  const cidadeSlug = normalizeCompareText(input.cidade || 'sp')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

  const tokens = normalizeCompareText(input.titulo || input.local_nome || '')
    .replace(/[^a-z0-9\s]+/g, ' ')
    .split(/\s+/)
    .filter((tok) => tok.length > 1 && !STOPWORDS_DEDUPE.has(tok))
    .slice(0, 7)
    .join('-');

  const nomeCore =
    tokens ||
    normalizeCompareText(input.titulo || input.local_nome || 'etapa')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 60);

  return `${espSlug}|${dataSlug}|${ufSlug}-${cidadeSlug}|${nomeCore}`.slice(0, 220);
}

/**
 * Retorna true quando o torneio veio de uma plataforma fechada / sem leitura automática,
 * devendo exibir o atalho rápido "Atualizar informações deste torneio".
 */
export function isNonAutoReadableTournament(input: {
  plataforma_origem: string;
  source_platform?: string | null;
  link_inscricao?: string | null;
}): boolean {
  const slug =
    input.source_platform ||
    resolveSourcePlatformSlug(input.plataforma_origem, input.link_inscricao ?? '');
  return !AUTO_READABLE_SOURCES.has(slug);
}

export function formatPlatformDisplayBadge(plataformaOrigem: string): string {
  const clean = (plataformaOrigem || '').trim();
  if (!clean) return 'Site Oficial';
  const norm = normalizeCompareText(clean);
  if (norm === 'bora pro play' || norm === 'boraproplay') return 'BoraProPlay';
  if (norm === 'grippo' || norm === 'gripo') return 'Gripo';
  if (norm === 'spbt tour' || norm === 'cbbt' || norm === 'cbbt / spbt tour') return 'CBBT / SPBT Tour';
  if (norm === 'torneioja' || norm === 'torneio ja' || norm === 'torneios ja') return 'Torneios Já';
  if (norm === 'placar app' || norm === 'placar.app') return 'Placar.app';
  if (norm === 'pro torneios') return 'Pró Torneios';
  if (norm === 'mundo do atleta' || norm === 'ranking brasil / mundo do atleta') return 'Ranking Brasil';
  return clean;
}

export function normalizeCanonicalFormats(
  rawFormats: readonly string[] | null | undefined,
  esporte?: string | null
): string[] {
  const list = (rawFormats ?? []).map((f) => f.trim()).filter(Boolean);
  if (list.length === 0) {
    return esporte === 'Tênis'
      ? ['Simples', 'Dupla Masculina', 'Dupla Feminina']
      : ['Dupla Masculina', 'Dupla Feminina', 'Mista'];
  }
  const out: string[] = [];
  for (const item of list) {
    const norm = normalizeCompareText(item);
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
