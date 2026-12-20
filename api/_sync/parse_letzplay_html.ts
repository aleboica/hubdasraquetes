import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import * as cheerio from 'cheerio';
import { getTodayISO, normalizarUFEstrita, stripHtml } from './normalizer.js';
import { extrairDatasJogosDe } from './sources/letzPlay.js';

export interface TorneioLetzPlayRawItem {
  external_key: string;
  titulo: string;
  data_raw: string;
  data_inicio: string;
  data_fim: string;
  data_inicio_br: string;
  data_fim_br: string;
  cidade?: string;
  estado?: string;
  plataforma_origem: 'LetzPlay';
  link_inscricao: string;
}

function formatarDataBR(iso: string): string {
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return iso;
  return `${m[3]}/${m[2]}/${m[1]}`;
}

export const DEFAULT_INPUT_HTML = resolve(process.cwd(), 'letzplay_pagina.html');
export const DEFAULT_OUTPUT_JSON = resolve(
  process.cwd(),
  'api/_sync/config/torneios_letzplay_raw.json'
);

const ROTULOS_BOTAO_IGNORAR = new Set([
  'inscreva-se',
  'inscrever-se',
  'ver torneio',
  'ver informacoes',
  'ver informações',
  'saiba mais',
  'detalhes',
  'acessar',
  'abrir',
  'voltar',
]);

function limparEspacos(texto: string): string {
  return texto.replace(/\s+/g, ' ').trim();
}

/**
 * Extrai Cidade e Estado (UF) de blocos de endereço brasileiros ou títulos, por exemplo:
 * - "Rua Araporã, N. 50 ... - São Paulo - SP - 05365-050" -> { cidade: "São Paulo", estado: "SP" }
 * - "Open Total Tennis - Campinas / SP" -> { cidade: "Campinas", estado: "SP" }
 * - "Teresina - PI" -> { cidade: "Teresina", estado: "PI" }
 */
