import {
  classificarEsporte,
  extrairCategorias,
  extrairCidadeUfTexto,
  extrairModalidades,
  extrairValorInscricao,
  gerarExternalKey,
  getMinActiveDateISO,
  isTorneioVigenteD1,
  normalizarDataISO,
  normalizarTextoComparacao,
  normalizarUFEstrita,
  normalizarUrlSegura,
  pareceTorneioEsportivo,
  stripHtml,
  temLocalizacaoReal,
} from '../normalizer.js';
import type { TorneioNormalizado } from '../types.js';

const SYMPLA_QUERIES = [
  'beach+tennis',
  'beachtennis',
  'torneio+beach+tennis',
  'open+beach+tennis',
  'circuito+beach+tennis',
  'beach+tennis+sao+paulo',
  'copa+beach+tennis',
  'etapa+beach+tennis',
  'padel',
  'torneio+padel',
  'open+padel',
  'pickleball',
  'torneio+de+tenis',
  'open+tenis',
  'campeonato+tenis',
  'beach+tenis',
  'tenis+de+praia',
  'campeonato+beach+tennis',
  'open+de+tenis',
  'circuito+de+tenis',
  'torneio+pickleball',
  'open+pickleball',
  'copa+padel',
  'circuito+padel',
  'beach+tennis+fortaleza',
  'beach+tennis+florianopolis',
  'beach+tennis+rio+de+janeiro',
  'beach+tennis+salvador',
  'beach+tennis+curitiba',
  'beach+tennis+recife',
];

const USER_AGENT = 'Mozilla/5.0 (compatible; HubDasRaquetesBot/1.0; +https://github.com/aleboica/hubdasraquetes)';

interface SymplaEventHydration {
  id?: number | string;
  name?: string;
  startDate?: string;
  endDate?: string;
  detail?: string;
  newUrl?: string;
  published?: boolean;
  cancelled?: boolean;
  visible?: boolean;
  isClosed?: boolean;
  privateEvent?: boolean;
  images?: {
    logoLarge?: string;
    logoUrl?: string;
  };
  eventsAddress?: {
    name?: string;
    address?: string;
    city?: string;
    state?: string;
    country?: string;
  };
}

