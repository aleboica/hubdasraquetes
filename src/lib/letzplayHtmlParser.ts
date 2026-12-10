import { ESTADOS_BRASIL, type Esporte } from '@/lib/constants';

export interface LetzPlayTorneioRascunho {
  external_key: string;
  titulo: string;
  esporte: Esporte | '';
  data_inicio: string;
  data_fim: string;
  cidade: string;
  estado: string;
  link_inscricao: string;
  data_raw: string;
  prazo_inscricao?: string;
  prazo_inscricao_label?: string;
  data_estimada?: boolean;
  salvo?: boolean;
  erro?: string | null;
}

export interface ResultadoParseHtmlLocal {
  itens: LetzPlayTorneioRascunho[];
  descartadosEncerrados: number;
  totalLinksLidos: number;
  modoDetectado: 'detalhe' | 'listagem';
}

const UFS_VALIDAS = new Set<string>(ESTADOS_BRASIL.map((e) => e.uf));

const MESES_ABREV: Record<string, number> = {
  jan: 1,
  fev: 2,
  mar: 3,
  abr: 4,
  mai: 5,
  jun: 6,
  jul: 7,
  ago: 8,
  set: 9,
  out: 10,
  nov: 11,
  dez: 12,
};

const ROTULOS_GENERICOS = new Set([
  'inscreva-se',
  'inscrever-se',
  'visualizar',
  'ver torneio',
  'ver informacoes',
  'ver informações',
  'saiba mais',
  'detalhes',
  'acessar',
  'abrir',
  'voltar',
]);

function limpar(texto: string): string {
  return texto.replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
}

