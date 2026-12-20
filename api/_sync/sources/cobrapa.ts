import {
  cidadeRealValida,
  extrairCategorias,
  extrairCidadeUfDeTexto,
  extrairModalidades,
  gerarExternalKey,
  getMinActiveDateISO,
  getTodayISO,
  isTorneioVigenteD1,
  normalizarTextoComparacao,
  normalizarUFEstrita,
  stripHtml,
  temLocalizacaoEData,
} from '../normalizer.js';
import type { TorneioNormalizado } from '../types.js';

const USER_AGENT =
  'Mozilla/5.0 (compatible; HubDasRaquetesBot/1.0; +https://github.com/aleboica/hubdasraquetes)';

const MESES_SLUG: Record<number, string> = {
  1: 'janeiro',
  2: 'fevereiro',
  3: 'marco',
  4: 'abril',
  5: 'maio',
  6: 'junho',
  7: 'julho',
  8: 'agosto',
  9: 'setembro',
  10: 'outubro',
  11: 'novembro',
  12: 'dezembro',
};

const MESES_ABREV: Record<string, string> = {
  JAN: '01',
  FEV: '02',
  MAR: '03',
  ABR: '04',
  MAI: '05',
  JUN: '06',
  JUL: '07',
  AGO: '08',
  SET: '09',
  OUT: '10',
  NOV: '11',
  DEZ: '12',
};

