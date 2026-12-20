import {
  classificarEsporte,
  extrairCategorias,
  extrairModalidades,
  gerarExternalKey,
  getMinActiveDateISO,
  isTorneioVigenteD1,
  normalizarDataISO,
  normalizarModalidadesPadrao,
  normalizarUF,
  normalizarUFEstrita,
  normalizarUrlSegura,
  stripHtml,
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

export async function coletarTorneiosProTorneios(maxEventos = 16): Promise<{
  itens: TorneioNormalizado[];
  detalhes: string;
  permitirZero?: boolean;
}> {
  const minDateD1 = getMinActiveDateISO();
  const homeHtml = await fetchHtml('https://protorneios.com.br/', 9000);
  if (!homeHtml) {
    return {
      itens: [],
      permitirZero: true,
      detalhes: 'Não foi possível acessar protorneios.com.br no momento.',
    };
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
        if (!html) return null;

        const meta = (key: string) => {
          const m =
            html.match(new RegExp(`<meta[^>]+(?:property|name)=["']${key}["'][^>]+content=["']([^"']+)["']`, 'i')) ||
            html.match(new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["']${key}["']`, 'i'));
          return m ? stripHtml(m[1]) : '';
        };

        const titleTag = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
        const titulo = (meta('og:title') || (titleTag ? stripHtml(titleTag[1]) : '')).trim();
        if (!titulo || titulo.length < 4) return null;

        const descricao = meta('og:description') || meta('description') || '';
        const texto = stripHtml(html).slice(0, 4000);
        const esporte = classificarEsporte(titulo, descricao || texto.slice(0, 800));
        if (!esporte) return null;

        const mData = texto.match(/\b(\d{1,2})\/(\d{1,2})\/(202[6-9])\b/);
        const dataInicio = mData ? normalizarDataISO(`${mData[1]}/${mData[2]}/${mData[3]}`) : null;
        if (!dataInicio || !isTorneioVigenteD1(dataInicio, dataInicio, minDateD1)) return null;

        let cidade = 'São Paulo';
        let estado = 'SP';
        const mLocal = texto.match(
          /\b([A-ZÀ-Ú][A-Za-zÀ-ú'´`]+(?:\s+(?:de|da|do|das|dos|[A-ZÀ-Ú][A-Za-zÀ-ú'´`]+)){0,3})\s*[-/]\s*([A-Z]{2})\b/
        );
        if (mLocal) {
          const uf = normalizarUFEstrita(mLocal[2]);
          if (uf) {
            cidade = mLocal[1].trim();
            estado = uf;
          }
        }

        const safeUrl = normalizarUrlSegura(url) ?? url;
        return {
          external_key: gerarExternalKey('pro_torneios', safeUrl),
          titulo: titulo.slice(0, 140),
          esporte,
          data_inicio: dataInicio,
          data_fim: dataInicio,
          prazo_inscricao: dataInicio,
          cidade,
          estado: normalizarUF(estado),
          local_nome: `${cidade} - ${normalizarUF(estado)}`,
          endereco: null,
          categorias: extrairCategorias(`${titulo} ${descricao}`),
          modalidades: normalizarModalidadesPadrao(
            extrairModalidades(`${titulo} ${descricao}`, esporte),
            esporte
          ),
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
      })
    );

    for (const p of paginas) {
      if (p) itens.push(p);
    }
  }

  return {
    itens,
    permitirZero: true,
    detalhes: `${candidatos.length} links públicos do Pró Torneios analisados; ${itens.length} torneios D+1 extraídos.`,
  };
}
