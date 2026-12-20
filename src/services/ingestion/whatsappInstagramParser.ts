import type { Esporte } from '@/lib/constants';
import { detectarPlataformaPorUrl } from '@/lib/torneios';
import { normalizeCompareText } from './dedupe';
import type { TournamentDraft } from './types';

const MESES_PT: Record<string, string> = {
  jan: '01',
  janeiro: '01',
  fev: '02',
  fevereiro: '02',
  mar: '03',
  marco: '03',
  abr: '04',
  abril: '04',
  mai: '05',
  maio: '05',
  jun: '06',
  junho: '06',
  jul: '07',
  julho: '07',
  ago: '08',
  agosto: '08',
  set: '09',
  setembro: '09',
  out: '10',
  outubro: '10',
  nov: '11',
  novembro: '11',
  dez: '12',
  dezembro: '12',
};

const UFS_SET = new Set([
  'AC', 'AL', 'AP', 'AM', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MT', 'MS',
  'MG', 'PA', 'PB', 'PR', 'PE', 'PI', 'RJ', 'RN', 'RS', 'RO', 'RR', 'SC',
  'SP', 'SE', 'TO',
]);

function inferYear(monthNum: number, dayNum: number): number {
  const now = new Date();
  const currentYear = now.getFullYear();
  const candidate = new Date(currentYear, monthNum - 1, dayNum);
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return candidate < today ? currentYear + 1 : currentYear;
}

function toIsoDate(year: number, month: string, day: string): string {
  return `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`;
}

export function extractDatesFromSocialText(text: string): {
  data_inicio: string;
  data_fim: string;
} {
  const norm = normalizeCompareText(text);

  // 1. Intervalo: "14 a 16/03/2027" ou "14, 15 e 16/03" ou "14 e 15/03/2027"
  const rangeSlash = text.match(
    /\b(\d{1,2})\s*(?:,\s*\d{1,2}\s*)?(?:a|ate|até|e|-)\s*(\d{1,2})\/(\d{1,2})(?:\/(202\d))?\b/i
  );
  if (rangeSlash) {
    const d1 = rangeSlash[1];
    const d2 = rangeSlash[2];
    const m = rangeSlash[3];
    const y = rangeSlash[4] ? Number(rangeSlash[4]) : inferYear(Number(m), Number(d2));
    return {
      data_inicio: toIsoDate(y, m, d1),
      data_fim: toIsoDate(y, m, d2),
    };
  }

  // 2. Intervalo por extenso: "14 a 16 de março de 2027" ou "14 e 15 de mar"
  const rangeNamed = norm.match(
    /\b(\d{1,2})\s*(?:,\s*\d{1,2}\s*)?(?:a|ate|e|-)\s*(\d{1,2})\s*(?:de\s+)?([a-z]{3,9})(?:\s*(?:de\s*)?(202\d))?\b/
  );
  if (rangeNamed && MESES_PT[rangeNamed[3]]) {
    const m = MESES_PT[rangeNamed[3]];
    const d1 = rangeNamed[1];
    const d2 = rangeNamed[2];
    const y = rangeNamed[4] ? Number(rangeNamed[4]) : inferYear(Number(m), Number(d2));
    return {
      data_inicio: toIsoDate(y, m, d1),
      data_fim: toIsoDate(y, m, d2),
    };
  }

  // 3. Duas datas completas: "14/03/2027 a 16/03/2027" ou "14/03 a 16/03"
  const twoDates = text.match(
    /\b(\d{1,2})\/(\d{1,2})(?:\/(202\d))?\s*(?:a|ate|até|-)\s*(\d{1,2})\/(\d{1,2})(?:\/(202\d))?\b/i
  );
  if (twoDates) {
    const y2 = twoDates[6]
      ? Number(twoDates[6])
      : twoDates[3]
        ? Number(twoDates[3])
        : inferYear(Number(twoDates[5]), Number(twoDates[4]));
    const y1 = twoDates[3] ? Number(twoDates[3]) : y2;
    return {
      data_inicio: toIsoDate(y1, twoDates[2], twoDates[1]),
      data_fim: toIsoDate(y2, twoDates[5], twoDates[4]),
    };
  }

  // 4. Data única DD/MM/YYYY ou DD/MM
  const singleSlash = text.match(/\b(\d{1,2})\/(\d{1,2})(?:\/(202\d))?\b/);
  if (singleSlash && Number(singleSlash[2]) >= 1 && Number(singleSlash[2]) <= 12) {
    const m = singleSlash[2];
    const d = singleSlash[1];
    const y = singleSlash[3] ? Number(singleSlash[3]) : inferYear(Number(m), Number(d));
    const iso = toIsoDate(y, m, d);
    return { data_inicio: iso, data_fim: iso };
  }

  // 5. Data única por extenso: "20 de março"
  const singleNamed = norm.match(/\b(\d{1,2})\s+de\s+([a-z]{3,9})(?:\s+de\s+(202\d))?\b/);
  if (singleNamed && MESES_PT[singleNamed[2]]) {
    const m = MESES_PT[singleNamed[2]];
    const d = singleNamed[1];
    const y = singleNamed[3] ? Number(singleNamed[3]) : inferYear(Number(m), Number(d));
    const iso = toIsoDate(y, m, d);
    return { data_inicio: iso, data_fim: iso };
  }

  return { data_inicio: '', data_fim: '' };
}

