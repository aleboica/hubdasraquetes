import {
  cidadeRealValida,
  extrairCategorias,
  extrairCidadeUfDeTexto,
  extrairModalidades,
  gerarExternalKey,
  getTodayISO,
  normalizarTextoComparacao,
  normalizarUFEstrita,
  stripHtml,
  temLocalizacaoEData,
} from '../normalizer.js';
import type { EsporteSync, TorneioNormalizado } from '../types.js';

// Fontes internacionais (ITF World Tennis Tour, FIP Padel, Tournify): só
// etapa no Brasil ainda por começar, com cidade/UF real e data — vitais.
// UF sai do texto explícito ("Curitiba, PR" / "Curitiba, Paraná") ou do mapa
// de cidades brasileiras inequívocas abaixo; cidade desconhecida sem UF no
// texto é descartada. Nunca 'BR' como UF, nunca cidade 'Brasil', nunca
// prazo = data de início, nunca categoria/modalidade padrão inventada.
const UA = 'Mozilla/5.0 (compatible; HubDasRaquetesBot/1.0; +https://hubdasraquetes.vercel.app)';
const MESES: Record<string, string> = {
  jan: '01', feb: '02', mar: '03', apr: '04', may: '05', jun: '06',
  jul: '07', aug: '08', sep: '09', oct: '10', nov: '11', dec: '12',
  january: '01', february: '02', march: '03', april: '04', june: '06',
  july: '07', august: '08', september: '09', october: '10', november: '11', december: '12',
};

async function buscar(url: string): Promise<{ status: number; texto: string | null }> {
  const c = new AbortController();
  const t = setTimeout(() => c.abort(), 12000);
  try {
    const r = await fetch(url, {
      headers: { 'User-Agent': UA, Accept: 'text/html,application/json' },
      signal: c.signal,
    });
    // 403/429: para sem insistir (o chamador registra o bloqueio).
    return { status: r.status, texto: r.ok ? await r.text() : null };
  } catch {
    return { status: 0, texto: null };
  } finally {
    clearTimeout(t);
  }
}

function dataEnValida(ano: number, mes: string, dia: number): string | null {
  const d = new Date(Date.UTC(ano, Number(mes) - 1, dia));
  if (d.getUTCFullYear() !== ano || d.getUTCMonth() !== Number(mes) - 1 || d.getUTCDate() !== dia) {
    return null;
  }
  return `${ano}-${mes}-${String(dia).padStart(2, '0')}`;
}

