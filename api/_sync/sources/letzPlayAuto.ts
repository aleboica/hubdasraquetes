import { extrairTorneiosDeHtmlLetzPlay } from '../parse_letzplay_html.js';
import {
  gerarExternalKey,
  getTodayISO,
  normalizarTextoComparacao,
  stripHtml,
} from '../normalizer.js';
import type { TorneioNormalizado } from '../types.js';
import { inferirEsporteLetzPlay } from './letzPlay.js';

/**
 * Coleta automática e pública do LetzPlay.
 *
 * O LetzPlay não tem API pública nem sitemap de torneios: cada organizador
 * (federação, circuito, arena) tem um hub público em letzplay.me/<hub>/tourneys.
 * O robots.txt permite indexação/busca (Content-Signal: search=yes, Allow: /,
 * bloqueando só /me e /password/new). Coletamos apenas metadados públicos de
 * torneios abertos a qualquer atleta — nunca jogadores, inscritos ou placares,
 * e nunca torneios fechados só para sócios/membros.
 *
 * Para não martelar o portal nem estourar o tempo da função: hubs conhecidos
 * em rotação diária (cada hub é revisitado a cada poucos dias), página 1 da
 * listagem, detalhe só de torneio com categorias em andamento (inscrição
 * aberta), concorrência 2 e pausa entre lotes. Nunca ler todos os hubs numa
 * rodada só: a expansão de 20/12 estourou os 60s da função (sem log) e
 * multiplicou os 403. Orçamento de tempo interno garante que a rodada
 * sempre termina e grava o log com os números medidos.
 *
 * Regras do Hub: só torneio futuro, aberto ao público e com inscrição
 * aberta comprovada (categorias em andamento ou prazo futuro); localização
 * (cidade/UF reais da página) e data são obrigatórias — sem cidade/UF o
 * torneio é descartado, nunca entra com "A confirmar"/"BR" nem com marca
 * da fonte no local/descrição. Categoria/modalidade podem faltar (vazias).
 */

const USER_AGENT =
  'Mozilla/5.0 (compatible; HubDasRaquetesBot/1.0; +https://hubdasraquetes.vercel.app)';

/** Hubs de federações/circuitos: revisitados todos os dias. */
export const HUBS_PRIORITARIOS_LETZPLAY = [
  'CBBT',
  'CBBT-FGBT',
  'cbbt-juniortour',
  'FMT',
  'FPET-BT',
  'circuito-rj',
  'LRToficial',
  'schneider-bt',
  'liga-goiana',
  'fbv',
];

