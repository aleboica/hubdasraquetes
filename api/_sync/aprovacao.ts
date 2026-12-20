import { createHash, randomUUID } from 'node:crypto';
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
  await sql`ALTER TABLE torneio_revisoes ADD COLUMN IF NOT EXISTS motivo_fila text`;
  await sql`ALTER TABLE torneio_revisoes ADD COLUMN IF NOT EXISTS publicacao_automatica boolean NOT NULL DEFAULT false`;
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


export interface ContextoEnvioAutomatico {
  duplicado?: string | null;
  enviosRecentesContato?: number;
  enviosRecentesIp?: number;
}

export interface DecisaoEnvioAutomatico {
  publicarAutomaticamente: boolean;
  motivosFila: string[];
  torneio: TorneioNormalizado | null;
  dedupeKey: string | null;
  erroFatal: string | null;
}

const ENCURTADORES = new Set([
  'bit.ly','tinyurl.com','t.co','goo.gl','ow.ly','is.gd','buff.ly','cutt.ly','rebrand.ly','shorturl.at','encurtador.dev','l1nq.com','abre.ai','shre.ink'
]);

function textoComparacao(valor: string): string {
  return valor.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

function motivosLinkSuspeito(link: string): string[] {
  const motivos: string[] = [];
  let url: URL;
  try { url = new URL(link); } catch { return ['Link oficial inválido.']; }
  const host = url.hostname.toLowerCase().replace(/^www\./, '');
  if (url.protocol !== 'https:') motivos.push('Link oficial sem HTTPS.');
  if (url.username || url.password) motivos.push('Link oficial com credencial embutida.');
  if (ENCURTADORES.has(host)) motivos.push('Link encurtado: não dá para confirmar o destino oficial.');
  if (host === 'localhost' || host.endsWith('.local') || /^\d{1,3}(\.\d{1,3}){3}$/.test(host) || host.includes(':')) {
    motivos.push('Link oficial com endereço estranho.');
  }
  if (!host.includes('.')) motivos.push('Link oficial com domínio incompleto.');
  if (host.startsWith('xn--') || host.includes('.xn--')) motivos.push('Link oficial com domínio codificado para conferência.');
  return motivos;
}

function motivosTextoFechado(torneio: TorneioNormalizado): string[] {
  const texto = textoComparacao([torneio.titulo, torneio.descricao ?? '', torneio.local_nome, ...torneio.categorias].join(' '));
  const padroes = [
    /\b(so|somente|apenas|exclusivo|exclusiva)\s+(para\s+)?(socios|membros|alunos|convidados)\b/,
    /\b(torneio|ranking|liga|circuito)\s+interno\b/,
    /\binterno\s+(da|do|de)\s+(arena|clube|academia)\b/,
    /\binscricoes\s+(fechadas|encerradas)\b/,
    /\bnao\s+aberto\s+ao\s+publico\b/,
  ];
  return padroes.some((p) => p.test(texto))
    ? ['Texto indica torneio fechado, interno ou só para sócios/membros/alunos.']
    : [];
}

export function avaliarEnvioAutomatico(
  raw: Record<string, unknown>,
  contexto: ContextoEnvioAutomatico = {},
  hojeISO = getTodayISO()
): DecisaoEnvioAutomatico {
  const preparado = prepararTorneioManual(raw);
  if (!preparado.ok) {
    return { publicarAutomaticamente: false, motivosFila: [], torneio: null, dedupeKey: null, erroFatal: preparado.error };
  }
  const torneio = preparado.torneio;
  // Preserva o que foi enviado quando o normalizador completaria por padrão.
  const uf = normalizarUFEstrita(String(raw.estado ?? ''));
  if (uf) torneio.estado = uf;
  else torneio.estado = String(raw.estado ?? '').trim().toUpperCase().slice(0, 2) || 'BR';
  if (!String(raw.local_nome ?? '').trim()) torneio.local_nome = '';

  const motivos: string[] = [];
  const validacao = validarDadosAprovacao(raw, hojeISO);
  if (!validacao.ok) motivos.push(validacao.error);
  if (raw.confirmacao_aberto !== true) motivos.push('Organizador não confirmou torneio aberto com inscrições abertas.');
  const contato = String(raw.contato_organizador ?? '').trim();
  if (contato.length < 5) motivos.push('Contato do organizador ausente ou curto demais.');
  motivos.push(...motivosLinkSuspeito(torneio.link_inscricao));
  motivos.push(...motivosTextoFechado(torneio));
  if (contexto.duplicado) motivos.push(contexto.duplicado);
  if ((contexto.enviosRecentesContato ?? 0) >= 3) motivos.push('Muitos envios do mesmo contato em pouco tempo.');
  if ((contexto.enviosRecentesIp ?? 0) >= 6) motivos.push('Muitos envios da mesma conexão em pouco tempo.');

  const inicio = Date.parse(`${torneio.data_inicio}T00:00:00Z`);
  const fim = Date.parse(`${torneio.data_fim ?? torneio.data_inicio}T00:00:00Z`);
  const hoje = Date.parse(`${hojeISO}T00:00:00Z`);
  if (Number.isFinite(inicio) && inicio - hoje > 730 * 86400000) motivos.push('Data de início muito distante para conferência.');
  if (Number.isFinite(inicio) && Number.isFinite(fim) && fim - inicio > 31 * 86400000) motivos.push('Duração do torneio incoerente para conferência.');
  if (torneio.titulo.trim().length < 5) motivos.push('Nome do torneio curto demais para conferência.');
  if (torneio.categorias.length > 30) motivos.push('Categorias em quantidade incoerente para conferência.');

  const dedupeKey = validacao.ok ? validacao.dedupeKey : gerarDedupeKey({
    esporte: torneio.esporte, data_inicio: torneio.data_inicio, cidade: torneio.cidade,
    estado: torneio.estado, titulo: torneio.titulo, local_nome: torneio.local_nome,
  });
  const motivosUnicos = [...new Set(motivos)];
  return {
    publicarAutomaticamente: motivosUnicos.length === 0,
    motivosFila: motivosUnicos,
    torneio,
    dedupeKey,
    erroFatal: null,
  };
}

export async function registrarEventoEnvioOrganizador(contato: string, ip: string): Promise<{ contato: number; ip: number }> {
  const sql = await garantirTabelaRevisoes();
  await sql`
    CREATE TABLE IF NOT EXISTS envio_organizador_eventos (
      id uuid PRIMARY KEY,
      contato_norm text NOT NULL,
      ip_hash text NOT NULL,
      criado_em timestamptz NOT NULL DEFAULT now()
    )
  `;
  const contatoNorm = contato.trim().toLowerCase().replace(/\s+/g, ' ').slice(0, 160);
  const ipHash = createHash('sha256').update(ip || 'sem-ip').digest('hex');
  const rows = await sql`
    SELECT
      COUNT(*) FILTER (WHERE contato_norm = ${contatoNorm} AND criado_em > now() - interval '1 hour')::int AS contato,
      COUNT(*) FILTER (WHERE ip_hash = ${ipHash} AND criado_em > now() - interval '1 hour')::int AS ip
    FROM envio_organizador_eventos
  `;
  await sql`
    INSERT INTO envio_organizador_eventos (id, contato_norm, ip_hash)
    VALUES (${randomUUID()}::uuid, ${contatoNorm}, ${ipHash})
  `;
  await sql`DELETE FROM envio_organizador_eventos WHERE criado_em < now() - interval '7 days'`;
  const row = rows[0] as { contato?: number; ip?: number } | undefined;
  return { contato: Number(row?.contato ?? 0), ip: Number(row?.ip ?? 0) };
}

export async function buscarDuplicadoEnvio(
  torneio: TorneioNormalizado,
  dedupeKey: string,
  excluirId = ''
): Promise<{ id: string; status: string; verification_status: string; motivo: string } | null> {
  const sql = getSql();
  const rows = await sql`
    SELECT id, titulo, status, verification_status, data_inicio::text AS data_inicio
    FROM torneios
    WHERE (${excluirId} = '' OR id <> ${excluirId || '00000000-0000-0000-0000-000000000000'}::uuid)
      AND (
        LOWER(RTRIM(link_inscricao, '/')) = LOWER(RTRIM(${torneio.link_inscricao}, '/'))
        OR (dedupe_key IS NOT NULL AND dedupe_key = ${dedupeKey})
        OR (LOWER(BTRIM(titulo)) = LOWER(BTRIM(${torneio.titulo})) AND data_inicio = ${torneio.data_inicio}::date)
      )
    ORDER BY CASE status WHEN 'publicado' THEN 0 WHEN 'rascunho' THEN 1 ELSE 2 END, created_at ASC
    LIMIT 1
  `;
  const row = rows[0] as { id: string; titulo: string; status: string; verification_status: string; data_inicio: string } | undefined;
  if (!row) return null;
  const motivo = row.status === 'publicado'
    ? `Possível duplicidade com torneio já publicado: "${row.titulo}" (${row.data_inicio}).`
    : row.status === 'cancelado'
      ? `Envio parecido já foi recusado ou removido: "${row.titulo}" (${row.data_inicio}).`
      : `Possível duplicidade com envio já aguardando conferência: "${row.titulo}" (${row.data_inicio}).`;
  return { id: row.id, status: row.status, verification_status: row.verification_status, motivo };
}

export async function inserirEnvioOrganizador(
  torneio: TorneioNormalizado,
  dedupeKey: string,
  publicar: boolean
): Promise<Record<string, unknown>> {
  const sql = await garantirTabelaRevisoes();
  const externalKey = publicar ? torneio.external_key : `manual-review:${randomUUID()}`;
  const rows = await sql`
    INSERT INTO torneios (
      external_key, titulo, esporte, data_inicio, data_fim, prazo_inscricao, cidade, estado,
      local_nome, endereco, categorias, modalidades, plataforma_origem, link_inscricao,
      valor_inscricao, premiacao, descricao, imagem_url, source_platform, source_url,
      source_external_id, ingestion_method, verification_status, dedupe_key, status, ultima_sincronizacao
    ) VALUES (
      ${externalKey}, ${torneio.titulo}, ${torneio.esporte}, ${torneio.data_inicio}::date,
      ${torneio.data_fim}::date, ${torneio.prazo_inscricao}::date, ${torneio.cidade}, ${torneio.estado},
      ${torneio.local_nome}, ${torneio.endereco}, ${torneio.categorias}, ${torneio.modalidades},
      ${torneio.plataforma_origem}, ${torneio.link_inscricao}, ${torneio.valor_inscricao},
      ${torneio.premiacao}, ${torneio.descricao}, ${torneio.imagem_url}, 'manual_form',
      ${torneio.link_inscricao}, ${externalKey}, 'manual_submit',
      ${publicar ? 'verified' : 'pending_review'}, ${dedupeKey},
      ${publicar ? 'publicado' : 'rascunho'}, now()
    )
    RETURNING id, titulo, status, verification_status
  `;
  return rows[0] as Record<string, unknown>;
}

export async function registrarRevisaoEnvio(
  torneioId: string,
  contato: string,
  opcoes: { motivoFila?: string | null; publicacaoAutomatica?: boolean } = {}
): Promise<void> {
  const sql = await garantirTabelaRevisoes();
  await sql`
    INSERT INTO torneio_revisoes (
      torneio_id, contato_organizador, motivo_recusa, motivo_fila, publicacao_automatica, revisado_em, atualizado_em
    ) VALUES (
      ${torneioId}::uuid, ${contato.trim().slice(0, 160) || null}, NULL,
      ${opcoes.motivoFila ?? null}, ${opcoes.publicacaoAutomatica ?? false},
      ${opcoes.publicacaoAutomatica ? new Date().toISOString() : null}::timestamptz, now()
    )
    ON CONFLICT (torneio_id) DO UPDATE SET
      contato_organizador = EXCLUDED.contato_organizador,
      motivo_recusa = NULL,
      motivo_fila = EXCLUDED.motivo_fila,
      publicacao_automatica = EXCLUDED.publicacao_automatica,
      revisado_em = EXCLUDED.revisado_em,
      atualizado_em = now()
  `;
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
        r.contato_organizador,
        r.motivo_fila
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


export async function listarPublicadosOrganizador() {
  const sql = await garantirTabelaRevisoes();
  const rows = await sql`
    SELECT
      t.id, t.titulo, t.esporte, t.data_inicio::text AS data_inicio,
      t.data_fim::text AS data_fim, t.prazo_inscricao::text AS prazo_inscricao,
      t.cidade, t.estado, t.local_nome, t.link_inscricao, t.status,
      t.created_at, t.ultima_sincronizacao,
      r.contato_organizador, r.publicacao_automatica
    FROM torneios t
    LEFT JOIN torneio_revisoes r ON r.torneio_id = t.id
    WHERE t.ingestion_method = 'manual_submit'
      AND t.status = 'publicado'
      AND t.verification_status = 'verified'
    ORDER BY t.created_at DESC
    LIMIT 100
  `;
  return rows as Record<string, unknown>[];
}

export async function despublicarPublicadoOrganizador(torneioId: string): Promise<ResultadoAcaoAprovacao> {
  const sql = await garantirTabelaRevisoes();
  const rows = await sql`
    UPDATE torneios
    SET status = 'cancelado', verification_status = 'needs_update', ultima_sincronizacao = now()
    WHERE id = ${torneioId}::uuid
      AND ingestion_method = 'manual_submit'
      AND status = 'publicado'
    RETURNING id, titulo, status, verification_status
  `;
  if (rows.length === 0) {
    return { ok: false, status: 404, error: 'Torneio publicado pelo organizador não encontrado.' };
  }
  await sql`
    INSERT INTO torneio_revisoes (torneio_id, motivo_recusa, revisado_em, atualizado_em)
    VALUES (${torneioId}::uuid, 'Removido do site pelo painel', now(), now())
    ON CONFLICT (torneio_id) DO UPDATE SET
      motivo_recusa = EXCLUDED.motivo_recusa,
      revisado_em = now(),
      atualizado_em = now()
  `;
  return { ok: true, torneio: rows[0] as Record<string, unknown> };
}
