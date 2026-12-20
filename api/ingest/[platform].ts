import { timingSafeEqual } from 'node:crypto';
import { registrarIngestionLog, registrarSyncLog, upsertTorneios } from '../_sync/db.js';
import { gerarExternalKey, prepararTorneioManual } from '../_sync/normalizer.js';
import type { TorneioNormalizado } from '../_sync/types.js';

const PLATFORM_LABELS: Record<string, string> = {
  sportscore: 'SportScore',
  gripo: 'Gripo',
  boraproplay: 'BoraProPlay',
  placar_app: 'Placar.app',
  ranking_brasil: 'Ranking Brasil',
  pro_torneios: 'Pró Torneios',
  ticket_sports: 'Ticket Sports',
  cbbt_spbt: 'CBBT / SPBT Tour',
  playtomic: 'Playtomic',
  rankedin: 'RankedIn',
  letzplay: 'LetzPlay',
  oticket_play: 'OTicket Play',
  sympla: 'Sympla',
  tournify: 'Tournify',
};

function tokensIguais(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

function extrairSlugPlataforma(request: Request): string {
  const url = new URL(request.url);
  const parts = url.pathname.split('/').filter(Boolean);
  const raw = parts[parts.length - 1] ?? 'partner';
  return raw.toLowerCase().replace(/[^a-z0-9_]/g, '_');
}

function autorizarParceiro(request: Request, platformSlug: string): boolean {
  const headerToken =
    request.headers.get('x-ingest-token')?.trim() ||
    request.headers.get('x-admin-token')?.trim() ||
    '';
  const auth = request.headers.get('authorization') ?? '';
  const bearer = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
  const provided = headerToken || bearer;
  if (!provided) return false;

  const specificEnvKey = `INGEST_TOKEN_${platformSlug.toUpperCase()}`;
  const candidates = [
    process.env[specificEnvKey]?.trim(),
    process.env.INGEST_PARTNER_TOKEN?.trim(),
    process.env.ADMIN_SYNC_TOKEN?.trim(),
  ].filter((v): v is string => Boolean(v));

  return candidates.some((expected) => tokensIguais(provided, expected));
}

export async function GET(request: Request): Promise<Response> {
  const slug = extrairSlugPlataforma(request);
  const label = PLATFORM_LABELS[slug] ?? slug;

  return Response.json(
    {
      ok: true,
      endpoint: `/api/ingest/${slug}`,
      platform: slug,
      display_name: label,
      method: 'POST',
      auth: 'Bearer <INGEST_PARTNER_TOKEN | INGEST_TOKEN_PLATFORM | ADMIN_SYNC_TOKEN>',
      schema_example: {
        tournaments: [
          {
            external_id: 'evt-2027-001',
            titulo: `Open ${label}`,
            esporte: 'Padel',
            data_inicio: '2027-03-20',
            data_fim: '2027-03-22',
            cidade: 'Curitiba',
            estado: 'PR',
            local_nome: 'Arena Padel Sul',
            modalidades: ['Dupla Masculina', 'Dupla Feminina', 'Mista'],
            categorias: ['Iniciante', 'D', 'C', 'B', 'Open'],
            valor_inscricao: 'R$ 180,00',
            link_inscricao: 'https://exemplo.com/torneio',
          },
        ],
      },
    },
    { status: 200 }
  );
}

export async function POST(request: Request): Promise<Response> {
  const slug = extrairSlugPlataforma(request);
  const label = PLATFORM_LABELS[slug] ?? slug;

  if (!autorizarParceiro(request, slug)) {
    return Response.json(
      {
        ok: false,
        error: `Não autorizado para /api/ingest/${slug}. Envie Authorization: Bearer <token> ou x-ingest-token.`,
      },
      { status: 401 }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json({ ok: false, error: 'Corpo JSON inválido.' }, { status: 400 });
  }

  const rawList: unknown[] = Array.isArray(body)
    ? body
    : body && typeof body === 'object' && Array.isArray((body as { tournaments?: unknown[] }).tournaments)
      ? (body as { tournaments: unknown[] }).tournaments
      : body && typeof body === 'object' && Array.isArray((body as { torneios?: unknown[] }).torneios)
        ? (body as { torneios: unknown[] }).torneios
        : body && typeof body === 'object'
          ? [body]
          : [];

  if (rawList.length === 0) {
    return Response.json(
      { ok: false, error: 'Envie um objeto de torneio ou array em { "tournaments": [...] }.' },
      { status: 400 }
    );
  }

  const validos: TorneioNormalizado[] = [];
  const erros: { index: number; error: string }[] = [];

  for (let i = 0; i < rawList.length; i++) {
    const item = (rawList[i] && typeof rawList[i] === 'object' ? rawList[i] : {}) as Record<
      string,
      unknown
    >;
    const extId = String(item.external_id ?? item.source_external_id ?? item.id ?? '').trim();
    const prep = prepararTorneioManual({
      ...item,
      plataforma_origem: String(item.plataforma_origem ?? label),
      titulo: item.titulo ?? item.title ?? item.name,
      esporte: item.esporte ?? item.sport,
      data_inicio: item.data_inicio ?? item.start_date ?? item.startDate,
      data_fim: item.data_fim ?? item.end_date ?? item.endDate,
      cidade: item.cidade ?? item.city,
      estado: item.estado ?? item.state ?? item.uf,
      local_nome: item.local_nome ?? item.venue ?? item.arena,
      link_inscricao: item.link_inscricao ?? item.url ?? item.registration_url,
    });

    if (!prep.ok) {
      erros.push({ index: i, error: prep.error });
      continue;
    }

    const externalKey = extId
      ? gerarExternalKey(slug, extId)
      : prep.torneio.external_key;

    validos.push({
      ...prep.torneio,
      external_key: externalKey,
      source_platform: slug,
      source_external_id: extId || externalKey,
      source_url: prep.torneio.link_inscricao,
      ingestion_method: 'api_feed',
      verification_status: 'verified',
    });
  }

  if (validos.length === 0) {
    return Response.json(
      { ok: false, error: erros[0]?.error || 'Nenhum item válido no payload.', errors: erros },
      { status: 400 }
    );
  }

  try {
    const { inseridos, atualizados, duplicados } = await upsertTorneios(validos, {
      ingestionMethod: 'api_feed',
      verificationStatus: 'verified',
      sourcePlatformOverride: slug,
    });

    await Promise.all([
      registrarSyncLog({
        fonte: `Feed Parceiro (${label})`,
        encontrados: rawList.length,
        inseridos,
        atualizados,
        encerrados: 0,
        status: erros.length > 0 ? 'parcial' : 'ok',
        detalhes: `Webhook /api/ingest/${slug}: ${inseridos} novos, ${atualizados} atualizados, ${duplicados} duplicatas.`,
      }),
      registrarIngestionLog({
        source_platform: slug,
        ingestion_method: 'api_feed',
        status: erros.length > 0 ? 'partial' : 'ok',
        received_count: rawList.length,
        inserted_count: inseridos,
        updated_count: atualizados,
        skipped_duplicates: duplicados,
        details: `Webhook parceiro (${label})`,
      }),
    ]);

    return Response.json(
      {
        ok: true,
        platform: slug,
        received: rawList.length,
        inserted: inseridos,
        updated: atualizados,
        skipped_duplicates: duplicados,
        rejected: erros.length,
        errors: erros,
      },
      { status: 200 }
    );
  } catch (err) {
    return Response.json(
      { ok: false, error: err instanceof Error ? err.message : 'Erro interno ao ingerir feed.' },
      { status: 500 }
    );
  }
}
