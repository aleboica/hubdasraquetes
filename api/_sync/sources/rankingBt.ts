import {
  detectarPlataforma,
  extrairCidadeUfTexto,
  gerarExternalKey,
  getMinActiveDateISO,
  normalizarUrlSegura,
  stripHtml,
  temLocalizacaoReal,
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

        const h1Match = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);
        const titleTag = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
        const titulo =
          (h1Match ? stripHtml(h1Match[1]) : '') ||
          (titleTag ? stripHtml(titleTag[1]).split(' - ')[0].trim() : '');
        if (!titulo) return null;

        const descMeta = html.match(
          /<meta\s+name="description"\s+content="([^"]*)"/i
        );
        const descText = descMeta ? stripHtml(descMeta[1]) : '';
        const cidadeMatch = descText.match(/realizado em\s+([A-ZÀ-Úa-zà-ú\s]+?)(?:\s*[-/]\s*([A-Z]{2}))?(?:\.|,|$)/i);
        let cidade = cidadeMatch ? cidadeMatch[1].trim() : '';
        let estado = cidadeMatch?.[2]?.toUpperCase() ?? '';
        // Busca aprofundada: meta description, depois texto inteiro da página.
        // Sem cidade/UF explícitos em lugar confiável, não entra por chute.
        if (!temLocalizacaoReal(cidade, estado)) {
          const aprofundada = extrairCidadeUfTexto(`${descText} ${stripHtml(html)}`);
          if (aprofundada) ({ cidade, estado } = aprofundada);
        }
        if (!temLocalizacaoReal(cidade, estado)) return null;

        // Procura data final "DD de <mês> de YYYY – DD de <mês> de YYYY"
        const txt = stripHtml(html);
        let dataFim = dataSlug;
        const rangePt = txt.match(
          /(\d{1,2})\s+de\s+([a-zç]+)\s+de\s+(\d{4})\s*[–-]\s*(\d{1,2})\s+de\s+([a-zç]+)\s+de\s+(\d{4})/i
        );
        if (rangePt) {
          const mf = MESES_PT[rangePt[5].toLowerCase()];
          if (mf) {
            dataFim = `${rangePt[6]}-${mf}-${rangePt[4].padStart(2, '0')}`;
          }
        }

        // Procura link direto para a página pública do torneio (nunca raiz/login)
        const extMatch = html.match(
          /https?:\/\/(?:www\.)?(?:letzplay\.me\/[a-z0-9_-]+\/tourneys\/\d+|oticketplay\.com\.br\/events\/[^"'\s<>\\]+|sympla\.com\.br\/evento\/[^"'\s<>\\]+)/i
        );
        const linkInscricao = normalizarUrlSegura(extMatch ? extMatch[0] : url) ?? url;
        const plataforma = detectarPlataforma(linkInscricao);

        return {
          external_key: gerarExternalKey('rankingbt', slug),
          titulo,
          esporte: 'Beach Tennis' as const,
          data_inicio: dataSlug,
          data_fim: dataFim,
          prazo_inscricao: null,
          cidade,
          estado,
          local_nome: `${cidade} - ${estado}`,
          endereco: null,
          categorias: [],
          modalidades: [],
          plataforma_origem: plataforma === 'Site Oficial' ? 'Ranking BT' : plataforma,
          link_inscricao: linkInscricao,
          valor_inscricao: null,
          premiacao: null,
          descricao: descText || 'Etapa oficial homologada no Ranking BT.',
          imagem_url: null,
        } satisfies TorneioNormalizado;
      })
    );

    for (const p of pages) {
      if (p) itens.push(p);
    }
  }

  return {
    itens,
    detalhes: `${futuros.length} torneios futuros no Ranking BT analisados; ${itens.length} extraídos (com links diretos LetzPlay quando disponíveis).`,
  };
}
