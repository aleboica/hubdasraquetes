import {
  classificarEsporte,
  gerarExternalKey,
  getTodayISO,
  normalizarTextoComparacao,
  normalizarUFEstrita,
  normalizarUrlSegura,
  stripHtml,
} from '../normalizer.js';
import type { EsporteSync, TorneioNormalizado } from '../types.js';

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

/** Dicas de UF apenas para federações/circuitos estaduais inequívocos (nunca inventa cidade). */
const UF_POR_HUB_SLUG: Record<string, string> = {
  'cbbt-fpebt': 'PE',
  fpebt: 'PE',
  'fmt-bt': 'MG',
  fmt: 'MG',
  'circuitopaulista-bt': 'SP',
  superligasp: 'SP',
  'circuito-rj': 'RJ',
};

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function formatISO(ano: number, mes: number, dia: number): string | null {
  if (mes < 1 || mes > 12 || dia < 1 || dia > 31) return null;
  const d = new Date(Date.UTC(ano, mes - 1, dia));
  if (
    d.getUTCFullYear() !== ano ||
    d.getUTCMonth() !== mes - 1 ||
    d.getUTCDate() !== dia
  ) {
    return null;
  }
  return `${ano}-${pad2(mes)}-${pad2(dia)}`;
}

export function extrairSlugHub(hubUrl: string): string {
  try {
    const u = new URL(hubUrl);
    const parts = u.pathname.split('/').filter(Boolean);
    return parts[0] ?? 'letzplay';
  } catch {
    return 'letzplay';
  }
}

