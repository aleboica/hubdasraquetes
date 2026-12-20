import {
  atualizarTorneioExistente,
  previewTournamentUrl,
  registrarIngestionLog,
  registrarSyncLog,
} from './_sync/db.js';
import { mapearSourcePlatform } from './_sync/normalizer.js';
import {
  avaliarEnvioAutomatico,
  buscarDuplicadoEnvio,
  inserirEnvioOrganizador,
  registrarEventoEnvioOrganizador,
  registrarRevisaoEnvio,
} from './_sync/aprovacao.js';

function ipDaRequisicao(request: Request): string {
  const forwarded = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim();
  return forwarded || request.headers.get('x-real-ip')?.trim() || 'sem-ip';
}

export async function POST(request: Request): Promise<Response> {
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return Response.json({ ok: false, error: 'JSON inválido.' }, { status: 400 });
  }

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
    const contatoOrganizador = String(rawTorneio.contato_organizador ?? '').trim().slice(0, 160);

    const eventos = await registrarEventoEnvioOrganizador(contatoOrganizador, ipDaRequisicao(request));
    if (eventos.contato >= 10 || eventos.ip >= 20) {
      return Response.json(
        { ok: false, error: 'Muitos envios em pouco tempo. Aguarde alguns minutos e tente de novo.' },
        { status: 429 }
      );
    }

    const decisaoInicial = avaliarEnvioAutomatico(rawTorneio, {
      enviosRecentesContato: eventos.contato,
      enviosRecentesIp: eventos.ip,
    });
    if (!decisaoInicial.torneio || !decisaoInicial.dedupeKey) {
      return Response.json({ ok: false, error: decisaoInicial.erroFatal ?? 'Confira os dados do torneio.' }, { status: 400 });
    }

    const torneioId = typeof body.torneio_id === 'string' ? body.torneio_id.trim() : '';
    const ehAtualizacao = action === 'update_existing' && Boolean(torneioId);
    const duplicado = await buscarDuplicadoEnvio(
      decisaoInicial.torneio,
      decisaoInicial.dedupeKey,
      ehAtualizacao ? torneioId : ''
    );
    const decisao = avaliarEnvioAutomatico(rawTorneio, {
      duplicado: duplicado?.motivo ?? null,
      enviosRecentesContato: eventos.contato,
      enviosRecentesIp: eventos.ip,
    });
    const normalizado = decisao.torneio!;
    const dedupeKey = decisao.dedupeKey!;
    const publicar = decisao.publicarAutomaticamente;
    const motivoFila = decisao.motivosFila.join(' ');
    const sourcePlatform = mapearSourcePlatform(normalizado.plataforma_origem, normalizado.link_inscricao);

    let registro: Record<string, unknown>;
    if (ehAtualizacao && publicar) {
      const ok = await atualizarTorneioExistente(
        torneioId,
        { ...normalizado, dedupe_key: dedupeKey },
        'verified'
      );
      if (!ok) return Response.json({ ok: false, error: 'Torneio não encontrado para atualização.' }, { status: 404 });
      registro = { id: torneioId, titulo: normalizado.titulo, status: 'publicado', verification_status: 'verified' };
    } else if (
      !ehAtualizacao &&
      duplicado &&
      duplicado.status === 'rascunho' &&
      duplicado.verification_status !== 'verified'
    ) {
      // Reenvio do mesmo torneio ainda pendente: não cria outra cópia na fila.
      registro = { id: duplicado.id, titulo: normalizado.titulo, status: 'rascunho', verification_status: 'pending_review' };
    } else {
      registro = await inserirEnvioOrganizador(normalizado, dedupeKey, publicar);
    }

    const registroId = String(registro.id ?? '');
    if (registroId) {
      await registrarRevisaoEnvio(registroId, contatoOrganizador, {
        motivoFila: publicar ? null : motivoFila,
        publicacaoAutomatica: publicar,
      });
    }

    await Promise.all([
      registrarSyncLog({
        fonte: 'Envio do organizador',
        encontrados: 1,
        inseridos: publicar ? 1 : 0,
        atualizados: ehAtualizacao && publicar ? 1 : 0,
        encerrados: 0,
        status: publicar ? 'sucesso_ingestao_manual' : 'parcial',
        detalhes: publicar
          ? `${normalizado.titulo} (${normalizado.esporte} · ${normalizado.cidade}/${normalizado.estado}) publicado automaticamente após validações`
          : `${normalizado.titulo} (${normalizado.esporte} · ${normalizado.cidade}/${normalizado.estado}) aguardando conferência: ${motivoFila}`,
      }),
      registrarIngestionLog({
        source_platform: sourcePlatform,
        ingestion_method: 'manual_submit',
        status: publicar ? 'ok' : 'pending_review',
        received_count: 1,
        inserted_count: publicar ? 1 : 0,
        updated_count: ehAtualizacao && publicar ? 1 : 0,
        skipped_duplicates: duplicado ? 1 : 0,
        details: publicar
          ? `Envio do organizador publicado automaticamente: "${normalizado.titulo}"`
          : `Envio do organizador aguardando conferência: "${normalizado.titulo}" · ${motivoFila}`,
      }),
    ]);

    return Response.json(
      {
        ok: true,
        publicado_automatico: publicar,
        pendente_conferencia: !publicar,
        motivos_conferencia: decisao.motivosFila,
        inseridos: publicar && !ehAtualizacao ? 1 : 0,
        atualizados: publicar && ehAtualizacao ? 1 : 0,
        duplicados: duplicado ? 1 : 0,
        updated: ehAtualizacao && publicar,
        torneio: { ...normalizado, id: registroId, status: registro.status },
      },
      { status: 200 }
    );
  } catch (err) {
    return Response.json(
      { ok: false, error: err instanceof Error ? err.message : 'Erro ao processar envio do torneio.' },
      { status: 500 }
    );
  }
}
