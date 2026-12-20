import type { Esporte } from '@/lib/constants';
import { getMinActiveDateSaoPauloISO } from '@/lib/torneios';
import { buildDedupeKey, normalizeCanonicalFormats, resolveSourcePlatformSlug } from './dedupe';
import type { BatchPreviewItem, TournamentDraft } from './types';
import {
  extractCategoriesFromText,
  extractDatesFromSocialText,
  extractFormatsFromText,
  extractSportFromText,
} from './whatsappInstagramParser';

const UFS_VALIDAS = new Set([
  'AC', 'AL', 'AP', 'AM', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MT', 'MS',
  'MG', 'PA', 'PB', 'PR', 'PE', 'PI', 'RJ', 'RN', 'RS', 'RO', 'RR', 'SC',
  'SP', 'SE', 'TO',
]);

interface ParseCalendarOptions {
  defaultPlatform: string;
  defaultSport: Esporte;
  defaultUrl: string;
}

function parseDelimitedCalendar(
  rawText: string,
  options: ParseCalendarOptions
): TournamentDraft[] | null {
  const lines = rawText
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length < 2) return null;

  const first = lines[0];
  const delimiter = first.includes(';') ? ';' : first.includes('\t') ? '\t' : first.includes(',') ? ',' : '';
  if (!delimiter) return null;

  const headerTokens = first
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .split(delimiter)
    .map((s) => s.trim().replace(/^"|"$/g, ''));

  const hasKnownHeaders = headerTokens.some((h) =>
    ['titulo', 'nome', 'torneio', 'etapa', 'data', 'data_inicio', 'cidade'].includes(h)
  );
  if (!hasKnownHeaders) return null;

  const drafts: TournamentDraft[] = [];

  for (let i = 1; i < lines.length; i++) {
    const cols = lines[i].split(delimiter).map((c) => c.trim().replace(/^"|"$/g, ''));
    const row: Record<string, string> = {};
    headerTokens.forEach((h, idx) => {
      row[h] = cols[idx] ?? '';
    });

    const titulo = row.titulo || row.nome || row.torneio || row.etapa || '';
    if (!titulo) continue;

    const rawDate = row.data_inicio || row.data || row.periodo || '';
    let data_inicio = '';
    let data_fim = '';
    if (/^\d{4}-\d{2}-\d{2}$/.test(rawDate)) {
      data_inicio = rawDate;
      data_fim = /^\d{4}-\d{2}-\d{2}$/.test(row.data_fim || '') ? row.data_fim : rawDate;
    } else {
      const parsedDates = extractDatesFromSocialText(`${rawDate} ${row.data_fim || ''}`);
      data_inicio = parsedDates.data_inicio;
      data_fim = parsedDates.data_fim || parsedDates.data_inicio;
    }

    const sportDetected = extractSportFromText(`${row.esporte || ''} ${titulo}`);
    const esporte = sportDetected || options.defaultSport;
    const cidade = row.cidade || 'São Paulo';
    const ufRaw = (row.estado || row.uf || 'SP').toUpperCase();
    const estado = UFS_VALIDAS.has(ufRaw) ? ufRaw : 'SP';
    const local_nome = row.local_nome || row.arena || row.local || `${cidade} - ${estado}`;
    const plataforma_origem = row.plataforma_origem || row.plataforma || options.defaultPlatform;
    const link_inscricao =
      row.link_inscricao || row.link || row.url || options.defaultUrl || 'https://cbbtennis.com.br/torneios-2/';

    const categorias = row.categorias
      ? row.categorias.split(/[,|/]/).map((s) => s.trim()).filter(Boolean)
      : extractCategoriesFromText(titulo);

    const modalidades = row.modalidades
      ? row.modalidades.split(/[,|/]/).map((s) => s.trim()).filter(Boolean)
      : extractFormatsFromText(titulo);

    drafts.push({
      titulo,
      esporte,
      plataforma_origem,
      source_platform: resolveSourcePlatformSlug(plataforma_origem, link_inscricao),
      data_inicio,
      data_fim: data_fim || data_inicio,
      cidade,
      estado,
      local_nome,
      modalidades: normalizeCanonicalFormats(modalidades, esporte),
      categorias,
      valor_inscricao: row.valor_inscricao || row.valor || '',
      premiacao: row.premiacao || '',
      link_inscricao,
    });
  }

  return drafts;
}

