import {
  gerarExternalKey,
  getMinActiveDateISO,
  getTodayISO,
  isTorneioVigenteD1,
  normalizarEsporteExplicito,
  normalizarStatusTorneio,
  normalizarUFEstrita,
  normalizarUrlSegura,
} from '../normalizer.js';
import type { TorneioNormalizado } from '../types.js';

// BoraProPlay — investigação profunda sem login (20/12/2026):
// - Versão web existe: boraproplay.me redireciona para boraproplay.com
//   (Flutter Web, Firebase Hosting; rotas /TorneioBusca, /TorneioDetalhe,
//   /ArenaBusca, /redirect?id=...). Sem robots.txt/sitemap reais (fallback
//   da SPA), sem páginas indexadas de torneio/arena, OG genérico.
// - Backend é Firestore (projeto público no bundle). A consulta de
//   descoberta que o próprio app usa (torneio onde visivel == "Todos" e
//   dataFimJogos futuro) e o documento de um torneio conhecido retornam
//   403 sem login: as regras exigem autenticação para torneio, ranking,
//   evento, categoria, feed e destaque. Nenhuma conta é criada e nenhum
//   login é contornado aqui.
// - Público sem login: coleção `arena` (182 arenas em 20/12/2026; leitura
//   sempre com máscara de campos, pois o documento completo traz campos
//   sensíveis que nunca devem ser coletados), resolução de link
//   compartilhado na coleção `redirect` (id -> urlPagina com torneioRef)
//   e contagem agregada de arenas.
// Este módulo é importador + monitor: roda no cron diário com poucas
// requisições, para em 403/429 sem insistir e, se um dia a consulta
// pública de torneios abrir (ou um torneio de link compartilhado ficar
// legível), importa só o que passar nas regras do Hub: visivel "Todos"
// (aberto ao público, fora ranking interno de arena/professor), início
// futuro (D+1), prazo de inscrição aberto e coerente, cidade/UF e data
// reais (nunca inventados), esporte de raquete explícito. Dedupe pelo
// id do documento + dedupe_key cruzada do upsert.
const FIRESTORE =
  'https://firestore.googleapis.com/v1/projects/bora-pro-play-ric13/databases/(default)/documents';
const HEADERS = {
  'Content-Type': 'application/json',
  Accept: 'application/json',
  'User-Agent':
    'Mozilla/5.0 (compatible; HubDasRaquetesBot/1.0; +https://github.com/aleboica/hubdasraquetes)',
};

// Links compartilhados públicos e indexados, usados só como sonda do
// monitor (resolução redirect -> torneioRef). Novos links de organizadores
// entram sem mexer no código pela variável BORA_PRO_PLAY_LINKS
// (URLs ou ids separados por vírgula/espaço, no máximo 20 no total).
const LINKS_PUBLICOS_CONHECIDOS = [
  'https://boraproplay.app.link/redirect?id=lymqype4',
  'https://boraproplay.app.link/redirect?id=on1b9c38',
];

const BLOQUEIO_NOME =
  /\b(interno|interna|s[óo]cios|membros|alunos|clubinho|clubistas|interclubes|condom[íi]nio|filiados|filia[çc][ãa]o)\b/i;

// Campos seguros do torneio. Nunca pedir whatsapp, chavePIX,
// administradores ou qualquer dado pessoal/financeiro.
const CAMPOS_TORNEIO = [
  'nomeTorneio',
  'imagemTorneio',
  'dataInicioInscricoes',
  'dataFimInscricoes',
  'dataInicioJogos',
  'dataFimJogos',
  'localTorneio',
  'cidadeTorneio',
  'nomeLocal',
  'enderecoCompletoLocal',
  'modalidadeTorneio',
  'statusTorneio',
  'visivel',
  'idArenaTorneio',
  'idArenaLocalTorneio',
];

type ValorFirestore = Record<string, unknown>;

export interface DocumentoFirestore {
  id: string;
  campos: Record<string, unknown>;
}

export function valorFirestore(v: ValorFirestore | undefined): unknown {
  if (!v || typeof v !== 'object') return null;
  if ('stringValue' in v) return v.stringValue;
  if ('booleanValue' in v) return v.booleanValue;
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return v.doubleValue;
  if ('timestampValue' in v) return v.timestampValue;
  if ('referenceValue' in v) return v.referenceValue;
  if ('nullValue' in v) return null;
  if ('arrayValue' in v) {
    const values = (v.arrayValue as { values?: ValorFirestore[] })?.values ?? [];
    return values.map((item) => valorFirestore(item));
  }
  if ('mapValue' in v) {
    const fields = (v.mapValue as { fields?: Record<string, ValorFirestore> })?.fields ?? {};
    return Object.fromEntries(Object.entries(fields).map(([k, val]) => [k, valorFirestore(val)]));
  }
  return null;
}

