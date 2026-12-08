import type { EsporteSync, TorneioNormalizado } from './types.js';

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
  const lower = url.toLowerCase();
  if (lower.includes('letzplay')) return 'LetzPlay';
  if (lower.includes('oticketplay') || lower.includes('oticket')) return 'OTicket Play';
  if (lower.includes('spbttour') || lower.includes('spbt')) return 'SPBT Tour';
  if (lower.includes('caasp')) return 'CAASP';
  if (lower.includes('totaltickets')) return 'Total Tickets';
  if (lower.includes('torneiosja')) return 'Torneios Já';
  if (lower.includes('rankingbt')) return 'Ranking BT';
  if (lower.includes('boraproplay')) return 'Bora Pro Play';
  if (lower.includes('tenisintegrado')) return 'Tênis Integrado';
  if (lower.includes('grippo')) return 'Grippo';
  if (lower.includes('rankedin')) return 'RankedIn';
  if (lower.includes('sympla')) return 'Sympla';
  if (lower.includes('ticketsports')) return 'Ticket Sports';
  if (lower.includes('tournify')) return 'Tournify';
  if (lower.includes('cbt-tenis') || lower.includes('cbtenis')) return 'CBT';
  return 'Site Oficial';
}

export function classificarEsporte(titulo: string, descricao = ''): EsporteSync | null {
  const normTitulo = normalizarTextoComparacao(titulo);
  const normTudo = normalizarTextoComparacao(`${titulo} ${descricao}`);

  for (const termoExcluido of PALAVRAS_EXCLUIR) {
    const normExcluido = normalizarTextoComparacao(termoExcluido);
    if (normTitulo.includes(normExcluido)) return null;
  }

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

  if (normTitulo.includes('padel') || normTitulo.includes('pádel')) {
    return 'Padel';
  }

  if (
    /\btenis\b/.test(normTitulo) ||
    /\btennis\b/.test(normTitulo) ||
    (normTudo.includes('beach tennis') && PALAVRAS_TORNEIO.some((p) => normTitulo.includes(p)))
  ) {
    if (normTudo.includes('beach tennis') || normTudo.includes('beach tenis')) {
      return 'Beach Tennis';
    }
    if (normTudo.includes('tenis de mesa')) return null;
    return 'Tênis';
  }

  return null;
}

export function pareceTorneioEsportivo(titulo: string, descricao = ''): boolean {
  const norm = normalizarTextoComparacao(`${titulo} ${descricao.slice(0, 600)}`);
  return PALAVRAS_TORNEIO.some((p) => norm.includes(p));
}

export function normalizarUF(raw: string | null | undefined): string {
  if (!raw) return 'SP';
  const clean = raw.trim().toUpperCase();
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
  return mapaEstados[norm] ?? 'SP';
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
  const now = new Date();
  // Ajusta para horário de Brasília (UTC-3)
  const brt = new Date(now.getTime() - 3 * 60 * 60 * 1000);
  return brt.toISOString().slice(0, 10);
}

export function extrairCategorias(texto: string): string[] {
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

  return cats.length > 0 ? Array.from(new Set(cats)) : ['Iniciante', 'C', 'B', 'Open'];
}

export function extrairModalidades(texto: string): string[] {
  const norm = normalizarTextoComparacao(texto);
  const mods: string[] = [];
  if (norm.includes('masculin')) mods.push('Masculino');
  if (norm.includes('feminin')) mods.push('Feminino');
  if (norm.includes('mist')) mods.push('Mista');
  if (norm.includes('simples')) mods.push('Simples');
  if (norm.includes('dupla')) mods.push('Duplas');
  return mods.length > 0 ? Array.from(new Set(mods)) : ['Duplas Masculina', 'Duplas Feminina', 'Duplas Mista'];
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

export function normalizarLinhaCsv(
  raw: Record<string, string>,
  fonte = 'csv'
): TorneioNormalizado | null {
  const titulo = raw.titulo || raw.nome || raw.torneio || raw.evento || '';
  const linkRaw = raw.link_inscricao || raw.link || raw.url || raw.inscricao || '';
  const linkSeguro = normalizarUrlSegura(linkRaw);
  const dataInicio = normalizarDataISO(raw.data_inicio || raw.data || raw.inicio);

  if (!titulo || !linkSeguro || !dataInicio) return null;

  const esporteRaw = raw.esporte || '';
  let esporte: EsporteSync | null = null;
  const espNorm = normalizarTextoComparacao(esporteRaw);
  if (espNorm.includes('beach')) esporte = 'Beach Tennis';
  else if (espNorm.includes('padel')) esporte = 'Padel';
  else if (espNorm.includes('pickle')) esporte = 'Pickleball';
  else if (espNorm.includes('tenis') || espNorm.includes('tennis')) esporte = 'Tênis';
  else esporte = classificarEsporte(titulo, raw.descricao || '') ?? 'Beach Tennis';

  const dataFim = normalizarDataISO(raw.data_fim || raw.fim) ?? dataInicio;
  const prazo = normalizarDataISO(raw.prazo_inscricao || raw.prazo);
  const cidade = raw.cidade || 'São Paulo';
  const estado = normalizarUF(raw.estado || raw.uf || 'SP');
  const localNome = raw.local_nome || raw.local || raw.arena || raw.clube || `${cidade} - ${estado}`;
  const plataforma = raw.plataforma_origem || raw.plataforma || detectarPlataforma(linkSeguro);

  const categorias = raw.categorias
    ? raw.categorias
        .split(/[|;,]/)
        .map((s) => s.trim())
        .filter(Boolean)
    : extrairCategorias(`${titulo} ${raw.descricao || ''}`);

  const modalidades = raw.modalidades
    ? raw.modalidades
        .split(/[|;,]/)
        .map((s) => s.trim())
        .filter(Boolean)
    : extrairModalidades(`${titulo} ${raw.descricao || ''}`);

  return {
    external_key: gerarExternalKey(fonte, `${linkSeguro}|${dataInicio}`),
    titulo: titulo.trim(),
    esporte,
    data_inicio: dataInicio,
    data_fim: dataFim,
    prazo_inscricao: prazo,
    cidade: cidade.trim(),
    estado,
    local_nome: localNome.trim(),
    endereco: raw.endereco ? raw.endereco.trim() : null,
    categorias,
    modalidades,
    plataforma_origem: plataforma.trim(),
    link_inscricao: linkSeguro,
    valor_inscricao: raw.valor_inscricao || raw.valor || null,
    premiacao: raw.premiacao || null,
    descricao: raw.descricao || null,
    imagem_url: normalizarUrlSegura(raw.imagem_url || raw.imagem),
  };
}