/**
 * Extrai lista de etapas a partir de texto colado de PDF (ex.: calendário CBBT / SPBT Tour)
 * ou planilha CSV/TSV, gerando `dedupe_key` para cada item.
 */
export function parsePdfOrCsvCalendar(
  rawText: string,
  options: ParseCalendarOptions
): BatchPreviewItem[] {
  const delimited = parseDelimitedCalendar(rawText, options);
  const drafts: TournamentDraft[] = delimited ?? [];

  if (!delimited) {
    const lines = rawText
      .split(/\r?\n/)
      .map((l) => l.replace(/\s+/g, ' ').trim())
      .filter((l) => l.length >= 8);

    for (const line of lines) {
      const dates = extractDatesFromSocialText(line);
      if (!dates.data_inicio) continue;

      const urlMatch = line.match(/https?:\/\/[^\s,;]+/i);
      const link_inscricao = urlMatch
        ? urlMatch[0].replace(/[.,;]+$/, '')
        : options.defaultUrl || 'https://cbbtennis.com.br/torneios-2/';

      let cidade = 'São Paulo';
      let estado = 'SP';
      const cityUf = line.match(
        /\b([A-ZÀ-Ú][A-Za-zÀ-ú'´`]+(?:\s+(?:de|da|do|das|dos|[A-ZÀ-Ú][A-Za-zÀ-ú'´`]+)){0,3})\s*[-/]\s*([A-Z]{2})\b/
      );
      if (cityUf && UFS_VALIDAS.has(cityUf[2].toUpperCase())) {
        cidade = cityUf[1].trim();
        estado = cityUf[2].toUpperCase();
      }

      const cleanedTitle = line
        .replace(/https?:\/\/[^\s,;]+/gi, '')
        .replace(/^\d{1,2}\s*(?:a|ate|até|e|-|\/)\s*\d{1,2}(?:\/\d{1,2}(?:\/\d{2,4})?)?\s*[-–|:]?\s*/i, '')
        .trim();

      const titulo = (cleanedTitle || `Etapa ${options.defaultPlatform} — ${cidade}`).slice(0, 110);
      const esporte = extractSportFromText(line) || options.defaultSport;
      const formatos = extractFormatsFromText(line);

      drafts.push({
        titulo,
        esporte,
        plataforma_origem: options.defaultPlatform,
        source_platform: resolveSourcePlatformSlug(options.defaultPlatform, link_inscricao),
        data_inicio: dates.data_inicio,
        data_fim: dates.data_fim || dates.data_inicio,
        cidade,
        estado,
        local_nome: `${cidade} - ${estado}`,
        modalidades: normalizeCanonicalFormats(formatos, esporte),
        categorias: extractCategoriesFromText(line),
        link_inscricao,
      });
    }
  }

  const minDateD1 = getMinActiveDateSaoPauloISO();
  const seenKeys = new Set<string>();
  return drafts.map((draft, index) => {
    const dedupeKey = buildDedupeKey({
      esporte: draft.esporte || options.defaultSport,
      data_inicio: draft.data_inicio,
      cidade: draft.cidade,
      estado: draft.estado,
      titulo: draft.titulo,
      local_nome: draft.local_nome,
    });
    const isIntraDuplicate = seenKeys.has(dedupeKey);
    seenKeys.add(dedupeKey);

    const validationError = !draft.titulo
      ? 'Título ausente'
      : !draft.data_inicio
        ? 'Data inválida'
        : draft.data_inicio < minDateD1
          ? `Data menor que amanhã (${minDateD1})`
          : !draft.esporte
            ? 'Modalidade ausente'
            : undefined;

    return {
      id: `${index}-${dedupeKey}`,
      draft,
      dedupeKey,
      isIntraDuplicate,
      isDbDuplicate: false,
      selected: !isIntraDuplicate && !validationError,
      validationError,
    };
  });
}
