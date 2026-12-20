import {
  cidadeRealValida,
  extrairCidadeUfDeTexto,
  extrairModalidades,
  gerarExternalKey,
  getMinActiveDateISO,
  getTodayISO,
  isTorneioVigenteD1,
  normalizarDataISO,
  normalizarTextoComparacao,
  normalizarUFEstrita,
  normalizarUrlSegura,
  temLocalizacaoEData,
} from '../normalizer.js';
import type { EsporteSync, TorneioNormalizado } from '../types.js';

// Gripo: API pública que o próprio site gripo.app usa sem login
// (verificado em 20/12/2026: 45 torneios com inscrição aberta, 44 futuros;
// na rechecagem do mesmo dia a API respondeu 403 Cloudflare — coleta para
// sem insistir). Só os dois POSTs do fluxo do site, poucas requisições/dia.
//
// Localização e data são vitais: o detalhe público é buscado ANTES de
// descartar por falta de cidade/UF/data, e a extração procura em todos os
// campos confiáveis da listagem + detalhe (city/state, objetos aninhados de
// clube/endereço/local, endereço corrido, descrição e título com
// "Cidade/UF"). Sem cidade/UF real ou sem data após a busca completa:
// descarta. Sem categoria/formato/prazo entra do mesmo jeito.
const BASE = 'https://api.gripo.com.br/app/v1';
const HEADERS = {
  'Content-Type': 'application/json',
  'Accept-Language': 'pt-BR',
  Accept: 'application/json',
  // Sem Origin/Referer do site público o Cloudflare responde 403
  // (verificado em 20/12/2026: com os headers, 200; sem, 403).
  Origin: 'https://gripo.app',
  Referer: 'https://gripo.app/',
  'User-Agent':
    'Mozilla/5.0 (compatible; HubDasRaquetesBot/1.0; +https://github.com/aleboica/hubdasraquetes)',
};

const ESPORTES: Record<string, EsporteSync> = {
  padel: 'Padel',
  beach_tennis: 'Beach Tennis',
  tennis: 'Tênis',
};

const BLOQUEIO_NOME =
  /\b(interno|s[óo]cios|membros|clubistas|filie-se|filia[çc][ãa]o|interclubes|condom[íi]nio)\b/i;

export interface GripoStage {
  id: number;
  tenant_id: number;
  name_with_circuit?: string;
  name_slug?: string;
  type?: string;
  status?: string;
  first_date?: string;
  last_date?: string;
  city?: string;
  state?: string;
  country?: string;
  registration_opened?: boolean;
  registration_closed?: boolean;
  registration_end_date?: string;
  cover_data?: { temporary_file?: string } | null;
  [chave: string]: unknown;
}

export type GripoDetalhe = Record<string, unknown>;

class GripoBloqueioError extends Error {}