async function fetchText(url: string, timeoutMs = 10000): Promise<string | null> {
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

function extrairLinksCandidatos(html: string): string[] {
  const regex = /https:\/\/www\.sympla\.com\.br\/evento\/[a-z0-9-]+\/\d+/gi;
  const encontrados = html.match(regex) ?? [];
  const filtrados: string[] = [];

  for (const rawUrl of new Set(encontrados)) {
    const slug = normalizarTextoComparacao(rawUrl);
    if (slug.includes('tenis-de-mesa') || slug.includes('ping-pong') || slug.includes('recovery')) {
      continue;
    }
    if (
      slug.includes('beach-tennis') ||
      slug.includes('beach-tenis') ||
      slug.includes('beachtennis') ||
      slug.includes('padel') ||
      slug.includes('pickleball') ||
      slug.includes('torneio-de-tenis') ||
      slug.includes('aberto-de-tenis') ||
      slug.includes('tennis-open') ||
      slug.includes('open-de-tenis') ||
      slug.includes('circuito-de-tenis') ||
      slug.includes('copa-de-tenis') ||
      slug.includes('campeonato-de-tenis')
    ) {
      filtrados.push(rawUrl);
    }
  }

  return filtrados;
}

export function parseSymplaEventHtml(html: string, fallbackUrl: string): TorneioNormalizado | null {
  const nextMatch = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
  if (!nextMatch) return null;

  let ev: SymplaEventHydration | undefined;
  try {
    const parsed = JSON.parse(nextMatch[1]) as {
      props?: {
        pageProps?: {
          hydrationData?: {
            eventHydration?: {
              event?: SymplaEventHydration;
            };
          };
        };
      };
    };
    ev = parsed?.props?.pageProps?.hydrationData?.eventHydration?.event;
  } catch {
    return null;
  }

  if (!ev || !ev.name || !ev.id) return null;
  if (ev.cancelled || ev.isClosed || ev.privateEvent || ev.published === false || ev.visible === false) {
    return null;
  }

  const descricaoLimpa = ev.detail ? stripHtml(ev.detail) : '';
  const esporte = classificarEsporte(ev.name, descricaoLimpa);
  if (!esporte) return null;
  if (!pareceTorneioEsportivo(ev.name, descricaoLimpa)) return null;

  const dataInicio = normalizarDataISO(ev.startDate);
  if (!dataInicio) return null;
  const dataFim = normalizarDataISO(ev.endDate) ?? dataInicio;

  const minDateD1 = getMinActiveDateISO();
  if (!isTorneioVigenteD1(dataInicio, dataFim, minDateD1)) return null;

  const addr = ev.eventsAddress;
  if (addr?.country && !normalizarTextoComparacao(addr.country).includes('brasil')) {
    return null;
  }

  // Busca aprofundada: endereço estruturado, depois texto do endereço/nome
  // do local/descrição. Sem cidade/UF reais, não entra (antes: São Paulo/SP).
  let cidade = addr?.city?.trim() || '';
  let estado = normalizarUFEstrita(addr?.state) ?? '';
  if (!temLocalizacaoReal(cidade, estado)) {
    const aprofundada = extrairCidadeUfTexto(
      [addr?.address, addr?.name, descricaoLimpa].filter(Boolean).join(' · ')
    );
    if (aprofundada) ({ cidade, estado } = aprofundada);
  }
  if (!temLocalizacaoReal(cidade, estado)) return null;
  const localNome = addr?.name?.trim() || `${cidade} - ${estado}`;
  const endereco = addr?.address?.replace(/,\s*$/, '').trim() || null;
  const linkSeguro = normalizarUrlSegura(ev.newUrl || fallbackUrl);
  if (!linkSeguro) return null;

  const imagem = normalizarUrlSegura(ev.images?.logoLarge || ev.images?.logoUrl);
  const resumoDescricao =
    descricaoLimpa.length > 520 ? `${descricaoLimpa.slice(0, 517).trim()}...` : descricaoLimpa || null;

  return {
    external_key: gerarExternalKey('sympla', String(ev.id)),
    titulo: ev.name.trim(),
    esporte,
    data_inicio: dataInicio,
    data_fim: dataFim,
    prazo_inscricao: null,
    cidade,
    estado,
    local_nome: localNome,
    endereco,
    categorias: extrairCategorias(`${ev.name} ${descricaoLimpa}`, { semPadrao: true }),
    modalidades: extrairModalidades(`${ev.name} ${descricaoLimpa}`, esporte, { semPadrao: true }),
    plataforma_origem: 'Sympla',
    link_inscricao: linkSeguro,
    valor_inscricao: extrairValorInscricao(descricaoLimpa),
    premiacao: /premia[çc][ãa]o|trof[ée]u|medalha/i.test(descricaoLimpa)
      ? 'Premiação e/ou kit conforme regulamento na Sympla'
      : null,
    descricao: resumoDescricao,
    imagem_url: imagem,
  };
}

export async function coletarTorneiosSympla(maxEventos = 24): Promise<{
  itens: TorneioNormalizado[];
  detalhes: string;
}> {
  const linksSet = new Set<string>();

  await Promise.all(
    SYMPLA_QUERIES.map(async (q) => {
      const html = await fetchText(`https://www.sympla.com.br/eventos?s=${q}`, 10000);
      if (!html) return;
      for (const link of extrairLinksCandidatos(html)) {
        linksSet.add(link);
      }
    })
  );

  const candidatos = Array.from(linksSet).slice(0, maxEventos);
  const itens: TorneioNormalizado[] = [];

  // Lotes pequenos de 4 para ser educado com o servidor de origem
  for (let i = 0; i < candidatos.length; i += 4) {
    const lote = candidatos.slice(i, i + 4);
    const resultados = await Promise.all(
      lote.map(async (url) => {
        const html = await fetchText(url, 10000);
        if (!html) return null;
        return parseSymplaEventHtml(html, url);
      })
    );
    for (const item of resultados) {
      if (item) itens.push(item);
    }
  }

  return {
    itens,
    detalhes: `${candidatos.length} links públicos analisados; ${itens.length} torneios válidos de raquete extraídos.`,
  };
}