export function parseDatasEn(raw: string): { inicio: string; fim: string } | null {
  const texto = raw.replace(/\s+/g, ' ');
  // "18 Dec to 20 Dec 2026" / "28 Dec 2026 to 02 Jan 2027" / "18-20 Dec 2026"
  let m = texto.match(
    /(\d{1,2})\s+([A-Za-z]{3,9})(?:\s+(\d{4}))?\s*(?:to|-)\s*(\d{1,2})\s+([A-Za-z]{3,9})\s+(\d{4})/i
  );
  if (m) {
    const a = MESES[m[2].toLowerCase()] ?? MESES[m[2].toLowerCase().slice(0, 3)];
    const b = MESES[m[5].toLowerCase()] ?? MESES[m[5].toLowerCase().slice(0, 3)];
    if (!a || !b) return null;
    const y2 = Number(m[6]);
    const y1 = m[3] ? Number(m[3]) : Number(a) > Number(b) ? y2 - 1 : y2;
    const inicio = dataEnValida(y1, a, Number(m[1]));
    const fim = dataEnValida(y2, b, Number(m[4]));
    return inicio && fim && fim >= inicio ? { inicio, fim } : null;
  }
  m = texto.match(/(\d{1,2})\s*-\s*(\d{1,2})\s+([A-Za-z]{3,9})\s+(\d{4})/i);
  if (m) {
    const a = MESES[m[3].toLowerCase()] ?? MESES[m[3].toLowerCase().slice(0, 3)];
    if (!a) return null;
    const inicio = dataEnValida(Number(m[4]), a, Number(m[1]));
    const fim = dataEnValida(Number(m[4]), a, Number(m[2]));
    return inicio && fim && fim >= inicio ? { inicio, fim } : null;
  }
  // "December 27 - December 28, 2026" / "December 27-28, 2026" (formato Tournify)
  m = texto.match(/([A-Za-z]{3,9})\s+(\d{1,2})\s*-\s*(?:([A-Za-z]{3,9})\s+)?(\d{1,2}),?\s+(\d{4})/i);
  if (m) {
    const a = MESES[m[1].toLowerCase()] ?? MESES[m[1].toLowerCase().slice(0, 3)];
    const b = m[3] ? MESES[m[3].toLowerCase()] ?? MESES[m[3].toLowerCase().slice(0, 3)] : a;
    if (!a || !b) return null;
    const y2 = Number(m[5]);
    const y1 = Number(a) > Number(b) ? y2 - 1 : y2;
    const inicio = dataEnValida(y1, a, Number(m[2]));
    const fim = dataEnValida(y2, b, Number(m[4]));
    return inicio && fim && fim >= inicio ? { inicio, fim } : null;
  }
  // Dia único: "20 Dec 2026" ou "December 20, 2026"
  m = texto.match(/\b(\d{1,2})\s+([A-Za-z]{3,9})\s+(\d{4})\b/i);
  if (m) {
    const a = MESES[m[2].toLowerCase()] ?? MESES[m[2].toLowerCase().slice(0, 3)];
    const inicio = a ? dataEnValida(Number(m[3]), a, Number(m[1])) : null;
    return inicio ? { inicio, fim: inicio } : null;
  }
  m = texto.match(/\b([A-Za-z]{3,9})\s+(\d{1,2}),?\s+(\d{4})\b/i);
  if (m) {
    const a = MESES[m[1].toLowerCase()] ?? MESES[m[1].toLowerCase().slice(0, 3)];
    const inicio = a ? dataEnValida(Number(m[3]), a, Number(m[2])) : null;
    return inicio ? { inicio, fim: inicio } : null;
  }
  return null;
}

// Cidades brasileiras inequívocas (capitais e sedes recorrentes de circuitos
// de raquete). Nome ambíguo entre estados fica fora de propósito: sem UF no
// texto da fonte, o torneio é descartado em vez de chutar o estado.
const CIDADE_UF: Record<string, string> = {
  'sao paulo': 'SP', campinas: 'SP', santos: 'SP', guaruja: 'SP', 'praia grande': 'SP',
  'sao bernardo do campo': 'SP', 'santo andre': 'SP', osasco: 'SP', guarulhos: 'SP',
  'sao jose dos campos': 'SP', sorocaba: 'SP', jundiai: 'SP', valinhos: 'SP',
  piracicaba: 'SP', 'ribeirao preto': 'SP', 'sao jose do rio preto': 'SP', bauru: 'SP',
  'rio de janeiro': 'RJ', niteroi: 'RJ', buzios: 'RJ', 'armacao dos buzios': 'RJ',
  saquarema: 'RJ', 'cabo frio': 'RJ', petropolis: 'RJ', 'volta redonda': 'RJ',
  'porto alegre': 'RS', gramado: 'RS', canela: 'RS', 'xangri-la': 'RS', pelotas: 'RS',
  'caxias do sul': 'RS', 'novo hamburgo': 'RS',
  florianopolis: 'SC', 'balneario camboriu': 'SC', joinville: 'SC', itajai: 'SC',
  blumenau: 'SC', chapeco: 'SC', 'sao jose': 'SC',
  curitiba: 'PR', londrina: 'PR', maringa: 'PR', cascavel: 'PR', 'foz do iguacu': 'PR',
  'ponta grossa': 'PR',
  'belo horizonte': 'MG', uberlandia: 'MG', uberaba: 'MG', 'juiz de fora': 'MG',
  'pocos de caldas': 'MG',
  salvador: 'BA', 'porto seguro': 'BA', ilheus: 'BA', 'feira de santana': 'BA',
  recife: 'PE', 'porto de galinhas': 'PE', olinda: 'PE',
  fortaleza: 'CE', 'jericoacoara': 'CE',
  brasilia: 'DF', goiania: 'GO', 'caldas novas': 'GO', anapolis: 'GO',
  manaus: 'AM', belem: 'PA', natal: 'RN', 'joao pessoa': 'PB', maceio: 'AL',
  aracaju: 'SE', vitoria: 'ES', 'vila velha': 'ES', 'campo grande': 'MS', cuiaba: 'MT',
  palmas: 'TO', 'rio branco': 'AC', 'porto velho': 'RO', 'boa vista': 'RR', macapa: 'AP',
  'sao luis': 'MA', teresina: 'PI',
};

