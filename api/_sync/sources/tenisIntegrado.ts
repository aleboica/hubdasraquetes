import {
  cidadeRealValida,
  extrairCidadeUfDeTexto,
  gerarExternalKey,
  getMinActiveDateISO,
  getTodayISO,
  isTorneioVigenteD1,
  normalizarTextoComparacao,
  normalizarUFEstrita,
  stripHtml,
  temLocalizacaoEData,
} from '../normalizer.js';
import type { EsporteSync, TorneioNormalizado } from '../types.js';

const USER_AGENT =
  'Mozilla/5.0 (compatible; HubDasRaquetesBot/1.0; +https://github.com/aleboica/hubdasraquetes)';

interface CategoriaTI {
  id: number;
  label: string;
  esporte: EsporteSync;
}

const CATEGORIAS_TI: CategoriaTI[] = [
  { id: 24, label: 'Beach Tennis', esporte: 'Beach Tennis' },
  { id: 22, label: 'Classes', esporte: 'Tênis' },
  { id: 2, label: 'Juvenil', esporte: 'Tênis' },
  { id: 5, label: 'Senior', esporte: 'Tênis' },
  { id: 17, label: 'Profissional', esporte: 'Tênis' },
  { id: 29, label: 'Tennis Kids', esporte: 'Tênis' },
  { id: 4, label: 'Cadeira de Rodas', esporte: 'Tênis' },
];

async function fetchHtml(url: string, timeoutMs = 10000): Promise<string | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      headers: { 'User-Agent': USER_AGENT, Accept: 'text/html' },
      signal: controller.signal,
    });
    if (!res.ok) return null;
    return await res.text();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Converte formatos do Tênis Integrado:
 * - "03/12 a 06/12/2026" -> { inicio: "2026-12-03", fim: "2026-12-06" }
 * - "28/12/2026 a 03/01/2027" -> { inicio: "2026-12-28", fim: "2027-01-03" }
 * - "15/01/2027" -> { inicio: "2027-01-15", fim: "2027-01-15" }
 * Data curta sem ano ("15/01") só é aceita com o ano da página mensal
 * onde ela foi listada — nunca com ano chutado.
 */
export function parseRangeDatasTI(
  texto: string,
  anoFallback: number
): { inicio: string; fim: string } | null {
  const clean = texto.replace(/\s+/g, ' ').trim();

  const fullRange = clean.match(/(\d{2})\/(\d{2})\/(\d{4})\s*a\s*(\d{2})\/(\d{2})\/(\d{4})/i);
  if (fullRange) {
    return {
      inicio: `${fullRange[3]}-${fullRange[2]}-${fullRange[1]}`,
      fim: `${fullRange[6]}-${fullRange[5]}-${fullRange[4]}`,
    };
  }

  const shortRange = clean.match(/(\d{2})\/(\d{2})\s*a\s*(\d{2})\/(\d{2})\/(\d{4})/i);
  if (shortRange) {
    const mesIni = Number(shortRange[2]);
    const mesFim = Number(shortRange[4]);
    const anoFim = Number(shortRange[5]);
    const anoIni = mesIni > mesFim ? anoFim - 1 : anoFim;
    return {
      inicio: `${anoIni}-${shortRange[2]}-${shortRange[1]}`,
      fim: `${anoFim}-${shortRange[4]}-${shortRange[3]}`,
    };
  }

  const single = clean.match(/(\d{2})\/(\d{2})\/(\d{4})/);
  if (single) {
    const iso = `${single[3]}-${single[2]}-${single[1]}`;
    return { inicio: iso, fim: iso };
  }

  const singleShort = clean.match(/(\d{2})\/(\d{2})/);
  if (singleShort) {
    const iso = `${anoFallback}-${singleShort[2]}-${singleShort[1]}`;
    return { inicio: iso, fim: iso };
  }

  return null;
}

/**
 * Coluna "Local" da listagem: "Cidade - UF" (ex.: "Maringa - PR",
 * "Sao Jose Dos Campos - SP"). A UF é o ÚLTIMO segmento — cidade com
 * hífen ("Xangri-lá - RS") não pode virar cidade "Xangri" + UF inventada.
 * Sem UF escrita, tenta "Cidade - UF" no título/circuito; a UF da
 * federação organizadora NÃO é a UF do torneio. Sem nada: null.
 */