export function extractSportFromText(text: string): Esporte | '' {
  const norm = normalizeCompareText(text);
  if (norm.includes('beach tennis') || norm.includes('beach tenis') || norm.includes('beachtennis') || /\bbt\b/.test(norm)) {
    return 'Beach Tennis';
  }
  if (norm.includes('pickleball') || norm.includes('pickle ball')) {
    return 'Pickleball';
  }
  if (/\bpadel\b/.test(norm)) {
    return 'Padel';
  }
  if (/\btenis\b/.test(norm) || /\btennis\b/.test(norm)) {
    return 'Tênis';
  }
  return '';
}

export function extractPlatformFromText(text: string, url: string): string {
  if (url) {
    const byUrl = detectarPlataformaPorUrl(url);
    if (byUrl && byUrl !== 'Site Oficial' && !byUrl.includes('.')) {
      return byUrl;
    }
  }
  const norm = normalizeCompareText(text);
  if (norm.includes('boraproplay') || norm.includes('bora pro play')) return 'BoraProPlay';
  if (norm.includes('gripo') || norm.includes('grippo')) return 'Gripo';
  if (norm.includes('sportscore')) return 'SportScore';
  if (norm.includes('placar.app') || norm.includes('placar app')) return 'Placar.app';
  if (norm.includes('ranking brasil') || norm.includes('mundo do atleta')) return 'Ranking Brasil';
  if (norm.includes('pro torneios') || norm.includes('protorneios')) return 'Pró Torneios';
  if (norm.includes('ticket sports') || norm.includes('ticketsports')) return 'Ticket Sports';
  if (norm.includes('spbt') || norm.includes('cbbt')) return 'CBBT / SPBT Tour';
  if (norm.includes('playtomic')) return 'Playtomic';
  if (norm.includes('rankedin')) return 'RankedIn';
  if (norm.includes('letzplay')) return 'LetzPlay';
  if (norm.includes('oticket')) return 'OTicket Play';
  if (norm.includes('tenis integrado')) return 'Tênis Integrado';
  if (norm.includes('sympla')) return 'Sympla';
  return '';
}

export function extractFormatsFromText(text: string): string[] {
  const norm = normalizeCompareText(text);
  const formats: string[] = [];
  if (norm.includes('simples')) formats.push('Simples');
  if (norm.includes('dupla masculina') || norm.includes('duplas masculinas') || norm.includes('masc')) {
    formats.push('Dupla Masculina');
  }
  if (norm.includes('dupla feminina') || norm.includes('duplas femininas') || norm.includes('fem')) {
    formats.push('Dupla Feminina');
  }
  if (norm.includes('mist')) formats.push('Mista');
  if (norm.includes('super 8') || norm.includes('super8')) formats.push('Super 8');
  if (norm.includes('rei da praia') || norm.includes('rainha da praia') || norm.includes('rei/rainha')) {
    formats.push('Rei/Rainha da Praia');
  }
  return Array.from(new Set(formats));
}

export function extractCategoriesFromText(text: string): string[] {
  const norm = normalizeCompareText(text);
  const cats: string[] = [];
  if (/\biniciante\b|\bfun\b/.test(norm)) cats.push('Iniciante');
  if (/\b(?:cat(?:egoria)?\.?\s*d|\bd\b(?=\s*[,/|e&-]))/.test(norm) || /\bcategorias?:?[^.\n]*\bd\b/.test(norm)) {
    cats.push('D');
  }
  if (/\b(?:cat(?:egoria)?\.?\s*c|\bc\b(?=\s*[,/|e&-]))/.test(norm) || /\bcategorias?:?[^.\n]*\bc\b/.test(norm)) {
    cats.push('C');
  }
  if (/\b(?:cat(?:egoria)?\.?\s*b|\bb\b(?=\s*[,/|e&-]))/.test(norm) || /\bcategorias?:?[^.\n]*\bb\b/.test(norm)) {
    cats.push('B');
  }
  if (/\b(?:cat(?:egoria)?\.?\s*a)\b/.test(norm) || /\bcategorias?:?[^.\n]*\ba\b/.test(norm)) {
    cats.push('A');
  }
  if (/\bopen\b|\bpro\b/.test(norm)) cats.push('Open');
  if (/\b30\+/.test(norm)) cats.push('30+');
  if (/\b40\+/.test(norm)) cats.push('40+');
  if (/\b50\+/.test(norm)) cats.push('50+');
  if (/\b1[aª]\s*classe/.test(norm)) cats.push('1ª Classe');
  if (/\b2[aª]\s*classe/.test(norm)) cats.push('2ª Classe');
  if (/\b3[aª]\s*classe/.test(norm)) cats.push('3ª Classe');
  return cats.length > 0 ? Array.from(new Set(cats)) : ['Iniciante', 'D', 'C', 'B', 'Open'];
}

