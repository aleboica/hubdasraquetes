import { timingSafeEqual } from 'node:crypto';
import {
  limparTorneiosAntigos,
  listarStatusSync,
  previewTournamentUrl,
  registrarSyncLog,
  upsertTorneios,
} from './_sync/db.js';
import {
  normalizarDataISO,
  normalizarLinhaCsv,
  normalizarUrlSegura,
  parseCsvRows,
  prepararTorneioManual,
  resolverEsporteLinhaCsv,
} from './_sync/normalizer.js';
import { executarSincronizacaoCompleta } from './_sync/runner.js';
import type { TorneioNormalizado } from './_sync/types.js';

function tokensIguais(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

function autorizarAdmin(request: Request): boolean {
  const expected = process.env.ADMIN_SYNC_TOKEN?.trim();
  if (!expected) return false;

  const headerToken = request.headers.get('x-admin-token')?.trim() ?? '';
  const auth = request.headers.get('authorization') ?? '';
  const bearer = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
  const provided = headerToken || bearer;
  if (!provided) return false;
  return tokensIguais(provided, expected);
}

export async function GET(request: Request): Promise<Response> {
  if (!autorizarAdmin(request)) {
    return Response.json(
      { ok: false, error: 'Token administrativo inválido ou ADMIN_SYNC_TOKEN não configurado.' },
      { status: 401 }
    );
  }

  try {
    const status = await listarStatusSync();
    return Response.json({ ok: true, ...status }, { status: 200 });
  } catch (err) {
    return Response.json(
      { ok: false, error: err instanceof Error ? err.message : 'Erro ao consultar status.' },
      { status: 500 }
    );
  }
}

export async function POST(request: Request): Promise<Response> {
  if (!autorizarAdmin(request)) {
    return Response.json(
      { ok: false, error: 'Token administrativo inválido ou ADMIN_SYNC_TOKEN não configurado.' },
      { status: 401 }
    );
  }

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return Response.json({ ok: false, error: 'JSON inválido no corpo da requisição.' }, { status: 400 });
  }

  const action = String(body.action ?? '');

  try {
    if (action === 'preview_url') {
      const url = String(body.url ?? '');
      const preview = await previewTournamentUrl(url);
      return Response.json({ ok: true, preview }, { status: 200 });
    }

    if (action === 'upsert_one') {
      const t = (body.torneio ?? {}) as Record<string, unknown>;
      const preparado = prepararTorneioManual(t);

      if (!preparado.ok) {
        return Response.json(
          { ok: false, code: preparado.code, error: preparado.error },
          { status: 400 }
        );
      }

      const normalizado = preparado.torneio;
      const { inseridos, atualizados } = await upsertTorneios([normalizado]);
      await registrarSyncLog({
        fonte: `Importação por link (${normalizado.plataforma_origem})`,
        encontrados: 1,
        inseridos,
        atualizados,
        encerrados: 0,
        status: 'ok',
        detalhes: `${normalizado.titulo} (${normalizado.esporte})`,
      });

      return Response.json(
        { ok: true, inseridos, atualizados, torneio: normalizado },
        { status: 200 }
      );
    }

    if (action === 'upsert_batch') {
      const lista = Array.isArray(body.torneios) ? body.torneios : [];
      if (lista.length === 0) {
        return Response.json(
          { ok: false, error: 'Nenhum torneio enviado para importação em lote.' },
          { status: 400 }
        );
      }

      const validos: TorneioNormalizado[] = [];
      const erros: { indice: number; titulo: string; error: string }[] = [];

      for (let i = 0; i < lista.length; i++) {
        const entry = lista[i];
        const obj = (entry && typeof entry === 'object' ? entry : {}) as Record<string, unknown>;
        const prep = prepararTorneioManual(obj);
        if (prep.ok) {
          validos.push(prep.torneio);
        } else {
          erros.push({
            indice: i,
            titulo: String(obj.titulo ?? `#${i + 1}`),
            error: prep.error,
          });
        }
      }

      if (validos.length === 0) {
        return Response.json(
          {
            ok: false,
            error: erros[0]?.error || 'Nenhum torneio válido com data de início e modalidade preenchidas.',
            erros,
          },
          { status: 400 }
        );
      }

      const removidosAntigos = await limparTorneiosAntigos();
      const { inseridos, atualizados } = await upsertTorneios(validos);
      await registrarSyncLog({
        fonte: 'LetzPlay (Coletor HTML Local)',
        encontrados: validos.length,
        inseridos,
        atualizados,
        encerrados: removidosAntigos,
        status: 'sucesso_ingestao_html_local',
        detalhes: `${removidosAntigos} antigos deletados; ${validos.length} torneios salvos via /coletor-letzplay (${inseridos} novos, ${atualizados} atualizados${erros.length > 0 ? `, ${erros.length} ignorados` : ''}).`,
      });

      return Response.json(
        {
          ok: true,
          encontrados: validos.length,
          inseridos,
          atualizados,
          removidos_antigos: removidosAntigos,
          ignorados: erros.length,
          erros,
        },
        { status: 200 }
      );
    }

    if (action === 'upsert_csv') {
      const csvText = String(body.csv ?? '');
      const rows = parseCsvRows(csvText);
      const itens: TorneioNormalizado[] = [];
      let ignorados = 0;
      let ignoradosSemEsporte = 0;

      for (const r of rows) {
        const norm = normalizarLinhaCsv(r, 'import-csv');
        if (norm) {
          itens.push(norm);
        } else {
          ignorados += 1;
          const temBasicos = Boolean(
            (r.titulo || r.nome || r.torneio || r.evento || '').trim() &&
              normalizarUrlSegura(r.link_inscricao || r.link || r.url || r.inscricao || '') &&
              normalizarDataISO(r.data_inicio || r.data || r.inicio)
          );
          if (temBasicos && !resolverEsporteLinhaCsv(r)) {
            ignoradosSemEsporte += 1;
          }
        }
      }

      if (itens.length === 0) {
        const msg =
          ignoradosSemEsporte > 0
            ? 'Nenhuma linha válida encontrada: informe explicitamente a coluna esporte (Tênis, Beach Tennis, Pickleball ou Padel) nas linhas em que a modalidade não aparece no título.'
            : 'Nenhuma linha válida encontrada. Confira as colunas obrigatórias: titulo, esporte, data_inicio e link_inscricao.';
        return Response.json(
          {
            ok: false,
            error: msg,
            ignorados,
            ignorados_sem_esporte: ignoradosSemEsporte,
          },
          { status: 400 }
        );
      }

      const removidosAntigos = await limparTorneiosAntigos();
      const { inseridos, atualizados } = await upsertTorneios(itens);
      const detalheIgnorados =
        ignorados > 0
          ? `; ${ignorados} ignoradas${ignoradosSemEsporte > 0 ? ` (${ignoradosSemEsporte} sem modalidade identificada)` : ' por falta de campos obrigatórios'}`
          : '';
      await registrarSyncLog({
        fonte: 'Importação em lote (CSV)',
        encontrados: itens.length,
        inseridos,
        atualizados,
        encerrados: removidosAntigos,
        status: ignorados > 0 ? 'parcial' : 'ok',
        detalhes: `${removidosAntigos} antigos deletados; ${itens.length} linhas válidas processadas${detalheIgnorados}.`,
      });

      return Response.json(
        {
          ok: true,
          encontrados: itens.length,
          inseridos,
          atualizados,
          ignorados,
          ignorados_sem_esporte: ignoradosSemEsporte,
        },
        { status: 200 }
      );
    }

    if (action === 'run_sync') {
      const report = await executarSincronizacaoCompleta();
      return Response.json({ ok: true, ...report }, { status: 200 });
    }

    return Response.json({ ok: false, error: `Ação desconhecida: ${action}` }, { status: 400 });
  } catch (err) {
    return Response.json(
      { ok: false, error: err instanceof Error ? err.message : 'Erro interno ao processar importação.' },
      { status: 500 }
    );
  }
}
