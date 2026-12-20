<<<<<<< HEAD
import { handleDailySyncRequest } from './cron/daily-sync.js';
=======
import { timingSafeEqual } from 'node:crypto';
import { executarSincronizacaoCompleta } from './_sync/runner.js';

export const maxDuration = 60;

function tokensIguais(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

function autorizarCron(request: Request): boolean {
  const cronSecret = process.env.CRON_SECRET?.trim();
  const adminToken = process.env.ADMIN_SYNC_TOKEN?.trim();
  const authHeader = request.headers.get('authorization') ?? '';
  const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';

  if (cronSecret && bearer && tokensIguais(bearer, cronSecret)) return true;
  if (adminToken && bearer && tokensIguais(bearer, adminToken)) return true;
  return false;
}

async function handleSync(request: Request): Promise<Response> {
  if (!autorizarCron(request)) {
    return Response.json(
      { ok: false, error: 'Não autorizado. Configure CRON_SECRET na Vercel.' },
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
        error: err instanceof Error ? err.message : 'Erro interno ao sincronizar torneios.',
      },
      { status: 500 }
    );
  }
}
>>>>>>> 5cffb14d13fac125349c9f243421eb68ef1571f6

export async function GET(request: Request): Promise<Response> {
  return handleDailySyncRequest(request);
}

export async function POST(request: Request): Promise<Response> {
  return handleDailySyncRequest(request);
}