export function documentoFirestore(doc: {
  name?: string;
  fields?: Record<string, ValorFirestore>;
}): DocumentoFirestore {
  const id = (doc.name ?? '').split('/').pop() ?? '';
  const campos: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(doc.fields ?? {})) campos[k] = valorFirestore(v);
  return { id, campos };
}

/** Extrai o id de um link compartilhado (app.link/me/com) ou aceita o id puro. */
export function extrairIdCompartilhamento(raw: string): string | null {
  const texto = raw.trim();
  if (!texto) return null;
  if (/^[a-z0-9]{6,16}$/i.test(texto)) return texto;
  try {
    const u = new URL(texto);
    if (!/(^|\.)boraproplay\.(app\.link|me|com)$/i.test(u.hostname)) return null;
    const id = u.searchParams.get('id')?.trim();
    return id && /^[a-z0-9]{6,16}$/i.test(id) ? id : null;
  } catch {
    return null;
  }
}

/** urlPagina do redirect, ex.: "TorneioDetalhe?arenaItem=X&torneioRef=Y". */
export function parseUrlPagina(urlPagina: string): {
  pagina: string;
  torneioRef: string | null;
  arenaItem: string | null;
} {
  const [paginaRaw, queryRaw = ''] = urlPagina.split('?');
  const params = new URLSearchParams(queryRaw);
  const torneioRef = params.get('torneioRef') || params.get('torneioItem');
  const arenaItem = params.get('arenaItem') || params.get('arena');
  return {
    pagina: (paginaRaw ?? '').replace(/^\//, ''),
    torneioRef: torneioRef && /^[A-Za-z0-9_-]{8,64}$/.test(torneioRef) ? torneioRef : null,
    arenaItem: arenaItem && /^[A-Za-z0-9_-]{8,64}$/.test(arenaItem) ? arenaItem : null,
  };
}

function texto(v: unknown): string {
  return typeof v === 'string' ? v.trim() : '';
}

function dataISO(v: unknown): string | null {
  const s = texto(v);
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  return m ? `${m[1]}-${m[2]}-${m[3]}` : null;
}

function idDaReferencia(v: unknown): string | null {
  const s = texto(v);
  if (!s) return null;
  const id = s.split('/').pop() ?? '';
  return /^[A-Za-z0-9_-]{8,64}$/.test(id) ? id : null;
}

/** "São Paulo - SP" / "São Paulo/SP" -> cidade + UF; sem UF, só cidade. */
export function parseCidadeUf(raw: string): { cidade: string; uf: string | null } {
  const limpo = raw.trim().replace(/\s+/g, ' ');
  const m = limpo.match(/^(.*?)[\s\-/,]+([A-Za-z]{2})$/);
  if (m) {
    const uf = normalizarUFEstrita(m[2]);
    if (uf && m[1].trim().length >= 2) return { cidade: m[1].trim(), uf };
  }
  return { cidade: limpo, uf: null };
}

export interface ArenaPublica {
  nome: string;
  cidade: string;
  uf: string | null;
  endereco: string | null;
}

/**
 * Normaliza um documento de torneio já legível publicamente.
 * Retorna null (com motivo) para qualquer coisa fora das regras do Hub.
 */
export function normalizarTorneioBoraProPlay(
  doc: DocumentoFirestore,
  arena: ArenaPublica | null,
  categorias: string[],
  linkInscricao: string,
  hoje: string,
  minDateD1: string
): { item: TorneioNormalizado | null; motivo: string } {
  const c = doc.campos;
  const titulo = texto(c.nomeTorneio);
  if (!doc.id || !titulo) return { item: null, motivo: 'sem id ou nome' };
  if (texto(c.visivel) !== 'Todos') {
    return { item: null, motivo: 'visivel diferente de Todos (não é aberto ao público)' };
  }
  if (BLOQUEIO_NOME.test(titulo)) {
    return { item: null, motivo: 'nome indica torneio interno/de membros/alunos' };
  }
  const status = normalizarStatusTorneio(texto(c.statusTorneio));
  if (status === 'encerrado' || status === 'cancelado') {
    return { item: null, motivo: `status ${texto(c.statusTorneio)}` };
  }
  const esporte = normalizarEsporteExplicito(texto(c.modalidadeTorneio));
  if (!esporte) return { item: null, motivo: 'modalidade ausente ou fora das raquetes do Hub' };

  const dataInicio = dataISO(c.dataInicioJogos);
  const dataFim = dataISO(c.dataFimJogos) ?? dataInicio;
  const prazo = dataISO(c.dataFimInscricoes);
  if (!dataInicio || !dataFim) return { item: null, motivo: 'sem data de jogos' };
  if (dataFim < dataInicio) return { item: null, motivo: 'data fim anterior ao início' };
  if (!isTorneioVigenteD1(dataInicio, dataFim, minDateD1)) {
    return { item: null, motivo: 'já começou ou começa hoje (regra D+1)' };
  }
  if (!prazo) return { item: null, motivo: 'sem prazo de inscrição (não dá para provar inscrição aberta)' };
  if (prazo < hoje) return { item: null, motivo: 'prazo de inscrição vencido' };
  if (prazo > dataFim) return { item: null, motivo: 'prazo incoerente (depois do fim dos jogos)' };

  const cidadeDoc = parseCidadeUf(texto(c.cidadeTorneio));
  const cidade = cidadeDoc.cidade || arena?.cidade || '';
  const uf = cidadeDoc.uf ?? arena?.uf ?? null;
  if (!cidade || cidade.length < 2 || !uf) {
    return { item: null, motivo: 'sem cidade/UF reais no torneio nem na arena' };
  }

  const local = texto(c.nomeLocal) || texto(c.localTorneio) || arena?.nome || '';
  const endereco = texto(c.enderecoCompletoLocal) || arena?.endereco || null;
  const imagemRaw = normalizarUrlSegura(texto(c.imagemTorneio));
  const imagem =
    imagemRaw && !/logo/i.test(imagemRaw) ? imagemRaw : null;

  return {
    motivo: 'ok',
    item: {
      external_key: gerarExternalKey('boraproplay', doc.id),
      titulo: titulo.slice(0, 140),
      esporte,
      data_inicio: dataInicio,
      data_fim: dataFim,
      prazo_inscricao: prazo,
      cidade,
      estado: uf,
      local_nome: local || `${cidade} - ${uf}`,
      endereco,
      categorias: Array.from(new Set(categorias.map((x) => x.trim()).filter(Boolean))).slice(0, 24),
      modalidades: [],
      plataforma_origem: 'BoraProPlay',
      source_platform: 'boraproplay',
      source_url: linkInscricao,
      source_external_id: doc.id,
      ingestion_method: 'api_feed',
      verification_status: 'verified',
      link_inscricao: linkInscricao,
      valor_inscricao: null,
      premiacao: null,
      descricao: null,
      imagem_url: imagem,
      campos_explicitos: {
        estado: true,
        local_nome: Boolean(local),
        categorias: categorias.length > 0,
        modalidades: false,
      },
    },
  };
}

class BloqueioPublico extends Error {
  status: number;
  constructor(status: number) {
    super(`HTTP ${status}`);
    this.status = status;
  }
}

async function firestoreJson(path: string, body?: unknown): Promise<unknown> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  try {
    const res = await fetch(`${FIRESTORE}${path}`, {
      method: body === undefined ? 'GET' : 'POST',
      headers: HEADERS,
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: controller.signal,
    });
    if (res.status === 403 || res.status === 429) throw new BloqueioPublico(res.status);
    if (!res.ok) throw new Error(`Firestore público retornou HTTP ${res.status}.`);
    return (await res.json()) as unknown;
  } finally {
    clearTimeout(timer);
  }
}