/** Hubs públicos conhecidos (arenas/circuitos com torneios futuros já vistos no Hub). */
export const HUBS_CONHECIDOS_LETZPLAY = [
  'BBCSports', 'CBBT', 'CBBT-FGBT', 'FMT', 'FPET-BT', 'LBA', 'LIPBT',
  'LRToficial', 'SHC-Tenis', 'acape', 'acquabeacharena', 'adamantinatc', 'afc',
  'aligaaresbt', 'apvbeachsports', 'aranduesportes', 'arena-joaomenezes',
  'arena-nationbt', 'arenabeachcv', 'arenabeachpe', 'arenabeachtennisrioclaro',
  'arenabh', 'arenacolinabs', 'arenaguarani', 'arenaitabeach', 'arenasportbeach',
  'arenavignabeachsports', 'assespgonzaga', 'atlantida-complecso', 'avaretennis',
  'beach-one', 'beachcupeventos', 'beachentreamigos', 'beachgold', 'beachpointmg',
  'beachsci', 'beachsportstiete', 'beachtennisribeiraobt22', 'brazucabeach',
  'brbeachs', 'bt-sportsarena', 'btventura', 'caraivabs', 'cbbt-juniortour',
  'chabeachdaliz', 'chapeopendetennis', 'circuito-proam', 'circuito-rj',
  'circuitooeste', 'circuitoraka', 'copadda', 'copahipica', 'ctlimeiratennisbeach',
  'dunabeachclub', 'elitefemininabt', 'eltexsalliancepickleball', 'emendes',
  'entreelasbeachtennisexperience', 'fbv', 'ferasdobeach', 'goldbt', 'housearena',
  'infinitybs', 'jasports', 'jvbeachce', 'kioskbeachtennis', 'leader-tennis',
  'liga-goiana', 'ligaprimebt', 'litoralbeachclub', 'lokas', 'm2beach',
  'marcaobeach', 'matchpointperdoes', 'may-goldenclub', 'miamibeacharena',
  'monsubeachtenis', 'naopara-bt', 'newestrela', 'nubeach', 'ohanaarenabeach',
  'openbeachfernandopolis', 'palmbeachsportclub', 'pantanalbs', 'penareia-bs',
  'pickleball-ms', 'pirikito-tennis', 'pointmel', 'posto012', 'praiaclubsports',
  'quadradebeachamarasales', 'resenhabeachdelas', 'riobeach-rioclaro', 'rivierabs',
  'rqnclub', 'sbmiguelopolis', 'schneider-bt', 'smartbt', 'smilebt',
  'summer-beach-club', 'sunsetbeachsp', 'tanaareiabeachsports',
  'torneiodascoresbt', 'torneiosdebeachtennisce', 'valebeach', 'vbjaguaribe',
  'vidativabt',
];

export interface LinkTorneioLetzPlay {
  slug: string;
  id: string;
  url: string;
  titulo: string;
  categoriasAbertas: number | null;
}

/** Extrai links de torneio da listagem pública do hub, com o nº de categorias em andamento do card. */
export function extrairLinksTorneiosHub(html: string): LinkTorneioLetzPlay[] {
  const porId = new Map<string, LinkTorneioLetzPlay>();
  const anchorRegex =
    /<a\b[^>]*href=["']((?:https?:\/\/(?:www\.|embed\.)?letzplay\.me)?\/([a-z0-9_-]+)\/(?:tourneys|tournaments)\/(\d+)[^"']*)["'][^>]*>([\s\S]*?)<\/a>/gi;
  let match: RegExpExecArray | null;
  while ((match = anchorRegex.exec(html)) !== null) {
    const slug = match[2];
    const id = match[3];
    if (porId.has(id)) continue;
    const inner = match[4];
    const ctx = html.slice(match.index, Math.min(html.length, match.index + match[0].length + 900));
    const textoCtx = stripHtml(ctx);
    const abertasMatch = textoCtx.match(/(\d+)\s+em andamento/i);
    const altMatch = inner.match(/alt=["']([^"']+)["']/i);
    const headingMatch = inner.match(/<h[1-6][^>]*>([\s\S]*?)<\/h[1-6]>/i);
    const titulo = stripHtml(altMatch?.[1] ?? headingMatch?.[1] ?? '').replace(/\s+/g, ' ').trim();
    porId.set(id, {
      slug,
      id,
      url: `https://letzplay.me/${slug}/tourneys/${id}`,
      titulo,
      categoriasAbertas: abertasMatch ? Number(abertasMatch[1]) : null,
    });
  }
  return Array.from(porId.values());
}

const MESES: Record<string, number> = {
  jan: 1, fev: 2, mar: 3, abr: 4, mai: 5, jun: 6,
  jul: 7, ago: 8, set: 9, out: 10, nov: 11, dez: 12,
};

