import {
  extrairCategorias,
  extrairCidadeUfDeTexto,
  extrairModalidades,
  gerarExternalKey,
  getMinActiveDateISO,
  isTorneioVigenteD1,
  normalizarDataISO,
  normalizarTextoComparacao,
  normalizarUFEstrita,
  normalizarUrlSegura,
  stripHtml,
  temLocalizacaoEData,
} from '../normalizer.js';
import type { TorneioNormalizado } from '../types.js';

const USER_AGENT =
  'Mozilla/5.0 (compatible; HubDasRaquetesBot/1.0; +https://github.com/aleboica/hubdasraquetes)';

const PAGINAS_CALENDARIO = [
  'https://cbbtennis.com.br/torneios-2/',
  'https://cbbtennis.com.br/torneios-juniors/',
];

const MESES_PT: Record<string, string> = {
  janeiro: '01', fevereiro: '02', marco: '03', abril: '04', maio: '05', junho: '06',
  julho: '07', agosto: '08', setembro: '09', outubro: '10', novembro: '11', dezembro: '12',
};

interface DataAchada {
  inicio: string;
  fim: string;
  trecho: string;
}

/** Data única ou intervalo: "12/02/2027", "12 a 14/02/2027", "12/02 a 14/02/2027", por extenso. */
function extrairDataLinha(linha: string): DataAchada | null {
  const mIntervaloCurto = linha.match(
    /\b(\d{1,2})(?:\/(\d{1,2}))?\s*(?:a|ate|até|-|–)\s*(\d{1,2})\/(\d{1,2})\/(202\d)\b/i
  );
  if (mIntervaloCurto) {
    const fim = normalizarDataISO(`${mIntervaloCurto[3]}/${mIntervaloCurto[4]}/${mIntervaloCurto[5]}`);
    const inicio = normalizarDataISO(
      `${mIntervaloCurto[1]}/${mIntervaloCurto[2] ?? mIntervaloCurto[4]}/${mIntervaloCurto[5]}`
    );
    if (inicio && fim && inicio <= fim) return { inicio, fim, trecho: mIntervaloCurto[0] };
  }
  const mCompleta = linha.match(
    /\b(\d{1,2})\/(\d{1,2})\/(202\d)(?:\s*(?:a|ate|até|-|–)\s*(\d{1,2})\/(\d{1,2})\/(202\d))?\b/i
  );
  if (mCompleta) {
    const inicio = normalizarDataISO(`${mCompleta[1]}/${mCompleta[2]}/${mCompleta[3]}`);
    if (!inicio) return null;
    const fim =
      mCompleta[4] && mCompleta[5] && mCompleta[6]
        ? normalizarDataISO(`${mCompleta[4]}/${mCompleta[5]}/${mCompleta[6]}`) ?? inicio
        : inicio;
    return { inicio, fim, trecho: mCompleta[0] };
  }
  const norm = normalizarTextoComparacao(linha);
  const mExtenso = norm.match(
    /\b(\d{1,2})(?:\s*(?:a|ate|-|–)\s*(\d{1,2}))? de (janeiro|fevereiro|marco|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro) de (202\d)\b/
  );
  if (mExtenso) {
    const mes = MESES_PT[mExtenso[3]];
    const inicio = `${mExtenso[4]}-${mes}-${mExtenso[1].padStart(2, '0')}`;
    const fim = mExtenso[2] ? `${mExtenso[4]}-${mes}-${mExtenso[2].padStart(2, '0')}` : inicio;
    return { inicio, fim: fim >= inicio ? fim : inicio, trecho: mExtenso[0] };
  }
  return null;
}

/**
 * Linhas de conteúdo da página, sem cabeçalho/rodapé/menu/scripts — o rodapé
 * da CBBT traz o endereço da sede (Santos - SP), que NÃO é localização de
 * torneio nenhum e não pode ser aproveitado como evidência.
 */
function linhasConteudo(html: string): string[] {
  const limpo = html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<header[\s\S]*?<\/header>/gi, ' ')
    .replace(/<footer[\s\S]*?<\/footer>/gi, ' ')
    .replace(/<nav[\s\S]*?<\/nav>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|li|tr|td|th|h\d|div|article|section)>/gi, '\n');
  return stripHtml(limpo)
    .split(/\r?\n/)
    .map((l) => l.replace(/\s+/g, ' ').trim())
    .filter((l) => l.length >= 4);
}

