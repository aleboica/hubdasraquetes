import { timingSafeEqual } from 'node:crypto';
import { executarSincronizacaoCompleta } from '../_sync/runner.js';

function tokensIguais(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

export function autorizarCronOuAdmin(request: Request): boolean {
  const cronSecret = process.env.CRON_SECRET?.trim();
  const adminToken = process.env.ADMIN_SYNC_TOKEN?.trim();

  const headerAdmin = request.headers.get('x-admin-token')?.trim() ?? '';
  const authHeader = request.headers.get('authorization') ?? '';
  const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  const provided = bearer || headerAdmin;

  if (!provided) return false;
  if (cronSecret && tokensIguais(provided, cronSecret)) return true;
  if (adminToken && tokensIguais(provided, adminToken)) return true;
  return false;
}

export const maxDuration = 60;

export async function handleDailySyncRequest(request: Request): Promise<Response> {
  if (!autorizarCronOuAdmin(request)) {
    return Response.json(
      {
        ok: false,
        error: 'Não autorizado. Envie CRON_SECRET (Bearer) ou ADMIN_SYNC_TOKEN (x-admin-token).',
      },
      { status: 401 }
    );
  }

  try {
    const fonte = new URL(request.url).searchParams.get('fonte') ?? undefined;
    const report = await executarSincronizacaoCompleta({ somente: fonte });
    return Response.json({ ok: true, ...report }, { status: 200 });
  } catch (err) {
    return Response.json(
      {
        ok: false,
        error: err instanceof Error ? err.message : 'Erro interno ao executar daily-sync.',
      },
      { status: 500 }
    );
  }
}

export async function GET(request: Request): Promise<Response> {
  return handleDailySyncRequest(request);
}

export async function POST(request: Request): Promise<Response> {
  return handleDailySyncRequest(request);
}