const MESES_NOME: Record<string, string> = {
  janeiro: '01',
  fevereiro: '02',
  marco: '03',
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
 * Cidades cujo nome, quando aparece literalmente no título/descrição/local
 * do card, identifica a cidade do torneio (a UF é a daquela cidade).
 * Federação/estado NÃO entram aqui: "Liga Gaúcha", "FPPr" e
 * "Sul-Mato-Grossense" dizem a federação, não a cidade — era isso que
 * jogava etapa de Dourados/Ponta Porã para "Brasil - PR"/Campo Grande.
 */
const CIDADE_CONHECIDA_UF: Record<string, { cidade: string; estado: string }> = {
  'ponta pora': { cidade: 'Ponta Porã', estado: 'MS' },
  'campo grande': { cidade: 'Campo Grande', estado: 'MS' },
  dourados: { cidade: 'Dourados', estado: 'MS' },
  'tres lagoas': { cidade: 'Três Lagoas', estado: 'MS' },
  curitiba: { cidade: 'Curitiba', estado: 'PR' },
  londrina: { cidade: 'Londrina', estado: 'PR' },
  maringa: { cidade: 'Maringá', estado: 'PR' },
  cascavel: { cidade: 'Cascavel', estado: 'PR' },
  'foz do iguacu': { cidade: 'Foz do Iguaçu', estado: 'PR' },
  'porto alegre': { cidade: 'Porto Alegre', estado: 'RS' },
  'caxias do sul': { cidade: 'Caxias do Sul', estado: 'RS' },
  pelotas: { cidade: 'Pelotas', estado: 'RS' },
  'passo fundo': { cidade: 'Passo Fundo', estado: 'RS' },
  florianopolis: { cidade: 'Florianópolis', estado: 'SC' },
  'balneario camboriu': { cidade: 'Balneário Camboriú', estado: 'SC' },
  joinville: { cidade: 'Joinville', estado: 'SC' },
  blumenau: { cidade: 'Blumenau', estado: 'SC' },
  chapeco: { cidade: 'Chapecó', estado: 'SC' },
  itajai: { cidade: 'Itajaí', estado: 'SC' },
  'sao paulo': { cidade: 'São Paulo', estado: 'SP' },
  campinas: { cidade: 'Campinas', estado: 'SP' },
  santos: { cidade: 'Santos', estado: 'SP' },
  'ribeirao preto': { cidade: 'Ribeirão Preto', estado: 'SP' },
  sorocaba: { cidade: 'Sorocaba', estado: 'SP' },
  'rio de janeiro': { cidade: 'Rio de Janeiro', estado: 'RJ' },
  niteroi: { cidade: 'Niterói', estado: 'RJ' },
  'belo horizonte': { cidade: 'Belo Horizonte', estado: 'MG' },
  uberlandia: { cidade: 'Uberlândia', estado: 'MG' },
  fortaleza: { cidade: 'Fortaleza', estado: 'CE' },
  salvador: { cidade: 'Salvador', estado: 'BA' },
  recife: { cidade: 'Recife', estado: 'PE' },
  natal: { cidade: 'Natal', estado: 'RN' },
  'joao pessoa': { cidade: 'João Pessoa', estado: 'PB' },
  maceio: { cidade: 'Maceió', estado: 'AL' },
  aracaju: { cidade: 'Aracaju', estado: 'SE' },
  vitoria: { cidade: 'Vitória', estado: 'ES' },
  goiania: { cidade: 'Goiânia', estado: 'GO' },
  brasilia: { cidade: 'Brasília', estado: 'DF' },
  cuiaba: { cidade: 'Cuiabá', estado: 'MT' },
  manaus: { cidade: 'Manaus', estado: 'AM' },
  belem: { cidade: 'Belém', estado: 'PA' },
  'sao luis': { cidade: 'São Luís', estado: 'MA' },
  teresina: { cidade: 'Teresina', estado: 'PI' },
  palmas: { cidade: 'Palmas', estado: 'TO' },
  'porto velho': { cidade: 'Porto Velho', estado: 'RO' },
  'rio branco': { cidade: 'Rio Branco', estado: 'AC' },
  macapa: { cidade: 'Macapá', estado: 'AP' },
  'boa vista': { cidade: 'Boa Vista', estado: 'RR' },
};

function cidadeConhecidaEmTexto(texto: string): { cidade: string; estado: string } | null {
  const norm = ` ${normalizarTextoComparacao(texto).replace(/[^a-z0-9]+/g, ' ')} `;
  const chaves = Object.keys(CIDADE_CONHECIDA_UF).sort((a, b) => b.length - a.length);
  for (const chave of chaves) {
    if (norm.includes(` ${chave} `)) return CIDADE_CONHECIDA_UF[chave];
  }
  return null;
}

/**
 * Procura cidade/UF em todos os textos confiáveis do card, nesta ordem:
 * 1) "Cidade - UF" / "Cidade/UF" explícito (título, descrição, local);
 * 2) slug da URL decodificado com UF explícita ("...-dourados-ms");
 * 3) nome de cidade conhecida citado literalmente.
 * Sem nada disso retorna null — nunca "Brasil"/"PR" de reserva.
 */
export function extrairCidadeUfCobrapa(textos: {
  titulo: string;
  descricao?: string;
  local?: string;
  link?: string;
}): { cidade: string; estado: string } | null {
  const combinado = [textos.titulo, textos.descricao ?? '', textos.local ?? '']
    .filter(Boolean)
    .join(' · ');

  const explicito = extrairCidadeUfDeTexto(combinado);
  if (explicito && cidadeRealValida(explicito.cidade)) {
    // "Drimo Sport Club - Dourados - MS": se a "cidade" capturada contém
    // nome de arena/clube, procura a última ocorrência válida.
    if (!/\b(arena|club|clube|padel|sports?|center|centre)\b/i.test(explicito.cidade)) {
      return explicito;
    }
    const todas = [
      ...combinado.matchAll(
        /([A-ZÀ-Ú][A-Za-zÀ-ú'.]+(?:\s+(?:de|do|da|dos|das|e)\s+[A-ZÀ-Ú][A-Za-zÀ-ú'.]+|\s+[A-ZÀ-Ú][A-Za-zÀ-ú'.]+){0,3})\s*[-–\/,]\s*([A-Z]{2})\b/g
      ),
    ];
    for (let i = todas.length - 1; i >= 0; i--) {
      const uf = normalizarUFEstrita(todas[i][2]);
      const cidade = todas[i][1].trim();
      if (uf && cidadeRealValida(cidade) && !/\b(arena|club|clube|padel|sports?)\b/i.test(cidade)) {
        return { cidade, estado: uf };
      }
    }
  }

  if (textos.link) {
    const slug = textos.link.split('/').pop()?.replace(/\.html$/i, '') ?? '';
    const slugTexto = slug.replace(/-/g, ' ');
    const conhecida = cidadeConhecidaEmTexto(slugTexto);
    if (conhecida) {
      const tokens = slugTexto.toLowerCase().split(/\s+/);
      if (tokens.includes(conhecida.estado.toLowerCase())) return conhecida;
    }
  }

  return cidadeConhecidaEmTexto(combinado);
}

/** Datas por extenso: "02 a 06 de Dezembro", "de 11 a 14 de março de 2027", "dia 5 de abril". */
export function extrairDatasExtensoCobrapa(
  texto: string,
  anoFallback: number
): { inicio: string; fim: string } | null {
  const norm = normalizarTextoComparacao(texto);
  const range = norm.match(
    /(\d{1,2})\s*(?:a|ate|-)\s*(\d{1,2})\s+de\s+(janeiro|fevereiro|marco|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro)(?:\s+de\s+(\d{4}))?/
  );
  if (range) {
    const mes = MESES_NOME[range[3]];
    const ano = range[4] ? Number(range[4]) : anoFallback;
    return {
      inicio: `${ano}-${mes}-${range[1].padStart(2, '0')}`,
      fim: `${ano}-${mes}-${range[2].padStart(2, '0')}`,
    };
  }
  const single = norm.match(
    /(?:dia\s+)?(\d{1,2})\s+de\s+(janeiro|fevereiro|marco|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro)(?:\s+de\s+(\d{4}))?/
  );
  if (single) {
    const mes = MESES_NOME[single[2]];
    const ano = single[3] ? Number(single[3]) : anoFallback;
    const iso = `${ano}-${mes}-${single[1].padStart(2, '0')}`;
    return { inicio: iso, fim: iso };
  }
  return null;
}

export interface CardCobrapaPendente {
  id: string;
  link: string;
  titulo: string;
  descricao: string;
  localNome: string;
  ano: number;
  dataInicio: string | null;
  dataFim: string | null;
  local: { cidade: string; estado: string } | null;
}

function montarTorneioCobrapa(
  card: CardCobrapaPendente,
  local: { cidade: string; estado: string },
  dataInicio: string,
  dataFim: string,
  descricaoExtra = ''
): TorneioNormalizado {
  const descricao = [card.descricao, descricaoExtra].filter(Boolean).join(' ').trim();
  const textoCategorias = `${card.titulo} ${descricao}`;
  const categorias = extrairCategorias(textoCategorias, { semPadrao: true });
  for (const m of textoCategorias.matchAll(/\b([1-9])ª\s*(?:categoria|classe)\b/gi)) {
    const cat = `${m[1]}ª`;
    if (!categorias.includes(cat)) categorias.push(cat);
  }
  return {
    external_key: gerarExternalKey('cobrapa', card.id),
    titulo: card.titulo,
    esporte: 'Padel',
    data_inicio: dataInicio,
    data_fim: dataFim,
    // A agenda COBRAPA não publica prazo de inscrição; sem inventar.
    prazo_inscricao: null,
    cidade: local.cidade,
    estado: local.estado,
    local_nome: card.localNome || `${local.cidade} - ${local.estado}`,
    endereco: null,
    categorias,
    modalidades: extrairModalidades(textoCategorias, 'Padel', { semPadrao: true }),
    plataforma_origem: 'COBRAPA',
    link_inscricao: card.link,
    valor_inscricao: null,
    premiacao: null,
    descricao:
      descricao ||
      'Torneio oficial listado na agenda nacional da COBRAPA (Confederação Brasileira de Padel).',
    imagem_url: null,
  };
}

/**
 * Completa um card sem cidade/UF (ou sem data) com a página de detalhe.
 * É lá que a COBRAPA escreve, por extenso, coisas como:
 * "será disputada de 11 a 14 de março, na Smart Padel, em Campo Grande/MS"
 * e "realiza o 1º Open Drimo, de 18 a 21 de março de 2027, em Dourados/MS".
 * Sem localização+data nem no detalhe: null (descarta, não inventa).
 */
export function completarCardCobrapaComDetalhe(
  card: CardCobrapaPendente,
  detalheHtml: string | null,
  hoje: string
): TorneioNormalizado | null {
  let local = card.local;
  let dataInicio = card.dataInicio;
  let dataFim = card.dataFim;
  let descricaoDetalhe = '';
  let arenaDetalhe = '';

  if (detalheHtml) {
    const texto = stripHtml(
      detalheHtml.replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' ')
    );
    const idx = texto.indexOf('Compartilhe:');
    const corpo = idx >= 0 ? texto.slice(idx + 'Compartilhe:'.length) : texto;
    descricaoDetalhe = corpo.replace(/\s+/g, ' ').trim().slice(0, 600);

    if (!local) {
      local =
        extrairCidadeUfDeTexto(corpo) ??
        extrairCidadeUfCobrapa({ titulo: corpo, link: card.link });
    }
    if (!dataInicio) {
      const datas = extrairDatasExtensoCobrapa(corpo, card.ano);
      if (datas) {
        dataInicio = datas.inicio;
        dataFim = datas.fim;
      }
    }
    const arenaMatch = corpo.match(/\bn[ao]\s+([A-ZÀ-Ú][^,.;]{2,60}?)\s*,\s*em\s+[A-ZÀ-Ú]/);
    if (arenaMatch) arenaDetalhe = arenaMatch[1].trim();
  }

  if (!local || !dataInicio) return null;
  const fim = dataFim && dataFim >= dataInicio ? dataFim : dataInicio;
  if (!temLocalizacaoEData({ cidade: local.cidade, estado: local.estado, data_inicio: dataInicio })) {
    return null;
  }
  if (!isTorneioVigenteD1(dataInicio, fim, hoje)) return null;

  const cardFinal = arenaDetalhe && !card.localNome ? { ...card, localNome: arenaDetalhe } : card;
  return montarTorneioCobrapa(cardFinal, local, dataInicio, fim, descricaoDetalhe);
}

export function parseCardsCobrapa(
  html: string,
  ano: number,
  mesPadrao: number,
  hoje: string
): { itens: TorneioNormalizado[]; pendentes: CardCobrapaPendente[] } {
  const itens: TorneioNormalizado[] = [];
  const pendentes: CardCobrapaPendente[] = [];
  const cardRegex =
    /<a\s+href="(https:\/\/www\.cobrapa\.com\.br\/agenda-torneios\/,(\d+)\/[^"]+)"[^>]*>([\s\S]*?)<\/a>/gi;

  let m: RegExpExecArray | null;
  while ((m = cardRegex.exec(html)) !== null) {
    const link = m[1];
    const id = m[2];
    const inner = m[3];

    const h2 = inner.match(/<h2[^>]*>([\s\S]*?)<\/h2>/i);
    const titulo = h2 ? stripHtml(h2[1]) : '';
    if (!titulo) continue;

    const pMatch = inner.match(/<p[^>]*>([\s\S]*?)<\/p>/i);
    const descricao = pMatch ? stripHtml(pMatch[1]) : '';

    const localMatch = inner.match(/fa-map-marker-alt[^>]*><\/i>([\s\S]*?)<\/div>/i);
    const localNome = localMatch ? stripHtml(localMatch[1]) : '';

    const badgeMatch = inner.match(/<div class="badge">([\s\S]*?)<\/div>/i);
    const badgeHtml = badgeMatch ? badgeMatch[1] : '';
    const dias = Array.from(badgeHtml.matchAll(/<h5[^>]*>\s*(\d{1,2})\s*<\/h5>/gi)).map((x) =>
      x[1].padStart(2, '0')
    );
    const mesesBadge = Array.from(
      badgeHtml.matchAll(/\b(JAN|FEV|MAR|ABR|MAI|JUN|JUL|AGO|SET|OUT|NOV|DEZ)\b/gi)
    ).map((x) => MESES_ABREV[x[1].toUpperCase()] ?? String(mesPadrao).padStart(2, '0'));

    // Sem dia no selo: tenta a data por extenso no título/descrição.
    // Nunca assume dia 01.
    let dataInicio: string | null = null;
    let dataFim: string | null = null;
    if (dias[0]) {
      const mesIni = mesesBadge[0] ?? String(mesPadrao).padStart(2, '0');
      const mesFim = mesesBadge[1] ?? mesIni;
      const diaFim = dias[1] ?? dias[0];
      const anoFim = Number(mesFim) < Number(mesIni) ? ano + 1 : ano;
      dataInicio = `${ano}-${mesIni}-${dias[0]}`;
      dataFim = `${anoFim}-${mesFim}-${diaFim}`;
    } else {
      const extenso = extrairDatasExtensoCobrapa(`${titulo} ${descricao}`, ano);
      if (extenso) {
        dataInicio = extenso.inicio;
        dataFim = extenso.fim;
      }
    }

    if (dataInicio && !isTorneioVigenteD1(dataInicio, dataFim, hoje)) continue;

    const local = extrairCidadeUfCobrapa({ titulo, descricao, local: localNome, link });
    const card: CardCobrapaPendente = {
      id,
      link,
      titulo,
      descricao,
      localNome,
      ano,
      dataInicio,
      dataFim,
      local,
    };

    if (local && dataInicio) {
      const fim = dataFim && dataFim >= dataInicio ? dataFim : dataInicio;
      if (temLocalizacaoEData({ cidade: local.cidade, estado: local.estado, data_inicio: dataInicio })) {
        itens.push(montarTorneioCobrapa(card, local, dataInicio, fim));
        continue;
      }
    }
    pendentes.push(card);
  }

  return { itens, pendentes };
}

