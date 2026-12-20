import {
  atualizarTorneioExistente,
  previewTournamentUrl,
  registrarIngestionLog,
  registrarSyncLog,
  upsertTorneios,
} from './_sync/db.js';
import {
  getMinActiveDateISO,
  isTorneioVigenteD1,
  mapearSourcePlatform,
  prepararTorneioManual,
} from './_sync/normalizer.js';
import { registrarContatoOrganizador } from './_sync/aprovacao.js';

export async function POST(request: Request): Promise<Response> {
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return Response.json({ ok: false, error: 'JSON inválido.' }, { status: 400 });
  }

  // Honeypot anti-bot simples
  if (typeof body.website_hp === 'string' && body.website_hp.trim().length > 0) {
    return Response.json({ ok: true }, { status: 200 });
  }

  const action = String(body.action ?? 'submit_quick');

  try {
    if (action === 'preview_url') {
      const url = String(body.url ?? '').trim();
      const preview = await previewTournamentUrl(url);
      return Response.json({ ok: true, preview }, { status: 200 });
    }

    const rawTorneio = (body.torneio && typeof body.torneio === 'object'
      ? body.torneio
      : {}) as Record<string, unknown>;

    const preparado = prepararTorneioManual(rawTorneio);
    if (!preparado.ok) {
      return Response.json(
        { ok: false, code: preparado.code, error: preparado.error },
        { status: 400 }
      );
    }

    const normalizado = preparado.torneio;
    const minDateD1 = getMinActiveDateISO();
    if (!isTorneioVigenteD1(normalizado.data_inicio, normalizado.data_fim, minDateD1)) {
      return Response.json(
        {
          ok: false,
          error: `Apenas torneios a partir de amanhã (${minDateD1}, fuso America/Sao_Paulo) podem ser publicados.`,
        },
        { status: 400 }
      );
    }

    const hojeISO = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());
    if (!normalizado.prazo_inscricao || normalizado.prazo_inscricao < hojeISO || normalizado.prazo_inscricao > normalizado.data_inicio) {
      return Response.json({ ok: false, error: 'Informe o prazo de inscrição (hoje ou futuro, até a data de início).' }, { status: 400 });
    }
    if (!normalizado.cidade || !normalizado.estado || normalizado.categorias.length === 0 || normalizado.modalidades.length === 0) {
      return Response.json({ ok: false, error: 'Informe cidade, UF, categorias e formatos reais do torneio.' }, { status: 400 });
    }
    if (rawTorneio.confirmacao_aberto !== true) {
      return Response.json({ ok: false, error: 'Confirme que é torneio aberto a qualquer atleta, com inscrições abertas.' }, { status: 400 });
    }
    const contatoOrganizador = String(rawTorneio.contato_organizador ?? '').trim().slice(0, 160);
    if (contatoOrganizador.length < 5) {
      return Response.json({ ok: false, error: 'Informe um contato do organizador para conferência.' }, { status: 400 });
    }

    const sourcePlatform = mapearSourcePlatform(
      normalizado.plataforma_origem,
      normalizado.link_inscricao
    );

    const torneioId = typeof body.torneio_id === 'string' ? body.torneio_id.trim() : '';

    if (action === 'update_existing' && torneioId) {
      const ok = await atualizarTorneioExistente(torneioId, normalizado, 'pending_review');
      if (!ok) {
        return Response.json(
          { ok: false, error: 'Torneio não encontrado para atualização.' },
          { status: 404 }
        );
      }

      await registrarContatoOrganizador({ torneioId }, contatoOrganizador);
      await registrarIngestionLog({
        source_platform: sourcePlatform,
        ingestion_method: 'manual_submit',
        status: 'ok',
        received_count: 1,
        inserted_count: 0,
        updated_count: 1,
        skipped_duplicates: 0,
        details: `Correção rápida enviada para "${normalizado.titulo}" (${normalizado.cidade}/${normalizado.estado})`,
      });

      return Response.json(
        { ok: true, updated: true, torneio: normalizado },
        { status: 200 }
      );
    }

    const { inseridos, atualizados, duplicados } = await upsertTorneios([normalizado], {
      ingestionMethod: 'manual_submit',
      verificationStatus: 'pending_review',
      sourcePlatformOverride: sourcePlatform,
      statusNovo: 'rascunho',
      naoInventarModalidades: true,
    });

    await registrarContatoOrganizador(
      { externalKey: normalizado.external_key, linkInscricao: normalizado.link_inscricao },
      contatoOrganizador
    );

    await Promise.all([
      registrarSyncLog({
        fonte: `Envio Rápido (${normalizado.plataforma_origem})`,
        encontrados: 1,
        inseridos,
        atualizados,
        encerrados: 0,
        status: 'sucesso_ingestao_manual',
        detalhes: `${normalizado.titulo} (${normalizado.esporte} · ${normalizado.cidade}/${normalizado.estado})`,
      }),
      registrarIngestionLog({
        source_platform: sourcePlatform,
        ingestion_method: 'manual_submit',
        status: duplicados > 0 && inseridos === 0 ? 'skipped_duplicate' : 'ok',
        received_count: 1,
        inserted_count: inseridos,
        updated_count: atualizados,
        skipped_duplicates: duplicados,
        details: `Envio rápido 30s pendente de conferência: "${normalizado.titulo}" · contato organizador: ${contatoOrganizador}`,
      }),
    ]);

    return Response.json(
      {
        ok: true,
        inseridos,
        atualizados,
        duplicados,
        torneio: normalizado,
      },
      { status: 200 }
    );
  } catch (err) {
    return Response.json(
      {
        ok: false,
        error: err instanceof Error ? err.message : 'Erro ao processar envio rápido do torneio.',
      },
      { status: 500 }
    );
  }
}
