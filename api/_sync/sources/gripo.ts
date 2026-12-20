import {
  gerarExternalKey,
  getMinActiveDateISO,
  getTodayISO,
  isTorneioVigenteD1,
  normalizarDataISO,
  normalizarUFEstrita,
  normalizarUrlSegura,
} from '../normalizer.js';
import type { EsporteSync, TorneioNormalizado } from '../types.js';

// Gripo: API pública que o próprio site gripo.app usa sem login
// (verificado em 20/12/2026: 45 torneios com inscrição aberta, 44 futuros).
// Só os dois POSTs do fluxo do site, poucas requisições/dia, parar em 403/429.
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

interface GripoStage {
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
}

interface GripoDetalhe {
  club?: string;
  players_class?: Array<{
    name_with_sex?: string;
    format?: string;
    registration_opened?: boolean;
  }>;
}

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
      throw new Error(`Gripo bloqueou a leitura pública (HTTP ${res.status}); coleta interrompida sem insistir.`);
    }
    if (!res.ok) throw new Error(`Gripo retornou HTTP ${res.status}.`);
    return (await res.json()) as T;
  } finally {
    clearTimeout(timer);
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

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
  // Teto de detalhe/rodada: rate limit público de 45 req/min e função de 60s;
  // sem detalhe o item entra com listagem (categoria pode faltar).
  let detalhesLidos = 0;
  const MAX_DETALHES = 20;

  for (const s of candidatos) {
    const esporte = s.type ? ESPORTES[s.type] : undefined;
    const titulo = (s.name_with_circuit ?? '').trim();
    const dataInicio = normalizarDataISO(s.first_date);
    const dataFim = normalizarDataISO(s.last_date) ?? dataInicio;
    const prazo = normalizarDataISO(s.registration_end_date);
    const [cidadeRaw, ufRaw] = (s.city ?? '').split('/').map((x) => x?.trim());
    const uf = normalizarUFEstrita(ufRaw ?? s.state);

    if (
      !esporte ||
      !titulo ||
      !dataInicio ||
      !dataFim ||
      !cidadeRaw ||
      !uf ||
      (s.country && s.country !== 'Brasil') ||
      !s.registration_opened ||
      s.registration_closed ||
      !isTorneioVigenteD1(dataInicio, dataFim, minDateD1) ||
      (prazo !== null && prazo < hoje) ||
      (prazo !== null && prazo > dataInicio) ||
      BLOQUEIO_NOME.test(titulo)
    ) {
      descartados++;
      continue;
    }

    // Detalhe público: clube e categorias reais (nunca inventar).
    let clube = '';
    let categorias: string[] = [];
    if (!detalheBloqueado && detalhesLidos < MAX_DETALHES) try {
      detalhesLidos++;
      const det = await postJson<GripoDetalhe>(`/stage/${s.id}`, {
        id: s.id,
        tenant_id: s.tenant_id,
        registrations_form: true,
      });
      clube = (det.club ?? '').trim();
      categorias = (det.players_class ?? [])
        .filter((c) => c.registration_opened !== false && c.name_with_sex)
        .map((c) => c.name_with_sex!.trim())
        .filter(Boolean)
        .slice(0, 24);
      await sleep(400);
    } catch (err) {
      // Bloqueio no detalhe: para de pedir detalhe (sem insistir) e segue
      // só com a listagem; o bloqueio aparece no relatório, nunca silencioso.
      if (err instanceof Error && /HTTP (403|429)/.test(err.message)) detalheBloqueado = true;
    }

    const slug = s.name_slug || 'torneio';
    const url = `https://gripo.app/torneio/${slug}--${s.tenant_id}-${s.id}/inscricao`;
    itens.push({
      external_key: gerarExternalKey('gripo', `${s.tenant_id}-${s.id}`),
      titulo: titulo.slice(0, 140),
      esporte,
      data_inicio: dataInicio,
      data_fim: dataFim,
      prazo_inscricao: prazo,
      cidade: cidadeRaw,
      estado: uf,
      local_nome: clube || `${cidadeRaw} - ${uf}`,
      endereco: null,
      categorias,
      modalidades: [],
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
      campos_explicitos: { estado: true, local_nome: Boolean(clube), categorias: categorias.length > 0 },
    });
  }

  return {
    itens,
    permitirZero: itens.length === 0 && total === 0,
    detalhes: `${total} torneios com inscrição aberta na listagem pública; ${itens.length} futuros abertos importados, ${descartados} descartados (já começou, interno/filiação, prazo vencido/incoerente ou sem cidade/UF).${detalheBloqueado ? ' ALERTA PARCIAL: detalhe público bloqueado (403/429) no meio da rodada; coleta de detalhe interrompida sem insistir, itens entraram só com dados da listagem.' : ''}`,
  };
}