async function postJson<T>(path: string, body: unknown, timeoutMs = 12000): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${BASE}${path}`, {
      method: 'POST',
      headers: HEADERS,
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    if (res.status === 403 || res.status === 429) {
      throw new GripoBloqueioError(
        `Gripo bloqueou a leitura pública (HTTP ${res.status}); coleta interrompida sem insistir.`
      );
    }
    if (!res.ok) throw new Error(`Gripo retornou HTTP ${res.status}.`);
    return (await res.json()) as T;
  } finally {
    clearTimeout(timer);
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

interface CampoTexto {
  chave: string;
  valor: string;
}

/** Achata strings de objetos aninhados (clube/endereço/local) com o caminho da chave. */
function coletarCampos(valor: unknown, caminho = '', profundidade = 0): CampoTexto[] {
  if (profundidade > 4 || valor == null) return [];
  if (typeof valor === 'string') {
    const v = valor.trim();
    return v ? [{ chave: caminho, valor: v }] : [];
  }
  if (Array.isArray(valor)) {
    return valor.flatMap((item, i) => coletarCampos(item, `${caminho}[${i}]`, profundidade + 1));
  }
  if (typeof valor === 'object') {
    return Object.entries(valor as Record<string, unknown>).flatMap(([k, v]) =>
      coletarCampos(v, caminho ? `${caminho}.${k}` : k, profundidade + 1)
    );
  }
  return [];
}

function ultimoSegmento(chave: string): string {
  return normalizarTextoComparacao(chave.split('.').pop() ?? '').replace(/\[\d+\]/g, '');
}

function camposPorChave(campos: CampoTexto[], chaves: string[]): string[] {
  return campos.filter((c) => chaves.includes(ultimoSegmento(c.chave))).map((c) => c.valor);
}

export interface LocalGripo {
  cidade: string;
  estado: string;
  arena: string;
  endereco: string | null;
}

/**
 * Procura cidade/UF/arena/endereço em todos os campos da listagem e do
 * detalhe, do mais estruturado ao texto livre. Nunca inventa: sem par
 * cidade+UF real, retorna null.
 */
export function extrairLocalizacaoGripo(...fontes: unknown[]): LocalGripo | null {
  const campos = fontes.flatMap((f) => coletarCampos(f));

  const arenas = camposPorChave(campos, [
    'club', 'clube', 'arena', 'venue', 'local_nome', 'place_name',
  ]).filter((a) => a.length >= 3 && !/^(https?:|\d+$)/i.test(a));
  // Nome dentro de objeto de clube/local: club.name, venue.name etc.
  for (const c of campos) {
    if (/(club|clube|arena|venue|place|location|local)\.name$/i.test(c.chave) && c.valor.length >= 3) {
      arenas.push(c.valor);
    }
  }
  const enderecos = camposPorChave(campos, [
    'address', 'endereco', 'full_address', 'street', 'logradouro',
  ]).filter((e) => e.length >= 8);
  const arena = arenas[0] ?? '';
  const endereco = enderecos[0] ?? null;

  const cidades = camposPorChave(campos, ['city', 'cidade', 'city_name', 'municipio']);
  const estados = camposPorChave(campos, [
    'state', 'estado', 'uf', 'state_name', 'state_abbreviation', 'abbreviation',
  ]);
  // Objetos aninhados: city.name, venue.city.name, state.name etc.
  for (const c of campos) {
    if (/(^|\.)(city|cidade|municipio)\.name$/i.test(c.chave)) cidades.push(c.valor);
    if (/(^|\.)(state|estado)\.(name|abbreviation|uf)$/i.test(c.chave)) estados.push(c.valor);
  }

  // 1) Campo cidade já com UF embutida: "Santos/SP", "Santos - SP", "Santos, São Paulo".
  for (const cidadeRaw of cidades) {
    const achado = extrairCidadeUfDeTexto(cidadeRaw);
    if (achado) return { ...achado, arena, endereco };
    const partes = cidadeRaw.split(',').map((s) => s.trim()).filter(Boolean);
    if (partes.length >= 2) {
      const uf = normalizarUFEstrita(partes[partes.length - 1]);
      const cidade = partes[partes.length - 2];
      if (uf && cidadeRealValida(cidade)) return { cidade, estado: uf, arena, endereco };
    }
  }
  // 2) Cidade e estado em campos separados (inclusive aninhados).
  const cidadePlana = cidades.find((c) => cidadeRealValida(c) && !/[/,]/.test(c));
  const ufCampo = estados.map((e) => normalizarUFEstrita(e)).find(Boolean);
  if (cidadePlana && ufCampo) return { cidade: cidadePlana, estado: ufCampo, arena, endereco };

  // 3) Texto livre confiável, nesta ordem: endereço, local/venue, descrição,
  //    nome do clube, título. "Cidade/UF" explícito em qualquer um resolve.
  const textosLivres = [
    ...enderecos,
    ...camposPorChave(campos, ['location', 'local', 'venue', 'place']),
    ...camposPorChave(campos, ['description', 'descricao', 'about', 'obs', 'observacao']),
    ...arenas,
    ...camposPorChave(campos, ['name_with_circuit', 'name', 'title', 'titulo']),
  ];
  for (const texto of textosLivres) {
    const achado = extrairCidadeUfDeTexto(texto);
    if (achado) return { ...achado, arena, endereco };
  }

  // 4) Cidade plana + UF solta em algum texto ("... - SP" no endereço etc.).
  if (cidadePlana) {
    for (const texto of textosLivres) {
      const uf = normalizarUFEstrita(texto.match(/[-–/,]\s*([A-Z]{2})\b/)?.[1]);
      if (uf) return { cidade: cidadePlana, estado: uf, arena, endereco };
    }
    if (ufCampo) return { cidade: cidadePlana, estado: ufCampo, arena, endereco };
  }
  return null;
}

function primeiraData(campos: CampoTexto[], chaves: string[]): string | null {
  for (const valor of camposPorChave(campos, chaves)) {
    const data = normalizarDataISO(valor);
    if (data) return data;
  }
  return null;
}

function extrairCategoriasGripo(detalhe: GripoDetalhe | null): { categorias: string[]; formatos: string[] } {
  const categorias: string[] = [];
  const formatos: string[] = [];
  const listas = [detalhe?.players_class, detalhe?.categories, detalhe?.classes, detalhe?.categorias];
  for (const lista of listas) {
    if (!Array.isArray(lista)) continue;
    for (const item of lista) {
      if (typeof item === 'string') {
        if (item.trim()) categorias.push(item.trim());
        continue;
      }
      if (!item || typeof item !== 'object') continue;
      const obj = item as Record<string, unknown>;
      if (obj.registration_opened === false) continue;
      const nome = [obj.name_with_sex, obj.name, obj.nome, obj.title].find(
        (v): v is string => typeof v === 'string' && v.trim().length > 0
      );
      if (nome) categorias.push(nome.trim());
      const formato = [obj.format, obj.formato, obj.modality, obj.modalidade].find(
        (v): v is string => typeof v === 'string' && v.trim().length > 0
      );
      if (formato) formatos.push(formato.trim());
    }
  }
  return {
    categorias: Array.from(new Set(categorias)).slice(0, 24),
    formatos: Array.from(new Set(formatos)),
  };
}

/** Normaliza um stage + detalhe (detalhe pode ser null se a busca falhou). */
export function normalizarStageGripo(
  s: GripoStage,
  detalhe: GripoDetalhe | null,
  hojeISO: string,
  minDateD1: string
): TorneioNormalizado | null {
  const esporte = s.type ? ESPORTES[s.type] : undefined;
  const titulo = (s.name_with_circuit ?? '').trim();
  if (!esporte || !titulo || BLOQUEIO_NOME.test(titulo)) return null;
  if (!s.registration_opened || s.registration_closed) return null;
  const pais = normalizarTextoComparacao(s.country ?? '').trim();
  if (pais && !['brasil', 'brazil', 'br'].includes(pais)) return null;

  const campos = [s, detalhe].flatMap((f) => (f ? coletarCampos(f) : []));
  const dataInicio =
    normalizarDataISO(s.first_date) ??
    primeiraData(campos, ['first_date', 'start_date', 'date_start', 'inicio', 'data_inicio', 'starts_at']);
  const dataFim =
    normalizarDataISO(s.last_date) ??
    primeiraData(campos, ['last_date', 'end_date', 'date_end', 'fim', 'data_fim', 'ends_at']) ??
    dataInicio;
  const prazo =
    normalizarDataISO(s.registration_end_date) ??
    primeiraData(campos, [
      'registration_end_date', 'registration_deadline', 'deadline', 'prazo', 'prazo_inscricao',
    ]);

  if (!dataInicio || !dataFim || dataFim < dataInicio) return null;
  if (!isTorneioVigenteD1(dataInicio, dataFim, minDateD1)) return null;
  if (prazo !== null && (prazo < hojeISO || prazo > dataInicio)) return null;

  const local = extrairLocalizacaoGripo(s, detalhe);
  if (!local || !temLocalizacaoEData({ cidade: local.cidade, estado: local.estado, data_inicio: dataInicio })) {
    return null; // sem cidade/UF real após procurar em tudo: descarta
  }

  const { categorias, formatos } = extrairCategoriasGripo(detalhe);
  const formatosPt = formatos.map((f) =>
    f
      .replace(/\bdoubles?\b/gi, 'dupla')
      .replace(/\bsingles?\b/gi, 'simples')
      .replace(/\bmixed\b/gi, 'mista')
      .replace(/\bmasculine\b/gi, 'masculina')
      .replace(/\bfeminine\b/gi, 'feminina')
  );
  const modalidades = extrairModalidades(
    [...formatosPt, ...categorias].join(' '),
    esporte,
    { semPadrao: true }
  );
  const slug = s.name_slug || 'torneio';
  const url = `https://gripo.app/torneio/${slug}--${s.tenant_id}-${s.id}/inscricao`;
  return {
    external_key: gerarExternalKey('gripo', `${s.tenant_id}-${s.id}`),
    titulo: titulo.slice(0, 140),
    esporte,
    data_inicio: dataInicio,
    data_fim: dataFim,
    prazo_inscricao: prazo,
    cidade: local.cidade,
    estado: local.estado,
    local_nome: local.arena || `${local.cidade} - ${local.estado}`,
    endereco: local.endereco,
    categorias,
    modalidades,
    plataforma_origem: 'Gripo',
    source_platform: 'gripo',
    source_url: url,
    source_external_id: `${s.tenant_id}-${s.id}`,
    ingestion_method: 'api_feed',
    verification_status: 'verified',
    link_inscricao: url,
    valor_inscricao: null,
    premiacao: null,
    descricao: null,
    imagem_url: normalizarUrlSegura(s.cover_data?.temporary_file),
    campos_explicitos: {
      estado: true,
      local_nome: Boolean(local.arena),
      categorias: categorias.length > 0,
      modalidades: modalidades.length > 0,
    },
  };
}

