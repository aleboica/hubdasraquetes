import {
  cidadeRealValida,
  detectarPlataforma,
  extrairCategorias,
  extrairCidadeUfDeTexto,
  extrairModalidades,
  gerarExternalKey,
  getMinActiveDateISO,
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

const MESES_PT: Record<string, string> = {
  janeiro: '01',
  fevereiro: '02',
  marco: '03',
  março: '03',
  abril: '04',
  maio: '05',
  junho: '06',
  julho: '07',
  agosto: '08',
  setembro: '09',
  outubro: '10',
  novembro: '11',
  dezembro: '12',
};

/**
 * O Ranking BT é o ranking regional da Baixada Santista e o modelo de dados
 * dele não tem campo de UF: a página afirma arena + cidade + data, nunca a
 * UF do torneio (o único "Santos, SP" da página é o endereço do próprio
 * Ranking BT no rodapé — usar isso daria a cidade errada para torneios de
 * Itanhaém, Guarujá etc.). Para cidade afirmada pela fonte que é município
 * da Baixada Santista (ou São Sebastião/Riviera de São Lourenço, que já
 * apareceram no calendário), a UF é SP por geografia, não por chute: é o
 * mesmo tipo de mapa cidade->UF que internacionais.ts/itfBeachTennis.ts já
 * usam. Cidade fora do mapa e sem UF explícita na página: descartado.
 */
const UF_POR_CIDADE_RANKING_BT: Record<string, string> = {
  santos: 'SP',
  'sao vicente': 'SP',
  guaruja: 'SP',
  'praia grande': 'SP',
  cubatao: 'SP',
  bertioga: 'SP',
  mongagua: 'SP',
  itanhaem: 'SP',
  peruibe: 'SP',
  'sao sebastiao': 'SP',
  'riviera de sao lourenco': 'SP',
};

async function fetchHtml(url: string, timeoutMs = 9000): Promise<string | null> {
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

interface TorneioEmbutidoRankingBt {
  nome?: string;
  data?: string;
  dataFim?: string;
  local?: string;
  cidade?: string;
  status?: string;
  linkLetzplay?: string;
  logoUrl?: string;
  informacoesAdicionais?: string;
}

/**
 * Objeto do torneio embutido no payload RSC da página:
 * {"nome":...,"data":"2027-01-22","local":"Arena Se7 LTDA",
 *  "cidade":"Itanhaém","data_fim":...,"link_letzplay":...,"slug":...}
 * É a fonte mais completa da página (arena, cidade, datas, link, logo).
 */
function extrairTorneioEmbutido(html: string, slug: string): TorneioEmbutidoRankingBt {
  const limpo = html.replace(/\\"/g, '"');
  const slugSemPrefixo = slug.replace(/^\/torneios\//, '');
  const idxSlug = limpo.indexOf(`"slug":"${slugSemPrefixo}"`);
  // Janela ao redor do objeto deste torneio (os campos vêm antes do slug).
  const janela =
    idxSlug >= 0
      ? limpo.slice(Math.max(0, idxSlug - 4000), idxSlug + 200)
      : limpo.slice(0, 20000);
  const campo = (chave: string): string | undefined => {
    const matches = Array.from(janela.matchAll(new RegExp(`"${chave}":"([^"]*)"`, 'g')));
    const valor = matches.length > 0 ? matches[matches.length - 1][1].trim() : '';
    return valor || undefined;
  };
  return {
    nome: campo('nome'),
    data: campo('data'),
    dataFim: campo('data_fim'),
    local: campo('local'),
    cidade: campo('cidade'),
    status: campo('status'),
    linkLetzplay: campo('link_letzplay'),
    logoUrl: campo('logo_url'),
    informacoesAdicionais: campo('informacoes_adicionais'),
  };
}

function parCidadeUf(texto: string | null | undefined): { cidade: string; estado: string } | null {
  const par = extrairCidadeUfDeTexto(texto);
  if (!par || !cidadeRealValida(par.cidade) || /\d/.test(par.cidade)) return null;
  const primeira = normalizarTextoComparacao(par.cidade).trim().split(/\s+/)[0];
  if (['arena', 'clube', 'hotel', 'complexo', 'quadra', 'open', 'torneio', 'copa'].includes(primeira)) {
    return null;
  }
  return { cidade: par.cidade.trim(), estado: par.estado };
}

/**
 * Página de torneio do Ranking BT. Localização procurada em todos os
 * lugares confiáveis, nesta ordem: objeto embutido (local/arena + cidade);
 * linha visível "<Arena> · <Cidade>"; meta description "realizado em
 * <Cidade> [- UF]"; par "Cidade - UF" em título/descrição/informações
 * adicionais. UF: explícita confirmando a cidade, ou mapa geográfico da
 * Baixada Santista para cidade afirmada pela fonte (ver comentário do
 * mapa). O rodapé ("Santos, SP", endereço do Ranking BT) nunca é usado.
 * Sem cidade real + UF + data ao fim da busca: null (descartado).
 */
export function parseRankingBtHtml(
  html: string,
  slug: string,
  dataSlug: string,
  minDateD1 = getMinActiveDateISO()
): TorneioNormalizado | null {
  const url = `https://www.rankingbt.com.br${slug}`;
  const embutido = extrairTorneioEmbutido(html, slug);
  if (embutido.status && /cancelad/i.test(embutido.status)) return null;

  const h1Match = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);
  const titleTag = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const titulo =
    embutido.nome ||
    (h1Match ? stripHtml(h1Match[1]) : '') ||
    (titleTag ? stripHtml(titleTag[1]).split(' - ')[0].trim() : '');
  if (!titulo) return null;

  const descMeta = html.match(/<meta\s+name="description"\s+content="([^"]*)"/i);
  const descText = descMeta ? stripHtml(descMeta[1]) : '';

  // Texto visível só até o rodapé: depois dele vem o endereço do próprio
  // Ranking BT ("Santos, SP"), que não é a localização do torneio.
  const txtCompleto = stripHtml(html);
  const corteRodape = txtCompleto.indexOf('Sistema oficial de ranking');
  const txt = corteRodape > 0 ? txtCompleto.slice(0, corteRodape) : txtCompleto;

  // --- Cidade e arena ---
  let cidade = cidadeRealValida(embutido.cidade) ? embutido.cidade!.trim() : '';
  let arena = embutido.local?.trim() || '';

  if (!cidade || !arena) {
    // Linha visível "<Arena> · <Cidade>" logo abaixo das datas.
    const linhaLocal = txt.match(/([A-ZÀ-Ú][^·<>]{1,60}?)\s+·\s+([A-ZÀ-Ú][A-Za-zÀ-ú'.]+(?:\s+(?:de|do|da|dos|das|e)\s+[A-ZÀ-Ú][A-Za-zÀ-ú'.]+|\s+[A-ZÀ-Ú][A-Za-zÀ-ú'.]+){0,3})(?:\s|$)/);
    if (linhaLocal) {
      if (!arena) arena = linhaLocal[1].trim();
      if (!cidade && cidadeRealValida(linhaLocal[2])) cidade = linhaLocal[2].trim();
    }
  }

  if (!cidade) {
    const realizadoEm = descText.match(
      /realizado em\s+([A-ZÀ-Úa-zà-ú\s'.]+?)(?:\s*[-/]\s*([A-Z]{2}))?(?:\.|,|$)/i
    );
    if (realizadoEm && cidadeRealValida(realizadoEm[1].trim())) {
      cidade = realizadoEm[1].trim();
    }
  }

  // --- UF ---
  let estado = '';
  const pares = [
    parCidadeUf(descText),
    parCidadeUf(titulo),
    parCidadeUf(embutido.informacoesAdicionais),
    parCidadeUf(arena),
  ].filter((p): p is { cidade: string; estado: string } => p !== null);

  if (cidade) {
    const confirma = pares.find(
      (p) => normalizarTextoComparacao(p.cidade) === normalizarTextoComparacao(cidade)
    );
    if (confirma) estado = confirma.estado;
  } else if (pares.length > 0) {
    cidade = pares[0].cidade;
    estado = pares[0].estado;
  }

  if (cidade && !estado) {
    // Cidade afirmada pela fonte + escopo regional afirmado pela página
    // ("Beach Tennis Baixada Santista"): UF pelo mapa geográfico.
    const escopoBaixada = /baixada santista/i.test(txtCompleto);
    const ufMapa = UF_POR_CIDADE_RANKING_BT[normalizarTextoComparacao(cidade).trim()];
    if (escopoBaixada && ufMapa) estado = ufMapa;
  }

  // --- Datas ---
  const dataInicio = normalizarDataISO(embutido.data) ?? normalizarDataISO(dataSlug);
  if (!dataInicio || dataInicio < minDateD1) return null;

  let dataFim = normalizarDataISO(embutido.dataFim) ?? dataInicio;
  if (!embutido.dataFim) {
    const rangePt = txt.match(
      /(\d{1,2})\s+de\s+([a-zç]+)\s+de\s+(\d{4})\s*[–-]\s*(\d{1,2})\s+de\s+([a-zç]+)\s+de\s+(\d{4})/i
    );
    if (rangePt) {
      const mf = MESES_PT[rangePt[5].toLowerCase()];
      if (mf) dataFim = `${rangePt[6]}-${mf}-${rangePt[4].padStart(2, '0')}`;
    }
  }
  if (dataFim < dataInicio) dataFim = dataInicio;

  if (!temLocalizacaoEData({ cidade, estado, data_inicio: dataInicio })) return null;
  const estadoFinal = normalizarUFEstrita(estado)!;

  // --- Link de inscrição: embutido, depois link direto no HTML, depois a
  // própria página do Ranking BT (nunca raiz/login de outra plataforma).
  const extMatch = html.match(
    /https?:\/\/(?:www\.)?(?:letzplay\.me\/[a-z0-9_-]+\/tourneys\/\d+|oticketplay\.com\.br\/events\/[^"'\s<>\\]+|sympla\.com\.br\/evento\/[^"'\s<>\\]+)/i
  );
  const linkInscricao =
    normalizarUrlSegura(embutido.linkLetzplay) ??
    normalizarUrlSegura(extMatch ? extMatch[0] : url) ??
    url;
  const plataforma = detectarPlataforma(linkInscricao);
  const textoCategorias = `${titulo} ${embutido.informacoesAdicionais ?? ''}`;
  const categorias = extrairCategorias(textoCategorias, { semPadrao: true });
  const modalidades = extrairModalidades(textoCategorias, 'Beach Tennis', { semPadrao: true });

  return {
    external_key: gerarExternalKey('rankingbt', slug),
    titulo,
    esporte: 'Beach Tennis' as const,
    data_inicio: dataInicio,
    data_fim: dataFim,
    // A página não afirma prazo de inscrição: null, nunca inventado.
    prazo_inscricao: null,
    cidade,
    estado: estadoFinal,
    local_nome: arena || `${cidade} - ${estadoFinal}`,
    endereco: null,
    categorias,
    modalidades,
    plataforma_origem: plataforma === 'Site Oficial' ? 'Ranking BT' : plataforma,
    link_inscricao: linkInscricao,
    valor_inscricao: null,
    premiacao: null,
    descricao: descText || embutido.informacoesAdicionais || 'Etapa oficial homologada no Ranking BT.',
    imagem_url: normalizarUrlSegura(embutido.logoUrl),
    campos_explicitos: {
      estado: true,
      local_nome: Boolean(arena),
      categorias: categorias.length > 0,
      modalidades: modalidades.length > 0,
    },
  };
}

export async function coletarTorneiosRankingBt(): Promise<{
  itens: TorneioNormalizado[];
  detalhes: string;
}> {
  const minDateD1 = getMinActiveDateISO();
  const listHtml = await fetchHtml('https://www.rankingbt.com.br/torneios', 10000);
  if (!listHtml) {
    return { itens: [], detalhes: 'Não foi possível acessar rankingbt.com.br/torneios.' };
  }

  // Filtra apenas slugs com data futura no final (YYYY-MM-DD)
  const slugMatches = listHtml.match(/\/torneios\/[a-z0-9-]+-(\d{4}-\d{2}-\d{2})/gi) ?? [];
  const futuros: { slug: string; dataSlug: string }[] = [];
  const vistos = new Set<string>();

  for (const slug of slugMatches) {
    if (vistos.has(slug)) continue;
    vistos.add(slug);
    const dm = slug.match(/(\d{4}-\d{2}-\d{2})$/);
    if (!dm) continue;
    if (dm[1] >= minDateD1) {
      futuros.push({ slug, dataSlug: dm[1] });
    }
  }

  const itens: TorneioNormalizado[] = [];

  for (let i = 0; i < futuros.length; i += 4) {
    const lote = futuros.slice(i, i + 4);
    const pages = await Promise.all(
      lote.map(async ({ slug, dataSlug }) => {
        const url = `https://www.rankingbt.com.br${slug}`;
        const html = await fetchHtml(url, 9000);
        if (!html) return null;
        return parseRankingBtHtml(html, slug, dataSlug, minDateD1);
      })
    );

    for (const p of pages) {
      if (p) itens.push(p);
    }
  }

  const descartados = futuros.length - itens.length;
  return {
    itens,
    detalhes:
      `${futuros.length} torneios futuros no Ranking BT analisados; ${itens.length} extraídos com arena/cidade/UF e data` +
      (descartados > 0 ? `; ${descartados} descartados sem localização/data afirmadas na página` : '') +
      '.',
  };
}