/** Maior prazo "Inscrições até dd/mmm[/aaaa]" da página de detalhe, em ISO. */
export function extrairPrazoInscricaoLetzPlay(texto: string, hojeISO: string): string | null {
  const anoRef = Number(hojeISO.slice(0, 4));
  const prazos: string[] = [];
  const regex = /Inscri[çc][õo]es\s+at[ée]\s+(\d{1,2})\/([a-zç]{3})(?:\/(\d{4}))?/gi;
  let m: RegExpExecArray | null;
  while ((m = regex.exec(texto)) !== null) {
    const mes = MESES[m[2].toLowerCase()];
    if (!mes) continue;
    const dia = Number(m[1]);
    let ano = m[3] ? Number(m[3]) : anoRef;
    let iso = `${ano}-${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}`;
    if (!m[3] && iso < hojeISO) {
      ano += 1;
      iso = `${ano}-${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}`;
    }
    prazos.push(iso);
  }
  return prazos.length > 0 ? prazos.sort()[prazos.length - 1] : null;
}

/** Torneio fechado só para sócios/membros não entra no Hub (regra da usuária). */
export function torneioFechadoParaMembros(texto: string): boolean {
  const norm = normalizarTextoComparacao(texto);
  const fechado =
    /(exclusivo|somente|apenas|so)\s+para\s+(socios|membros|associados|alunos)/.test(norm) ||
    /torneio\s+interno/.test(norm) ||
    /(socios|membros)\s+do\s+clube\s+apenas/.test(norm);
  if (!fechado) return false;
  // Se também vende para não sócios, é aberto ao público.
  return !/nao\s+(socios|associados|membros)/.test(norm);
}

/** Fatia de hubs do dia: prioritários sempre + rotação determinística dos demais. */
export function hubsDoDia(hojeISO: string, tamanhoFatia = 36): string[] {
  const todos = Array.from(new Set(HUBS_CONHECIDOS_LETZPLAY));
  const restantes = todos.filter((h) => !HUBS_PRIORITARIOS_LETZPLAY.includes(h));
  const diaNumero = Math.floor(Date.parse(`${hojeISO}T12:00:00Z`) / 86400000);
  const totalFatias = Math.max(1, Math.ceil(restantes.length / tamanhoFatia));
  const fatia = ((diaNumero % totalFatias) + totalFatias) % totalFatias;
  const doDia = restantes.slice(fatia * tamanhoFatia, (fatia + 1) * tamanhoFatia);
  return Array.from(new Set([...HUBS_PRIORITARIOS_LETZPLAY, ...doDia]));
}

async function fetchHtml(
  url: string,
  fetchImpl: typeof fetch,
  timeoutMs = 9000
): Promise<{ html: string | null; status: number }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetchImpl(url, {
      headers: { 'User-Agent': USER_AGENT, Accept: 'text/html,application/xhtml+xml' },
      signal: controller.signal,
    });
    if (!res.ok) return { html: null, status: res.status };
    return { html: await res.text(), status: res.status };
  } catch {
    return { html: null, status: 0 };
  } finally {
    clearTimeout(timer);
  }
}

async function emLotes<T, R>(
  itens: T[],
  concorrencia: number,
  pausaMs: number,
  fn: (item: T) => Promise<R>,
  prazoFinalMs?: number
): Promise<{ resultados: R[]; pulados: number }> {
  const resultados: R[] = [];
  let pulados = 0;
  for (let i = 0; i < itens.length; i += concorrencia) {
    if (prazoFinalMs !== undefined && Date.now() > prazoFinalMs) {
      pulados = itens.length - i;
      break;
    }
    const lote = itens.slice(i, i + concorrencia);
    resultados.push(...(await Promise.all(lote.map(fn))));
    if (pausaMs > 0 && i + concorrencia < itens.length) {
      await new Promise((r) => setTimeout(r, pausaMs));
    }
  }
  return { resultados, pulados };
}

export interface OpcoesColetaLetzPlay {
  fetchImpl?: typeof fetch;
  hojeISO?: string;
  hubs?: string[];
  maxDetalhes?: number;
  pausaMs?: number;
  /** Orçamento total da coleta; o restante fica para gravar log/upsert. */
  orcamentoMs?: number;
}