function documentosDaResposta(resp: unknown): DocumentoFirestore[] {
  if (!Array.isArray(resp)) return [];
  const docs: DocumentoFirestore[] = [];
  for (const linha of resp) {
    const doc = (linha as { document?: { name?: string; fields?: Record<string, ValorFirestore> } })
      ?.document;
    if (doc) docs.push(documentoFirestore(doc));
  }
  return docs;
}

async function buscarArenaPublica(arenaId: string): Promise<ArenaPublica | null> {
  const mascara = ['nomeArena', 'cidadeArena', 'estadoArena', 'enderecoArena']
    .map((f) => `mask.fieldPaths=${encodeURIComponent(f)}`)
    .join('&');
  try {
    const resp = (await firestoreJson(`/arena/${encodeURIComponent(arenaId)}?${mascara}`)) as {
      name?: string;
      fields?: Record<string, ValorFirestore>;
    };
    const doc = documentoFirestore(resp);
    const cidade = parseCidadeUf(texto(doc.campos.cidadeArena));
    return {
      nome: texto(doc.campos.nomeArena),
      cidade: cidade.cidade,
      uf: cidade.uf ?? normalizarUFEstrita(texto(doc.campos.estadoArena)),
      endereco: texto(doc.campos.enderecoArena) || null,
    };
  } catch {
    return null;
  }
}