function normComp(str: string): string {
  return str
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function formatISO(ano: number, mes: number, dia: number): string | null {
  if (mes < 1 || mes > 12 || dia < 1 || dia > 31) return null;
  const d = new Date(Date.UTC(ano, mes - 1, dia));
  if (d.getUTCFullYear() !== ano || d.getUTCMonth() !== mes - 1 || d.getUTCDate() !== dia) {
    return null;
  }
  return `${ano}-${pad2(mes)}-${pad2(dia)}`;
}

function getHojeISO(): string {
  const now = new Date();
  return `${now.getFullYear()}-${pad2(now.getMonth() + 1)}-${pad2(now.getDate())}`;
}

function addDaysISO(baseISO: string, days: number): string {
  const [y, m, d] = baseISO.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return `${dt.getUTCFullYear()}-${pad2(dt.getUTCMonth() + 1)}-${pad2(dt.getUTCDate())}`;
}

function normalizarLinkTorneio(href: string): { slug: string; id: string; url: string } | null {
  const m = href.match(
    /(?:https?:\/\/(?:www\.|embed\.)?letzplay\.me)?\/([a-z0-9_-]+)\/(?:tourneys|tournaments)\/(\d+)/i
  );
  if (!m) return null;
  return {
    slug: m[1],
    id: m[2],
    url: `https://letzplay.me/${m[1]}/tourneys/${m[2]}`,
  };
}

function extrairCidadeUf(texto: string): { cidade: string; estado: string } | null {
  const clean = limpar(texto).replace(/Abrir no Google maps/gi, '').trim();
  if (!clean || /^sem local informado$/i.test(clean)) return null;

  const regexHifen =
    /[-–,]\s*([A-ZÀ-Ú][A-Za-zÀ-ú'´`]+(?:\s+(?:de|da|do|das|dos|e|[A-ZÀ-Ú][A-Za-zÀ-ú'´`]+)){0,4})\s*[-–/]\s*([A-Z]{2})(?=\s*[-–,]|\s+\d{5}|\s*$)/g;
  let melhor: { cidade: string; estado: string } | null = null;
  let m: RegExpExecArray | null;
  while ((m = regexHifen.exec(clean)) !== null) {
    const uf = m[2].toUpperCase();
    if (UFS_VALIDAS.has(uf) && m[1].trim().length >= 2) {
      melhor = { cidade: m[1].trim(), estado: uf };
    }
  }
  if (melhor) return melhor;

  const mInicio = clean.match(
    /^([A-ZÀ-Ú][A-Za-zÀ-ú'´`]+(?:\s+(?:de|da|do|das|dos|e|[A-ZÀ-Ú][A-Za-zÀ-ú'´`]+)){0,4})\s*[-–/]\s*([A-Z]{2})(?=\s*[-–,]|\s+\d{5}|\s*$)/
  );
  if (mInicio && UFS_VALIDAS.has(mInicio[2].toUpperCase())) {
    return { cidade: mInicio[1].trim(), estado: mInicio[2].toUpperCase() };
  }

  return null;
}

function inferirEsporte(titulo: string, slug: string, organizadorTexto = ''): Esporte | '' {
  const t = normComp(titulo);
  if (t.includes('tenis de mesa') || t.includes('ping pong')) return '';
  if (
    t.includes('beach tennis') ||
    t.includes('beach tenis') ||
    t.includes('beachtennis') ||
    /\bbt\b/.test(t)
  ) {
    return 'Beach Tennis';
  }
  if (t.includes('pickleball') || t.includes('pickle ball')) return 'Pickleball';
  if (/\bpadel\b/.test(t)) return 'Padel';
  if (/\btenis\b|\btennis\b/.test(t)) return 'Tênis';

  const contexto = normComp(`${slug.replace(/[_-]+/g, ' ')} ${organizadorTexto}`);
  if (contexto.includes('tenis de mesa') || contexto.includes('ping pong')) return '';

  const temBeach =
    contexto.includes('beach') || /\b(cbbt|fpebt|bt)\b/.test(contexto);
  const temPickle = contexto.includes('pickleball') || contexto.includes('pickle ball');
  const temPadel = /\bpadel\b/.test(contexto);
  const temTenis = /\btenis\b|\btennis\b/.test(contexto) && !contexto.includes('beach tennis') && !contexto.includes('beach tenis');

  // Só infere pelo organizador/slug quando aponta de forma inequívoca para uma única modalidade
  const encontrados: Esporte[] = [];
  if (temBeach) encontrados.push('Beach Tennis');
  if (temPickle) encontrados.push('Pickleball');
  if (temPadel) encontrados.push('Padel');
  if (temTenis) encontrados.push('Tênis');
  if (encontrados.length === 1) return encontrados[0];

  // Sem fallback automático para Beach Tennis
  return '';
}

function parsePecaDataLetzPlay(
  peca: string
): { dia: number; mes: number; ano: number | null } | null {
  const clean = limpar(peca).replace(/[.,;]+$/, '');
  const abrev = clean.match(/^(\d{1,2})\/([a-zç]{3})(?:\/(\d{4}))?$/i);
  if (abrev) {
    const mes = MESES_ABREV[abrev[2].toLowerCase()];
    if (!mes) return null;
    return {
      dia: Number(abrev[1]),
      mes,
      ano: abrev[3] ? Number(abrev[3]) : null,
    };
  }
  const num = clean.match(/^(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?$/);
  if (num) {
    return {
      dia: Number(num[1]),
      mes: Number(num[2]),
      ano: num[3] ? Number(num[3]) : null,
    };
  }
  return null;
}

/**
 * Regra exata de extração de datas de jogos da LetzPlay:
 * - Ignora completamente trechos "Inscrições até ..."
 * - Procura todas as ocorrências de "Jogos de "
 * - Captura até o final da frase (ponto final, quebra de linha ou separador • / |)
 * - Divide por " até " -> [data_inicio, data_fim] e converte para ISO 8601 (YYYY-MM-DD)
 */
export function formatarDataBR(iso: string): string {
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return '';
  return `${m[3]}/${m[2]}/${m[1]}`;
}

export function extrairIntervalosJogosDe(
  texto: string,
  hojeISO = getHojeISO(),
  anoForcado?: number
): { dataInicio: string; dataFim: string; trecho: string }[] {
  const resultados: { dataInicio: string; dataFim: string; trecho: string }[] = [];
  if (!texto) return resultados;

  const anoRef = anoForcado ?? Number(hojeISO.slice(0, 4));
  const regexJogosDe = /Jogos\s+de\s+([^\r\n.•|]+)/gi;
  let match: RegExpExecArray | null;

  while ((match = regexJogosDe.exec(texto)) !== null) {
    const aposJogosDe = limpar(match[1]);
    const partes = aposJogosDe.split(/\s+at[ée]\s+/i);
    if (partes.length < 2) continue;

    const p1 = parsePecaDataLetzPlay(partes[0]);
    const p2 = parsePecaDataLetzPlay(partes[1]);
    if (!p1 || !p2) continue;

    let y1: number;
    let y2: number;
    if (p2.ano !== null) {
      y2 = p2.ano;
      y1 = p1.ano ?? (p1.mes > p2.mes ? y2 - 1 : y2);
    } else if (p1.ano !== null) {
      y1 = p1.ano;
      y2 = p1.mes > p2.mes ? y1 + 1 : y1;
    } else {
      y1 = anoRef;
      y2 = p1.mes > p2.mes ? anoRef + 1 : anoRef;
      const fimCand = formatISO(y2, p2.mes, p2.dia);
      if (!anoForcado && fimCand && fimCand < hojeISO) {
        y1 += 1;
        y2 += 1;
      }
    }

    const dataInicio = formatISO(y1, p1.mes, p1.dia);
    const dataFim = formatISO(y2, p2.mes, p2.dia);
    if (dataInicio) {
      resultados.push({
        dataInicio,
        dataFim: dataFim ?? dataInicio,
        trecho: `Jogos de ${partes[0].trim()} até ${partes[1].trim()}`,
      });
    }
  }

  return resultados;
}

function analisarPrazoInscricao(
  card: Element | null,
  textoCard: string
): { vencido: boolean; diasRestantes: number | null; label: string } {
  const clockIcon = card?.querySelector('i.fa-clock-o');
  const blocoPrazo = clockIcon
    ? limpar((clockIcon.closest('div, td, p, li') ?? clockIcon.parentElement)?.textContent || '')
    : '';

  const fonte = blocoPrazo || textoCard;
  const matchDias = fonte.match(/(?:^|[^\d])(-\s*\d+|\d+)\s*dias?\b/i);
  if (matchDias) {
    const num = Number(matchDias[1].replace(/\s+/g, ''));
    if (!Number.isNaN(num)) {
      if (num < 0) return { vencido: true, diasRestantes: num, label: `${num} dias` };
      if (num === 0) return { vencido: false, diasRestantes: 0, label: 'Hoje (0 dias)' };
      return {
        vencido: false,
        diasRestantes: num,
        label: `${num} ${num === 1 ? 'dia' : 'dias'}`,
      };
    }
  }

  if (/\bhoje\b/i.test(blocoPrazo)) {
    return { vencido: false, diasRestantes: 0, label: 'Hoje' };
  }

  return { vencido: false, diasRestantes: null, label: '' };
}

/**
 * Faz o parse de um arquivo HTML local da LetzPlay diretamente no navegador (zero requisições HTTP).
 * Suporta tanto a página global de listagem (/u/tournaments/open) quanto páginas de detalhe/inscrição.
 * Exclui automaticamente torneios com prazo de inscrição negativo (vencidos), mantendo todos os demais
 * mesmo sem data de jogos ou local definido.
 */
export function parseLetzPlayHtmlNoNavegador(html: string): ResultadoParseHtmlLocal {
  const parser = new DOMParser();
  const doc = parser.parseFromString(html, 'text/html');
  const hojeISO = getHojeISO();

  const anchors = Array.from(
    doc.querySelectorAll('a[href*="/tourneys/"], a[href*="/tournaments/"]')
  );
  const idsUnicos = new Set<string>();
  for (const a of anchors) {
    const info = normalizarLinkTorneio((a.getAttribute('href') || '').trim());
    if (info) idsUnicos.add(info.id);
  }
  const formAction = doc.querySelector('form[action*="/tourneys/"]')?.getAttribute('action') || '';
  const formInfo = normalizarLinkTorneio(formAction);
  if (formInfo) idsUnicos.add(formInfo.id);

  const canonicalHref =
    doc.querySelector('meta[property="og:url"]')?.getAttribute('content') ||
    doc.querySelector('link[rel="canonical"]')?.getAttribute('href') ||
    '';
  const canonicalInfo = normalizarLinkTorneio(canonicalHref);
  if (canonicalInfo) idsUnicos.add(canonicalInfo.id);

  const ogTitleRaw = limpar(
    doc.querySelector('meta[property="og:title"]')?.getAttribute('content') || ''
  );
  const textoCorpo = doc.body?.textContent || '';
  const temJogosDeNoCorpo = /Jogos\s+de\s+\d{1,2}\/[a-zç0-9]+/i.test(textoCorpo);

  // Detecta página de detalhes (suporta inclusive páginas com links secundários no rodapé/menu)
  const temMarcadorExclusivoDetalhe =
    Boolean(doc.querySelector('h2.title.with-avatar')) ||
    Boolean(doc.querySelector('h3.section-tournament-title')) ||
    Boolean(formInfo) ||
    /^informa[çc][õo]es do torneio\b|^nova inscri[çc][ãa]o de torneio\b/i.test(ogTitleRaw);

  const isDetalhe =
    temMarcadorExclusivoDetalhe ||
    (idsUnicos.size <= 1 &&
      (temJogosDeNoCorpo || Boolean(doc.querySelector('h2.title.with-subtitle'))));

  if (isDetalhe) {
    const infoLink =
      canonicalInfo ??
      formInfo ??
      anchors.map((a) => normalizarLinkTorneio(a.getAttribute('href') || '')).find((x) => x !== null) ??
      null;
    if (!infoLink) {
      return { itens: [], descartadosEncerrados: 0, totalLinksLidos: 0, modoDetectado: 'detalhe' };
    }

    const sub = limpar(doc.querySelector('h2.title.with-subtitle small')?.textContent || '');
    const titulo =
      (sub
        ? sub.replace(/^Torneio\s+/i, '').trim()
        : limpar(doc.querySelector('h2.title')?.textContent || '') ||
          ogTitleRaw
            .replace(/^Informa[çc][õo]es do Torneio\s+/i, '')
            .replace(/^Nova inscri[çc][ãa]o de torneio\s+/i, '')
            .trim()) || `Torneio LetzPlay #${infoLink.id}`;

    // Extrai EXCLUSIVAMENTE trechos que começam com "Jogos de <inicio> até <fim>"
    // em todas as categorias da página. Ignora completamente "Inscrições até ...".
    const anoExplicito = textoCorpo.match(
      /In[íi]cio(?:\s+dos\s+jogos)?(?:\s+em|\s*:)?\s+\d{1,2}\/\d{1,2}\/(\d{4})/i
    )?.[1];
    const anoForcado = anoExplicito ? Number(anoExplicito) : undefined;

    const intervalosJogos = extrairIntervalosJogosDe(textoCorpo, hojeISO, anoForcado);
    const inicios = intervalosJogos.map((x) => x.dataInicio).sort();
    const fins = intervalosJogos.map((x) => x.dataFim).sort();

    // Extrai endereço
    let local: { cidade: string; estado: string } | null = null;
    const marcadores = Array.from(doc.querySelectorAll('i.fa-map-marker, a[href*="maps.google"]'));
    for (const el of marcadores) {
      const found = extrairCidadeUf(el.parentElement?.textContent || '');
      if (found) {
        local = found;
        break;
      }
    }
    if (!local) local = extrairCidadeUf(titulo);

    return {
      totalLinksLidos: anchors.length || 1,
      descartadosEncerrados: 0,
      modoDetectado: 'detalhe',
      itens: [
        {
          external_key: `letzplay:${infoLink.id}`,
          titulo,
          esporte: inferirEsporte(titulo, infoLink.slug),
          data_inicio: inicios[0] ?? '',
          data_fim: fins[fins.length - 1] ?? inicios[0] ?? '',
          cidade: local?.cidade ?? '',
          estado: local?.estado ?? '',
          link_inscricao: infoLink.url,
          data_raw: Array.from(new Set(intervalosJogos.map((x) => x.trecho)))
            .slice(0, 3)
            .join(' · '),
          data_estimada: false,
        },
      ],
    };
  }

  // Página global de listagem (/u/tournaments/open ou /<hub>/tourneys)
  // Exclui apenas torneios com prazo de inscrição negativo (vencidos); mantém todos os demais.
  const porChave = new Map<string, LetzPlayTorneioRascunho>();
  const chavesDescartadas = new Set<string>();

  for (const a of anchors) {
    const href = (a.getAttribute('href') || '').trim();
    const infoLink = normalizarLinkTorneio(href);
    if (!infoLink) continue;

    const externalKey = `letzplay:${infoLink.id}`;
    if (chavesDescartadas.has(externalKey)) continue;

    const card =
      a.closest('.row, article, li, .tourney-card, .card, .media, .panel') ?? a.parentElement;
    const textoCard = limpar(card?.textContent || a.textContent || '');

    const prazo = analisarPrazoInscricao(card, textoCard);
    if (prazo.vencido) {
      chavesDescartadas.add(externalKey);
      porChave.delete(externalKey);
      continue;
    }

    const textoAnchor = limpar(a.textContent || '');
    const anchorEhGenerico = !textoAnchor || ROTULOS_GENERICOS.has(textoAnchor.toLowerCase());

    let titulo = '';
    const headingDentro = limpar(a.querySelector('h1, h2, h3, h4')?.textContent || '');
    if (headingDentro && !ROTULOS_GENERICOS.has(headingDentro.toLowerCase())) {
      titulo = headingDentro;
    } else if (!anchorEhGenerico) {
      titulo = textoAnchor;
    } else if (card) {
      const h = limpar(card.querySelector('h1, h2, h3, h4')?.textContent || '');
      if (h && !/^in[íi]cio/i.test(h) && !ROTULOS_GENERICOS.has(h.toLowerCase())) {
        titulo = h;
      }
    }

    // Extrai organizador (ex: "@Leal-Competicoes • Leal Tênis - Competições")
    const smallsCard = card
      ? Array.from(card.querySelectorAll('small.text-muted')).map((s) => limpar(s.textContent || ''))
      : [];
    const organizadorTexto = smallsCard.find((t) => t.startsWith('@')) || '';

    // Extrai cidade e UF do marcador do cartão ou do título (se não houver, fica vazio -> UI exibe "A definir")
    let local: { cidade: string; estado: string } | null = null;
    if (card) {
      const mapIcon = card.querySelector('i.fa-map-marker');
      if (mapIcon?.parentElement) {
        local = extrairCidadeUf(mapIcon.parentElement.textContent || '');
      }
      if (!local) local = extrairCidadeUf(textoCard);
    }
    if (!local && titulo) local = extrairCidadeUf(titulo);

    // 1. Prioridade: se houver "Jogos de <inicio> até <fim>", usa a data exata dos jogos.
    // 2. Regra de negócio da listagem global: se não houver "Jogos de", calcula a partir do
    //    encerramento das inscrições -> data_inicio = (hoje + diasRestantes) + 1 dia;
    //    data_fim = data_inicio + 2 dias (fim de semana).
    const intervalosCard = extrairIntervalosJogosDe(textoCard, hojeISO);
    const iniciosCard = intervalosCard.map((x) => x.dataInicio).sort();
    const finsCard = intervalosCard.map((x) => x.dataFim).sort();

    let dataInicio = '';
    let dataFim = '';
    let dataRaw = '';
    let prazoInscricaoISO: string | undefined;
    let dataEstimada = false;

    if (prazo.diasRestantes !== null && prazo.diasRestantes >= 0) {
      prazoInscricaoISO = addDaysISO(hojeISO, prazo.diasRestantes);
    }

    if (iniciosCard.length > 0) {
      dataInicio = iniciosCard[0];
      dataFim = finsCard[finsCard.length - 1] ?? iniciosCard[0];
      dataRaw = intervalosCard[0].trecho;
      dataEstimada = false;
    } else if (prazoInscricaoISO) {
      dataInicio = addDaysISO(prazoInscricaoISO, 1);
      dataFim = addDaysISO(dataInicio, 2);
      dataRaw = `Estimado por inscrições (${prazo.label})`;
      dataEstimada = true;
    }

    const existente = porChave.get(externalKey);

    if (!existente) {
      const tituloFinal = titulo || `Torneio LetzPlay #${infoLink.id}`;
      porChave.set(externalKey, {
        external_key: externalKey,
        titulo: tituloFinal,
        esporte: inferirEsporte(tituloFinal, infoLink.slug, organizadorTexto),
        data_inicio: dataInicio,
        data_fim: dataFim,
        cidade: local?.cidade ?? '',
        estado: local?.estado ?? '',
        link_inscricao: infoLink.url,
        data_raw: dataRaw,
        prazo_inscricao: prazoInscricaoISO,
        prazo_inscricao_label: prazo.label || undefined,
        data_estimada: dataEstimada || undefined,
      });
    } else {
      // Se o registro anterior foi criado a partir de um link genérico ("Inscreva-se"), enriquece com o título/local reais
      const tituloAtualGenerico = existente.titulo.startsWith('Torneio LetzPlay #');
      const novoTitulo = tituloAtualGenerico && titulo ? titulo : existente.titulo;
      const substituirPorExata = Boolean(dataInicio && !dataEstimada && existente.data_estimada);
      porChave.set(externalKey, {
        ...existente,
        titulo: novoTitulo,
        esporte: existente.esporte || inferirEsporte(novoTitulo, infoLink.slug, organizadorTexto),
        data_inicio: substituirPorExata ? dataInicio : existente.data_inicio || dataInicio,
        data_fim: substituirPorExata ? dataFim : existente.data_fim || dataFim,
        cidade: existente.cidade || local?.cidade || '',
        estado: existente.estado || local?.estado || '',
        data_raw: substituirPorExata ? dataRaw : existente.data_raw || dataRaw,
        prazo_inscricao: existente.prazo_inscricao || prazoInscricaoISO,
        prazo_inscricao_label: existente.prazo_inscricao_label || prazo.label || undefined,
        data_estimada: substituirPorExata
          ? false
          : existente.data_inicio
            ? existente.data_estimada
            : dataEstimada || undefined,
      });
    }
  }

  return {
    itens: Array.from(porChave.values()),
    descartadosEncerrados: chavesDescartadas.size,
    totalLinksLidos: anchors.length,
    modoDetectado: 'listagem',
  };
}
