import { neon } from '@/lib/neon';
import type { Esporte } from '@/lib/constants';
import { getMinActiveDateSaoPauloISO, isTorneioVigenteD1 } from '@/lib/torneios';
import type { IngestionLog, IngestionSource, Torneio } from '@/types/database';
import {
  buildDedupeKey,
  formatPlatformDisplayBadge,
  isNonAutoReadableTournament,
  normalizeCanonicalFormats,
  normalizeCompareText,
  resolveSourcePlatformSlug,
} from './dedupe';
import { parsePdfOrCsvCalendar } from './pdfCalendarParser';
import {
  FORMATOS_INGESTAO,
  PENDING_PLATFORMS_CATALOG,
  type AdminSourcesDashboardData,
  type BatchPreviewItem,
  type SourceStatusRow,
  type TournamentDraft,
} from './types';
import { parseWhatsAppOrInstagramText } from './whatsappInstagramParser';

export {
  FORMATOS_INGESTAO,
  PENDING_PLATFORMS_CATALOG,
  buildDedupeKey,
  formatPlatformDisplayBadge,
  isNonAutoReadableTournament,
  normalizeCanonicalFormats,
  normalizeCompareText,
  parsePdfOrCsvCalendar,
  parseWhatsAppOrInstagramText,
  resolveSourcePlatformSlug,
};

export type {
  AdminSourcesDashboardData,
  BatchPreviewItem,
  SourceStatusRow,
  TournamentDraft,
};

export async function previewPublicTournamentUrl(url: string): Promise<{
  ok: boolean;
  error?: string;
  aviso?: string;
  draft?: Partial<TournamentDraft>;
}> {
  const res = await fetch('/api/envio-rapido', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'preview_url', url: url.trim() }),
  });

  const json = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    error?: string;
    preview?: {
      aviso?: string;
      titulo?: string;
      esporte?: Esporte | null;
      plataforma_origem?: string;
      source_platform?: string;
      data_inicio?: string;
      data_fim?: string;
      cidade?: string;
      estado?: string;
      local_nome?: string;
      categorias?: string[];
      modalidades?: string[];
      valor_inscricao?: string | null;
      descricao?: string | null;
      link_inscricao?: string;
    };
  };

  if (!res.ok || !json.ok || !json.preview) {
    return { ok: false, error: json.error || 'Não foi possível ler os metadados desta URL.' };
  }

  const p = json.preview;
  return {
    ok: true,
    aviso: p.aviso,
    draft: {
      ...(p.titulo ? { titulo: p.titulo } : {}),
      ...(p.esporte ? { esporte: p.esporte } : {}),
      ...(p.plataforma_origem ? { plataforma_origem: p.plataforma_origem } : {}),
      ...(p.source_platform ? { source_platform: p.source_platform } : {}),
      ...(p.data_inicio ? { data_inicio: p.data_inicio } : {}),
      ...(p.data_fim ? { data_fim: p.data_fim } : {}),
      ...(p.cidade ? { cidade: p.cidade } : {}),
      ...(p.estado ? { estado: p.estado } : {}),
      ...(p.local_nome ? { local_nome: p.local_nome } : {}),
      ...(p.categorias && p.categorias.length > 0 ? { categorias: p.categorias } : {}),
      ...(p.modalidades && p.modalidades.length > 0 ? { modalidades: p.modalidades } : {}),
      ...(p.valor_inscricao ? { valor_inscricao: p.valor_inscricao } : {}),
      ...(p.descricao ? { descricao: p.descricao } : {}),
      ...(p.link_inscricao ? { link_inscricao: p.link_inscricao } : {}),
    },
  };
}

export async function submitQuickTournament(
  draft: TournamentDraft,
  torneioIdToUpdate?: string
): Promise<{
  ok: boolean;
  error?: string;
  inseridos?: number;
  atualizados?: number;
  duplicados?: number;
  updated?: boolean;
  publicadoAutomatico?: boolean;
  pendenteConferencia?: boolean;
  motivosConferencia?: string[];
}> {
  const res = await fetch('/api/envio-rapido', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      action: torneioIdToUpdate ? 'update_existing' : 'submit_quick',
      torneio_id: torneioIdToUpdate,
      torneio: draft,
    }),
  });

  const json = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    error?: string;
    inseridos?: number;
    atualizados?: number;
    duplicados?: number;
    updated?: boolean;
    publicado_automatico?: boolean;
    pendente_conferencia?: boolean;
    motivos_conferencia?: string[];
  };

  if (!res.ok || !json.ok) {
    return { ok: false, error: json.error || 'Não foi possível enviar o torneio no momento.' };
  }

  return {
    ok: true,
    inseridos: json.inseridos,
    atualizados: json.atualizados,
    duplicados: json.duplicados,
    updated: json.updated,
    publicadoAutomatico: json.publicado_automatico,
    pendenteConferencia: json.pendente_conferencia,
    motivosConferencia: json.motivos_conferencia,
  };
}