async function buscarCategorias(torneioId: string): Promise<string[]> {
  try {
    const resp = await firestoreJson(':runQuery', {
      structuredQuery: {
        from: [{ collectionId: 'torneioCategoria' }],
        select: {
          fields: ['nomeCategoria', 'nivelCategoria', 'generoCategoria', 'inscricoesAbertas'].map(
            (fieldPath) => ({ fieldPath })
          ),
        },
        where: {
          fieldFilter: {
            field: { fieldPath: 'idTorneio' },
            op: 'EQUAL',
            value: {
              referenceValue: `projects/bora-pro-play-ric13/databases/(default)/documents/torneio/${torneioId}`,
            },
          },
        },
        limit: 40,
      },
    });
    return documentosDaResposta(resp)
      .filter((d) => d.campos.inscricoesAbertas !== false)
      .map((d) =>
        [texto(d.campos.generoCategoria), texto(d.campos.nomeCategoria) || texto(d.campos.nivelCategoria)]
          .filter(Boolean)
          .join(' ')
          .trim()
      )
      .filter(Boolean);
  } catch {
    return [];
  }
}

export async function coletarTorneiosBoraProPlay(): Promise<{
  itens: TorneioNormalizado[];
  detalhes: string;
  permitirZero?: boolean;
}> {
  const hoje = getTodayISO();
  const minDateD1 = getMinActiveDateISO();
  const candidatos = new Map<string, { doc: DocumentoFirestore; link: string }>();
  let descobertaBloqueada = false;
  let linksResolvidos = 0;
  let linksTorneio = 0;
  let torneioBloqueado = 0;
  let totalArenas: number | null = null;

  // 1) Consulta de descoberta do próprio app, sem login, campos seguros.
  try {
    const resp = await firestoreJson(':runQuery', {
      structuredQuery: {
        from: [{ collectionId: 'torneio' }],
        select: { fields: CAMPOS_TORNEIO.map((fieldPath) => ({ fieldPath })) },
        where: {
          compositeFilter: {
            op: 'AND',
            filters: [
              {
                fieldFilter: {
                  field: { fieldPath: 'dataFimJogos' },
                  op: 'GREATER_THAN_OR_EQUAL',
                  value: { timestampValue: `${minDateD1}T03:00:00Z` },
                },
              },
              {
                fieldFilter: {
                  field: { fieldPath: 'visivel' },
                  op: 'EQUAL',
                  value: { stringValue: 'Todos' },
                },
              },
            ],
          },
        },
        orderBy: [{ field: { fieldPath: 'dataFimJogos' }, direction: 'ASCENDING' }],
        limit: 100,
      },
    });
    for (const doc of documentosDaResposta(resp)) {
      const arenaId = idDaReferencia(doc.campos.idArenaTorneio);
      const link = arenaId
        ? `https://boraproplay.com/TorneioDetalhe?arenaItem=${arenaId}&paginaOrigem=Arena&torneioRef=${doc.id}`
        : `https://boraproplay.com/TorneioDetalhe?torneioRef=${doc.id}`;
      candidatos.set(doc.id, { doc, link });
    }
  } catch (err) {
    if (err instanceof BloqueioPublico) descobertaBloqueada = true;
    else throw err;
  }

  // 2) Links compartilhados públicos/conhecidos: redirect é legível sem
  // login e resolve para torneioRef; o documento do torneio, hoje, não.
  const linksEnv = (process.env.BORA_PRO_PLAY_LINKS ?? '')
    .split(/[\s,;]+/)
    .map((s) => s.trim())
    .filter(Boolean);
  const ids = Array.from(
    new Set(
      [...LINKS_PUBLICOS_CONHECIDOS, ...linksEnv]
        .map(extrairIdCompartilhamento)
        .filter((x): x is string => Boolean(x))
    )
  ).slice(0, 20);

  for (const id of ids) {
    let urlPagina = '';
    try {
      const resp = await firestoreJson(':runQuery', {
        structuredQuery: {
          from: [{ collectionId: 'redirect' }],
          select: { fields: [{ fieldPath: 'urlPagina' }, { fieldPath: 'idPagina' }] },
          where: {
            fieldFilter: {
              field: { fieldPath: 'id' },
              op: 'EQUAL',
              value: { stringValue: id },
            },
          },
          limit: 1,
        },
      });
      const doc = documentosDaResposta(resp)[0];
      if (!doc) continue;
      linksResolvidos++;
      urlPagina = texto(doc.campos.urlPagina);
    } catch (err) {
      if (err instanceof BloqueioPublico) break;
      throw err;
    }
    const { torneioRef, arenaItem } = parseUrlPagina(urlPagina);
    if (!torneioRef || candidatos.has(torneioRef)) continue;
    linksTorneio++;
    const mascara = CAMPOS_TORNEIO.map((f) => `mask.fieldPaths=${encodeURIComponent(f)}`).join('&');
    try {
      const resp = (await firestoreJson(
        `/torneio/${encodeURIComponent(torneioRef)}?${mascara}`
      )) as { name?: string; fields?: Record<string, ValorFirestore> };
      candidatos.set(torneioRef, {
        doc: documentoFirestore(resp),
        link: `https://boraproplay.app.link/redirect?id=${id}`,
      });
      void arenaItem;
    } catch (err) {
      if (err instanceof BloqueioPublico) torneioBloqueado++;
      else throw err;
    }
  }

  // 3) Sinal de vida público: contagem de arenas (sem coletar documentos).
  try {
    const resp = (await firestoreJson(':runAggregationQuery', {
      structuredAggregationQuery: {
        structuredQuery: { from: [{ collectionId: 'arena' }] },
        aggregations: [{ count: {}, alias: 'total' }],
      },
    })) as Array<{ result?: { aggregateFields?: { total?: ValorFirestore } } }>;
    const total = valorFirestore(resp?.[0]?.result?.aggregateFields?.total);
    totalArenas = typeof total === 'number' ? total : null;
  } catch {
    totalArenas = null;
  }

  // 4) Normalização estrita + arena/categorias só quando legíveis.
  const itens: TorneioNormalizado[] = [];
  const motivos = new Map<string, number>();
  const arenaCache = new Map<string, ArenaPublica | null>();
  for (const { doc, link } of candidatos.values()) {
    const arenaId =
      idDaReferencia(doc.campos.idArenaLocalTorneio) ?? idDaReferencia(doc.campos.idArenaTorneio);
    let arena: ArenaPublica | null = null;
    if (arenaId) {
      if (!arenaCache.has(arenaId)) arenaCache.set(arenaId, await buscarArenaPublica(arenaId));
      arena = arenaCache.get(arenaId) ?? null;
    }
    const categorias = await buscarCategorias(doc.id);
    const { item, motivo } = normalizarTorneioBoraProPlay(
      doc,
      arena,
      categorias,
      link,
      hoje,
      minDateD1
    );
    if (item) itens.push(item);
    else motivos.set(motivo, (motivos.get(motivo) ?? 0) + 1);
  }

  const descartados = Array.from(motivos.entries())
    .map(([motivo, n]) => `${n} ${motivo}`)
    .join('; ');
  const monitorVivo = totalArenas !== null || linksResolvidos > 0 || !descobertaBloqueada;
  if (!monitorVivo) {
    throw new Error(
      'BoraProPlay: nenhuma superfície pública respondeu (descoberta, links e arenas bloqueados).'
    );
  }

  return {
    itens,
    permitirZero: itens.length === 0,
    detalhes:
      `Monitor público: ${totalArenas ?? '?'} arenas cadastradas; ` +
      (descobertaBloqueada
        ? 'consulta de descoberta de torneios (visivel=Todos) segue 403 sem login nas regras do Firestore; '
        : `${candidatos.size} torneio(s) legíveis na descoberta pública; `) +
      `${linksResolvidos}/${ids.length} links compartilhados resolvidos (${linksTorneio} de torneio, ${torneioBloqueado} com documento 403 sem login). ` +
      `${itens.length} torneio(s) futuros abertos importados` +
      (descartados ? `; descartados: ${descartados}.` : '.'),
  };
}
