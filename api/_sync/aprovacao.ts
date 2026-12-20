import { getSql } from './db.js';
import {
  gerarDedupeKey,
  getMinActiveDateISO,
  getTodayISO,
  isTorneioVigenteD1,
  normalizarUFEstrita,
  prepararTorneioManual,
} from './normalizer.js';
import type { TorneioNormalizado } from './types.js';

export type ResultadoValidacaoAprovacao =
  | { ok: true; torneio: TorneioNormalizado; dedupeKey: string }
  | { ok: false; error: string };

export type ResultadoAcaoAprovacao =
  | { ok: true; torneio?: Record<string, unknown> }
  | { ok: false; error: string; status: number };

async function garantirTabelaRevisoes() {
  const sql = getSql();
  await sql`
    CREATE TABLE IF NOT EXISTS torneio_revisoes (
      torneio_id uuid PRIMARY KEY,
      contato_organizador text,
      motivo_recusa text,
      revisado_em timestamptz,
      atualizado_em timestamptz NOT NULL DEFAULT now()
    )
  `;
  return sql;
}

export function validarDadosAprovacao(
  raw: Record<string, unknown>,
  hojeISO = getTodayISO()
): ResultadoValidacaoAprovacao {
  const preparado = prepararTorneioManual(raw);
  if (!preparado.ok) return { ok: false, error: (preparado as { error: string }).error };

  const torneio = preparado.torneio;
  const uf = normalizarUFEstrita(String(raw.estado ?? torneio.estado));
  if (!uf) return { ok: false, error: 'Informe uma UF válida.' };
  torneio.estado = uf;

  if (!torneio.cidade.trim() || torneio.cidade.trim().toLowerCase() === 'a confirmar') {
    return { ok: false, error: 'Informe a cidade real do torneio.' };
  }
  if (!torneio.local_nome.trim()) {
    return { ok: false, error: 'Informe a arena ou clube.' };
  }
  if (torneio.categorias.length === 0) {
    return { ok: false, error: 'Informe ao menos uma categoria real.' };
  }
  if (torneio.modalidades.length === 0) {
    return { ok: false, error: 'Informe ao menos um formato real.' };
  }
  if (!isTorneioVigenteD1(torneio.data_inicio, torneio.data_fim, getMinActiveDateISO(hojeISO))) {
    return {
      ok: false,
      error: 'Só pode publicar torneio que ainda vai começar (a partir de amanhã, America/Sao_Paulo).',
    };
  }
  if (torneio.data_fim && torneio.data_fim < torneio.data_inicio) {
    return { ok: false, error: 'A data de término não pode ser antes do início.' };
  }
  if (!torneio.prazo_inscricao) {
    return { ok: false, error: 'Informe o prazo de inscrição.' };
  }
  if (torneio.prazo_inscricao < hojeISO) {
    return { ok: false, error: 'O prazo de inscrição já venceu; não pode publicar.' };
  }
  if (torneio.prazo_inscricao > torneio.data_inicio) {
    return { ok: false, error: 'O prazo de inscrição não pode passar da data de início.' };
  }

  return {
    ok: true,
    torneio,
    dedupeKey: gerarDedupeKey({
      esporte: torneio.esporte,
      data_inicio: torneio.data_inicio,
      cidade: torneio.cidade,
      estado: torneio.estado,
      titulo: torneio.titulo,
      local_nome: torneio.local_nome,
    }),
  };
}

export async function registrarContatoOrganizador(
  identificador: { torneioId?: string; externalKey?: string; linkInscricao?: string },
  contato: string
): Promise<void> {
  const contatoLimpo = contato.trim().slice(0, 160);
  if (!contatoLimpo) return;
  const sql = await garantirTabelaRevisoes();

  let torneioId = identificador.torneioId?.trim() || '';
  if (!torneioId) {
    const rows = await sql`
      SELECT id
      FROM torneios
      WHERE (${identificador.externalKey ?? ''} <> '' AND external_key = ${identificador.externalKey ?? ''})
         OR (${identificador.linkInscricao ?? ''} <> '' AND LOWER(RTRIM(link_inscricao, '/')) = LOWER(RTRIM(${identificador.linkInscricao ?? ''}, '/')))
      ORDER BY created_at DESC
      LIMIT 1
    `;
    torneioId = String((rows[0] as { id?: string } | undefined)?.id ?? '');
  }
  if (!torneioId) return;

  await sql`
    INSERT INTO torneio_revisoes (torneio_id, contato_organizador, motivo_recusa, revisado_em, atualizado_em)
    VALUES (${torneioId}::uuid, ${contatoLimpo}, NULL, NULL, now())
    ON CONFLICT (torneio_id) DO UPDATE SET
      contato_organizador = EXCLUDED.contato_organizador,
      motivo_recusa = NULL,
      revisado_em = NULL,
      atualizado_em = now()
  `;
}