export function parseWhatsAppOrInstagramText(rawText: string): Partial<TournamentDraft> {
  const cleaned = rawText.replace(/\r/g, '').trim();
  if (!cleaned) return {};

  const urlMatch = cleaned.match(/https?:\/\/[^\s)>\]"']+/i);
  const link_inscricao = urlMatch ? urlMatch[0].replace(/[.,;]+$/, '') : '';

  const lines = cleaned
    .split('\n')
    .map((l) => l.replace(/^[\s*•\-_🏆🎾🔥📣⚡👉📍📅]+/, '').replace(/[*_]+$/g, '').trim())
    .filter((l) => l.length >= 3 && !/^https?:\/\//i.test(l));

  const titulo = lines[0] ? lines[0].slice(0, 110) : '';
  const esporte = extractSportFromText(cleaned);
  const plataforma_origem = extractPlatformFromText(cleaned, link_inscricao);
  const { data_inicio, data_fim } = extractDatesFromSocialText(cleaned);
  const modalidades = extractFormatsFromText(cleaned);
  const categorias = extractCategoriesFromText(cleaned);

  // Cidade e UF (ex.: "Campinas - SP", "Curitiba/PR", "Santos (SP)")
  let cidade = '';
  let estado = '';
  const cityUfMatch = cleaned.match(
    /(?:📍|local:?|cidade:?|em\s+)?\b([A-ZÀ-Ú][A-Za-zÀ-ú'´`]+(?:\s+(?:de|da|do|das|dos|[A-ZÀ-Ú][A-Za-zÀ-ú'´`]+)){0,3})\s*(?:[-/]|–|\()\s*([A-Z]{2})\)?\b/
  );
  if (cityUfMatch && UFS_SET.has(cityUfMatch[2].toUpperCase())) {
    cidade = cityUfMatch[1].trim();
    estado = cityUfMatch[2].toUpperCase();
  }

  // Arena / Clube
  let local_nome = '';
  const arenaLine = lines.find((l) =>
    /\b(arena|clube|club|ct\s|quadra|beach|park|center|centro esportivo|play)\b/i.test(l)
  );
  if (arenaLine && arenaLine !== titulo) {
    local_nome = arenaLine.split(/\s*[-–|]\s*/)[0]?.trim().slice(0, 80) ?? '';
  }
  const explicitLocal = cleaned.match(/(?:📍|local\s*:|arena\s*:)\s*([^\n|]+)/i);
  if (explicitLocal) {
    local_nome = explicitLocal[1].trim().slice(0, 80);
  }

  // Valor e Premiação
  let valor_inscricao = '';
  let premiacao = '';
  const prizeMatch = cleaned.match(/premia[cç][aã]o[^R\n]*?(R\$\s*[\d.,]+(?:\s*mil)?)/i);
  if (prizeMatch) {
    premiacao = prizeMatch[1].trim();
  }
  const feeMatch = cleaned.match(/(?:inscri[cç][aã]o|valor|lote)[^R\n]*?(R\$\s*\d{2,4}(?:[.,]\d{2})?)/i);
  if (feeMatch) {
    valor_inscricao = feeMatch[1].trim();
  } else {
    const anyMoney = cleaned.match(/R\$\s*\d{2,3}(?:[.,]\d{2})?/);
    if (anyMoney && anyMoney[0] !== premiacao) {
      valor_inscricao = anyMoney[0].trim();
    }
  }

  return {
    ...(titulo ? { titulo } : {}),
    ...(esporte ? { esporte } : {}),
    ...(plataforma_origem ? { plataforma_origem } : {}),
    ...(data_inicio ? { data_inicio } : {}),
    ...(data_fim ? { data_fim } : {}),
    ...(cidade ? { cidade } : {}),
    ...(estado ? { estado } : {}),
    ...(local_nome ? { local_nome } : {}),
    ...(modalidades.length > 0 ? { modalidades } : {}),
    ...(categorias.length > 0 ? { categorias } : {}),
    ...(valor_inscricao ? { valor_inscricao } : {}),
    ...(premiacao ? { premiacao } : {}),
    ...(link_inscricao ? { link_inscricao } : {}),
  };
}