export interface LocalInternacional {
  cidade: string;
  estado: string;
  arena: string;
  /** true quando a UF veio escrita na fonte; false quando derivada do mapa de cidades. */
  ufExplicita: boolean;
}

/**
 * Resolve cidade/UF de um texto de localização internacional em todos os
 * formatos plausíveis, sem inventar:
 * "Curitiba, PR" · "Curitiba, Paraná" · "Curitiba, Brazil" (mapa) ·
 * "Arena Beach, Santos" (arena + cidade) · "Santos" (mapa).
 */
export function resolverCidadeUfInternacional(raw: string | null | undefined): LocalInternacional | null {
  if (!raw) return null;
  const limpo = stripHtml(raw).replace(/\s+/g, ' ').trim().replace(/\s*[-–,]\s*(brazil|brasil|br)\.?$/i, '');
  if (!limpo) return null;

  // UF ou nome do estado explícitos no texto.
  const explicito = extrairCidadeUfDeTexto(limpo);
  if (explicito) {
    // "Arena Beach, Santos - SP": a cidade capturada pode trazer a arena
    // grudada; se o último segmento for cidade conhecida, separa.
    const segmentos = explicito.cidade.split(',').map((s) => s.trim()).filter(Boolean);
    const ultima = segmentos[segmentos.length - 1];
    if (segmentos.length > 1 && CIDADE_UF[normalizarTextoComparacao(ultima).trim()]) {
      return {
        cidade: ultima,
        estado: explicito.estado,
        arena: segmentos.slice(0, -1).join(', '),
        ufExplicita: true,
      };
    }
    return { cidade: explicito.cidade, estado: explicito.estado, arena: '', ufExplicita: true };
  }
  const partes = limpo.split(',').map((s) => s.trim()).filter(Boolean);
  if (partes.length >= 2) {
    const ufNome = normalizarUFEstrita(partes[partes.length - 1]);
    const cidade = partes[partes.length - 2];
    if (ufNome && cidadeRealValida(cidade)) {
      return {
        cidade,
        estado: ufNome,
        arena: partes.slice(0, -2).join(', '),
        ufExplicita: true,
      };
    }
  }

  // Sem UF no texto: cidade conhecida inequívoca (inteira ou último segmento,
  // quando o primeiro é a arena/venue).
  const candidatos = [limpo, partes[partes.length - 1] ?? ''];
  for (const candidato of candidatos) {
    const uf = CIDADE_UF[normalizarTextoComparacao(candidato).trim()];
    if (uf && cidadeRealValida(candidato)) {
      return {
        cidade: candidato,
        estado: uf,
        arena: candidato === limpo ? '' : partes.slice(0, -1).join(', '),
        ufExplicita: false,
      };
    }
  }
  return null;
}

/** Cidade conhecida citada como segmento final do nome do torneio (ex.: "M25 Curitiba"). */
function cidadeConhecidaNoNome(nome: string): LocalInternacional | null {
  const norm = normalizarTextoComparacao(nome).trim();
  const chaves = Object.keys(CIDADE_UF).sort((a, b) => b.length - a.length);
  for (const chave of chaves) {
    if (norm === chave || norm.endsWith(` ${chave}`) || norm.endsWith(`- ${chave}`)) {
      // Recupera a grafia original do trecho final.
      const cidade = nome.slice(nome.length - chave.length).trim();
      if (cidadeRealValida(cidade)) {
        return { cidade, estado: CIDADE_UF[chave], arena: '', ufExplicita: false };
      }
    }
  }
  return null;
}

interface ItfWttItem {
  tournamentKey?: string;
  tournamentName?: string;
  tournamentLink?: string;
  dates?: string;
  location?: string;
  venue?: string;
  city?: string;
  hostNation?: string;
  hostNationCode?: string;
  category?: string;
  prizeMoney?: string;
  [chave: string]: unknown;
}