function extrairContatoDoLog(detalhes: string): string | null {
  const marcador = 'contato organizador:';
  const indice = detalhes.toLowerCase().lastIndexOf(marcador);
  if (indice < 0) return null;
  const contato = detalhes.slice(indice + marcador.length).trim();
  return contato || null;
}

export async function listarPendentesOrganizador() {
  const sql = await garantirTabelaRevisoes();
  const [pendentes, logs] = await Promise.all([
    sql`
      SELECT
        t.id,
        t.titulo,
        t.esporte,
        t.data_inicio::text AS data_inicio,
        t.data_fim::text AS data_fim,
        t.prazo_inscricao::text AS prazo_inscricao,
        t.cidade,
        t.estado,
        t.local_nome,
        t.endereco,
        t.categorias,
        t.modalidades,
        t.link_inscricao,
        t.valor_inscricao,
        t.premiacao,
        t.descricao,
        t.imagem_url,
        t.status,
        t.verification_status,
        t.created_at,
        t.ultima_sincronizacao,
        r.contato_organizador
      FROM torneios t
      LEFT JOIN torneio_revisoes r ON r.torneio_id = t.id
      WHERE t.ingestion_method = 'manual_submit'
        AND t.verification_status IN ('pending_review', 'needs_update')
        AND r.revisado_em IS NULL
      ORDER BY t.created_at ASC
      LIMIT 100
    `,
    sql`
      SELECT details, created_at
      FROM ingestion_logs
      WHERE ingestion_method = 'manual_submit'
        AND details ILIKE '%contato organizador:%'
      ORDER BY created_at DESC
      LIMIT 200
    `,
  ]);

  const contatosPorTitulo = new Map<string, string>();
  for (const log of logs as { details?: string | null }[]) {
    const detalhes = String(log.details ?? '');
    const titulo = detalhes.match(/"([^"]+)"/)?.[1]?.trim().toLowerCase();
    const contato = extrairContatoDoLog(detalhes);
    if (titulo && contato && !contatosPorTitulo.has(titulo)) {
      contatosPorTitulo.set(titulo, contato);
    }
  }

  return (pendentes as Record<string, unknown>[]).map((item) => ({
    ...item,
    contato_organizador:
      item.contato_organizador ||
      contatosPorTitulo.get(String(item.titulo ?? '').trim().toLowerCase()) ||
      null,
    enviado_em: item.created_at,
  }));
}

async function buscarDuplicadoPublicado(
  torneioId: string,
  torneio: TorneioNormalizado,
  dedupeKey: string
) {
  const sql = getSql();
  const rows = await sql`
    SELECT id, titulo, data_inicio::text AS data_inicio, cidade, estado
    FROM torneios
    WHERE id <> ${torneioId}::uuid
      AND status = 'publicado'
      AND (
        LOWER(RTRIM(link_inscricao, '/')) = LOWER(RTRIM(${torneio.link_inscricao}, '/'))
        OR (dedupe_key IS NOT NULL AND dedupe_key = ${dedupeKey})
        OR (LOWER(BTRIM(titulo)) = LOWER(BTRIM(${torneio.titulo})) AND data_inicio = ${torneio.data_inicio}::date)
      )
    ORDER BY data_inicio ASC
    LIMIT 1
  `;
  return rows[0] as
    | { id: string; titulo: string; data_inicio: string; cidade: string; estado: string }
    | undefined;
}

async function atualizarPendente(
  torneioId: string,
  torneio: TorneioNormalizado,
  dedupeKey: string,
  publicar: boolean
) {
  const sql = await garantirTabelaRevisoes();
  const rows = await sql`
    UPDATE torneios t
    SET
      titulo = ${torneio.titulo},
      esporte = ${torneio.esporte},
      data_inicio = ${torneio.data_inicio}::date,
      data_fim = ${torneio.data_fim}::date,
      prazo_inscricao = ${torneio.prazo_inscricao}::date,
      cidade = ${torneio.cidade},
      estado = ${torneio.estado},
      local_nome = ${torneio.local_nome},
      endereco = ${torneio.endereco},
      categorias = ${torneio.categorias},
      modalidades = ${torneio.modalidades},
      plataforma_origem = ${torneio.plataforma_origem},
      link_inscricao = ${torneio.link_inscricao},
      valor_inscricao = ${torneio.valor_inscricao},
      premiacao = ${torneio.premiacao},
      descricao = ${torneio.descricao},
      imagem_url = ${torneio.imagem_url},
      source_url = ${torneio.link_inscricao},
      dedupe_key = ${dedupeKey},
      status = CASE WHEN ${publicar} THEN 'publicado' ELSE t.status END,
      verification_status = CASE WHEN ${publicar} THEN 'verified' ELSE 'pending_review' END,
      ultima_sincronizacao = now()
    WHERE t.id = ${torneioId}::uuid
      AND t.ingestion_method = 'manual_submit'
      AND t.verification_status IN ('pending_review', 'needs_update')
      AND NOT EXISTS (
        SELECT 1 FROM torneio_revisoes r
        WHERE r.torneio_id = t.id AND r.revisado_em IS NOT NULL
      )
    RETURNING t.id, t.titulo, t.status, t.verification_status
  `;

  if (rows.length === 0) return null;

  await sql`
    INSERT INTO torneio_revisoes (torneio_id, motivo_recusa, revisado_em, atualizado_em)
    VALUES (${torneioId}::uuid, NULL, ${publicar ? new Date().toISOString() : null}::timestamptz, now())
    ON CONFLICT (torneio_id) DO UPDATE SET
      motivo_recusa = NULL,
      revisado_em = CASE WHEN ${publicar} THEN now() ELSE NULL END,
      atualizado_em = now()
  `;

  return rows[0] as Record<string, unknown>;
}

