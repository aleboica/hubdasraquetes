import { timingSafeEqual } from 'node:crypto';
import {
  checarDuplicatasPorDedupeKey,
  limparTorneiosAntigos,
  listarFontesIngestaoStatus,
  listarStatusSync,
  previewTournamentUrl,
  registrarIngestionLog,
  registrarSyncLog,
  upsertTorneios,
} from './_sync/db.js';
import {
  gerarDedupeKey,
  mapearSourcePlatform,
  normalizarDataISO,
  normalizarLinhaCsv,
  normalizarUrlSegura,
  parseCsvRows,
  prepararTorneioManual,
  resolverEsporteLinhaCsv,
} from './_sync/normalizer.js';
import { executarSincronizacaoCompleta } from './_sync/runner.js';
import {
  aprovarPendente,
  despublicarPublicadoOrganizador,
  listarPendentesOrganizador,
  listarPublicadosOrganizador,
  recusarPendente,
  salvarEdicaoPendente,
} from './_sync/aprovacao.js';
import type { IngestionMethodSync, TorneioNormalizado } from './_sync/types.js';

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
    const url = new URL(request.url);
    if (url.searchParams.get('view') === 'sources') {
      const data = await listarFontesIngestaoStatus();
      return Response.json({ ok: true, ...data }, { status: 200 });
    }

    if (url.searchParams.get('view') === 'pendentes') {
      const [pendentes, publicados] = await Promise.all([
        listarPendentesOrganizador(),
        listarPublicadosOrganizador(),
      ]);
      return Response.json(
        { ok: true, pendentes, publicados, total: pendentes.length },
        { status: 200 }
      );
    }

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
    if (
      action === 'salvar_edicao_pendente' ||
      action === 'aprovar_pendente' ||
      action === 'recusar_pendente' ||
      action === 'despublicar_publicado'
    ) {
      const torneioId = String(body.torneio_id ?? '').trim();
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(torneioId)) {
        return Response.json({ ok: false, error: 'Torneio pendente inválido.' }, { status: 400 });
      }
      const torneio = (body.torneio && typeof body.torneio === 'object'
        ? body.torneio
        : {}) as Record<string, unknown>;
      const resultado =
        action === 'aprovar_pendente'
          ? await aprovarPendente(torneioId, torneio)
          : action === 'salvar_edicao_pendente'
            ? await salvarEdicaoPendente(torneioId, torneio)
            : action === 'despublicar_publicado'
              ? await despublicarPublicadoOrganizador(torneioId)
              : await recusarPendente(torneioId, String(body.motivo_recusa ?? ''));
      if (!resultado.ok) {
        return Response.json(
          { ok: false, error: (resultado as { error: string }).error },
          { status: (resultado as { status: number }).status }
        );
      }
      return Response.json({ ok: true, torneio: resultado.torneio }, { status: 200 });
    }

    if (action === 'preview_url') {
      const url = String(body.url ?? '');
      const preview = await previewTournamentUrl(url);
      return Response.json({ ok: true, preview }, { status: 200 });
    }

    if (action === 'check_dedupe_keys') {
      const keys = Array.isArray(body.dedupe_keys)
        ? body.dedupe_keys.map((k) => String(k ?? ''))
        : [];
      const existing = await checarDuplicatasPorDedupeKey(keys);
      return Response.json({ ok: true, existing_dedupe_keys: existing }, { status: 200 });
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
      const methodRaw = String(body.ingestion_method ?? 'url_parser');
      const ingestionMethod: IngestionMethodSync =
        methodRaw === 'pdf_import' ||
        methodRaw === 'manual_submit' ||
        methodRaw === 'admin_batch' ||
        methodRaw === 'api_feed'
          ? methodRaw
          : 'url_parser';

      const sourcePlatform =
        typeof body.source_platform === 'string' && body.source_platform.trim()
          ? body.source_platform.trim()
          : mapearSourcePlatform(normalizado.plataforma_origem, normalizado.link_inscricao);

      const { inseridos, atualizados, duplicados } = await upsertTorneios([normalizado], {
        ingestionMethod,
        verificationStatus: 'verified',
        sourcePlatformOverride: sourcePlatform,
      });

      await Promise.all([
        registrarSyncLog({
          fonte: `Importação (${normalizado.plataforma_origem})`,
          encontrados: 1,
          inseridos,
          atualizados,
          encerrados: 0,
          status: 'ok',
          detalhes: `${normalizado.titulo} (${normalizado.esporte})`,
        }),
        registrarIngestionLog({
          source_platform: sourcePlatform,
          ingestion_method: ingestionMethod,
          status: 'ok',
          received_count: 1,
          inserted_count: inseridos,
          updated_count: atualizados,
          skipped_duplicates: duplicados,
          details: `${normalizado.titulo} (${normalizado.cidade}/${normalizado.estado})`,
        }),
      ]);

      return Response.json(
        { ok: true, inseridos, atualizados, duplicados, torneio: normalizado },
        { status: 200 }
      );
    }

    if (action === 'import_batch_dedupe') {
      const lista = Array.isArray(body.torneios) ? body.torneios : [];
      if (lista.length === 0) {
        return Response.json(
          { ok: false, error: 'Nenhum torneio enviado para importação em lote.' },
          { status: 400 }
        );
      }

      const methodRaw = String(body.ingestion_method ?? 'pdf_import');
      const ingestionMethod: IngestionMethodSync =
        methodRaw === 'admin_batch' ||
        methodRaw === 'url_parser' ||
        methodRaw === 'manual_submit' ||
        methodRaw === 'api_feed'
          ? methodRaw
          : 'pdf_import';

      const sourcePlatformOverride =
        typeof body.source_platform === 'string' && body.source_platform.trim()
          ? body.source_platform.trim()
          : undefined;

      const validos: TorneioNormalizado[] = [];
      const erros: { indice: number; titulo: string; error: string }[] = [];
      const seenDedupe = new Set<string>();
      let intraBatchDuplicates = 0;

      for (let i = 0; i < lista.length; i++) {
        const entry = lista[i];
        const obj = (entry && typeof entry === 'object' ? entry : {}) as Record<string, unknown>;
        const prep = prepararTorneioManual(obj);
        if (!prep.ok) {
          erros.push({
            indice: i,
            titulo: String(obj.titulo ?? `#${i + 1}`),
            error: prep.error,
          });
          continue;
        }
        const dk = gerarDedupeKey({
          esporte: prep.torneio.esporte,
          data_inicio: prep.torneio.data_inicio,
          cidade: prep.torneio.cidade,
          estado: prep.torneio.estado,
          titulo: prep.torneio.titulo,
          local_nome: prep.torneio.local_nome,
        });
        if (seenDedupe.has(dk)) {
          intraBatchDuplicates += 1;
          continue;
        }
        seenDedupe.add(dk);
        validos.push({ ...prep.torneio, dedupe_key: dk });
      }

      if (validos.length === 0) {
        return Response.json(
          {
            ok: false,
            error: erros[0]?.error || 'Nenhum torneio válido para importar.',
            erros,
          },
          { status: 400 }
        );
      }

      const removidosAntigos = await limparTorneiosAntigos();
      const { inseridos, atualizados, duplicados } = await upsertTorneios(validos, {
        ingestionMethod,
        verificationStatus: 'verified',
        sourcePlatformOverride,
        skipExistingByDedupeKey: true,
      });

      const totalDuplicados = duplicados + intraBatchDuplicates;
      const mainPlatform =
        sourcePlatformOverride ||
        mapearSourcePlatform(validos[0].plataforma_origem, validos[0].link_inscricao);

      await Promise.all([
        registrarSyncLog({
          fonte: `Importação PDF/CSV (${validos[0].plataforma_origem})`,
          encontrados: lista.length,
          inseridos,
          atualizados,
          encerrados: removidosAntigos,
          status: 'ok',
          detalhes: `${inseridos} novos, ${atualizados} atualizados, ${totalDuplicados} duplicatas puladas via dedupe_key.`,
        }),
        registrarIngestionLog({
          source_platform: mainPlatform,
          ingestion_method: ingestionMethod,
          status: 'ok',
          received_count: lista.length,
          inserted_count: inseridos,
          updated_count: atualizados,
          skipped_duplicates: totalDuplicados,
          details: `Importação em lote: ${inseridos} inseridos, ${totalDuplicados} duplicatas puladas.`,
        }),
      ]);

      return Response.json(
        {
          ok: true,
          recebidos: lista.length,
          inseridos,
          atualizados,
          duplicados_pulados: totalDuplicados,
          ignorados: erros.length,
          erros,
        },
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
      const { inseridos, atualizados, duplicados } = await upsertTorneios(validos, {
        ingestionMethod: 'admin_batch',
        verificationStatus: 'verified',
      });
      await Promise.all([
        registrarSyncLog({
          fonte: 'LetzPlay (Coletor HTML Local)',
          encontrados: validos.length,
          inseridos,
          atualizados,
          encerrados: removidosAntigos,
          status: 'sucesso_ingestao_html_local',
          detalhes: `${removidosAntigos} antigos deletados; ${validos.length} torneios salvos (${inseridos} novos, ${atualizados} atualizados).`,
        }),
        registrarIngestionLog({
          source_platform: 'letzplay',
          ingestion_method: 'admin_batch',
          status: 'ok',
          received_count: validos.length,
          inserted_count: inseridos,
          updated_count: atualizados,
          skipped_duplicates: duplicados,
          details: 'Coletor HTML LetzPlay',
        }),
      ]);

      return Response.json(
        {
          ok: true,
          encontrados: validos.length,
          inseridos,
          atualizados,
          duplicados,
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
      const { inseridos, atualizados, duplicados } = await upsertTorneios(itens, {
        ingestionMethod: 'admin_batch',
        verificationStatus: 'verified',
      });
      const detalheIgnorados =
        ignorados > 0
          ? `; ${ignorados} ignoradas${ignoradosSemEsporte > 0 ? ` (${ignoradosSemEsporte} sem modalidade identificada)` : ' por falta de campos obrigatórios'}`
          : '';
      await Promise.all([
        registrarSyncLog({
          fonte: 'Importação em lote (CSV)',
          encontrados: itens.length,
          inseridos,
          atualizados,
          encerrados: removidosAntigos,
          status: ignorados > 0 ? 'parcial' : 'ok',
          detalhes: `${removidosAntigos} antigos deletados; ${itens.length} linhas válidas processadas${detalheIgnorados}.`,
        }),
        registrarIngestionLog({
          source_platform: 'manual_form',
          ingestion_method: 'admin_batch',
          status: ignorados > 0 ? 'partial' : 'ok',
          received_count: rows.length,
          inserted_count: inseridos,
          updated_count: atualizados,
          skipped_duplicates: duplicados,
          details: `CSV em lote: ${inseridos} inseridos, ${atualizados} atualizados.`,
        }),
      ]);

      return Response.json(
        {
          ok: true,
          encontrados: itens.length,
          inseridos,
          atualizados,
          duplicados,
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