export function extrairCidadeUfDeEndereco(
  texto: string
): { cidade: string; estado: string } | null {
  const clean = limparEspacos(texto).replace(/Abrir no Google maps/gi, '').trim();
  if (!clean) return null;

  const regexHifen =
    /[-–,]\s*([A-ZÀ-Ú][A-Za-zÀ-ú'´`]+(?:\s+(?:de|da|do|das|dos|e|[A-ZÀ-Ú][A-Za-zÀ-ú'´`]+)){0,4})\s*[-–/]\s*([A-Z]{2})(?=\s*[-–,]|\s+\d{5}|\s*$)/g;

  let melhorMatch: { cidade: string; estado: string } | null = null;
  let m: RegExpExecArray | null;
  while ((m = regexHifen.exec(clean)) !== null) {
    const uf = normalizarUFEstrita(m[2]);
    const cidade = m[1].trim();
    if (uf && cidade.length >= 2) {
      melhorMatch = { cidade, estado: uf };
    }
  }
  if (melhorMatch) return melhorMatch;

  const mInicio = clean.match(
    /^([A-ZÀ-Ú][A-Za-zÀ-ú'´`]+(?:\s+(?:de|da|do|das|dos|e|[A-ZÀ-Ú][A-Za-zÀ-ú'´`]+)){0,4})\s*[-–/]\s*([A-Z]{2})(?=\s*[-–,]|\s+\d{5}|\s*$)/
  );
  if (mInicio) {
    const uf = normalizarUFEstrita(mInicio[2]);
    if (uf) return { cidade: mInicio[1].trim(), estado: uf };
  }

  return null;
}

function normalizarLinkTorneio(href: string): { id: string; urlCanonica: string } | null {
  const m = href.match(
    /(?:https?:\/\/(?:www\.|embed\.)?letzplay\.me)?\/([a-z0-9_-]+)\/(?:tourneys|tournaments)\/(\d+)/i
  );
  if (!m) return null;
  const slug = m[1];
  const id = m[2];
  return {
    id,
    urlCanonica: `https://letzplay.me/${slug}/tourneys/${id}`,
  };
}

function isRotuloGenerico(texto: string): boolean {
  return ROTULOS_BOTAO_IGNORAR.has(texto.toLowerCase());
}

function extrairEnderecoPaginaDetalhe($: cheerio.CheerioAPI): { cidade: string; estado: string } | null {
  const candidatos: string[] = [];

  $('h3.subtitle-label, h4.subtitle-label').each((_i, el) => {
    const label = limparEspacos($(el).text()).toLowerCase();
    if (label.includes('endere')) {
      const blocoPai = $(el).closest('.row').parent();
      const textoBloco = limparEspacos(blocoPai.text());
      if (textoBloco) candidatos.push(textoBloco);
    }
  });

  $('i.fa-map-marker, a[href*="maps.google"]').each((_i, el) => {
    const texto = limparEspacos($(el).parent().text());
    if (texto) candidatos.push(texto);
  });

  for (const texto of candidatos) {
    const found = extrairCidadeUfDeEndereco(texto);
    if (found) return found;
  }

  return null;
}

function extrairTituloPaginaDetalhe($: cheerio.CheerioAPI): string {
  // Caso 1: página de inscrição ("Passo 1 de 2 - Escolha as categorias / Torneio <NOME>")
  const h2Subtitulo = limparEspacos($('h2.title.with-subtitle small').first().text());
  if (h2Subtitulo) {
    return h2Subtitulo.replace(/^Torneio\s+/i, '').trim();
  }

  // Caso 2: página de detalhes do torneio (<h2 class="title with-avatar">)
  const h2Title = limparEspacos($('h2.title').first().text());
  if (h2Title) {
    return h2Title;
  }

  // Caso 3: meta og:title
  const ogTitle = limparEspacos($('meta[property="og:title"]').attr('content') ?? '');
  if (ogTitle) {
    return ogTitle
      .replace(/^Informa[çc][õo]es do Torneio\s+/i, '')
      .replace(/^Nova inscri[çc][ãa]o de torneio\s+/i, '')
      .trim();
  }

  return '';
}

/**
 * Varre TODAS as categorias da página de detalhe (ou inscrição) de um torneio na LetzPlay,
 * extrai todas as datas de início/jogos encontradas e calcula:
 * - data_inicio = menor data encontrada
 * - data_fim = maior data encontrada
 */
/**
 * Varre TODAS as categorias da página de detalhe (ou inscrição) de um torneio na LetzPlay,
 * procurando EXCLUSIVAMENTE trechos iniciados por "Jogos de <inicio> até <fim>".
 * Ignora completamente qualquer data de inscrição ("Inscrições até ...").
 * Retorna:
 * - data_inicio = menor data de jogos encontrada
 * - data_fim = maior data de jogos encontrada
 */
function extrairPeriodoTodasCategorias(
  $: cheerio.CheerioAPI,
  hojeISO: string
): { dataRaw: string; dataInicio: string; dataFim: string } | null {
  const textoCompleto = stripHtml($.html());

  // Usa ano explícito do cabeçalho "Início dos jogos: DD/MM/YYYY" apenas como referência de ano
  const anoMatch = textoCompleto.match(
    /In[íi]cio(?:\s+dos\s+jogos)?(?:\s+em|\s*:)?\s+\d{1,2}\/\d{1,2}\/(\d{4})/i
  )?.[1];
  const anoForcado = anoMatch ? Number(anoMatch) : undefined;

  // Regra exclusiva: SOMENTE trechos "Jogos de <inicio> até <fim>" (ignora "Inscrições até ...")
  const intervalosJogosDe = extrairDatasJogosDe(textoCompleto, hojeISO, anoForcado);
  if (intervalosJogosDe.length === 0) return null;

  const inicios = intervalosJogosDe.map((x) => x.dataInicio).sort();
  const fins = intervalosJogosDe.map((x) => x.dataFim).sort();
  const menorInicio = inicios[0];
  const maiorFim = fins[fins.length - 1];
  const unicos = Array.from(new Set(intervalosJogosDe.map((x) => x.trecho))).slice(0, 3);
  return {
    dataRaw: unicos.join(' · '),
    dataInicio: menorInicio,
    dataFim: maiorFim >= menorInicio ? maiorFim : menorInicio,
  };
}

function isPaginaDetalheTorneio($: cheerio.CheerioAPI): boolean {
  const idsUnicos = new Set<string>();
  $('a[href*="/tourneys/"], a[href*="/tournaments/"]').each((_i, el) => {
    const info = normalizarLinkTorneio(($(el).attr('href') ?? '').trim());
    if (info) idsUnicos.add(info.id);
  });
  if (idsUnicos.size > 1) return false;

  if ($('h2.title.with-avatar, h2.title.with-subtitle').length > 0) return true;
  if ($('h3.section-tournament-title').length > 0) return true;
  if ($('form[action*="/tourneys/"]').length > 0) return true;
  const og = ($('meta[property="og:title"]').attr('content') ?? '').toLowerCase();
  if (og.includes('informações do torneio') || og.includes('nova inscrição de torneio')) {
    return true;
  }
  return false;
}

/**
 * Faz o parsing de um arquivo HTML salvo localmente da LetzPlay usando Cheerio (zero chamadas externas).
 * - Página de detalhe/inscrição: varre TODAS as categorias, extrai menor data_inicio e maior data_fim,
 *   lê cidade/UF do bloco de endereço e descarta se nenhuma data for encontrada.
 * - Página de listagem: lê cartões <a href=".../tourneys/<id>">, extrai datas/cidade/UF e descarta
 *   cartões sem data de início válida.
 */
export function extrairTorneiosDeHtmlLetzPlay(
  html: string,
  hojeISO = getTodayISO(),
  linkFallback?: string
): TorneioLetzPlayRawItem[] {
  const $ = cheerio.load(html);
  const porChave = new Map<string, TorneioLetzPlayRawItem>();

  // MODO 1: Página de detalhe ou inscrição de um torneio individual
  if (isPaginaDetalheTorneio($)) {
    const hrefLink =
      $('a[href*="/tourneys/"]')
        .map((_i, el) => ($(el).attr('href') ?? '').trim())
        .get()
        .find((h) => Boolean(normalizarLinkTorneio(h))) ||
      $('form[action*="/tourneys/"]').first().attr('action') ||
      linkFallback ||
      '';

    const infoLink = normalizarLinkTorneio(hrefLink);
    const titulo = extrairTituloPaginaDetalhe($);
    const periodo = extrairPeriodoTodasCategorias($, hojeISO);

    // Se não encontrar nenhuma data, descarta o torneio
    if (infoLink && titulo && periodo) {
      const localExtraido =
        extrairEnderecoPaginaDetalhe($) ?? extrairCidadeUfDeEndereco(titulo);

      return [
        {
          external_key: `letzplay:${infoLink.id}`,
          titulo,
          data_raw: periodo.dataRaw,
          data_inicio: periodo.dataInicio,
          data_fim: periodo.dataFim,
          data_inicio_br: formatarDataBR(periodo.dataInicio),
          data_fim_br: formatarDataBR(periodo.dataFim),
          ...(localExtraido ? { cidade: localExtraido.cidade, estado: localExtraido.estado } : {}),
          plataforma_origem: 'LetzPlay',
          link_inscricao: infoLink.urlCanonica,
        },
      ];
    }

    return [];
  }

  // MODO 2: Página de listagem com múltiplos cartões
  $('a[href*="/tourneys/"]').each((_idx, el) => {
    const $a = $(el);
    const href = ($a.attr('href') ?? '').trim();
    const infoLink = normalizarLinkTorneio(href);
    if (!infoLink) return;

    const externalKey = `letzplay:${infoLink.id}`;
    if (porChave.has(externalKey)) return;

    const $card = $a.closest('article, li, .tourney-card, .card, .media, .panel, .row');

    let titulo = limparEspacos($a.find('h1, h2, h3, h4').first().text());
    if (!titulo && $card.length > 0) {
      const headingCard = limparEspacos($card.find('h1, h2, h3, h4').first().text());
      if (headingCard && !/^in[íi]cio\b/i.test(headingCard)) {
        titulo = headingCard;
      }
    }
    if (!titulo) {
      const textoAnchor = limparEspacos($a.clone().children().remove().end().text() || $a.text());
      if (textoAnchor && !isRotuloGenerico(textoAnchor)) {
        titulo = textoAnchor;
      }
    }
    if (!titulo || isRotuloGenerico(titulo)) return;

    // Regra exclusiva: procura SOMENTE "Jogos de <inicio> até <fim>".
    // Ignora completamente datas de inscrição e descarta cartões sem "Jogos de ".
    const textoBloco = $card.length > 0 ? $card.text() : $a.text();
    const intervalos = extrairDatasJogosDe(textoBloco, hojeISO);
    if (intervalos.length === 0) return;

    const inicios = intervalos.map((x) => x.dataInicio).sort();
    const fins = intervalos.map((x) => x.dataFim).sort();
    const dataInicio = inicios[0];
    const dataFim = fins[fins.length - 1] ?? dataInicio;
    const dataRaw = Array.from(new Set(intervalos.map((x) => x.trecho)))
      .slice(0, 3)
      .join(' · ');

    let localExtraido: { cidade: string; estado: string } | null = null;
    if ($card.length > 0) {
      const localCard = limparEspacos(
        $card.find('[class*="address"], [class*="location"], [class*="city"], .fa-map-marker').parent().text()
      );
      localExtraido =
        extrairCidadeUfDeEndereco(localCard) ?? extrairCidadeUfDeEndereco($card.text());
    }
    if (!localExtraido) {
      localExtraido = extrairCidadeUfDeEndereco(titulo);
    }

    porChave.set(externalKey, {
      external_key: externalKey,
      titulo,
      data_raw: dataRaw,
      data_inicio: dataInicio,
      data_fim: dataFim,
      data_inicio_br: formatarDataBR(dataInicio),
      data_fim_br: formatarDataBR(dataFim),
      ...(localExtraido ? { cidade: localExtraido.cidade, estado: localExtraido.estado } : {}),
      plataforma_origem: 'LetzPlay',
      link_inscricao: infoLink.urlCanonica,
    });
  });

  return Array.from(porChave.values());
}

function parseCliArgs(argv: string[]): { inputPath: string; outputPath: string } {
  let inputPath = DEFAULT_INPUT_HTML;
  let outputPath = DEFAULT_OUTPUT_JSON;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if ((arg === '--input' || arg === '--file') && argv[i + 1]) {
      inputPath = resolve(process.cwd(), argv[i + 1]);
      i += 1;
    } else if (arg === '--out' && argv[i + 1]) {
      outputPath = resolve(process.cwd(), argv[i + 1]);
      i += 1;
    }
  }

  return { inputPath, outputPath };
}

export function runParseLetzPlayHtml(argv: string[] = process.argv.slice(2)): void {
  const { inputPath, outputPath } = parseCliArgs(argv);

  if (!existsSync(inputPath)) {
    throw new Error(
      `Arquivo HTML não encontrado em: ${inputPath}. Salve a página da LetzPlay como "letzplay_pagina.html" na raiz do projeto.`
    );
  }

  const html = readFileSync(inputPath, 'utf8');
  const torneios = extrairTorneiosDeHtmlLetzPlay(html);

  mkdirSync(dirname(outputPath), { recursive: true });
  writeFileSync(outputPath, `${JSON.stringify(torneios, null, 2)}\n`, 'utf8');

  console.log(`[parse_letzplay] HTML lido: ${inputPath}`);
  console.log(`[parse_letzplay] Torneios extraídos: ${torneios.length}`);
  console.log(`[parse_letzplay] JSON salvo em: ${outputPath}`);
  if (torneios.length > 0) {
    console.log('\n[parse_letzplay] Prévia gerada:');
    console.log(JSON.stringify(torneios, null, 2));
  }
}

const isMain =
  process.argv[1] !== undefined &&
  import.meta.url === pathToFileURL(process.argv[1]).href;

if (isMain) {
  try {
    runParseLetzPlayHtml();
  } catch (err) {
    console.error('[parse_letzplay] Erro:', err instanceof Error ? err.message : err);
    process.exitCode = 1;
  }
}
