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

interface OTicketEvent {
  id?: number;
  name?: string;
  date?: string;
  end_date?: string;
  games_start_min?: string;
  games_end_max?: string;
  state?: string;
  city?: string;
  place?: string;
  address_number?: number | string | null;
  custom_url?: string;
  modality?: number;
  app_image?: string;
  producer_fantasy_name?: string;
  registration_end_max?: string;
}

async function fetchJson(url: string): Promise<OTicketEvent[]> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10000);
  try {
    const res = await fetch(url, {
      headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
      signal: controller.signal,
    });
    if (!res.ok) return [];
    const data = (await res.json()) as { result?: OTicketEvent[] };
    return Array.isArray(data.result) ? data.result : [];
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

async function fetchText(url: string): Promise<string | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10000);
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

// Primeira palavra que denuncia venue/endereço, não cidade
// (ex.: "Arena Sunset - SP" no campo place não é cidade).
const PRIMEIRA_PALAVRA_VENUE = new Set([
  'arena', 'clube', 'hotel', 'complexo', 'quadra', 'quadras', 'academia',
  'shopping', 'condominio', 'resort', 'escola', 'instituto', 'centro',
  'open', 'torneio', 'copa', 'circuito', 'etapa', 'campeonato', 'beach',
  'tennis', 'ginasio', 'estadio', 'parque', 'rua', 'avenida', 'av', 'estrada',
  'rodovia', 'praca', 'alameda', 'travessa',
]);

function cidadePlausivel(cidade: string | null | undefined): cidade is string {
  if (!cidade || !cidadeRealValida(cidade)) return false;
  const norm = normalizarTextoComparacao(cidade).trim();
  if (/\d/.test(norm)) return false;
  return !PRIMEIRA_PALAVRA_VENUE.has(norm.split(/\s+/)[0]);
}

function parCidadeUf(texto: string | null | undefined): { cidade: string; estado: string } | null {
  const par = extrairCidadeUfDeTexto(texto);
  if (!par || !cidadePlausivel(par.cidade)) return null;
  return { cidade: par.cidade.trim(), estado: par.estado };
}

/**
 * Página pública do evento no OTicket Play: a og:description afirma
 * "<dia da semana>, <dia> de <mês> em <Cidade>/<UF>" e o JSON-LD do evento
 * traz location.address. Só esses dois lugares (nada de varrer a página
 * inteira, que tem endereço da plataforma no rodapé).
 */
export function extrairLocalizacaoDetalheOTicket(
  html: string
): { cidade: string; estado: string } | null {
  const ogDesc =
    html.match(/<meta[^>]+property="og:description"[^>]+content="([^"]*)"/i)?.[1] ??
    html.match(/<meta[^>]+name="description"[^>]+content="([^"]*)"/i)?.[1] ??
    '';
  const parOg = parCidadeUf(stripHtml(ogDesc));
  if (parOg) return parOg;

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
      const loc = ((no as Record<string, unknown>).location ?? {}) as Record<string, unknown>;
      const addr = (loc.address ?? {}) as Record<string, unknown>;
      const cidade = typeof addr.addressLocality === 'string' ? addr.addressLocality.trim() : '';
      const estado = normalizarUFEstrita(
        typeof addr.addressRegion === 'string' ? addr.addressRegion : null
      );
      if (cidadePlausivel(cidade) && estado) return { cidade, estado };
    }
  }
  return null;
}

/**
 * Localização do evento procurando em todos os lugares confiáveis da API:
 * city/state estruturados; par "Cidade - UF" em place e no nome do evento;
 * slug no padrão "...-em-<cidade>-<uf>"; e, por último, a página pública
 * do evento (og:description/JSON-LD), buscada só para quem ficou sem local.
 * Sem cidade real + UF válida: null e o torneio é descartado — nunca
 * entra como "Brasil"/SP padrão.
 */