/** ITF World Tennis Tour (M/F): etapas no Brasil ainda por começar, com cidade/UF e data reais. */
export function extrairItfWttBrasil(
  itensApi: ItfWttItem[],
  hojeISO: string
): { itens: TorneioNormalizado[]; descartadosSemLocal: number } {
  const itens: TorneioNormalizado[] = [];
  let descartadosSemLocal = 0;
  for (const ev of itensApi) {
    const brasil =
      ev.hostNationCode === 'BRA' || normalizarTextoComparacao(ev.hostNation || '') === 'brazil';
    if (!brasil || !ev.tournamentName || !ev.dates) continue;
    const d = parseDatasEn(ev.dates);
    if (!d || d.inicio <= hojeISO) continue;
    // Localização: venue/city/location da API; por último, cidade conhecida
    // no nome do torneio. Sem resolução, descarta (não entra como 'Brasil/BR').
    const local =
      resolverCidadeUfInternacional(ev.venue) ??
      resolverCidadeUfInternacional(ev.city) ??
      resolverCidadeUfInternacional(ev.location) ??
      cidadeConhecidaNoNome(ev.tournamentName);
    if (!local || !temLocalizacaoEData({ cidade: local.cidade, estado: local.estado, data_inicio: d.inicio })) {
      descartadosSemLocal++;
      continue;
    }
    const link = ev.tournamentLink
      ? `https://www.itftennis.com${ev.tournamentLink.startsWith('/') ? '' : '/'}${ev.tournamentLink}`
      : 'https://www.itftennis.com/en/tournament-calendar/mens-world-tennis-tour-calendar/';
    itens.push({
      external_key: gerarExternalKey('itf-wtt', ev.tournamentKey || `${ev.tournamentName}-${d.inicio}`),
      titulo: `${ev.tournamentName} (ITF World Tennis Tour)`.slice(0, 140),
      esporte: 'Tênis',
      data_inicio: d.inicio,
      data_fim: d.fim,
      prazo_inscricao: null, // calendário não expõe prazo; nunca inventar
      cidade: local.cidade,
      estado: local.estado,
      local_nome: local.arena || local.cidade,
      endereco: null,
      categorias: ev.category ? [ev.category] : [],
      modalidades: [],
      plataforma_origem: 'ITF',
      source_platform: 'itf',
      source_url: link,
      source_external_id: ev.tournamentKey ?? null,
      ingestion_method: 'api_feed',
      verification_status: 'verified',
      link_inscricao: link,
      valor_inscricao: null,
      premiacao: ev.prizeMoney && ev.prizeMoney !== '$0' ? `Premiação ITF ${ev.prizeMoney}` : null,
      descricao: `Etapa oficial ITF World Tennis Tour em ${local.cidade}/${local.estado}. Inscrição via sistema ITF/IPIN.`,
      imagem_url: null,
      campos_explicitos: { estado: local.ufExplicita, local_nome: Boolean(local.arena) },
    });
  }
  return { itens, descartadosSemLocal };
}

export async function coletarTorneiosItfWorldTennis(): Promise<{ itens: TorneioNormalizado[]; detalhes: string; permitirZero?: boolean }> {
  const hoje = getTodayISO();
  const itens: TorneioNormalizado[] = [];
  let analisadas = 0;
  let falhas = 0;
  let descartadosSemLocal = 0;
  for (const circuito of ['MT', 'WT']) {
    const { texto } = await buscar(
      `https://www.itftennis.com/tennis/api/TournamentApi/GetCalendar?circuitCode=${circuito}&take=250&dateFrom=${hoje}`
    );
    // Anti-bot devolve página HTML (Incapsula) com HTTP 200: não é JSON.
    if (!texto || texto.trim().startsWith('<')) {
      falhas++;
      continue;
    }
    let json: { items?: ItfWttItem[] };
    try {
      json = JSON.parse(texto) as { items?: ItfWttItem[] };
    } catch {
      falhas++;
      continue;
    }
    analisadas += json.items?.length ?? 0;
    const extraido = extrairItfWttBrasil(json.items ?? [], hoje);
    descartadosSemLocal += extraido.descartadosSemLocal;
    for (const item of extraido.itens) {
      if (!itens.some((x) => x.external_key === item.external_key)) itens.push(item);
    }
  }
  if (falhas === 2) {
    return {
      itens,
      permitirZero: true,
      detalhes: 'ITF World Tennis Tour: API pública bloqueada pelo anti-bot hoje (MT e WT); monitorado diariamente.',
    };
  }
  return {
    itens,
    permitirZero: true,
    detalhes: `${analisadas} etapas mundiais analisadas (MT+WT); ${itens.length} no Brasil ainda por começar com cidade/UF e data${descartadosSemLocal ? `; ${descartadosSemLocal} etapa(s) brasileira(s) descartada(s) sem cidade/UF resolvível na fonte` : ''}.${itens.length === 0 ? ' Nenhuma etapa brasileira futura no calendário agora — zero esperado, não é falha.' : ''}`,
  };
}

