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

// O calendario antigo (/Calendario/...) saiu do ar e devolve "Pagina nao
// encontrada"; o novo (/calendar/filters) carrega os eventos via /api/, que o
// robots.txt do site veda para robos. A descoberta fica como monitor honesto:
// le a pagina publica do calendario e extrai links /e/ se um dia eles vierem
// no HTML do servidor. A extracao de cidade/UF da pagina do evento (abaixo)
// e o que garante que todo evento alcancado entre com o local real.
const URL_CALENDARIO_TICKET_SPORTS = 'https://www.ticketsports.com.br/calendar/filters';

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
    html.match(/https?:\/\/(?:www\.)?ticketsports\.com\.br\/e\/[^"'\s]+-\d+/gi) ?? [];
  const relMatches = Array.from(html.matchAll(/href=["'](\/e\/[^"']+-\d+)["']/gi)).map(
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


const CIDADES_INVALIDAS = new Set(['brasil', 'brazil', 'sn', 's/n', 'sem numero', 'a definir']);

function cidadeValida(raw: string): string {
  const cidade = raw.split(/\s[–—-]\s/).pop()!.replace(/\s+/g, ' ').trim().replace(/^[\s\-:,]+|[\s\-:,]+$/g, '');
  if (cidade.length < 2 || cidade.length > 60) return '';
  if (/\d/.test(cidade)) return '';
  if (!/[A-Za-zÀ-ÿ]/.test(cidade)) return '';
  if (CIDADES_INVALIDAS.has(normalizarTextoComparacao(cidade))) return '';
  return cidade;
}

/**
 * O Ticket Sports nao preenche addressLocality/addressRegion no JSON-LD:
 * a cidade/UF vem dentro do texto do local, ex.:
 * "Competition (Unidade Paulista): R. Cincinato Braga, 520, São Paulo, SP, Brasil"
 * "Pajuçara: Avenida Doutor Antônio Gouveia, S/N, Maceió, AL, Brasil"
 * Tambem aparece na meta og:description, no mesmo formato, e as vezes
 * termina em CEP ou so na UF: "..., Águas da Prata, SP, 13890-001",
 * "Parque do Capivari, Louveira, SP", "SALVADOR/BA", "Manaus - AM".
 * So aceita com UF valida; sem evidencia em nenhum padrao, retorna null.
 */
export function extrairCidadeUFTicketSports(
  texto: string
): { cidade: string; estado: string } | null {
  if (!texto) return null;
  const padroes: RegExp[] = [
    /,\s*([^,]{2,60}?),\s*([A-Z]{2})\s*,\s*(?:Brasil|Brazil)\b/g,
    /,\s*([^,]{2,60}?),\s*([A-Z]{2})\s*,\s*\d{5}-?\d{3}\b/g,
    /,\s*([^,]{2,60}?),\s*([A-Z]{2})\s*$/g,
    /([^,:\/]{2,60}?)\s*\/\s*([A-Z]{2})\b/g,
    /([^,:\-]{2,60}?)\s+-\s+([A-Z]{2})\b/g,
    /([A-Za-zÀ-ÿ][^,:\-]{1,58}?)-([A-Z]{2})\b/g,
  ];
  for (const padrao of padroes) {
    let ultimo: { cidade: string; estado: string } | null = null;
    for (const m of texto.matchAll(padrao)) {
      const estado = normalizarUFEstrita(m[2]);
      const cidade = cidadeValida(m[1]);
      if (estado && cidade) ultimo = { cidade, estado };
    }
    if (ultimo) return ultimo;
  }
  return null;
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

  let endereco: string | null = null;
  const textosLocal: string[] = [];

  const scripts = html.matchAll(
    /<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi
  );
  for (const s of scripts) {
    try {
      const parsedRaw = JSON.parse(s[1].trim()) as Record<string, unknown>;
      const candidatos: Record<string, unknown>[] = [parsedRaw];
      if (Array.isArray(parsedRaw['@graph'])) {
        for (const item of parsedRaw['@graph']) {
          if (item && typeof item === 'object') candidatos.push(item as Record<string, unknown>);
        }
      }
      for (const parsed of candidatos) {
        const tipo = String(parsed['@type'] ?? '').toLowerCase();
        if (!tipo.includes('event')) continue;
        if (typeof parsed.name === 'string') titulo = stripHtml(parsed.name);
        if (typeof parsed.description === 'string') descricao = stripHtml(parsed.description);
        if (typeof parsed.startDate === 'string') dataInicio = normalizarDataISO(parsed.startDate);
        if (typeof parsed.endDate === 'string') dataFim = normalizarDataISO(parsed.endDate);
        if (typeof parsed.image === 'string') imagem = normalizarUrlSegura(parsed.image) ?? imagem;
        if (Array.isArray(parsed.image) && typeof parsed.image[0] === 'string') {
          imagem = normalizarUrlSegura(parsed.image[0]) ?? imagem;
        }
        const locais = Array.isArray(parsed.location) ? parsed.location : [parsed.location];
        for (const locRaw of locais) {
          if (typeof locRaw === 'string') {
            textosLocal.push(stripHtml(locRaw));
            continue;
          }
          if (!locRaw || typeof locRaw !== 'object') continue;
          const loc = locRaw as Record<string, unknown>;
          if (typeof loc.name === 'string') textosLocal.push(stripHtml(loc.name));
          if (typeof loc.address === 'string') textosLocal.push(stripHtml(loc.address));
          if (loc.address && typeof loc.address === 'object') {
            const addr = loc.address as Record<string, unknown>;
            if (typeof addr.name === 'string') textosLocal.push(stripHtml(addr.name));
            if (typeof addr.streetAddress === 'string') textosLocal.push(stripHtml(addr.streetAddress));
            if (typeof addr.addressLocality === 'string') cidade = stripHtml(addr.addressLocality);
            if (typeof addr.addressRegion === 'string') {
              estado = normalizarUFEstrita(addr.addressRegion) ?? '';
            }
          }
        }
      }
    } catch {
      // ignora JSON-LD inválido
    }
  }

  // Cidade/UF: primeiro os campos estruturados (quando existirem); depois o
  // texto do local do JSON-LD; por ultimo a meta description, que repete o
  // mesmo "Local: rua, Cidade, UF, Brasil". Nunca inventar.
  if (!cidade || !estado) {
    const fontes = [...textosLocal, meta('og:description'), meta('description')];
    for (const fonte of fontes) {
      const achado = extrairCidadeUFTicketSports(fonte);
      if (achado) {
        cidade = achado.cidade;
        estado = achado.estado;
        break;
      }
    }
  }
  // Nome do local e endereco a partir do texto "Local: rua, Cidade, UF, Brasil".
  const textoLocalPrincipal = textosLocal.find((t) => t.includes(':')) ?? textosLocal[0] ?? '';
  if (textoLocalPrincipal) {
    const idx = textoLocalPrincipal.indexOf(':');
    if (idx > 0 && idx < 80) {
      localNome = textoLocalPrincipal.slice(0, idx).trim();
      endereco = textoLocalPrincipal.slice(idx + 1).trim() || null;
    } else {
      localNome = textoLocalPrincipal;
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
    endereco,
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

  const htmlCalendario = await fetchHtml(URL_CALENDARIO_TICKET_SPORTS, 9000);
  if (htmlCalendario) {
    for (const link of extrairLinksTicketSports(htmlCalendario)) {
      linksSet.add(link);
    }
  }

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