export async function coletarTorneiosLetzPlayAuto(
  opcoes: OpcoesColetaLetzPlay = {}
): Promise<{ itens: TorneioNormalizado[]; detalhes: string }> {
  const fetchImpl = opcoes.fetchImpl ?? fetch;
  const hoje = opcoes.hojeISO ?? getTodayISO();
  const hubs = opcoes.hubs ?? hubsDoDia(hoje);
  const maxDetalhes = opcoes.maxDetalhes ?? 36;
  const pausaMs = opcoes.pausaMs ?? 500;
  const inicioMs = Date.now();
  const prazoFinalMs = inicioMs + (opcoes.orcamentoMs ?? 42000);

  let hubsOk = 0;
  let hubsFalha = 0;
  let hubsBloqueados = 0;
  let linksExtraidos = 0;
  let hubsSemLinks = 0;
  let embedTentados = 0;
  let embedOk = 0;
  let paginasLogin = 0;
  let paginasChallenge = 0;
  const hubsLidos: string[] = [];
  const candidatos = new Map<string, LinkTorneioLetzPlay>();

  const rodadaHubs = await emLotes(hubs, 2, pausaMs, async (hub) => {
    // Medido em 20/12 23h23 UTC: a listagem principal responde 200 com
    // tela de login/challenge e 0 links; a listagem embed (feita para
    // incorporação em sites de terceiros) trouxe os links (6/7 hubs).
    // Embed primeiro; principal só como reserva se o embed falhar.
    embedTentados += 1;
    const embed = await fetchHtml(`https://embed.letzplay.me/${hub}/tourneys`, fetchImpl);
    let links = embed.html ? extrairLinksTorneiosHub(embed.html) : [];
    if (links.length > 0) {
      embedOk += 1;
      hubsOk += 1;
      hubsLidos.push(hub);
    } else {
      const { html, status } = await fetchHtml(`https://letzplay.me/${hub}/tourneys`, fetchImpl);
      if (!html) {
        hubsFalha += 1;
        if (status === 403 || status === 429 || embed.status === 403 || embed.status === 429) {
          hubsBloqueados += 1;
        }
        return;
      }
      hubsOk += 1;
      hubsLidos.push(hub);
      links = extrairLinksTorneiosHub(html);
      if (links.length === 0) {
        hubsSemLinks += 1;
        const lower = html.toLowerCase();
        if (lower.includes('realizar o login') || lower.includes('sign in')) paginasLogin += 1;
        if (lower.includes('just a moment') || lower.includes('challenge') || lower.includes('cf-chl')) {
          paginasChallenge += 1;
        }
      }
    }
    linksExtraidos += links.length;
    for (const link of links) {
      // Só detalhe de torneio com categoria em andamento (inscrição aberta);
      // card sem essa informação também é tentado, o detalhe decide.
      if (link.categoriasAbertas === 0) continue;
      if (!candidatos.has(link.id)) candidatos.set(link.id, link);
    }
  }, prazoFinalMs);

  if (hubsOk === 0) {
    throw new Error(
      `LetzPlay: nenhum dos ${hubs.length} hubs públicos respondeu — coleta automática falhou (não é zero torneio).`
    );
  }

  const listaCandidatos = Array.from(candidatos.values())
    .sort((a, b) => (b.categoriasAbertas ?? 0) - (a.categoriasAbertas ?? 0))
    .slice(0, maxDetalhes);
  const itens: TorneioNormalizado[] = [];
  let fechadosMembros = 0;
  let jaComecados = 0;
  let semEsporte = 0;
  let semLocal = 0;
  let semInscricaoAberta = 0;
  let detalhesFalha = 0;
  let detalhesBloqueados = 0;
  let detalhesLidos = 0;

  const rodadaDetalhes = await emLotes(listaCandidatos, 2, pausaMs, async (link) => {
    // Detalhe principal bloqueou 17/17 em 20/12 23h23 UTC; embed primeiro.
    let { html, status } = await fetchHtml(
      link.url.replace('https://letzplay.me/', 'https://embed.letzplay.me/'),
      fetchImpl
    );
    if (!html) {
      const reserva = await fetchHtml(link.url, fetchImpl);
      html = reserva.html;
      status = reserva.status;
    }
    if (!html) {
      detalhesFalha += 1;
      if (status === 403 || status === 429) detalhesBloqueados += 1;
      return;
    }
    detalhesLidos += 1;
    const texto = stripHtml(html);
    if (torneioFechadoParaMembros(texto)) {
      fechadosMembros += 1;
      return;
    }
    const extraidos = extrairTorneiosDeHtmlLetzPlay(html, hoje, link.url);
    const raw = extraidos.find((x) => x.external_key === `letzplay:${link.id}`) ?? extraidos[0];
    if (!raw) return;
    if (raw.data_inicio <= hoje) {
      jaComecados += 1;
      return;
    }
    const prazo = extrairPrazoInscricaoLetzPlay(texto, hoje);
    if (prazo && prazo < hoje) {
      jaComecados += 1;
      return;
    }
    // Inscrição aberta precisa estar comprovada: categorias em andamento
    // no card ou prazo futuro no detalhe. Sem prova, não entra.
    if (!((link.categoriasAbertas ?? 0) > 0 || (prazo !== null && prazo >= hoje))) {
      semInscricaoAberta += 1;
      return;
    }
    // Localização é vital: cidade/UF reais da página ou descarta.
    if (!raw.cidade || !raw.estado) {
      semLocal += 1;
      return;
    }
    const esporte = inferirEsporteLetzPlay(raw.titulo, link.slug);
    if (!esporte) {
      semEsporte += 1;
      return;
    }
    itens.push({
      external_key: gerarExternalKey('letzplay', link.id),
      titulo: raw.titulo,
      esporte,
      data_inicio: raw.data_inicio,
      data_fim: raw.data_fim,
      prazo_inscricao: prazo,
      cidade: raw.cidade,
      estado: raw.estado,
      local_nome: `${raw.cidade} - ${raw.estado}`,
      endereco: null,
      categorias: [],
      modalidades: [],
      plataforma_origem: 'LetzPlay',
      link_inscricao: link.url,
      valor_inscricao: null,
      premiacao: null,
      descricao: null,
      imagem_url: null,
    });
  }, prazoFinalMs);

  const detalhes =
    `LetzPlay automático: ${hubsOk}/${hubs.length} hubs públicos lidos hoje ` +
    `(${hubsFalha} sem resposta, ${hubsBloqueados} bloqueios 403/429, ` +
    `${rodadaHubs.pulados} pulados por orçamento de tempo), ` +
    `${linksExtraidos} links de torneio nas listagens ` +
    `(${hubsSemLinks} hubs lidos sem links, ${paginasLogin} com login, ` +
    `${paginasChallenge} com challenge, embed ${embedOk}/${embedTentados} com links), ` +
    `${candidatos.size} candidatos com inscrição aberta, ` +
    `${detalhesLidos}/${listaCandidatos.length} páginas de detalhe lidas ` +
    `(${detalhesFalha} falhas, ${detalhesBloqueados} bloqueios 403/429, ` +
    `${rodadaDetalhes.pulados} pulados por orçamento de tempo), ` +
    `${itens.length} torneios futuros abertos ao público com cidade/UF; ` +
    `descartados: ${jaComecados} já começados/prazo vencido, ${fechadosMembros} fechados para membros, ` +
    `${semLocal} sem cidade/UF na página, ${semInscricaoAberta} sem inscrição aberta comprovada, ` +
    `${semEsporte} sem esporte identificável. ` +
    `hubs lidos: ${hubsLidos.join(', ')}. ` +
    `Rotação diária (${HUBS_CONHECIDOS_LETZPLAY.length} hubs conhecidos), ` +
    `concorrência 2, pausa ${pausaMs}ms, ${Math.round((Date.now() - inicioMs) / 1000)}s de coleta.`;

  return { itens, detalhes };
}