export async function checkExistingDedupeKeysInDb(dedupeKeys: string[]): Promise<Set<string>> {
  const uniqueKeys = Array.from(new Set(dedupeKeys.filter(Boolean)));
  if (uniqueKeys.length === 0) return new Set();

  try {
    const { data, error } = await neon
      .from('torneios')
      .select('dedupe_key')
      .in('dedupe_key', uniqueKeys);

    if (error || !data) return new Set();
    return new Set(
      (data as { dedupe_key?: string | null }[])
        .map((r) => r.dedupe_key ?? '')
        .filter(Boolean)
    );
  } catch {
    return new Set();
  }
}

export async function loadSourcesStatusDashboard(): Promise<AdminSourcesDashboardData> {
  const minDateD1 = getMinActiveDateSaoPauloISO();

  const [sourcesRes, torneiosRes, logsRes] = await Promise.all([
    neon.from('ingestion_sources').select('*').order('name', { ascending: true }),
    neon
      .from('torneios')
      .select('id, plataforma_origem, source_platform, data_inicio, data_fim, prazo_inscricao, status, verification_status, ultima_sincronizacao')
      .eq('status', 'publicado')
      .gte('data_inicio', minDateD1),
    neon.from('ingestion_logs').select('*').order('created_at', { ascending: false }).limit(25),
  ]);

  const rawSources = ((sourcesRes.data ?? []) as IngestionSource[]).sort((a, b) => {
    const rank = { high: 1, medium: 2, low: 3 };
    const diff = (rank[a.priority] ?? 2) - (rank[b.priority] ?? 2);
    return diff !== 0 ? diff : a.name.localeCompare(b.name, 'pt-BR');
  });

  const activeTournaments = ((torneiosRes.data ?? []) as Pick<
    Torneio,
    | 'id'
    | 'plataforma_origem'
    | 'source_platform'
    | 'data_inicio'
    | 'data_fim'
    | 'prazo_inscricao'
    | 'status'
    | 'verification_status'
    | 'ultima_sincronizacao'
  >[]).filter((t) => isTorneioVigenteD1(t, minDateD1));

  const countsBySlug = new Map<
    string,
    { active: number; pending: number; lastSync: string | null }
  >();

  for (const t of activeTournaments) {
    const slug = t.source_platform || resolveSourcePlatformSlug(t.plataforma_origem);
    const current = countsBySlug.get(slug) ?? { active: 0, pending: 0, lastSync: null };
    current.active += 1;
    if (t.verification_status === 'pending_review' || t.verification_status === 'needs_update') {
      current.pending += 1;
    }
    if (!current.lastSync || t.ultima_sincronizacao > current.lastSync) {
      current.lastSync = t.ultima_sincronizacao;
    }
    countsBySlug.set(slug, current);
  }

  const enrichedSources: SourceStatusRow[] = rawSources.map((src) => {
    const stat = countsBySlug.get(src.slug) ?? { active: 0, pending: 0, lastSync: null };
    const effectiveLastUpdate =
      src.last_synced_at && stat.lastSync
        ? src.last_synced_at > stat.lastSync
          ? src.last_synced_at
          : stat.lastSync
        : src.last_synced_at || stat.lastSync;

    return {
      ...src,
      activeCount: stat.active,
      pendingReviewCount: stat.pending,
      effectiveLastUpdate,
    };
  });

  return {
    sources: enrichedSources,
    logs: (logsRes.data ?? []) as IngestionLog[],
    totalActiveTournaments: activeTournaments.length,
    totalPendingReview: activeTournaments.filter(
      (t) => t.verification_status === 'pending_review' || t.verification_status === 'needs_update'
    ).length,
  };
}

export async function importBatchTournamentsAdmin(params: {
  adminToken: string;
  sourcePlatform: string;
  ingestionMethod: 'pdf_import' | 'admin_batch';
  items: TournamentDraft[];
}): Promise<{
  ok: boolean;
  error?: string;
  inseridos?: number;
  atualizados?: number;
  duplicados_pulados?: number;
}> {
  const res = await fetch('/api/importar-torneio', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-admin-token': params.adminToken,
    },
    body: JSON.stringify({
      action: 'import_batch_dedupe',
      source_platform: params.sourcePlatform,
      ingestion_method: params.ingestionMethod,
      torneios: params.items,
    }),
  });

  const json = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    error?: string;
    inseridos?: number;
    atualizados?: number;
    duplicados_pulados?: number;
  };

  if (!res.ok || !json.ok) {
    return { ok: false, error: json.error || 'Falha ao importar lote de torneios.' };
  }

  return {
    ok: true,
    inseridos: json.inseridos ?? 0,
    atualizados: json.atualizados ?? 0,
    duplicados_pulados: json.duplicados_pulados ?? 0,
  };
}