export function extrairLocalTenisIntegrado(
  localTexto: string,
  titulo = '',
  circuito = ''
): { cidade: string; estado: string } | null {
  const limpo = stripHtml(localTexto).replace(/\s+/g, ' ').trim();
  if (limpo) {
    const segmentos = limpo
      .split(/\s+-\s+/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (segmentos.length >= 2) {
      const uf = normalizarUFEstrita(segmentos[segmentos.length - 1]);
      const cidade = segmentos.slice(0, -1).join(' - ').trim();
      if (uf && cidadeRealValida(cidade)) return { cidade, estado: uf };
    }
    const barra = limpo.match(/^(.+?)\s*\/\s*([A-Za-z]{2})$/);
    if (barra) {
      const uf = normalizarUFEstrita(barra[2]);
      if (uf && cidadeRealValida(barra[1].trim())) {
        return { cidade: barra[1].trim(), estado: uf };
      }
    }
    const doLocal = extrairCidadeUfDeTexto(limpo);
    if (doLocal && cidadeRealValida(doLocal.cidade)) return doLocal;
  }
  const doTitulo = extrairCidadeUfDeTexto(`${titulo} ${circuito}`);
  if (doTitulo && cidadeRealValida(doTitulo.cidade)) return doTitulo;
  return null;
}

/** Arena/clube citado no título: "ARENA 22 GAMES", "Arena Break Point". */
function extrairArenaDoTitulo(titulo: string): string | null {
  const m = titulo.match(
    /\b(arena\s+[A-ZÀ-Ú0-9][A-Za-zÀ-ú0-9]*(?:\s+[A-ZÀ-Ú0-9][A-Za-zÀ-ú0-9]*){0,3})\b/i
  );
  if (!m) return null;
  let arena = m[1].replace(/\s+(FET|CBT|ETAPA|OPEN)$/i, '').trim();
  if (arena === arena.toUpperCase()) {
    arena = arena
      .toLowerCase()
      .replace(/(^|\s)([a-zà-ú])/g, (_s, sep: string, letra: string) => sep + letra.toUpperCase());
  }
  return arena.length > 6 ? arena : null;
}

export interface LinhaTIPendente {
  id: string;
  titulo: string;
  organizador: string;
  circuito: string;
  categoriaId: number;
  ano: number;
  dataInicio: string | null;
  dataFim: string | null;
  prazo: string | null;
  local: { cidade: string; estado: string } | null;
}

function montarTorneioTI(
  linha: LinhaTIPendente,
  cat: CategoriaTI,
  local: { cidade: string; estado: string },
  dataInicio: string,
  dataFim: string
): TorneioNormalizado {
  const isBeach =
    cat.esporte === 'Beach Tennis' ||
    normalizarTextoComparacao(`${linha.titulo} ${linha.circuito}`).includes('beach');
  const linkOficial = `https://tenisintegrado.com.br/torneio_painel_info/index/${linha.id}`;
  const arena = extrairArenaDoTitulo(linha.titulo);
  return {
    external_key: gerarExternalKey('tenisintegrado', linha.id),
    titulo: linha.titulo,
    esporte: isBeach ? 'Beach Tennis' : 'Tênis',
    data_inicio: dataInicio,
    data_fim: dataFim,
    prazo_inscricao: linha.prazo,
    cidade: local.cidade,
    estado: local.estado,
    local_nome: arena ?? `${local.cidade} - ${local.estado}`,
    endereco: null,
    // A listagem não traz categorias/modalidades do torneio; as reais
    // ficam na página de detalhe. Sem evidência, ficam vazias.
    categorias: [],
    modalidades: [],
    plataforma_origem: 'Tênis Integrado',
    link_inscricao: linkOficial,
    valor_inscricao: null,
    premiacao: linha.circuito
      ? `Chancela ${linha.organizador} · ${linha.circuito}`
      : `Chancela ${linha.organizador}`,
    descricao: `Torneio oficial ${cat.label} organizado por ${linha.organizador} (${linha.circuito}). Inscrições e regulamento oficial no Tênis Integrado.`,
    imagem_url: null,
  };
}

export function parseLinhasTenisIntegrado(
  html: string,
  categoriaId: number,
  ano: number,
  hoje: string
): { itens: TorneioNormalizado[]; pendentes: LinhaTIPendente[] } {
  const cat = CATEGORIAS_TI.find((c) => c.id === categoriaId) ?? CATEGORIAS_TI[0];
  const itens: TorneioNormalizado[] = [];
  const pendentes: LinhaTIPendente[] = [];
  const trRegex = /<tr\b[^>]*>([\s\S]*?)<\/tr>/gi;
  let trMatch: RegExpExecArray | null;

  while ((trMatch = trRegex.exec(html)) !== null) {
    const rowHtml = trMatch[1];
    const idMatch = rowHtml.match(/\/torneio_painel_info\/index\/(\d+)/i);
    if (!idMatch) continue;
    const id = idMatch[1];

    const tdRegex = /<td\b[^>]*>([\s\S]*?)<\/td>/gi;
    const tds: string[] = [];
    let tdMatch: RegExpExecArray | null;
    while ((tdMatch = tdRegex.exec(rowHtml)) !== null) {
      tds.push(tdMatch[1]);
    }
    if (tds.length < 5) continue;

    const firstCol = tds[0];
    const tituloMatch = firstCol.match(/<div class="name-info"[^>]*>([\s\S]*?)<\/div>/i);
    const titulo = tituloMatch ? stripHtml(tituloMatch[1]) : '';
    if (!titulo) continue;

    const statusCol = normalizarTextoComparacao(stripHtml(firstCol));
    if (statusCol.includes('cancelado') || statusCol.includes('finalizado')) continue;

    const orgMatch = firstCol.match(/Criado por\s*<a[^>]*>([\s\S]*?)<\/a>/i);
    const organizador = orgMatch ? stripHtml(orgMatch[1]) : 'CBT / Federação';

    const circuitoMatch = firstCol.match(/<span class="text-light-gray[^"]*"[^>]*>([\s\S]*?)<\/span>/i);
    const circuito = circuitoMatch ? stripHtml(circuitoMatch[1]) : cat.label;

    const local = extrairLocalTenisIntegrado(stripHtml(tds[1]), titulo, circuito);
    const datasTorneio = parseRangeDatasTI(stripHtml(tds[4]), ano);
    const datasInscricao = parseRangeDatasTI(stripHtml(tds[3]), ano);

    const linha: LinhaTIPendente = {
      id,
      titulo,
      organizador,
      circuito,
      categoriaId: cat.id,
      ano,
      dataInicio: datasTorneio?.inicio ?? null,
      dataFim: datasTorneio?.fim ?? null,
      prazo: datasInscricao?.fim ?? null,
      local,
    };

    if (linha.dataInicio && !isTorneioVigenteD1(linha.dataInicio, linha.dataFim, hoje)) continue;

    if (
      local &&
      linha.dataInicio &&
      temLocalizacaoEData({ cidade: local.cidade, estado: local.estado, data_inicio: linha.dataInicio })
    ) {
      const fim = linha.dataFim && linha.dataFim >= linha.dataInicio ? linha.dataFim : linha.dataInicio;
      itens.push(montarTorneioTI(linha, cat, local, linha.dataInicio, fim));
    } else {
      // Sem cidade/UF ou sem data na listagem: página de detalhe antes de desistir.
      pendentes.push(linha);
    }
  }

  return { itens, pendentes };
}

/**
 * Página de detalhe do Tênis Integrado: logo após o título vem
 * "Atlântida-RS Criado por CBT", depois "Período Previsto 14/01/2027 a
 * 17/01/2027" e "Inscrições Abertas (25/11/2026 a 05/01/2027)".
 * Atenção: o rodapé tem o endereço da empresa ("Porto Alegre - RS") —
 * por isso a busca é ancorada no "Criado por", nunca no texto inteiro.
 */
export function completarLinhaTIComDetalhe(
  linha: LinhaTIPendente,
  detalheHtml: string | null,
  hoje: string
): TorneioNormalizado | null {
  const cat = CATEGORIAS_TI.find((c) => c.id === linha.categoriaId) ?? CATEGORIAS_TI[0];
  let local = linha.local;
  let dataInicio = linha.dataInicio;
  let dataFim = linha.dataFim;
  let prazo = linha.prazo;

  if (detalheHtml) {
    const texto = stripHtml(
      detalheHtml.replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' ')
    ).replace(/\s+/g, ' ');

    if (!local) {
      const m = texto.match(
        /([A-ZÀ-Ú][A-Za-zÀ-ú'.]+(?:\s+(?:de|do|da|dos|das|e)\s+[A-ZÀ-Ú][A-Za-zÀ-ú'.]+|\s+[A-ZÀ-Ú][A-Za-zÀ-ú'.]+){0,3})\s*-\s*([A-Z]{2})\s+Criado por/
      );
      if (m) {
        const uf = normalizarUFEstrita(m[2]);
        if (uf && cidadeRealValida(m[1].trim())) local = { cidade: m[1].trim(), estado: uf };
      }
    }
    if (!dataInicio) {
      const periodo = texto.match(
        /Per[ií]odo Previsto\s+(\d{2}\/\d{2}\/\d{4})(?:\s*a\s*(\d{2}\/\d{2}\/\d{4}))?/i
      );
      if (periodo) {
        const datas = parseRangeDatasTI(
          periodo[2] ? `${periodo[1]} a ${periodo[2]}` : periodo[1],
          linha.ano
        );
        if (datas) {
          dataInicio = datas.inicio;
          dataFim = datas.fim;
        }
      }
    }
    if (!prazo) {
      const insc = texto.match(
        /Inscri[çc][õo]es (?:Abertas|abertas at[ée])\s*\(?\s*(?:\d{2}\/\d{2}\/\d{4}\s*a\s*)?(\d{2}\/\d{2}\/\d{4})/i
      );
      if (insc) prazo = parseRangeDatasTI(insc[1], linha.ano)?.fim ?? null;
    }
  }

  if (!local || !dataInicio) return null;
  const fim = dataFim && dataFim >= dataInicio ? dataFim : dataInicio;
  if (!temLocalizacaoEData({ cidade: local.cidade, estado: local.estado, data_inicio: dataInicio })) {
    return null;
  }
  if (!isTorneioVigenteD1(dataInicio, fim, hoje)) return null;
  return montarTorneioTI({ ...linha, prazo }, cat, local, dataInicio, fim);
}

export async function coletarTorneiosTenisIntegrado(mesesAFrente = 6): Promise<{
  itens: TorneioNormalizado[];
  detalhes: string;
}> {
  const hoje = getTodayISO();
  const minDateD1 = getMinActiveDateISO(hoje);
  const [anoAtual, mesAtual] = hoje.split('-').map(Number);

  const alvos: { cat: CategoriaTI; ano: number; mes: number }[] = [];
  for (let offset = 0; offset <= mesesAFrente; offset++) {
    const d = new Date(Date.UTC(anoAtual, mesAtual - 1 + offset, 1));
    const ano = d.getUTCFullYear();
    const mes = d.getUTCMonth() + 1;
    for (const cat of CATEGORIAS_TI) {
      alvos.push({ cat, ano, mes });
    }
  }

  const porChave = new Map<string, TorneioNormalizado>();
  const pendentesPorId = new Map<string, LinhaTIPendente>();
  let paginasOk = 0;

  // Lotes de 6 requisições paralelas (rápido dentro do timeout da Vercel e educado com o servidor)
  for (let i = 0; i < alvos.length; i += 6) {
    const lote = alvos.slice(i, i + 6);
    const resultados = await Promise.all(
      lote.map(async ({ cat, ano, mes }) => {
        const url = `https://tenisintegrado.com.br/new_torneio/index3/0/${cat.id}/${ano}/${mes}`;
        const html = await fetchHtml(url, 9000);
        if (!html) return null;
        paginasOk += 1;
        return parseLinhasTenisIntegrado(html, cat.id, ano, minDateD1);
      })
    );
    for (const resultado of resultados) {
      if (!resultado) continue;
      for (const item of resultado.itens) {
        if (!porChave.has(item.external_key)) porChave.set(item.external_key, item);
      }
      for (const linha of resultado.pendentes) {
        if (!pendentesPorId.has(linha.id)) pendentesPorId.set(linha.id, linha);
      }
    }
  }

  const pendentes = Array.from(pendentesPorId.values()).filter(
    (linha) => !porChave.has(gerarExternalKey('tenisintegrado', linha.id))
  );
  let recuperadosDetalhe = 0;
  let descartadosSemLocal = 0;
  for (let i = 0; i < pendentes.length; i += 6) {
    const lote = pendentes.slice(i, i + 6);
    const completados = await Promise.all(
      lote.map(async (linha) => {
        const html = await fetchHtml(
          `https://tenisintegrado.com.br/torneio_painel_info/index/${linha.id}`,
          9000
        );
        return completarLinhaTIComDetalhe(linha, html, minDateD1);
      })
    );
    for (const item of completados) {
      if (item && !porChave.has(item.external_key)) {
        porChave.set(item.external_key, item);
        recuperadosDetalhe += 1;
      } else if (!item) {
        descartadosSemLocal += 1;
      }
    }
  }

  const itens = Array.from(porChave.values());
  return {
    itens,
    detalhes:
      `${paginasOk}/${alvos.length} tabelas mensais (CBT/Federações) lidas; ${itens.length} torneios futuros com localização e data ` +
      `(${recuperadosDetalhe} recuperados na página de detalhe; ${descartadosSemLocal} descartados sem cidade/UF ou data mesmo após o detalhe).`,
  };
}