function resolverLocalizacaoOTicket(
  ev: OTicketEvent,
  detalhe?: { cidade: string; estado: string } | null
): { cidade: string; estado: string } | null {
  const cidadeCampo = ev.city?.trim();
  const estadoCampo = normalizarUFEstrita(ev.state);

  if (cidadePlausivel(cidadeCampo) && estadoCampo) {
    return { cidade: cidadeCampo, estado: estadoCampo };
  }

  const pares = [parCidadeUf(ev.place), parCidadeUf(ev.name)].filter(
    (p): p is { cidade: string; estado: string } => p !== null
  );

  if (cidadePlausivel(cidadeCampo)) {
    const confirma = pares.find(
      (p) => normalizarTextoComparacao(p.cidade) === normalizarTextoComparacao(cidadeCampo)
    );
    if (confirma) return { cidade: cidadeCampo, estado: confirma.estado };
    if (detalhe && normalizarTextoComparacao(detalhe.cidade) === normalizarTextoComparacao(cidadeCampo)) {
      return { cidade: cidadeCampo, estado: detalhe.estado };
    }
    return null;
  }

  if (pares.length > 0) return pares[0];
  if (estadoCampo && detalhe) return detalhe;

  const slug = (ev.custom_url || '').toLowerCase();
  const slugMatch = slug.match(/-em-([a-z0-9]+(?:-[a-z0-9]+)*)-([a-z]{2})$/);
  if (slugMatch && normalizarUFEstrita(slugMatch[2])) {
    const cidadeSlug = slugMatch[1]
      .replace(/-/g, ' ')
      .replace(/(^|\s)([a-z])/g, (_m, sep: string, letra: string) => sep + letra.toUpperCase());
    if (cidadePlausivel(cidadeSlug)) {
      return { cidade: cidadeSlug, estado: normalizarUFEstrita(slugMatch[2])! };
    }
  }

  return detalhe ?? null;
}

/** place só vira arena/endereço quando é um nome de local de verdade. */
function localDoPlace(ev: OTicketEvent): { localNome: string | null; endereco: string | null } {
  const place = ev.place?.trim();
  if (!place || place === '.' || place.length < 3) return { localNome: null, endereco: null };
  // Frases de aviso ("O percurso oficial será divulgado em breve...") não são local.
  if (/divulgad|em breve|aguarde|a definir|a confirmar/i.test(place)) {
    return { localNome: null, endereco: null };
  }
  const numero = ev.address_number != null && String(ev.address_number).trim() !== ''
    ? String(ev.address_number).trim()
    : null;
  const endereco = numero && !place.includes(numero) ? `${place}, ${numero}` : place;
  return { localNome: place, endereco };
}

export function parseOTicketEvent(
  ev: OTicketEvent,
  minDateD1 = getMinActiveDateISO(),
  detalhe?: { cidade: string; estado: string } | null
): TorneioNormalizado | null {
  if (!ev.id || !ev.name) return null;
  const esporte = ev.modality === 2 ? (classificarEsporte(ev.name) ?? 'Beach Tennis') : classificarEsporte(ev.name);
  if (!esporte) return null;

  const dataInicio = normalizarDataISO(ev.date) ?? normalizarDataISO(ev.games_start_min);
  if (!dataInicio) return null;
  const dataFim = normalizarDataISO(ev.end_date) ?? normalizarDataISO(ev.games_end_max) ?? dataInicio;
  if (!isTorneioVigenteD1(dataInicio, dataFim, minDateD1)) return null;

  const local = resolverLocalizacaoOTicket(ev, detalhe);
  if (!local || !temLocalizacaoEData({ cidade: local.cidade, estado: local.estado, data_inicio: dataInicio })) {
    return null;
  }
  const { cidade, estado } = local;

  const link = ev.custom_url
    ? `https://oticketplay.com.br/event/${ev.custom_url}`
    : `https://oticketplay.com.br/events`;
  const imagem = ev.app_image
    ? normalizarUrlSegura(`https://img.oticketplay.com.br/unsafe/fit-in/1200x1200/${ev.app_image}`)
    : null;
  const { localNome, endereco } = localDoPlace(ev);
  const categorias = extrairCategorias(ev.name, { semPadrao: true });
  const modalidades = extrairModalidades(ev.name, esporte, { semPadrao: true });

  return {
    external_key: gerarExternalKey('oticketplay', String(ev.id)),
    titulo: ev.name.trim(),
    esporte,
    data_inicio: dataInicio,
    data_fim: dataFim,
    // Prazo só quando a API afirma (registration_end_max); sem ele, null.
    prazo_inscricao: normalizarDataISO(ev.registration_end_max),
    cidade,
    estado,
    local_nome: localNome || `${cidade} - ${estado}`,
    endereco,
    categorias,
    modalidades,
    plataforma_origem: 'OTicket Play',
    link_inscricao: link,
    valor_inscricao: null,
    premiacao: ev.producer_fantasy_name ? `Produção ${ev.producer_fantasy_name}` : null,
    descricao: `Etapa pública publicada no OTicket Play (${cidade} - ${estado}).`,
    imagem_url: imagem,
    campos_explicitos: {
      estado: true,
      local_nome: Boolean(localNome),
      categorias: categorias.length > 0,
      modalidades: modalidades.length > 0,
    },
  };
}