/** FIP Padel: calendário público por ano (padrão liberado no robots.txt), só etapas no Brasil. */
export function extrairFipBrasil(html: string, hojeISO: string): TorneioNormalizado[] {
  const texto = stripHtml(html).replace(/\s+/g, ' ');
  const itens: TorneioNormalizado[] = [];
  // Formato do calendário: "<nível> <Cidade> - Brazil <datas>" (a cidade pode
  // vir com UF/estado, ex.: "Curitiba, PR - Brazil"). O trecho antes de
  // "- Brazil" pode trazer o nível do torneio grudado; ele é separado e a
  // cidade precisa resolver sem chute.
  const re =
    /([A-Z][\wÀ-ÿ' .,/-]{2,80}?)\s*[-–—]\s*(?:Brazil|Brasil)\b[^]{0,160}?(\d{1,2}\s+[A-Za-z]{3,9}(?:\s+\d{4})?\s*(?:to|-)\s*\d{1,2}\s+[A-Za-z]{3,9}\s+\d{4}|\d{1,2}\s+[A-Za-z]{3,9}\s+\d{4})/g;
  for (const m of texto.matchAll(re)) {
    const d = parseDatasEn(m[2]);
    if (!d || d.inicio <= hojeISO) continue;
    let trecho = m[1].trim();
    // Corta resíduo do card anterior (datas/números soltos no início).
    trecho = trecho.replace(/^.*?\b20\d{2}\b\s*/, '').trim() || trecho;
    const nivel = trecho.match(
      /\b(FIP\s+(?:Bronze|Silver|Gold|Platinum|Rise|Promises)|Premier\s+Padel\s+(?:P1|P2|Major)|Cupra\s+FIP\s+Tour)\b/i
    )?.[1];
    const semNivel = trecho
      .replace(/\b(FIP\s+(?:Bronze|Silver|Gold|Platinum|Rise|Promises|Tour)|Premier\s+Padel\s+(?:P1|P2|Major)?|Cupra)\b/gi, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    const local =
      resolverCidadeUfInternacional(semNivel) ??
      resolverCidadeUfInternacional(semNivel.split(/\s{2,}|[|·]/).pop()) ??
      cidadeConhecidaNoNome(semNivel);
    if (!local || !temLocalizacaoEData({ cidade: local.cidade, estado: local.estado, data_inicio: d.inicio })) {
      continue; // sem cidade/UF real: descarta, não entra como 'Brasil/BR'
    }
    const externalKey = gerarExternalKey('fip', `${local.cidade}-${d.inicio}`);
    if (itens.some((x) => x.external_key === externalKey)) continue;
    itens.push({
      external_key: externalKey,
      titulo: `FIP Padel — ${local.cidade} (Brasil)`,
      esporte: 'Padel',
      data_inicio: d.inicio,
      data_fim: d.fim,
      prazo_inscricao: null, // calendário não expõe prazo; nunca inventar
      cidade: local.cidade,
      estado: local.estado,
      local_nome: local.arena || local.cidade,
      endereco: null,
      categorias: nivel ? [nivel.replace(/\s+/g, ' ')] : [],
      modalidades: [],
      plataforma_origem: 'FIP',
      source_platform: 'fip',
      source_url: 'https://www.padelfip.com/calendar-premier-padel/',
      ingestion_method: 'url_parser',
      verification_status: 'verified',
      link_inscricao: 'https://www.padelfip.com/calendar-premier-padel/',
      valor_inscricao: null,
      premiacao: null,
      descricao: `Etapa oficial do circuito FIP em ${local.cidade}/${local.estado}. Inscrição por ranking/licença FIP.`,
      imagem_url: null,
      campos_explicitos: { estado: local.ufExplicita, local_nome: Boolean(local.arena) },
    });
  }
  return itens;
}

export async function coletarTorneiosFip(): Promise<{ itens: TorneioNormalizado[]; detalhes: string; permitirZero?: boolean }> {
  const hoje = getTodayISO();
  const ano = Number(hoje.slice(0, 4));
  // Ano corrente e seguinte: etapa brasileira anunciada para o ano que vem
  // precisa entrar assim que o calendário virar.
  const itens: TorneioNormalizado[] = [];
  let lidos = 0;
  let bloqueado = false;
  for (const a of [ano, ano + 1]) {
    const { status, texto } = await buscar(`https://www.padelfip.com/calendar-premier-padel/?events-year=${a}`);
    if (status === 403 || status === 429) {
      bloqueado = true;
      break; // para sem insistir
    }
    if (!texto) continue;
    lidos++;
    for (const item of extrairFipBrasil(texto, hoje)) {
      if (!itens.some((x) => x.external_key === item.external_key)) itens.push(item);
    }
  }
  if (bloqueado && lidos === 0) {
    return {
      itens,
      permitirZero: true,
      detalhes: 'FIP: calendário público bloqueou a leitura (403/429) hoje; monitor interrompido sem insistir.',
    };
  }
  if (lidos === 0) throw new Error('FIP: calendário público não respondeu.');
  return {
    itens,
    permitirZero: true,
    detalhes: itens.length
      ? `${itens.length} etapa(s) FIP no Brasil com cidade/UF e data nos calendários ${ano}/${ano + 1}.`
      : `Calendários FIP ${ano}/${ano + 1} lidos; nenhuma etapa no Brasil ainda por começar com cidade/UF resolvível — zero esperado, monitorado diariamente.`,
  };
}

/**
 * Tournify: Explore público com inscrições abertas; só entra evento no
 * Brasil (BR) de esporte de raquete, com cidade/UF e data.
 * Formato real do card (conferido 20/12/2026):
 * "December 27 - December 28, 2026 Eldon Celtic Winter Tournament 2026
 *  (Reading) Reading, GB" — datas, título e "Cidade, CC" no fim.
 */
export function extrairTournifyBrasil(html: string, hojeISO: string): TorneioNormalizado[] {
  const itens: TorneioNormalizado[] = [];
  for (const m of html.matchAll(/<a[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi)) {
    const texto = stripHtml(m[2]).replace(/\s+/g, ' ').trim();
    if (!/,\s*BR\b/.test(texto)) continue;
    const norm = normalizarTextoComparacao(texto);
    const esporte: EsporteSync | null = norm.includes('padel')
      ? 'Padel'
      : norm.includes('beach tennis')
        ? 'Beach Tennis'
        : norm.includes('pickleball')
          ? 'Pickleball'
          : norm.includes('tennis') || norm.includes('tenis')
            ? 'Tênis'
            : null;
    if (!esporte) continue;
    const d = parseDatasEn(texto);
    if (!d || d.inicio <= hojeISO) continue;

    // Cidade/UF: "Cidade, UF, BR" explícito, ou cidade conhecida inequívoca
    // como trecho final antes de ", BR". Título grudado na cidade não entra.
    const antesBr = texto.replace(/,\s*BR\b.*$/, '').trim();
    let local: LocalInternacional | null = null;
    // "Cidade, UF, BR" só é separável do título com delimitador antes da
    // cidade ("- Santos, SP, BR") ou cidade conhecida no trecho final;
    // sem isso, título e cidade vêm grudados e não dá para não inventar.
    const comUf = antesBr.match(/(?:[-–—|·]\s*)([A-ZÀ-Ú][\wÀ-ÿ' .-]{1,50}?),\s*([A-Z]{2})$/);
    const ufExplicita = comUf ? normalizarUFEstrita(comUf[2]) : null;
    if (comUf && ufExplicita && cidadeRealValida(comUf[1].trim())) {
      local = { cidade: comUf[1].trim(), estado: ufExplicita, arena: '', ufExplicita: true };
    }
    if (!local) {
      const conhecida = cidadeConhecidaNoNome(antesBr.replace(/,\s*[A-Z]{2}$/, ''));
      const ufFinal = normalizarUFEstrita(antesBr.match(/,\s*([A-Z]{2})$/)?.[1]);
      if (conhecida && (!ufFinal || ufFinal === conhecida.estado)) {
        local = ufFinal ? { ...conhecida, ufExplicita: true } : conhecida;
      }
    }
    if (!local || !temLocalizacaoEData({ cidade: local.cidade, estado: local.estado, data_inicio: d.inicio })) {
      continue;
    }

    // Título limpo: sem o prefixo de datas e sem o sufixo "Cidade, BR".
    let titulo = texto
      .replace(/^.*?\b20\d{2}\b\s*/, '')
      .replace(new RegExp(`\\s*${local.cidade.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*,\\s*(?:[A-Z]{2}\\s*,\\s*)?BR\\b.*$`, 'i'), '')
      .replace(/\s+/g, ' ')
      .trim();
    if (!titulo) titulo = texto.slice(0, 120);
    // Arena entre parênteses no título, só com palavra de local explícita.
    const arenaParenteses = titulo.match(/\(([^)]*(?:arena|clube|quadra|beach|padel|complexo|centro)[^)]*)\)/i)?.[1]?.trim();
    const link = m[1].startsWith('http')
      ? m[1]
      : `https://tournifyapp.com${m[1].startsWith('/') ? '' : '/'}${m[1]}`;
    itens.push({
      external_key: gerarExternalKey('tournify', link),
      titulo: titulo.slice(0, 140),
      esporte,
      data_inicio: d.inicio,
      data_fim: d.fim,
      prazo_inscricao: null, // Explore não expõe prazo; nunca inventar
      cidade: local.cidade,
      estado: local.estado,
      local_nome: arenaParenteses || local.arena || local.cidade,
      endereco: null,
      categorias: extrairCategorias(titulo, { semPadrao: true }),
      modalidades: extrairModalidades(titulo, esporte, { semPadrao: true }),
      plataforma_origem: 'Tournify',
      source_platform: 'tournify',
      source_url: link,
      ingestion_method: 'url_parser',
      verification_status: 'verified',
      link_inscricao: link,
      valor_inscricao: null,
      premiacao: null,
      descricao: 'Evento público com inscrições abertas no Tournify.',
      imagem_url: null,
      campos_explicitos: { estado: local.ufExplicita, local_nome: Boolean(arenaParenteses || local.arena) },
    });
  }
  return itens;
}

export async function coletarTorneiosTournify(): Promise<{ itens: TorneioNormalizado[]; detalhes: string; permitirZero?: boolean }> {
  const hoje = getTodayISO();
  const itens: TorneioNormalizado[] = [];
  let lidas = 0;
  let bloqueado = false;
  for (const pagina of [1, 2, 3]) {
    const { status, texto } = await buscar(
      `https://tournifyapp.com/en/explore?openForRegistration=true${pagina > 1 ? `&page=${pagina}` : ''}`
    );
    if (status === 403 || status === 429) {
      bloqueado = true;
      break;
    }
    if (!texto) continue;
    lidas++;
    for (const item of extrairTournifyBrasil(texto, hoje)) {
      if (!itens.some((x) => x.external_key === item.external_key)) itens.push(item);
    }
  }
  if (bloqueado && lidas === 0) {
    return {
      itens,
      permitirZero: true,
      detalhes: 'Tournify: Explore público bloqueou a leitura (403/429) hoje; monitor interrompido sem insistir.',
    };
  }
  if (lidas === 0) throw new Error('Tournify: Explore público não respondeu.');
  return {
    itens,
    permitirZero: true,
    detalhes: itens.length
      ? `${itens.length} evento(s) de raquete no Brasil com inscrições abertas, cidade/UF e data.`
      : 'Explore público lido; nenhum evento de raquete no Brasil com cidade/UF resolvível agora (base atual é europeia) — zero esperado, monitorado diariamente.',
  };
}