export async function salvarEdicaoPendente(
  torneioId: string,
  raw: Record<string, unknown>
): Promise<ResultadoAcaoAprovacao> {
  const validacao = validarDadosAprovacao(raw);
  if (!validacao.ok) return { ok: false, error: (validacao as { error: string }).error, status: 400 };

  const duplicado = await buscarDuplicadoPublicado(torneioId, validacao.torneio, validacao.dedupeKey);
  if (duplicado) {
    return {
      ok: false,
      status: 409,
      error: `Possível duplicidade com torneio já publicado: "${duplicado.titulo}" (${duplicado.data_inicio}, ${duplicado.cidade}/${duplicado.estado}). Confira antes de aprovar.`,
    };
  }

  const atualizado = await atualizarPendente(torneioId, validacao.torneio, validacao.dedupeKey, false);
  if (!atualizado) {
    return { ok: false, status: 404, error: 'Torneio pendente não encontrado ou já revisado.' };
  }
  return { ok: true, torneio: atualizado };
}

export async function aprovarPendente(
  torneioId: string,
  raw: Record<string, unknown>
): Promise<ResultadoAcaoAprovacao> {
  const validacao = validarDadosAprovacao(raw);
  if (!validacao.ok) return { ok: false, error: (validacao as { error: string }).error, status: 400 };

  const duplicado = await buscarDuplicadoPublicado(torneioId, validacao.torneio, validacao.dedupeKey);
  if (duplicado) {
    return {
      ok: false,
      status: 409,
      error: `Não publiquei: já existe torneio publicado parecido, "${duplicado.titulo}" (${duplicado.data_inicio}, ${duplicado.cidade}/${duplicado.estado}). Recuse este envio se for o mesmo torneio.`,
    };
  }

  const atualizado = await atualizarPendente(torneioId, validacao.torneio, validacao.dedupeKey, true);
  if (!atualizado) {
    return { ok: false, status: 404, error: 'Torneio pendente não encontrado ou já revisado.' };
  }
  return { ok: true, torneio: atualizado };
}

export async function recusarPendente(
  torneioId: string,
  motivoRaw: string
): Promise<ResultadoAcaoAprovacao> {
  const motivo = motivoRaw.trim().slice(0, 500);
  if (motivo.length < 3) {
    return { ok: false, status: 400, error: 'Informe o motivo interno da recusa.' };
  }

  const sql = await garantirTabelaRevisoes();
  const rows = await sql`
    UPDATE torneios t
    SET
      status = CASE WHEN t.status = 'rascunho' THEN 'cancelado' ELSE t.status END,
      verification_status = 'needs_update',
      ultima_sincronizacao = now()
    WHERE t.id = ${torneioId}::uuid
      AND t.ingestion_method = 'manual_submit'
      AND t.verification_status IN ('pending_review', 'needs_update')
      AND NOT EXISTS (
        SELECT 1 FROM torneio_revisoes r
        WHERE r.torneio_id = t.id AND r.revisado_em IS NOT NULL
      )
    RETURNING t.id, t.titulo, t.status, t.verification_status
  `;

  if (rows.length === 0) {
    return { ok: false, status: 404, error: 'Torneio pendente não encontrado ou já revisado.' };
  }

  await sql`
    INSERT INTO torneio_revisoes (torneio_id, motivo_recusa, revisado_em, atualizado_em)
    VALUES (${torneioId}::uuid, ${motivo}, now(), now())
    ON CONFLICT (torneio_id) DO UPDATE SET
      motivo_recusa = EXCLUDED.motivo_recusa,
      revisado_em = now(),
      atualizado_em = now()
  `;

  return { ok: true, torneio: rows[0] as Record<string, unknown> };
}