function parsePecaData(
  peca: string
): { dia: number; mes: number; ano: number | null } | null {
  const clean = peca.replace(/\s+/g, ' ').trim().replace(/[.,;]+$/, '');
  const abrev = clean.match(/^(\d{1,2})\/([a-zç]{3})(?:\/(\d{4}))?(?:\b|$)/i);
  if (abrev) {
    const mes = MESES_ABREV[abrev[2].toLowerCase()];
    if (!mes) return null;
    return {
      dia: Number(abrev[1]),
      mes,
      ano: abrev[3] ? Number(abrev[3]) : null,
    };
  }
  const num = clean.match(/^(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?(?:\b|$)/);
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
 * Regra exata LetzPlay para datas de jogos nas categorias:
 * - Procura "Jogos de " e pega tudo até o fim da frase (., quebra de linha, • ou |)
 * - Divide por " até " -> data_inicio e data_fim
 * - Ignora completamente qualquer trecho "Inscrições até ..."
 * - Converte para ISO 8601 (YYYY-MM-DD), tratando virada de ano
 */
export function extrairDatasJogosDe(
  texto: string,
  hojeISO = getTodayISO(),
  anoForcado?: number
): { dataInicio: string; dataFim: string; trecho: string }[] {
  const resultados: { dataInicio: string; dataFim: string; trecho: string }[] = [];
  if (!texto) return resultados;

  const anoRef = anoForcado ?? (Number(hojeISO.slice(0, 4)) || new Date().getUTCFullYear());
  const regexJogosDe = /Jogos\s+de\s+([^\r\n.•|]+)/gi;
  let match: RegExpExecArray | null;

  while ((match = regexJogosDe.exec(texto)) !== null) {
    const aposJogosDe = match[1].replace(/\s+/g, ' ').trim();
    const partes = aposJogosDe.split(/\s+at[ée]\s+/i);
    if (partes.length < 2) continue;

    const p1 = parsePecaData(partes[0]);
    const p2 = parsePecaData(partes[1]);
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
      const fimCandidato = formatISO(y2, p2.mes, p2.dia);
      if (!anoForcado && fimCandidato && fimCandidato < hojeISO) {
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

/**
 * Converte formatos de data PT-BR exibidos na LetzPlay para ISO 8601 (YYYY-MM-DD):
 * - "Feminino • Inscrições até 17/dez e Jogos de 18/dez até 18/dez" (ignora "Inscrições até...")
 * - "Jogos de 17/jun até 21/jun/2026"
 * - "Jogos de 28/dez até 03/jan/2027" (virada de ano -> 2026-12-28 a 2027-01-03)
 * - "Jogos de 28/dez até 03/jan" (sem ano explícito -> resolve com ano de referência e virada de ano)
 * - "17/06/2026 até 21/06/2026" ou "17/06/2026 a 21/06/2026"
 * - "17/jun/2026" ou "17/06/2026"
 */
export function parseLetzPlayDatas(
  texto: string,
  hojeISO = getTodayISO()
): { dataInicio: string; dataFim: string | null } | null {
  const clean = texto.replace(/\s+/g, ' ').trim();
  if (!clean) return null;

  const anoExplicitoNoTexto = clean.match(
    /In[íi]cio(?:\s+dos\s+jogos)?(?:\s+em|\s*:)?\s+\d{1,2}\/\d{1,2}\/(\d{4})/i
  );
  const anoForcado = anoExplicitoNoTexto ? Number(anoExplicitoNoTexto[1]) : undefined;
  const anoRef = anoForcado ?? (Number(hojeISO.slice(0, 4)) || new Date().getUTCFullYear());

  // 0. Prioridade absoluta: regra exata "Jogos de <inicio> até <fim>" (ignora "Inscrições até...")
  const jogosDe = extrairDatasJogosDe(clean, hojeISO, anoForcado);
  if (jogosDe.length > 0) {
    const inicios = jogosDe.map((x) => x.dataInicio).sort();
    const fins = jogosDe.map((x) => x.dataFim).sort();
    return {
      dataInicio: inicios[0],
      dataFim: fins[fins.length - 1],
    };
  }

  // Ignora completamente qualquer trecho "Inscrições até ..." antes dos demais fallbacks
  const cleanSemInscricoes = clean
    .replace(/Inscri[çc][õo]es\s+at[ée]\s+[^.•\r\n]+?(?=\s+e\s+Jogos|\s*[.•]|$)/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleanSemInscricoes) return null;

  // 1. "17/jun até 21/jun/2026" ou "17/jun/2026 até 21/jun/2026"
  const abrevRange = cleanSemInscricoes.match(
    /(\d{1,2})\/([a-z]{3})(?:\/(\d{4}))?\s*(?:at[ée]|a|-|–)\s*(\d{1,2})\/([a-z]{3})\/(\d{4})/i
  );
  if (abrevRange) {
    const d1 = Number(abrevRange[1]);
    const m1 = MESES_ABREV[abrevRange[2].toLowerCase()];
    const y1Raw = abrevRange[3] ? Number(abrevRange[3]) : null;
    const d2 = Number(abrevRange[4]);
    const m2 = MESES_ABREV[abrevRange[5].toLowerCase()];
    const y2 = Number(abrevRange[6]);
    if (m1 && m2) {
      const y1 = y1Raw ?? (m1 > m2 ? y2 - 1 : y2);
      const inicio = formatISO(y1, m1, d1);
      const fim = formatISO(y2, m2, d2);
      if (inicio) return { dataInicio: inicio, dataFim: fim ?? inicio };
    }
  }

  // 1b. "28/dez até 03/jan" ou "10/mar até 14/mar" (sem ano explícito)
  const abrevRangeSemAno = cleanSemInscricoes.match(
    /(\d{1,2})\/([a-z]{3})\s*(?:at[ée]|a|-|–)\s*(\d{1,2})\/([a-z]{3})(?!\/\d{4})/i
  );
  if (abrevRangeSemAno) {
    const d1 = Number(abrevRangeSemAno[1]);
    const m1 = MESES_ABREV[abrevRangeSemAno[2].toLowerCase()];
    const d2 = Number(abrevRangeSemAno[3]);
    const m2 = MESES_ABREV[abrevRangeSemAno[4].toLowerCase()];
    if (m1 && m2) {
      let y1 = anoRef;
      let y2 = m1 > m2 ? anoRef + 1 : anoRef;
      let fimCandidato = formatISO(y2, m2, d2);
      if (!anoExplicitoNoTexto && fimCandidato && fimCandidato < hojeISO) {
        y1 += 1;
        y2 += 1;
        fimCandidato = formatISO(y2, m2, d2);
      }
      const inicio = formatISO(y1, m1, d1);
      if (inicio) return { dataInicio: inicio, dataFim: fimCandidato ?? inicio };
    }
  }

  // 1c. "03-13 DEZ" ou "03 a 13 DEZ 2026"
  const mesmoMesAbrev = cleanSemInscricoes.match(
    /\b(\d{1,2})\s*(?:-|–|a|at[ée])\s*(\d{1,2})\s+([a-z]{3})(?:\s*\/?\s*(\d{4}))?\b/i
  );
  if (mesmoMesAbrev) {
    const d1 = Number(mesmoMesAbrev[1]);
    const d2 = Number(mesmoMesAbrev[2]);
    const m = MESES_ABREV[mesmoMesAbrev[3].toLowerCase()];
    const yExplicit = mesmoMesAbrev[4] ? Number(mesmoMesAbrev[4]) : null;
    if (m) {
      let ano = yExplicit ?? anoRef;
      let fimCandidato = formatISO(ano, m, d2);
      if (!yExplicit && !anoExplicitoNoTexto && fimCandidato && fimCandidato < hojeISO) {
        ano += 1;
        fimCandidato = formatISO(ano, m, d2);
      }
      const inicio = formatISO(ano, m, d1);
      if (inicio) return { dataInicio: inicio, dataFim: fimCandidato ?? inicio };
    }
  }

  // 2. "17/06/2026 até 21/06/2026" ou "17/06 a 21/06/2026"
  const numRange = cleanSemInscricoes.match(
    /(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?\s*(?:at[ée]|a|-|–)\s*(\d{1,2})\/(\d{1,2})\/(\d{4})/i
  );
  if (numRange) {
    const d1 = Number(numRange[1]);
    const m1 = Number(numRange[2]);
    const y1Raw = numRange[3] ? Number(numRange[3]) : null;
    const d2 = Number(numRange[4]);
    const m2 = Number(numRange[5]);
    const y2 = Number(numRange[6]);
    const y1 = y1Raw ?? (m1 > m2 ? y2 - 1 : y2);
    const inicio = formatISO(y1, m1, d1);
    const fim = formatISO(y2, m2, d2);
    if (inicio) return { dataInicio: inicio, dataFim: fim ?? inicio };
  }

  // 3. Data única "17/jun/2026"
  const singleAbrev = cleanSemInscricoes.match(/(\d{1,2})\/([a-z]{3})\/(\d{4})/i);
  if (singleAbrev) {
    const m = MESES_ABREV[singleAbrev[2].toLowerCase()];
    if (m) {
      const iso = formatISO(Number(singleAbrev[3]), m, Number(singleAbrev[1]));
      if (iso) return { dataInicio: iso, dataFim: null };
    }
  }

  // 4. Data única "17/06/2026"
  const singleNum = cleanSemInscricoes.match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (singleNum) {
    const iso = formatISO(Number(singleNum[3]), Number(singleNum[2]), Number(singleNum[1]));
    if (iso) return { dataInicio: iso, dataFim: null };
  }

  return null;
}

/**
 * Extrai cidade e UF apenas quando presentes explicitamente no texto do torneio.
 * Se apenas o hub indicar federação estadual inequívoca, preenche a UF sem inventar cidade.
 */
export function extrairCidadeUfLetzPlay(
  titulo: string,
  textoLocal: string,
  hubSlug: string
): { cidade: string; estado: string } {
  const candidatos = [textoLocal, titulo].filter(Boolean);

  for (const fonte of candidatos) {
    const mSeparador = fonte.match(
      /(?:[-–,(]|em\s+)\s*([A-ZÀ-Ú][A-Za-zÀ-ú'´`]+(?:\s+(?:de|da|do|das|dos|e|[A-ZÀ-Ú][A-Za-zÀ-ú'´`]+)){0,4})\s*[/\-–]\s*([A-Z]{2})\b/
    );
    if (mSeparador) {
      const uf = normalizarUFEstrita(mSeparador[2]);
      if (uf) {
        return { cidade: mSeparador[1].trim(), estado: uf };
      }
    }

    const mDireto = fonte.match(
      /^([A-ZÀ-Ú][A-Za-zÀ-ú'´`]+(?:\s+(?:de|da|do|das|dos|e|[A-ZÀ-Ú][A-Za-zÀ-ú'´`]+)){0,4})\s*[/\-–]\s*([A-Z]{2})\b/
    );
    if (mDireto) {
      const uf = normalizarUFEstrita(mDireto[2]);
      if (uf) {
        return { cidade: mDireto[1].trim(), estado: uf };
      }
    }
  }

  const ufHub = UF_POR_HUB_SLUG[hubSlug.toLowerCase()];
  if (ufHub) {
    return { cidade: 'A confirmar', estado: ufHub };
  }

  return { cidade: 'A confirmar', estado: 'BR' };
}

/**
 * Infere a modalidade exclusivamente pelo título do torneio ou pista inequívoca do slug do hub.
 * Nunca faz fallback cego para Beach Tennis quando não houver evidência clara.
 */
export function inferirEsporteLetzPlay(titulo: string, hubSlug: string): EsporteSync | null {
  const peloTitulo = classificarEsporte(titulo);
  if (peloTitulo) return peloTitulo;

  const slugNorm = normalizarTextoComparacao(hubSlug).replace(/[_-]+/g, ' ');
  if (slugNorm.includes('beach') || /\b(cbbt|fpebt|bt)\b/.test(slugNorm)) {
    return 'Beach Tennis';
  }
  if (slugNorm.includes('pickleball')) return 'Pickleball';
  if (/\bpadel\b/.test(slugNorm)) return 'Padel';
  if (/\b(tenis|tennis)\b/.test(slugNorm) || slugNorm.includes('tennis') || slugNorm.includes('tenis')) {
    return 'Tênis';
  }

  return null;
}

/**
 * Parser puro (zero rede / zero HTTP) para HTML salvo localmente de páginas da LetzPlay.
 * Escopo estrito: extrai somente metadados do torneio (nome, datas, modalidade, cidade, estado, link).
 * Nunca coleta nomes de jogadores, duplas, listas de inscritos ou placares/resultados.
 */
export function parseLetzPlayHubHtml(
  html: string,
  hubUrl = 'https://letzplay.me',
  hoje = getTodayISO()
): TorneioNormalizado[] {
  const hubSlug = extrairSlugHub(hubUrl);
  const origin = (() => {
    try {
      return new URL(hubUrl).origin;
    } catch {
      return 'https://letzplay.me';
    }
  })();

  const porChave = new Map<string, TorneioNormalizado>();

  const anchorRegex =
    /<a\b[^>]*href=["']((?:https?:\/\/(?:www\.|embed\.)?letzplay\.me)?\/([a-z0-9_-]+)\/(?:tourneys|tournaments)\/(\d+)[^"']*)["'][^>]*>([\s\S]*?)<\/a>/gi;

  let match: RegExpExecArray | null;
  while ((match = anchorRegex.exec(html)) !== null) {
    const rawHref = match[1];
    const slugLink = match[2];
    const tourneyId = match[3];
    const anchorInner = match[4];

    const startCtx = Math.max(0, match.index - 450);
    const endCtx = Math.min(html.length, match.index + match[0].length + 450);
    const surrounding = html.slice(startCtx, endCtx);

    const hMatch =
      anchorInner.match(/<h[1-6][^>]*>([\s\S]*?)<\/h[1-6]>/i) ||
      surrounding.match(/<h[1-6][^>]*>([\s\S]*?)<\/h[1-6]>/i);

    const tituloBruto = hMatch
      ? stripHtml(hMatch[1])
      : stripHtml(anchorInner).split(/\r?\n/)[0]?.trim() ?? '';
    const titulo = tituloBruto.replace(/\s+/g, ' ').trim();
    if (!titulo || titulo.length < 3) continue;

    const normTitulo = normalizarTextoComparacao(titulo);
    if (
      normTitulo === 'ver torneio' ||
      normTitulo === 'inscrever-se' ||
      normTitulo === 'saiba mais' ||
      normTitulo === 'detalhes'
    ) {
      continue;
    }

    const textoCard = stripHtml(anchorInner.length >= 20 ? anchorInner : surrounding);
    const datas =
      parseLetzPlayDatas(textoCard, hoje) ?? parseLetzPlayDatas(stripHtml(surrounding), hoje);
    if (!datas) continue;

    const fimComparacao = datas.dataFim ?? datas.dataInicio;
    if (fimComparacao < hoje) continue;

    const esporte = inferirEsporteLetzPlay(titulo, slugLink || hubSlug);
    if (!esporte) continue;

    const localTagMatch = surrounding.match(
      /(?:data-location|class=["'][^"']*(?:location|city|cidade|local)[^"']*["'])[^>]*>([\s\S]*?)<\//i
    );
    const textoLocal = localTagMatch ? stripHtml(localTagMatch[1]) : '';
    const { cidade, estado } = extrairCidadeUfLetzPlay(titulo, textoLocal, slugLink || hubSlug);

    const urlCanonico = normalizarUrlSegura(
      rawHref.startsWith('http')
        ? rawHref.replace(/^https?:\/\/embed\.letzplay\.me/i, 'https://letzplay.me')
        : `${origin.replace(/^https?:\/\/embed\.letzplay\.me/i, 'https://letzplay.me')}/${slugLink}/tourneys/${tourneyId}`
    );
    if (!urlCanonico) continue;

    const externalKey = gerarExternalKey('letzplay', tourneyId);
    if (porChave.has(externalKey)) continue;

    porChave.set(externalKey, {
      external_key: externalKey,
      titulo,
      esporte,
      data_inicio: datas.dataInicio,
      data_fim: datas.dataFim,
      prazo_inscricao: null,
      cidade,
      estado,
      local_nome:
        cidade !== 'A confirmar' ? `${cidade} - ${estado}` : `Hub ${slugLink || hubSlug} · LetzPlay`,
      endereco: null,
      categorias: [],
      modalidades:
        esporte === 'Tênis'
          ? ['Simples Masculino', 'Simples Feminino', 'Duplas']
          : ['Duplas Masculina', 'Duplas Feminina', 'Duplas Mista'],
      plataforma_origem: 'LetzPlay',
      link_inscricao: urlCanonico,
      valor_inscricao: null,
      premiacao: null,
      descricao: `Torneio público LetzPlay (${slugLink || hubSlug}).`,
      imagem_url: null,
    });
  }

  return Array.from(porChave.values());
}
