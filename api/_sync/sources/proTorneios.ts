import {
  cidadeRealValida,
  classificarEsporte,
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

async function fetchHtml(url: string, timeoutMs = 9000): Promise<string | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      headers: {
        'User-Agent': USER_AGENT,
        Accept: 'text/html,application/xhtml+xml',
      },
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

const MESES_PT: Record<string, string> = {
  janeiro: '01', fevereiro: '02', marco: '03', abril: '04', maio: '05', junho: '06',
  julho: '07', agosto: '08', setembro: '09', outubro: '10', novembro: '11', dezembro: '12',
};

/** Datas por extenso ("22 de janeiro de 2027") e numéricas, na ordem em que aparecem. */
function extrairDatasTexto(texto: string): string[] {
  const achadas: { pos: number; iso: string }[] = [];
  const norm = normalizarTextoComparacao(texto);
  for (const m of norm.matchAll(/\b(\d{1,2}) de (janeiro|fevereiro|marco|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro) de (202\d)\b/g)) {
    achadas.push({ pos: m.index, iso: `${m[3]}-${MESES_PT[m[2]]}-${m[1].padStart(2, '0')}` });
  }
  for (const m of texto.matchAll(/\b(\d{1,2})\/(\d{1,2})\/(202\d)\b/g)) {
    const iso = normalizarDataISO(`${m[1]}/${m[2]}/${m[3]}`);
    if (iso) achadas.push({ pos: m.index, iso });
  }
  return achadas.sort((a, b) => a.pos - b.pos).map((d) => d.iso);
}

interface LocalExtraido {
  cidade: string;
  estado: string;
  arena: string;
  endereco: string | null;
}

/**
 * Procura localização em todos os lugares confiáveis da página, nesta ordem:
 * JSON embutido (Next flight: location/startDateISO), JSON-LD, bloco visível
 * "Local <Arena> · Cidade - UF", endereço com CEP, chip "Esporte · Cidade, UF",
 * meta/título/descrição e, por último, texto visível genérico.
 * Nunca inventa: sem cidade/UF evidenciadas, retorna null.
 */
function extrairLocalProTorneios(
  html: string,
  textoVisivel: string,
  titulo: string,
  descricao: string
): LocalExtraido | null {
  // 1) JSON embutido do Next.js (flight): "location":"Arena, Rua X, 250 – Bairro, Cidade - UF"
  const flight = html.replace(/\\"/g, '"').replace(/\\u0026/g, '&');
  const mLocation = flight.match(/"location"\s*:\s*"([^"]{4,300})"/);
  if (mLocation) {
    const partes = mLocation[1].split(',').map((p) => p.trim()).filter(Boolean);
    const ultima = partes[partes.length - 1] ?? '';
    const doUltimo = extrairCidadeUfDeTexto(ultima) ?? extrairCidadeUfDeTexto(mLocation[1]);
    if (doUltimo) {
      const arena = partes.length > 1 ? partes[0] : '';
      const endereco = partes.length > 2 ? partes.slice(1, -1).join(', ') : null;
      return { ...doUltimo, arena, endereco };
    }
  }

  // 2) JSON-LD SportsEvent/Event com location.address
  for (const m of html.matchAll(/<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      const dados = JSON.parse(m[1]) as Record<string, unknown>;
      const eventos = Array.isArray(dados) ? dados : [dados];
      for (const ev of eventos) {
        const loc = (ev as { location?: unknown }).location as
          | { name?: string; address?: { addressLocality?: string; addressRegion?: string; streetAddress?: string } | string }
          | undefined;
        if (!loc) continue;
        const addr = typeof loc.address === 'object' ? loc.address : undefined;
        const uf = normalizarUFEstrita(addr?.addressRegion ?? '');
        const cidade = (addr?.addressLocality ?? '').trim();
        if (cidadeRealValida(cidade) && uf) {
          return {
            cidade,
            estado: uf,
            arena: (loc.name ?? '').trim(),
            endereco: addr?.streetAddress?.trim() || null,
          };
        }
        const deTexto = extrairCidadeUfDeTexto(
          typeof loc.address === 'string' ? loc.address : loc.name ?? ''
        );
        if (deTexto) return { ...deTexto, arena: (loc.name ?? '').trim(), endereco: null };
      }
    } catch {
      // JSON-LD inválido: segue para as próximas fontes
    }
  }

  // 3) Bloco visível "Local <Arena> · Cidade - UF"
  const mLocal = textoVisivel.match(
    /\bLocal\s+(.{2,80}?)\s*[·•|]\s*([A-ZÀ-Ú][A-Za-zÀ-ú'´`]+(?:\s+(?:de|da|do|das|dos|e|[A-ZÀ-Ú][A-Za-zÀ-ú'´`]+)){0,3})\s*[-–,]\s*([A-Z]{2})\b/
  );
  if (mLocal) {
    const uf = normalizarUFEstrita(mLocal[3]);
    if (uf && cidadeRealValida(mLocal[2])) {
      return { cidade: mLocal[2].trim(), estado: uf, arena: mLocal[1].trim(), endereco: null };
    }
  }

  // 4) Endereço com CEP: "... | Cidade - UF | CEP 12345-678" (ou quebras de linha)
  const mCep = textoVisivel.match(
    /([A-ZÀ-Ú][A-Za-zÀ-ú'´`]+(?:\s+(?:de|da|do|das|dos|e|[A-ZÀ-Ú][A-Za-zÀ-ú'´`]+)){0,3})\s*[-–,]\s*([A-Z]{2})\b[^\d]{0,20}CEP\s*\d{5}-?\d{3}/i
  );
  if (mCep) {
    const uf = normalizarUFEstrita(mCep[2]);
    if (uf && cidadeRealValida(mCep[1])) {
      return { cidade: mCep[1].trim(), estado: uf, arena: '', endereco: null };
    }
  }

  // 5) Chip "Beach Tennis · Cidade, UF" / título / descrição / texto visível
  for (const fonte of [titulo, descricao, textoVisivel.slice(0, 6000)]) {
    const achado = extrairCidadeUfDeTexto(fonte);
    if (achado) return { ...achado, arena: '', endereco: null };
  }
  return null;
}

export function parseEventoProTorneiosHtml(
  html: string,
  url: string,
  minDateD1: string
): TorneioNormalizado | null {
  const meta = (key: string) => {
    const m =
      html.match(new RegExp(`<meta[^>]+(?:property|name)=["']${key}["'][^>]+content=["']([^"']+)["']`, 'i')) ||
      html.match(new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["']${key}["']`, 'i'));
    return m ? stripHtml(m[1]) : '';
  };

  const flight = html.replace(/\\"/g, '"');
  const tituloFlight = flight.match(/"title"\s*:\s*"([^"]{4,160})"/)?.[1]?.trim() ?? '';
  const titleTag = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const titulo = (meta('og:title') || tituloFlight || (titleTag ? stripHtml(titleTag[1]) : '')).trim();
  if (!titulo || titulo.length < 4) return null;

  const descricao = meta('og:description') || meta('description') || '';
  const semScripts = html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ');
  const textoVisivel = stripHtml(semScripts).replace(/\s+/g, ' ').slice(0, 12000);

  // Inscrição encerrada explicitamente não entra (regra: só inscrição aberta).
  const statusLabel = flight.match(/"statusLabel"\s*:\s*"([^"]+)"/)?.[1] ?? '';
  const statusNorm = normalizarTextoComparacao(`${statusLabel} ${textoVisivel.slice(0, 3000)}`);
  if (/inscricoes encerradas|inscricao encerrada/.test(statusNorm) && !/inscricoes abertas/.test(statusNorm)) {
    return null;
  }

  // Esportes fora do Hub citados no título/descrição (a arena pode ser de
  // beach tennis e mesmo assim sediar futevôlei/tênis de mesa).
  const normTituloDesc = normalizarTextoComparacao(`${titulo} ${descricao}`);
  if (
    /\b(futevolei|futvolei|tenis de mesa|ping pong|volei de praia)\b/.test(normTituloDesc) &&
    !/\b(beach tennis|beach tenis|padel|pickleball)\b/.test(normalizarTextoComparacao(titulo))
  ) {
    return null;
  }

  const esporte = classificarEsporte(titulo, `${descricao} ${textoVisivel.slice(0, 600)}`);
  if (!esporte) return null;

  // Data: JSON embutido (startDateISO/endDateISO), JSON-LD startDate, depois
  // datas por extenso/numéricas na descrição e no texto visível.
  let dataInicio: string | null = null;
  let dataFim: string | null = null;
  const mStart = flight.match(/"startDateISO"\s*:\s*"(202\d-\d{2}-\d{2})"/);
  const mEnd = flight.match(/"endDateISO"\s*:\s*"(202\d-\d{2}-\d{2})"/);
  if (mStart) {
    dataInicio = mStart[1];
    dataFim = mEnd?.[1] ?? mStart[1];
  } else {
    const mLd = html.match(/"startDate"\s*:\s*"(202\d-\d{2}-\d{2})/);
    if (mLd) {
      dataInicio = mLd[1];
      dataFim = html.match(/"endDate"\s*:\s*"(202\d-\d{2}-\d{2})/)?.[1] ?? mLd[1];
    } else {
      const datas = extrairDatasTexto(`${descricao} ${textoVisivel.slice(0, 4000)}`);
      if (datas.length > 0) {
        dataInicio = datas[0];
        dataFim = datas.length > 1 && datas[1] >= datas[0] ? datas[1] : datas[0];
      }
    }
  }
  if (!dataInicio || !isTorneioVigenteD1(dataInicio, dataFim ?? dataInicio, minDateD1)) return null;

  const local = extrairLocalProTorneios(html, textoVisivel, titulo, descricao);
  if (!local || !temLocalizacaoEData({ cidade: local.cidade, estado: local.estado, data_inicio: dataInicio })) {
    return null;
  }

  const safeUrl = normalizarUrlSegura(url) ?? url;
  return {
    external_key: gerarExternalKey('pro_torneios', safeUrl),
    titulo: titulo.slice(0, 140),
    esporte,
    data_inicio: dataInicio,
    data_fim: dataFim ?? dataInicio,
    prazo_inscricao: null,
    cidade: local.cidade,
    estado: local.estado,
    local_nome: local.arena,
    endereco: local.endereco,
    categorias: extrairCategorias(`${titulo} ${descricao}`, { semPadrao: true }),
    modalidades: extrairModalidades(`${titulo} ${descricao}`, esporte, { semPadrao: true }),
    plataforma_origem: 'Pró Torneios',
    source_platform: 'pro_torneios',
    source_url: safeUrl,
    source_external_id: safeUrl,
    ingestion_method: 'url_parser',
    verification_status: 'verified',
    link_inscricao: safeUrl,
    valor_inscricao: null,
    premiacao: null,
    descricao: descricao ? descricao.slice(0, 500) : null,
    imagem_url: normalizarUrlSegura(meta('og:image')),
  } satisfies TorneioNormalizado;
}

export async function coletarTorneiosProTorneios(maxEventos = 16): Promise<{
  itens: TorneioNormalizado[];
  detalhes: string;
  permitirZero?: boolean;
}> {
  const minDateD1 = getMinActiveDateISO();
  const homeHtml = await fetchHtml('https://protorneios.com.br/', 9000);
  if (!homeHtml) {
    throw new Error('Pró Torneios: página inicial pública inacessível nesta rodada.');
  }

  const rawLinks = Array.from(
    homeHtml.matchAll(/href=["']((?:https?:\/\/(?:www\.)?protorneios\.com\.br)?\/(?:torneio|evento|campeonato)s?\/[^"'\s#?]+)["']/gi)
  ).map((m) =>
    m[1].startsWith('http') ? m[1] : `https://protorneios.com.br${m[1]}`
  );

  const candidatos = Array.from(new Set(rawLinks)).slice(0, maxEventos);
  const itens: TorneioNormalizado[] = [];

  for (let i = 0; i < candidatos.length; i += 4) {
    const lote = candidatos.slice(i, i + 4);
    const paginas = await Promise.all(
      lote.map(async (url) => {
        const html = await fetchHtml(url, 8000);
        return html ? parseEventoProTorneiosHtml(html, url, minDateD1) : null;
      })
    );

    for (const p of paginas) {
      if (p) itens.push(p);
    }
  }

  return {
    itens,
    permitirZero: true,
    detalhes: `${candidatos.length} links públicos do Pró Torneios analisados; ${itens.length} torneios D+1 com localização e data extraídos.`,
  };
}