/**
 * Extrai etapas do calendário CBBT. A localização é procurada na própria
 * linha da data e nas linhas vizinhas (cards/tabelas costumam separar
 * título, data, cidade e arena em linhas distintas). Sem cidade/UF
 * evidenciadas na janela, a etapa não entra — nada de sede da confederação.
 */
export function parseCalendarioCbbtHtml(
  html: string,
  urlPagina: string,
  minDateD1: string
): TorneioNormalizado[] {
  const linhas = linhasConteudo(html);
  const porChave = new Map<string, TorneioNormalizado>();
  const link = normalizarUrlSegura(urlPagina) ?? urlPagina;

  for (let i = 0; i < linhas.length; i++) {
    const linha = linhas[i];
    const data = extrairDataLinha(linha);
    if (!data) continue;
    if (!isTorneioVigenteD1(data.inicio, data.fim, minDateD1)) continue;

    const janela = linhas.slice(Math.max(0, i - 2), i + 3);
    const textoJanela = janela.join(' | ');

    // Cidade/UF: primeiro na linha da data, depois nas vizinhas.
    const local =
      extrairCidadeUfDeTexto(linha) ??
      janela.map((l) => extrairCidadeUfDeTexto(l)).find((v) => v !== null) ??
      null;
    if (!local) continue;
    if (
      !temLocalizacaoEData({ cidade: local.cidade, estado: local.estado, data_inicio: data.inicio })
    ) {
      continue;
    }

    // Arena/clube quando rotulado na janela ("Local: Arena X", "Arena: X").
    const mArena = textoJanela.match(
      /\b(?:local|arena|clube|quadra)s?\s*[:\-–]\s*([^|]{3,70}?)(?=\s*\||\s+\d{1,2}\/|\s*$)/i
    );
    const arena = mArena ? mArena[1].trim().replace(/\s*[-–,]\s*[A-Z]{2}$/, '') : '';

    const tituloBase = linha
      .replace(data.trecho, '')
      .replace(new RegExp(`${local.cidade}\\s*[-/,]\\s*${local.estado}`, 'i'), '')
      .replace(/^[-–|:\s]+|[-–|:\s]+$/g, '')
      .replace(/\s+/g, ' ')
      .trim();
    // Linha só com data+local: título vem da linha anterior da janela, se houver.
    const titulo =
      tituloBase.length >= 4
        ? tituloBase.slice(0, 120)
        : (janela.find((l) => l !== linha && l.length >= 8 && !extrairDataLinha(l)) ?? '').slice(0, 120);
    if (titulo.length < 4) continue;

    const key = gerarExternalKey('cbbt_spbt', `${data.inicio}-${local.cidade}-${titulo.slice(0, 40)}`);
    if (porChave.has(key)) continue;

    porChave.set(key, {
      external_key: key,
      titulo,
      esporte: 'Beach Tennis',
      data_inicio: data.inicio,
      data_fim: data.fim,
      prazo_inscricao: null,
      cidade: local.cidade,
      estado: local.estado,
      local_nome: arena,
      endereco: null,
      categorias: extrairCategorias(textoJanela, { semPadrao: true }),
      modalidades: extrairModalidades(textoJanela, 'Beach Tennis', { semPadrao: true }),
      plataforma_origem: 'CBBT / SPBT Tour',
      source_platform: 'cbbt_spbt',
      source_url: link,
      source_external_id: key,
      ingestion_method: 'api_feed',
      verification_status: 'verified',
      link_inscricao: link,
      valor_inscricao: null,
      premiacao: null,
      descricao: null,
      imagem_url: null,
    });
  }

  return Array.from(porChave.values());
}

