import {
  cidadeRealValida,
  classificarEsporte,
  extrairCategorias,
  extrairCidadeUfDeTexto,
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
  temLocalizacaoEData,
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
  slug?: string;
  startDate?: string;
  endDate?: string;
  startDateMultiFormat?: { ISO8601?: string; default?: string; ptBR?: string };
  endDateMultiFormat?: { ISO8601?: string; default?: string; ptBR?: string };
  detail?: string;
  strippedDetail?: string;
  newUrl?: string;
  published?: boolean;
  cancelled?: boolean;
  visible?: boolean;
  isClosed?: boolean;
  privateEvent?: boolean;
  eventType?: string;
  onlineInfo?: unknown;
  images?: {
    logoLarge?: string;
    logoUrl?: string;
  };
  eventsAddress?: {
    name?: string;
    address?: string;
    addressNum?: string;
    addressAlt?: string;
    neighborhood?: string;
    city?: string;
    state?: string;
    zipCode?: string;
    country?: string;
  } | null;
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

// Primeira palavra que denuncia nome de arena/venue, não de cidade
// (ex.: "Arena Sunset - SP" extraído de um endereço não é cidade).
// "Praia" fica de fora: Praia Grande é cidade real.
const PRIMEIRA_PALAVRA_VENUE = new Set([
  'arena', 'clube', 'hotel', 'complexo', 'quadra', 'quadras', 'academia',
  'shopping', 'condominio', 'resort', 'escola', 'instituto', 'centro',
  'open', 'torneio', 'copa', 'circuito', 'etapa', 'campeonato', 'beach',
  'tennis', 'ginasio', 'estadio', 'parque', 'sitio', 'chacara', 'fazenda',
]);

function cidadePlausivel(cidade: string | null | undefined): cidade is string {
  if (!cidade || !cidadeRealValida(cidade)) return false;
  const norm = normalizarTextoComparacao(cidade).trim();
  if (/\d/.test(norm)) return false;
  const primeira = norm.split(/\s+/)[0];
  return !PRIMEIRA_PALAVRA_VENUE.has(primeira);
}

function tituloCaso(cidade: string): string {
  // Título/slug da Sympla vem em caixa alta ("PRAIA GRANDE"); normaliza a caixa.
  if (cidade !== cidade.toUpperCase()) return cidade;
  return cidade
    .toLowerCase()
    .replace(/(^|\s)([a-zà-ú])/g, (_m, sep: string, letra: string) => sep + letra.toUpperCase())
    .replace(/\b(De|Do|Da|Dos|Das|E)\b/g, (m) => m.toLowerCase());
}

/** Par cidade/UF de um texto livre, rejeitando nome de arena disfarçado de cidade. */
function parCidadeUf(texto: string | null | undefined): { cidade: string; estado: string } | null {
  const par = extrairCidadeUfDeTexto(texto);
  if (!par || !cidadePlausivel(par.cidade)) return null;
  return { cidade: tituloCaso(par.cidade.trim()), estado: par.estado };
}

/** JSON-LD de evento, quando a página traz (location.address / startDate). */
interface JsonLdEvento {
  cidade?: string;
  estado?: string;
  localNome?: string;
  dataInicio?: string;
  dataFim?: string;
}

function extrairJsonLd(html: string): JsonLdEvento {
  const out: JsonLdEvento = {};
  const scripts = html.matchAll(/<script[^>]+type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/gi);
  for (const m of scripts) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(m[1]);
    } catch {
      continue;
    }
    const nos = Array.isArray(parsed) ? parsed : [parsed];
    for (const no of nos) {
      if (!no || typeof no !== 'object') continue;
      const ev = no as Record<string, unknown>;
      const loc = (ev.location ?? {}) as Record<string, unknown>;
      const addr = (loc.address ?? {}) as Record<string, unknown>;
      if (typeof addr.addressLocality === 'string') out.cidade = addr.addressLocality;
      if (typeof addr.addressRegion === 'string') out.estado = addr.addressRegion;
      if (typeof loc.name === 'string') out.localNome = loc.name;
      if (typeof ev.startDate === 'string') out.dataInicio = ev.startDate;
      if (typeof ev.endDate === 'string') out.dataFim = ev.endDate;
    }
  }
  return out;
}