export async function coletarTorneiosOTicketPlay(): Promise<{
  itens: TorneioNormalizado[];
  detalhes: string;
  permitirZero?: boolean;
}> {
  const minDateD1 = getMinActiveDateISO();

  // modality=2 corresponde a Beach Tennis/Raquete no OTicket Play; consultamos também lista geral filtrando por raquete
  const [mod2, geral] = await Promise.all([
    fetchJson('https://api.oticketplay.com.br/events?modality=2&status=upcoming_and_ongoing&limit=200'),
    fetchJson('https://api.oticketplay.com.br/events?status=upcoming_and_ongoing&limit=200'),
  ]);

  const porChave = new Map<string, TorneioNormalizado>();
  const semLocalizacao: OTicketEvent[] = [];
  const candidatos = [...mod2, ...geral];
  const idsVistos = new Set<number>();

  for (const ev of candidatos) {
    if (!ev.id || idsVistos.has(ev.id)) continue;
    idsVistos.add(ev.id);
    const item = parseOTicketEvent(ev, minDateD1);
    if (item) {
      porChave.set(item.external_key, item);
    } else if (ev.custom_url && ev.name && (ev.modality === 2 || classificarEsporte(ev.name))) {
      // Pode ter caído só por falta de cidade/UF na API: a página pública
      // do evento afirma a localização na og:description/JSON-LD.
      const dataInicio = normalizarDataISO(ev.date) ?? normalizarDataISO(ev.games_start_min);
      if (dataInicio && isTorneioVigenteD1(dataInicio, null, minDateD1)) {
        semLocalizacao.push(ev);
      }
    }
  }

  // Resgate pela página de detalhe, em lotes pequenos, só para quem a API
  // deixou sem localização (hoje a API traz city/state em todos).
  let resgatados = 0;
  for (let i = 0; i < semLocalizacao.length; i += 4) {
    const lote = semLocalizacao.slice(i, i + 4);
    const resultados = await Promise.all(
      lote.map(async (ev) => {
        const html = await fetchText(`https://oticketplay.com.br/event/${ev.custom_url}`);
        if (!html) return null;
        return parseOTicketEvent(ev, minDateD1, extrairLocalizacaoDetalheOTicket(html));
      })
    );
    for (const item of resultados) {
      if (item && !porChave.has(item.external_key)) {
        porChave.set(item.external_key, item);
        resgatados += 1;
      }
    }
  }

  const itens = Array.from(porChave.values());
  // Diagnóstico 20/12/2026: API pública viva, mas modality=2 (raquete) está
  // vazia e a lista geral só tem corrida de rua — zero genuíno, não falha.
  // Se a API parar de responder (geral vazio), aí sim é alerta.
  const apiViva = geral.length > 0;
  return {
    itens,
    permitirZero: apiViva,
    detalhes:
      `${mod2.length} eventos em modality=2 e ${geral.length} gerais analisados na API do OTicket Play; ` +
      `${itens.length} torneios de raquete futuros com cidade/UF e data encontrados` +
      (resgatados > 0 ? ` (${resgatados} com localização resgatada da página do evento)` : '') +
      '.' +
      (itens.length === 0 && apiViva
        ? ' API respondendo, mas sem torneio de raquete futuro hoje (só corrida) — zero esperado, monitorado diariamente.'
        : ''),
  };
}