export async function coletarTorneiosGripo(): Promise<{
  itens: TorneioNormalizado[];
  detalhes: string;
  permitirZero?: boolean;
}> {
  const minDateD1 = getMinActiveDateISO();
  const hoje = getTodayISO();
  const candidatos: GripoStage[] = [];
  let total = 0;

  for (let page = 1; page <= 10; page++) {
    const resp = await postJson<{ data?: GripoStage[]; meta?: { has_more?: boolean; total?: number } }>(
      '/stage/available',
      {
        registration_opened: 'opened',
        year: null,
        country_id: null,
        state_id: null,
        city_id: null,
        type: null,
        format: null,
        per_page: 18,
        page,
      }
    );
    const data = Array.isArray(resp.data) ? resp.data : [];
    total = resp.meta?.total ?? data.length;
    candidatos.push(...data);
    if (!resp.meta?.has_more) break;
    await sleep(1500);
  }

  const itens: TorneioNormalizado[] = [];
  let descartados = 0;
  let detalheBloqueado = false;
  let semLocalOuData = 0;

  for (const s of candidatos) {
    // Só pula o detalhe quando já dá para descartar sem ele (esporte/título/
    // inscrição/país/interno ou data conhecida já passada). Faltando cidade,
    // UF ou data na listagem, o detalhe é buscado antes de desistir.
    const esporte = s.type ? ESPORTES[s.type] : undefined;
    const titulo = (s.name_with_circuit ?? '').trim();
    const dataConhecida = normalizarDataISO(s.first_date);
    const pais = normalizarTextoComparacao(s.country ?? '').trim();
    if (
      !esporte ||
      !titulo ||
      BLOQUEIO_NOME.test(titulo) ||
      !s.registration_opened ||
      s.registration_closed ||
      (pais && !['brasil', 'brazil', 'br'].includes(pais)) ||
      (dataConhecida !== null && !isTorneioVigenteD1(dataConhecida, dataConhecida, minDateD1))
    ) {
      descartados++;
      continue;
    }

    // Detalhe público antes de descartar por localização/data. Se o detalhe
    // bloquear (403/429), para de pedir detalhe e segue só com a listagem.
    let detalhe: GripoDetalhe | null = null;
    if (!detalheBloqueado) try {
      detalhe = await postJson<GripoDetalhe>(`/stage/${s.id}`, {
        id: s.id,
        tenant_id: s.tenant_id,
        registrations_form: true,
      });
      await sleep(400);
    } catch (err) {
      // Bloqueio no detalhe: para de pedir detalhe (sem insistir) e segue
      // só com a listagem; o bloqueio aparece no relatório, nunca silencioso.
      if (err instanceof GripoBloqueioError) detalheBloqueado = true;
    }

    const item = normalizarStageGripo(s, detalhe, hoje, minDateD1);
    if (item) itens.push(item);
    else {
      descartados++;
      if (!extrairLocalizacaoGripo(s, detalhe) || !dataConhecida) semLocalOuData++;
    }
  }

  return {
    itens,
    permitirZero: itens.length === 0 && total === 0,
    detalhes: `${total} torneios com inscrição aberta na listagem pública; ${itens.length} futuros abertos importados com cidade/UF e data, ${descartados} descartados (já começou, interno/filiação, prazo vencido/incoerente${semLocalOuData ? `, ${semLocalOuData} sem cidade/UF ou data mesmo após o detalhe` : ''}).${detalheBloqueado ? ' ALERTA PARCIAL: detalhe público bloqueado (403/429) no meio da rodada; coleta de detalhe interrompida sem insistir, itens entraram só com dados da listagem.' : ''}`,
  };
}