/**
 * Localização do evento Sympla procurando em TODOS os lugares confiáveis,
 * nesta ordem: eventsAddress.city/state; par "Cidade - UF" no endereço
 * completo, no complemento, no nome do local, no título e na descrição;
 * JSON-LD; cidade da meta description ("... em <Cidade> dia DD/MM") combinada
 * com UF explícita de outro campo; slug no padrão "...-em-<cidade>-<uf>".
 * Sem cidade real + UF válida ao fim da busca: null (o torneio é descartado,
 * nunca entra como São Paulo/SP padrão).
 */
function resolverLocalizacaoSympla(
  ev: SymplaEventHydration,
  html: string,
  descricaoLimpa: string
): { cidade: string; estado: string; localNome: string | null } | null {
  const addr = ev.eventsAddress ?? undefined;
  const cidadeCampo = addr?.city?.trim();
  const estadoCampo = normalizarUFEstrita(addr?.state);
  const localNome = addr?.name?.trim() || null;

  if (cidadePlausivel(cidadeCampo) && estadoCampo) {
    return { cidade: tituloCaso(cidadeCampo), estado: estadoCampo, localNome };
  }

  const metaDesc = html.match(/<meta[^>]+name="description"[^>]+content="([^"]*)"/i)?.[1] ?? '';
  const jsonLd = extrairJsonLd(html);

  const textosPar: (string | null | undefined)[] = [
    addr?.address,
    addr?.addressAlt,
    addr?.name,
    ev.name,
    metaDesc,
    descricaoLimpa.slice(0, 1200),
  ];
  const pares = textosPar
    .map((t) => parCidadeUf(t))
    .filter((p): p is { cidade: string; estado: string } => p !== null);

  // Cidade conhecida do campo estruturado: só aceita par que confirme a
  // mesma cidade (a UF vem dele); par de outra cidade não sobrescreve.
  if (cidadePlausivel(cidadeCampo)) {
    const confirma = pares.find(
      (p) => normalizarTextoComparacao(p.cidade) === normalizarTextoComparacao(cidadeCampo)
    );
    if (confirma) return { cidade: tituloCaso(cidadeCampo), estado: confirma.estado, localNome };
    if (normalizarUFEstrita(jsonLd.estado) &&
        jsonLd.cidade &&
        normalizarTextoComparacao(jsonLd.cidade) === normalizarTextoComparacao(cidadeCampo)) {
      return { cidade: tituloCaso(cidadeCampo), estado: normalizarUFEstrita(jsonLd.estado)!, localNome };
    }
    return null;
  }

  if (pares.length > 0) {
    return { cidade: pares[0].cidade, estado: pares[0].estado, localNome };
  }

  if (cidadePlausivel(jsonLd.cidade?.trim()) && normalizarUFEstrita(jsonLd.estado)) {
    return {
      cidade: tituloCaso(jsonLd.cidade!.trim()),
      estado: normalizarUFEstrita(jsonLd.estado)!,
      localNome: localNome || jsonLd.localNome?.trim() || null,
    };
  }

  // Meta description da Sympla: "Compre ingressos para <título> em <Cidade> dia DD/MM."
  const cidadeMeta = stripHtml(metaDesc).match(/\bem\s+([A-ZÀ-Ú][A-Za-zÀ-ú'.]+(?:\s+(?:de|do|da|dos|das|e)\s+[A-ZÀ-Ú][A-Za-zÀ-ú'.]+|\s+[A-ZÀ-Ú][A-Za-zÀ-ú'.]+){0,3})\s+dia\s+\d{2}\/\d{2}/)?.[1];
  if (cidadePlausivel(cidadeMeta) && estadoCampo) {
    return { cidade: tituloCaso(cidadeMeta.trim()), estado: estadoCampo, localNome };
  }

  // Slug só no padrão inequívoco "...-em-<cidade>-<uf>" no fim.
  const slug = (ev.slug || '').toLowerCase();
  const slugMatch = slug.match(/-em-([a-z0-9]+(?:-[a-z0-9]+)*)-([a-z]{2})$/);
  if (slugMatch && normalizarUFEstrita(slugMatch[2])) {
    const cidadeSlug = tituloCaso(slugMatch[1].replace(/-/g, ' ').toUpperCase());
    if (cidadePlausivel(cidadeSlug)) {
      return { cidade: cidadeSlug, estado: normalizarUFEstrita(slugMatch[2])!, localNome };
    }
  }

  return null;
}

export function parseSymplaEventHtml(
  html: string,
  fallbackUrl: string,
  minDateD1 = getMinActiveDateISO()
): TorneioNormalizado | null {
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
  // Evento online não tem cidade: fora (localização é vital).
  if (ev.onlineInfo || (ev.eventType && /online/i.test(ev.eventType))) return null;

  const descricaoLimpa = ev.detail ? stripHtml(ev.detail) : (ev.strippedDetail ?? '').trim();
  const esporte = classificarEsporte(ev.name, descricaoLimpa);
  if (!esporte) return null;
  if (!pareceTorneioEsportivo(ev.name, descricaoLimpa)) return null;

  const jsonLd = extrairJsonLd(html);
  const dataInicio =
    normalizarDataISO(ev.startDate) ??
    normalizarDataISO(ev.startDateMultiFormat?.ISO8601) ??
    normalizarDataISO(ev.startDateMultiFormat?.default) ??
    normalizarDataISO(jsonLd.dataInicio);
  if (!dataInicio) return null;
  const dataFim =
    normalizarDataISO(ev.endDate) ??
    normalizarDataISO(ev.endDateMultiFormat?.ISO8601) ??
    normalizarDataISO(jsonLd.dataFim) ??
    dataInicio;

  if (!isTorneioVigenteD1(dataInicio, dataFim, minDateD1)) return null;

  const addr = ev.eventsAddress ?? undefined;
  if (addr?.country && !normalizarTextoComparacao(addr.country).includes('brasil')) {
    return null;
  }

  const local = resolverLocalizacaoSympla(ev, html, descricaoLimpa);
  if (!local || !temLocalizacaoEData({ cidade: local.cidade, estado: local.estado, data_inicio: dataInicio })) {
    return null;
  }
  const { cidade, estado } = local;
  const localNome = local.localNome || `${cidade} - ${estado}`;

  // Endereço completo com o que a fonte afirma: rua, número, bairro, CEP.
  const partesEndereco: string[] = [];
  const rua = addr?.address?.replace(/,\s*$/, '').trim();
  if (rua) partesEndereco.push(rua);
  const numero = addr?.addressNum?.trim();
  if (numero && rua && !normalizarTextoComparacao(rua).includes(normalizarTextoComparacao(numero))) {
    partesEndereco.push(numero);
  }
  const bairro = addr?.neighborhood?.trim();
  if (bairro && !partesEndereco.some((p) => normalizarTextoComparacao(p).includes(normalizarTextoComparacao(bairro)))) {
    partesEndereco.push(bairro);
  }
  const cep = addr?.zipCode?.trim();
  if (cep && !partesEndereco.some((p) => p.includes(cep))) partesEndereco.push(`CEP ${cep}`);
  const endereco = partesEndereco.length > 0 ? partesEndereco.join(', ') : null;

  const linkSeguro = normalizarUrlSegura(ev.newUrl || fallbackUrl);
  if (!linkSeguro) return null;

  const imagem = normalizarUrlSegura(ev.images?.logoLarge || ev.images?.logoUrl);
  const resumoDescricao =
    descricaoLimpa.length > 520 ? `${descricaoLimpa.slice(0, 517).trim()}...` : descricaoLimpa || null;
  const categorias = extrairCategorias(`${ev.name} ${descricaoLimpa}`, { semPadrao: true });
  const modalidades = extrairModalidades(`${ev.name} ${descricaoLimpa}`, esporte, { semPadrao: true });

  return {
    external_key: gerarExternalKey('sympla', String(ev.id)),
    titulo: ev.name.trim(),
    esporte,
    data_inicio: dataInicio,
    data_fim: dataFim,
    // A Sympla não expõe prazo de inscrição no payload público: null,
    // nunca a data de início disfarçada de prazo.
    prazo_inscricao: null,
    cidade,
    estado,
    local_nome: localNome,
    endereco,
    categorias,
    modalidades,
    plataforma_origem: 'Sympla',
    link_inscricao: linkSeguro,
    valor_inscricao: extrairValorInscricao(descricaoLimpa),
    premiacao: /premia[çc][ãa]o|trof[ée]u|medalha/i.test(descricaoLimpa)
      ? 'Premiação e/ou kit conforme regulamento na Sympla'
      : null,
    descricao: resumoDescricao,
    imagem_url: imagem,
    campos_explicitos: {
      estado: true,
      local_nome: Boolean(local.localNome),
      categorias: categorias.length > 0,
      modalidades: modalidades.length > 0,
    },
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
    detalhes: `${candidatos.length} links públicos analisados; ${itens.length} torneios válidos de raquete com cidade/UF e data extraídos (sem localização real, o evento é descartado).`,
  };
}