async function fetchHtmlCobrapa(url: string): Promise<string | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 9000);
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

export async function coletarTorneiosCobrapa(mesesAFrente = 12): Promise<{
  itens: TorneioNormalizado[];
  detalhes: string;
}> {
  const hoje = getTodayISO();
  const minDateD1 = getMinActiveDateISO(hoje);
  const [anoAtual, mesAtual] = hoje.split('-').map(Number);

  const mesesAlvo: { ano: number; mes: number }[] = [];
  for (let offset = 0; offset <= mesesAFrente; offset++) {
    const d = new Date(Date.UTC(anoAtual, mesAtual - 1 + offset, 1));
    mesesAlvo.push({ ano: d.getUTCFullYear(), mes: d.getUTCMonth() + 1 });
  }

  const porChave = new Map<string, TorneioNormalizado>();
  const pendentesPorId = new Map<string, CardCobrapaPendente>();
  let mesesLidos = 0;

  for (let i = 0; i < mesesAlvo.length; i += 4) {
    const lote = mesesAlvo.slice(i, i + 4);
    const resultados = await Promise.all(
      lote.map(async ({ ano, mes }) => {
        const slug = MESES_SLUG[mes];
        const ym = `${ano}${String(mes).padStart(2, '0')}`;
        const url = `https://www.cobrapa.com.br/agenda-torneios/${ym}/eventos-${slug}-${ano}.html`;
        const html = await fetchHtmlCobrapa(url);
        if (!html) return null;
        mesesLidos += 1;
        return parseCardsCobrapa(html, ano, mes, minDateD1);
      })
    );

    for (const resultado of resultados) {
      if (!resultado) continue;
      for (const item of resultado.itens) {
        if (!porChave.has(item.external_key)) porChave.set(item.external_key, item);
      }
      for (const card of resultado.pendentes) {
        if (!pendentesPorId.has(card.id)) pendentesPorId.set(card.id, card);
      }
    }
  }

  // Cards sem cidade/UF ou sem data: busca na página de detalhe de cada um
  // (é lá que a cidade está escrita por extenso) antes de descartar.
  const pendentes = Array.from(pendentesPorId.values()).filter(
    (card) => !porChave.has(gerarExternalKey('cobrapa', card.id))
  );
  let recuperadosDetalhe = 0;
  let descartadosSemLocal = 0;
  for (let i = 0; i < pendentes.length; i += 4) {
    const lote = pendentes.slice(i, i + 4);
    const completados = await Promise.all(
      lote.map(async (card) => {
        const html = await fetchHtmlCobrapa(card.link);
        return completarCardCobrapaComDetalhe(card, html, minDateD1);
      })
    );
    for (const item of completados) {
      if (item && !porChave.has(item.external_key)) {
        porChave.set(item.external_key, item);
        recuperadosDetalhe += 1;
      } else if (!item) {
        descartadosSemLocal += 1;
      }
    }
  }

  const itens = Array.from(porChave.values());
  return {
    itens,
    detalhes:
      `${mesesLidos}/${mesesAlvo.length} meses da agenda COBRAPA lidos; ${itens.length} torneios futuros de Padel com localização e data ` +
      `(${recuperadosDetalhe} recuperados na página de detalhe; ${descartadosSemLocal} descartados sem cidade/UF ou data mesmo após o detalhe).`,
  };
}
