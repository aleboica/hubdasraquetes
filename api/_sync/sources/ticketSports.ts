import {
  classificarEsporte,
  extrairCategorias,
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
} from '../normalizer.js';
import type { TorneioNormalizado } from '../types.js';

const USER_AGENT =
  'Mozilla/5.0 (compatible; HubDasRaquetesBot/1.0; +https://github.com/aleboica/hubdasraquetes)';

const QUERIES_TICKET_SPORTS = ['beach+tennis', 'padel', 'pickleball', 'tenis'];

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

function extrairLinksTicketSports(html: string): string[] {
  const matches =
    html.match(/https?:\/\/(?:www\.)?ticketsports\.com\.br\/e\/[a-z0-9-]+-\d+/gi) ?? [];
  const relMatches = Array.from(html.matchAll(/href=["'](\/e\/[a-z0-9-]+-\d+)["']/gi)).map(
    (m) => `https://www.ticketsports.com.br${m[1]}`
  );
  const todos = Array.from(new Set([...matches, ...relMatches]));
  return todos.filter((u) => {
    const slug = normalizarTextoComparacao(u);
    if (slug.includes('tenis-de-mesa') || slug.includes('corrida') || slug.includes('ciclismo')) {
      return false;
    }
    return (
      slug.includes('beach') ||
      slug.includes('padel') ||
      slug.includes('pickleball') ||
      slug.includes('tenis') ||
      slug.includes('tennis')
    );
  });
}

export function parseEventoTicketSportsHtml(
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

  let titulo = meta('og:title') || meta('twitter:title');
  let descricao = meta('og:description') || meta('description');
  let imagem = normalizarUrlSegura(meta('og:image') || meta('twitter:image'));
  let dataInicio: string | null = null;
  let dataFim: string | null = null;
  let cidade = '';
  let estado = '';
  let localNome = '';

  const scripts = html.matchAll(
    /<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi
  );
  for (const s of scripts) {
    try {
      const parsed = JSON.parse(s[1].trim()) as Record<string, unknown>;
      const tipo = String(parsed['@type'] ?? '').toLowerCase();
      if (!tipo.includes('event')) continue;
      if (typeof parsed.name === 'string') titulo = stripHtml(parsed.name);
      if (typeof parsed.description === 'string') descricao = stripHtml(parsed.description);
      if (typeof parsed.startDate === 'string') dataInicio = normalizarDataISO(parsed.startDate);
      if (typeof parsed.endDate === 'string') dataFim = normalizarDataISO(parsed.endDate);
      if (typeof parsed.image === 'string') imagem = normalizarUrlSegura(parsed.image) ?? imagem;
      if (parsed.location && typeof parsed.location === 'object') {
        const loc = parsed.location as Record<string, unknown>;
        if (typeof loc.name === 'string') localNome = stripHtml(loc.name);
        if (loc.address && typeof loc.address === 'object') {
          const addr = loc.address as Record<string, unknown>;
          if (typeof addr.addressLocality === 'string') cidade = stripHtml(addr.addressLocality);
          if (typeof addr.addressRegion === 'string') {
            estado = normalizarUFEstrita(addr.addressRegion) ?? '';
          }
        }
      }
    } catch {
      // ignora JSON-LD inválido
    }
  }

  if (!titulo) return null;
  const textoLimpo = stripHtml(html).slice(0, 5000);
  const esporte = classificarEsporte(titulo, descricao || textoLimpo.slice(0, 800));
  if (!esporte) return null;
  if (!pareceTorneioEsportivo(titulo, descricao)) return null;

  if (!dataInicio) {
    const dm = textoLimpo.match(/\b(\d{2})\/(\d{2})\/(202[6-9])\b/);
    if (dm) dataInicio = normalizarDataISO(`${dm[1]}/${dm[2]}/${dm[3]}`);
  }
  if (!dataInicio) return null;
  // Cidade/UF são essenciais: sem evidência na página, o torneio não entra
  // (nunca preencher São Paulo/SP por padrão).
  if (!cidade || !estado) return null;
  const dataFimFinal = dataFim ?? dataInicio;
  if (!isTorneioVigenteD1(dataInicio, dataFimFinal, minDateD1)) return null;

  const idMatch = url.match(/-(\d+)$/);
  const keyId = idMatch ? idMatch[1] : url;

  return {
    external_key: gerarExternalKey('ticket_sports', keyId),
    titulo: titulo.slice(0, 140),
    esporte,
    data_inicio: dataInicio,
    data_fim: dataFimFinal,
    prazo_inscricao: null,
    cidade,
    estado,
    local_nome: localNome,
    endereco: null,
    categorias: extrairCategorias(`${titulo} ${descricao}`, { semPadrao: true }),
    modalidades: extrairModalidades(`${titulo} ${descricao}`, esporte, { semPadrao: true }),
    plataforma_origem: 'Ticket Sports',
    source_platform: 'ticket_sports',
    source_url: url,
    source_external_id: keyId,
    ingestion_method: 'api_feed',
    verification_status: 'verified',
    link_inscricao: url,
    valor_inscricao: extrairValorInscricao(`${descricao} ${textoLimpo.slice(0, 1000)}`),
    premiacao: null,
    descricao: descricao ? descricao.slice(0, 500) : null,
    imagem_url: imagem,
  };
}

export async function coletarTorneiosTicketSports(maxEventos = 20): Promise<{
  itens: TorneioNormalizado[];
  detalhes: string;
  permitirZero?: boolean;
}> {
  const minDateD1 = getMinActiveDateISO();
  const linksSet = new Set<string>();

  await Promise.all(
    QUERIES_TICKET_SPORTS.map(async (q) => {
      const html = await fetchHtml(
        `https://www.ticketsports.com.br/Calendario/Todos-os-organizadores/Todos-os-estados/Todas-as-cidades/${q}/0,00/0,00/false/false`,
        9000
      );
      if (!html) return;
      for (const link of extrairLinksTicketSports(html)) {
        linksSet.add(link);
      }
    })
  );

  const candidatos = Array.from(linksSet).slice(0, maxEventos);
  const itens: TorneioNormalizado[] = [];

  for (let i = 0; i < candidatos.length; i += 4) {
    const lote = candidatos.slice(i, i + 4);
    const resultados = await Promise.all(
      lote.map(async (url) => {
        const html = await fetchHtml(url, 9000);
        if (!html) return null;
        return parseEventoTicketSportsHtml(html, url, minDateD1);
      })
    );
    for (const item of resultados) {
      if (item) itens.push(item);
    }
  }

  return {
    itens,
    permitirZero: true,
    detalhes: `${candidatos.length} links públicos da Ticket Sports analisados; ${itens.length} torneios D+1 extraídos.`,
  };
}