/** Localização/data em JSON-LD ou meta de uma página de detalhe da CBBT. */
export function parseDetalheCbbtHtml(
  html: string,
  url: string,
  minDateD1: string
): TorneioNormalizado | null {
  const itensCalendario = parseCalendarioCbbtHtml(html, url, minDateD1);
  if (itensCalendario.length > 0) return itensCalendario[0];

  for (const m of html.matchAll(/<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      const dados = JSON.parse(m[1]) as Record<string, unknown>;
      const eventos = Array.isArray(dados) ? dados : [dados];
      for (const ev of eventos) {
        const e = ev as {
          name?: string;
          startDate?: string;
          endDate?: string;
          location?: { name?: string; address?: { addressLocality?: string; addressRegion?: string } | string };
        };
        const inicio = normalizarDataISO(e.startDate ?? null);
        if (!inicio || !e.name || !isTorneioVigenteD1(inicio, inicio, minDateD1)) continue;
        const addr = typeof e.location?.address === 'object' ? e.location.address : undefined;
        const cidade = (addr?.addressLocality ?? '').trim();
        const uf = normalizarUFEstrita(addr?.addressRegion ?? '');
        const deTexto =
          cidade && uf
            ? { cidade, estado: uf }
            : extrairCidadeUfDeTexto(
                typeof e.location?.address === 'string' ? e.location.address : e.location?.name ?? ''
              );
        if (!deTexto) continue;
        if (!temLocalizacaoEData({ ...deTexto, data_inicio: inicio })) continue;
        const link = normalizarUrlSegura(url) ?? url;
        const key = gerarExternalKey('cbbt_spbt', `${inicio}-${deTexto.cidade}-${e.name.slice(0, 40)}`);
        return {
          external_key: key,
          titulo: e.name.trim().slice(0, 120),
          esporte: 'Beach Tennis',
          data_inicio: inicio,
          data_fim: normalizarDataISO(e.endDate ?? null) ?? inicio,
          prazo_inscricao: null,
          cidade: deTexto.cidade,
          estado: deTexto.estado,
          local_nome: (e.location?.name ?? '').trim(),
          endereco: null,
          categorias: extrairCategorias(e.name, { semPadrao: true }),
          modalidades: extrairModalidades(e.name, 'Beach Tennis', { semPadrao: true }),
          plataforma_origem: 'CBBT / SPBT Tour',
          source_platform: 'cbbt_spbt',
          source_url: link,
          source_external_id: key,
          ingestion_method: 'url_parser',
          verification_status: 'verified',
          link_inscricao: link,
          valor_inscricao: null,
          premiacao: null,
          descricao: null,
          imagem_url: null,
        };
      }
    } catch {
      // segue
    }
  }
  return null;
}

async function fetchHtml(url: string, timeoutMs = 10000): Promise<string | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      headers: { 'User-Agent': USER_AGENT, Accept: 'text/html,application/xhtml+xml' },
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

export async function coletarTorneiosCbbtSpbt(): Promise<{
  itens: TorneioNormalizado[];
  detalhes: string;
  permitirZero?: boolean;
}> {
  const minDateD1 = getMinActiveDateISO();
  const porChave = new Map<string, TorneioNormalizado>();
  let paginasOk = 0;
  const linksDetalhe = new Set<string>();

  for (const pagina of PAGINAS_CALENDARIO) {
    const html = await fetchHtml(pagina);
    if (!html) continue;
    paginasOk += 1;
    for (const item of parseCalendarioCbbtHtml(html, pagina, minDateD1)) {
      porChave.set(item.external_key, item);
    }
    // Páginas de detalhe do próprio domínio citadas no calendário.
    for (const m of html.matchAll(/href=["'](https?:\/\/(?:www\.)?cbbtennis\.com\.br\/[^"'\s#?]+)["']/gi)) {
      const u = m[1];
      if (/torneio|etapa|circuito|open/i.test(u) && !PAGINAS_CALENDARIO.includes(u.replace(/\/?$/, '/'))) {
        linksDetalhe.add(u);
      }
    }
  }

  if (paginasOk === 0) {
    // Falha de acesso não é zero silencioso: a rodada registra erro.
    throw new Error('Não foi possível acessar o calendário público da CBBT (cbbtennis.com.br).');
  }

  // Sem etapa extraível do calendário, tenta as páginas de detalhe linkadas
  // (ritmo baixo, teto pequeno). O calendário embutido via iframe de outra
  // plataforma não é coletado por esta fonte.
  if (porChave.size === 0) {
    for (const url of Array.from(linksDetalhe).slice(0, 6)) {
      const html = await fetchHtml(url, 8000);
      if (!html) continue;
      const item = parseDetalheCbbtHtml(html, url, minDateD1);
      if (item) porChave.set(item.external_key, item);
    }
  }

  const itens = Array.from(porChave.values());
  return {
    itens,
    permitirZero: true,
    detalhes: `${paginasOk} páginas de calendário CBBT analisadas; ${itens.length} etapas D+1 com localização e data extraídas.`,
  };
}
