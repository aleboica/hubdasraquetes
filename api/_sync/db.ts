import { neon } from '@neondatabase/serverless';
import type {
  IngestionMethodSync,
  StatusTorneioSync,
  SyncSourceSummary,
  TorneioNormalizado,
  VerificationStatusSync,
} from './types.js';
import {
  classificarEsporte,
  detectarPlataforma,
  extrairCategorias,
  extrairModalidades,
  extrairValorInscricao,
  gerarDedupeKey,
  getMinActiveDateISO,
  isTorneioVigenteD1,
  mapearSourcePlatform,
  normalizarDataISO,
  normalizarModalidadesPadrao,
  normalizarNomePlataforma,
  normalizarUFEstrita,
  temDataInicioReal,
  temLocalizacaoReal,
  normalizarUrlSegura,
  stripHtml,
  temLocalizacaoEData,
} from './normalizer.js';
import { parseSymplaEventHtml } from './sources/sympla.js';
import {
  auditarPublicados,
  planejarLimpeza,
  type AuditoriaPublicados,
  type RegistroLimpeza,
} from './limpezaFontes.js';

export function getSql() {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error('Variável de ambiente DATABASE_URL não configurada no servidor.');
  }
  return neon(databaseUrl);
}

export interface UpsertOptions {
  ingestionMethod?: IngestionMethodSync;
  verificationStatus?: VerificationStatusSync;
  sourcePlatformOverride?: string;
  skipExistingByDedupeKey?: boolean;
  /** Status de novos registros; padrão 'publicado'. Envio manual usa 'rascunho'. */
  statusNovo?: StatusTorneioSync;
  /** Não preencher modalidades padrão quando a origem não informou. */
  naoInventarModalidades?: boolean;
  /**
   * Localização e data são vitais: por padrão item sem cidade real/UF/data
   * não entra. Só desligar para rascunho manual em conferência.
   */
  permitirSemLocalizacao?: boolean;
}

export async function upsertTorneios(
  itens: TorneioNormalizado[],
  options: UpsertOptions = {}
): Promise<{
  inseridos: number;
  atualizados: number;
  duplicados: number;
  descartadosSemLocalOuData: number;
  descartadosSemLocalizacao: number;
}> {
  if (itens.length === 0)
    return {
      inseridos: 0,
      atualizados: 0,
      duplicados: 0,
      descartadosSemLocalOuData: 0,
      descartadosSemLocalizacao: 0,
    };
  const sql = getSql();

  let inseridos = 0;
  let atualizados = 0;
  let duplicados = 0;
  let descartadosSemLocalOuData = 0;
  const minDateD1 = getMinActiveDateISO();

  for (const rawItem of itens) {
    // Gatekeeper global D+1 (America/Sao_Paulo): descarta torneios de hoje ou datas passadas para TODAS as 21 fontes
    if (!isTorneioVigenteD1(rawItem.data_inicio, rawItem.data_fim, minDateD1)) {
      continue;
    }
    // Gatekeeper localização/data (regra da usuária): nenhum torneio publica
    // sem cidade/UF reais e data de início válida. Cidade genérica
    // ("Brasil", "A confirmar", nome do estado, slug interno) ou UF inválida
    // não passa; categoria pode faltar. Rascunho manual em conferência é a
    // única exceção.
    if (
      !options.permitirSemLocalizacao &&
      options.statusNovo !== 'rascunho' &&
      (!temDataInicioReal(rawItem.data_inicio) ||
        !temLocalizacaoReal(rawItem.cidade, rawItem.estado) ||
        !temLocalizacaoEData(rawItem))
    ) {
      descartadosSemLocalOuData += 1;
      continue;
    }

    const t: TorneioNormalizado = {
      ...rawItem,
      plataforma_origem: normalizarNomePlataforma(
        rawItem.plataforma_origem,
        rawItem.link_inscricao
      ),
      modalidades: !rawItem.modalidades || rawItem.modalidades.length === 0 ? [] : normalizarModalidadesPadrao(rawItem.modalidades, rawItem.esporte),
    };
    const sourcePlatform =
      options.sourcePlatformOverride ||
      t.source_platform ||
      mapearSourcePlatform(t.plataforma_origem, t.link_inscricao);
    const sourceUrl = t.source_url || t.link_inscricao;
    const sourceExternalId = t.source_external_id || t.external_key;
    const ingestionMethod: IngestionMethodSync =
      options.ingestionMethod || t.ingestion_method || 'api_feed';
    const verificationStatus: VerificationStatusSync =
      options.verificationStatus || t.verification_status || 'verified';
    const dedupeKey =
      t.dedupe_key ||
      gerarDedupeKey({
        esporte: t.esporte,
        data_inicio: t.data_inicio,
        cidade: t.cidade,
        estado: t.estado,
        titulo: t.titulo,
        local_nome: t.local_nome,
      });

    // 1. Verifica duplicidade cruzada por link oficial OU dedupe_key sob outra external_key
    const existenteCruzado = await sql`
      SELECT id, external_key, dedupe_key
      FROM torneios
      WHERE external_key IS DISTINCT FROM ${t.external_key}
        AND (
          LOWER(RTRIM(link_inscricao, '/')) = LOWER(RTRIM(${t.link_inscricao}, '/'))
          OR (dedupe_key IS NOT NULL AND dedupe_key = ${dedupeKey})
        )
      LIMIT 1
    `;

    if (existenteCruzado.length > 0) {
      if (options.skipExistingByDedupeKey) {
        duplicados += 1;
        continue;
      }

      const existingId = (existenteCruzado[0] as { id: string }).id;
      await sql`
        UPDATE torneios
        SET
          titulo = COALESCE(NULLIF(BTRIM(${t.titulo}), ''), titulo),
          esporte = COALESCE(NULLIF(BTRIM(esporte), ''), ${t.esporte}),
          data_inicio = COALESCE(${t.data_inicio}::date, data_inicio),
          data_fim = COALESCE(${t.data_fim}::date, data_fim),
          prazo_inscricao = COALESCE(${t.prazo_inscricao}::date, prazo_inscricao),
          cidade = CASE WHEN NULLIF(BTRIM(${t.cidade}), '') IS NOT NULL AND LOWER(BTRIM(${t.cidade})) NOT IN ('a confirmar', 'brasil', 'brazil', 'a definir') THEN ${t.cidade} ELSE cidade END,
          estado = CASE WHEN NULLIF(BTRIM(${t.estado}), '') IS NOT NULL AND ${t.estado} <> 'BR' THEN ${t.estado} ELSE estado END,
          local_nome = CASE WHEN NULLIF(BTRIM(${t.local_nome}), '') IS NOT NULL AND (local_nome IS NULL OR BTRIM(local_nome) = '' OR cidade IN ('A confirmar', 'Brasil')) THEN ${t.local_nome} ELSE local_nome END,
          endereco = COALESCE(endereco, ${t.endereco}),
          valor_inscricao = COALESCE(${t.valor_inscricao}, valor_inscricao),
          premiacao = COALESCE(${t.premiacao}, premiacao),
          descricao = COALESCE(${t.descricao}, descricao),
          imagem_url = COALESCE(${t.imagem_url}, imagem_url),
          dedupe_key = COALESCE(dedupe_key, ${dedupeKey}),
          source_platform = COALESCE(source_platform, ${sourcePlatform}),
          source_url = COALESCE(source_url, ${sourceUrl}),
          ultima_sincronizacao = now()
        WHERE id = ${existingId}
      `;
      duplicados += 1;
      atualizados += 1;
      continue;
    }

    const rows = await sql`
      INSERT INTO torneios (
        external_key,
        titulo,
        esporte,
        data_inicio,
        data_fim,
        prazo_inscricao,
        cidade,
        estado,
        local_nome,
        endereco,
        categorias,
        modalidades,
        plataforma_origem,
        link_inscricao,
        valor_inscricao,
        premiacao,
        descricao,
        imagem_url,
        source_platform,
        source_url,
        source_external_id,
        ingestion_method,
        verification_status,
        dedupe_key,
        status,
        ultima_sincronizacao
      ) VALUES (
        ${t.external_key},
        ${t.titulo},
        ${t.esporte},
        ${t.data_inicio},
        ${t.data_fim},
        ${t.prazo_inscricao},
        ${t.cidade},
        ${t.estado},
        ${t.local_nome},
        ${t.endereco},
        ${t.categorias},
        ${t.modalidades},
        ${t.plataforma_origem},
        ${t.link_inscricao},
        ${t.valor_inscricao},
        ${t.premiacao},
        ${t.descricao},
        ${t.imagem_url},
        ${sourcePlatform},
        ${sourceUrl},
        ${sourceExternalId},
        ${ingestionMethod},
        ${verificationStatus},
        ${dedupeKey},
        ${options.statusNovo ?? 'publicado'},
        now()
      )
      ON CONFLICT (external_key) DO UPDATE SET
        titulo = EXCLUDED.titulo,
        esporte = COALESCE(NULLIF(torneios.esporte, ''), EXCLUDED.esporte),
        data_inicio = EXCLUDED.data_inicio,
        data_fim = EXCLUDED.data_fim,
        prazo_inscricao = COALESCE(EXCLUDED.prazo_inscricao, torneios.prazo_inscricao),
        cidade = CASE WHEN LOWER(BTRIM(EXCLUDED.cidade)) NOT IN ('a confirmar', 'brasil', 'brazil', 'a definir', '') THEN EXCLUDED.cidade ELSE torneios.cidade END,
        estado = CASE WHEN EXCLUDED.estado <> 'BR' THEN EXCLUDED.estado ELSE torneios.estado END,
        local_nome = CASE WHEN LOWER(BTRIM(EXCLUDED.cidade)) NOT IN ('a confirmar', 'brasil', 'brazil', 'a definir', '') AND NULLIF(BTRIM(EXCLUDED.local_nome), '') IS NOT NULL THEN EXCLUDED.local_nome ELSE torneios.local_nome END,
        endereco = COALESCE(EXCLUDED.endereco, torneios.endereco),
        categorias = CASE WHEN COALESCE(array_length(EXCLUDED.categorias, 1), 0) > 0 THEN EXCLUDED.categorias ELSE torneios.categorias END,
        modalidades = CASE WHEN COALESCE(array_length(EXCLUDED.modalidades, 1), 0) > 0 THEN EXCLUDED.modalidades ELSE torneios.modalidades END,
        plataforma_origem = EXCLUDED.plataforma_origem,
        link_inscricao = EXCLUDED.link_inscricao,
        valor_inscricao = COALESCE(EXCLUDED.valor_inscricao, torneios.valor_inscricao),
        premiacao = COALESCE(EXCLUDED.premiacao, torneios.premiacao),
        descricao = COALESCE(EXCLUDED.descricao, torneios.descricao),
        imagem_url = COALESCE(EXCLUDED.imagem_url, torneios.imagem_url),
        source_platform = COALESCE(EXCLUDED.source_platform, torneios.source_platform),
        source_url = COALESCE(EXCLUDED.source_url, torneios.source_url),
        source_external_id = COALESCE(EXCLUDED.source_external_id, torneios.source_external_id),
        ingestion_method = EXCLUDED.ingestion_method,
        verification_status = EXCLUDED.verification_status,
        dedupe_key = EXCLUDED.dedupe_key,
        status = CASE WHEN torneios.status = 'publicado' THEN 'publicado' ELSE EXCLUDED.status END,
        ultima_sincronizacao = now()
      RETURNING (xmax = 0) AS inserted
    `;

    const inserted = Boolean((rows[0] as { inserted?: boolean } | undefined)?.inserted);
    if (inserted) inseridos += 1;
    else atualizados += 1;
  }

  return {
    inseridos,
    atualizados,
    duplicados,
    descartadosSemLocalOuData,
    descartadosSemLocalizacao: descartadosSemLocalOuData,
  };
}

export async function registrarIngestionLog(entry: {
  source_platform: string;
  ingestion_method: IngestionMethodSync;
  status: string;
  received_count: number;
  inserted_count: number;
  updated_count: number;
  skipped_duplicates: number;
  details?: string | null;
}): Promise<void> {
  const sql = getSql();
  try {
    await sql`
      INSERT INTO ingestion_logs (
        source_platform,
        ingestion_method,
        status,
        received_count,
        inserted_count,
        updated_count,
        skipped_duplicates,
        details
      ) VALUES (
        ${entry.source_platform},
        ${entry.ingestion_method},
        ${entry.status},
        ${entry.received_count},
        ${entry.inserted_count},
        ${entry.updated_count},
        ${entry.skipped_duplicates},
        ${entry.details ?? null}
      )
    `;
    await sql`
      UPDATE ingestion_sources
      SET last_synced_at = now()
      WHERE slug = ${entry.source_platform}
    `;
  } catch (err) {
    console.warn('[Hub das Raquetes] Falha ao gravar ingestion_log:', err);
  }
}

export async function checarDuplicatasPorDedupeKey(dedupeKeys: string[]): Promise<string[]> {
  const validKeys = Array.from(new Set(dedupeKeys.map((k) => k.trim()).filter(Boolean)));
  if (validKeys.length === 0) return [];
  const sql = getSql();
  const rows = await sql`
    SELECT DISTINCT dedupe_key
    FROM torneios
    WHERE dedupe_key = ANY(${validKeys})
  `;
  return rows
    .map((r) => (r as { dedupe_key?: string | null }).dedupe_key ?? '')
    .filter(Boolean);
}

export async function atualizarTorneioExistente(
  torneioId: string,
  torneio: TorneioNormalizado,
  verificationStatus: VerificationStatusSync = 'pending_review'
): Promise<boolean> {
  const sql = getSql();
  const dedupeKey =
    torneio.dedupe_key ||
    gerarDedupeKey({
      esporte: torneio.esporte,
      data_inicio: torneio.data_inicio,
      cidade: torneio.cidade,
      estado: torneio.estado,
      titulo: torneio.titulo,
      local_nome: torneio.local_nome,
    });
  const sourcePlatform =
    torneio.source_platform ||
    mapearSourcePlatform(torneio.plataforma_origem, torneio.link_inscricao);

  const rows = await sql`
    UPDATE torneios
    SET
      titulo = ${torneio.titulo},
      esporte = ${torneio.esporte},
      data_inicio = ${torneio.data_inicio},
      data_fim = ${torneio.data_fim},
      prazo_inscricao = COALESCE(${torneio.prazo_inscricao}::date, prazo_inscricao),
      cidade = ${torneio.cidade},
      estado = ${torneio.estado},
      local_nome = ${torneio.local_nome},
      endereco = COALESCE(${torneio.endereco}, endereco),
      categorias = ${torneio.categorias},
      modalidades = ${torneio.modalidades},
      plataforma_origem = ${torneio.plataforma_origem},
      link_inscricao = ${torneio.link_inscricao},
      valor_inscricao = COALESCE(${torneio.valor_inscricao}, valor_inscricao),
      premiacao = COALESCE(${torneio.premiacao}, premiacao),
      descricao = COALESCE(${torneio.descricao}, descricao),
      source_platform = ${sourcePlatform},
      source_url = ${torneio.link_inscricao},
      verification_status = ${verificationStatus},
      status = CASE WHEN ${verificationStatus} = 'verified' THEN 'publicado' ELSE status END,
      dedupe_key = ${dedupeKey},
      ultima_sincronizacao = now()
    WHERE id = ${torneioId}::uuid
    RETURNING id
  `;
  return rows.length > 0;
}

export async function listarFontesIngestaoStatus() {
  const sql = getSql();
  const [sources, contagens, logs] = await Promise.all([
    sql`
      SELECT
        slug,
        name,
        display_label,
        aliases,
        priority,
        integration_type,
        default_method,
        auto_readable,
        official_url,
        sports,
        notes,
        last_synced_at,
        active
      FROM ingestion_sources
      ORDER BY
        CASE priority WHEN 'high' THEN 1 WHEN 'medium' THEN 2 ELSE 3 END,
        name ASC
    `,
    sql`
      SELECT
        COALESCE(source_platform, 'manual_form') AS source_platform,
        plataforma_origem,
        COUNT(*) FILTER (
          WHERE status = 'publicado'
            AND data_inicio >= ((now() AT TIME ZONE 'America/Sao_Paulo')::date + 1)
        )::int AS ativos,
        COUNT(*) FILTER (WHERE verification_status IN ('pending_review', 'needs_update'))::int AS pendentes_revisao,
        MAX(ultima_sincronizacao) AS ultima_atualizacao
      FROM torneios
      GROUP BY COALESCE(source_platform, 'manual_form'), plataforma_origem
    `,
    sql`
      SELECT
        id,
        source_platform,
        ingestion_method,
        status,
        received_count,
        inserted_count,
        updated_count,
        skipped_duplicates,
        details,
        created_at
      FROM ingestion_logs
      ORDER BY created_at DESC
      LIMIT 25
    `,
  ]);

  return { sources, contagens, logs };
}

export async function limparTorneiosAntigos(): Promise<number> {
  const sql = getSql();
  const minDateD1 = getMinActiveDateISO();
  try {
    const rows = await sql`SELECT public.limpar_torneios_antigos() AS deletados`;
    return Number((rows[0] as { deletados?: number } | undefined)?.deletados ?? 0);
  } catch {
    const rows = await sql`
      DELETE FROM torneios
      WHERE data_inicio < ${minDateD1}::date
      RETURNING id
    `;
    return rows.length;
  }
}

/**
 * Localização e data são vitais: registro publicado sem cidade real ou sem
 * UF válida sai do site (volta a rascunho, recuperável). Roda depois da
 * sincronização, quando os coletores já reextraíram a localização da fonte
 * e corrigiram o que era corrigível. LetzPlay fica fora (restauração
 * separada) e envio de organizador em conferência não é tocado.
 */
export async function despublicarSemLocalizacao(): Promise<number> {
  const sql = getSql();
  const rows = await sql`
    UPDATE torneios
    SET status = 'rascunho'
    WHERE status = 'publicado'
      AND COALESCE(source_platform, '') <> 'letzplay'
      AND COALESCE(plataforma_origem, '') NOT ILIKE '%letzplay%'
      AND COALESCE(ingestion_method, '') <> 'manual_submit'
      AND (
        cidade IS NULL
        OR BTRIM(cidade) = ''
        OR LOWER(BTRIM(cidade)) IN ('a confirmar', 'brasil', 'online', 'remoto', 'virtual', 'nacional', 'a definir')
        OR LOWER(BTRIM(cidade)) LIKE 'hub %'
        OR estado IS NULL
        OR BTRIM(estado) = ''
        OR UPPER(BTRIM(estado)) = 'BR'
        OR UPPER(BTRIM(estado)) NOT IN (
          'AC','AL','AP','AM','BA','CE','DF','ES','GO','MA','MT','MS','MG',
          'PA','PB','PR','PE','PI','RJ','RN','RS','RO','RR','SC','SP','SE','TO'
        )
        OR data_inicio IS NULL
      )
    RETURNING id
  `;
  return rows.length;
}

export async function encerrarTorneiosPassados(): Promise<number> {
  return limparTorneiosAntigos();
}

export interface ResultadoLimpezaLocalizacao {
  auditoriaAntes: AuditoriaPublicados;
  auditoriaDepois: AuditoriaPublicados;
  afetados: number;
  despublicados: number;
  porFonte: Record<string, number>;
}

/**
 * Limpeza de registros antigos com dado inventado / sem localização real,
 * rodada no servidor no início de cada sync geral. Exceto LetzPlay (frente
 * separada). Nada é apagado: campo inventado é zerado; sem localização
 * real despublica para conferência.
 */
export async function limparRegistrosInventados(): Promise<ResultadoLimpezaLocalizacao> {
  const sql = getSql();
  const rows = (await sql`
    SELECT id, titulo, data_inicio::text AS data_inicio,
           prazo_inscricao::text AS prazo_inscricao, cidade, estado, local_nome,
           categorias, modalidades, descricao, plataforma_origem, source_platform,
           status, link_inscricao
    FROM torneios
    WHERE data_inicio >= ((now() AT TIME ZONE 'America/Sao_Paulo')::date + 1)
    ORDER BY data_inicio ASC
  `) as unknown as RegistroLimpeza[];
  const publicados = rows.filter((r) => r.status === 'publicado');
  const auditoriaAntes = auditarPublicados(publicados);
  const planos = rows
    .map((r) => planejarLimpeza(r))
    .filter((pl): pl is NonNullable<typeof pl> => pl !== null);
  const porFonte: Record<string, number> = {};
  for (const pl of planos) {
    porFonte[pl.fonte] = (porFonte[pl.fonte] ?? 0) + 1;
    await sql`
      UPDATE torneios SET
        prazo_inscricao = CASE WHEN ${pl.limparPrazo} THEN NULL ELSE prazo_inscricao END,
        categorias = CASE WHEN ${pl.limparCategorias} THEN ARRAY[]::text[] ELSE categorias END,
        modalidades = CASE WHEN ${pl.limparModalidades} THEN ARRAY[]::text[] ELSE modalidades END,
        local_nome = CASE WHEN ${pl.limparLocal} THEN '' ELSE local_nome END,
        descricao = CASE WHEN ${pl.limparDescricao} THEN NULL ELSE descricao END,
        status = CASE WHEN ${pl.despublicar} THEN 'rascunho' ELSE status END,
        verification_status = CASE WHEN ${pl.despublicar} THEN 'pending_review' ELSE verification_status END
      WHERE id = ${pl.id}
    `;
  }
  const despublicadosIds = new Set(planos.filter((pl) => pl.despublicar).map((pl) => pl.id));
  return {
    auditoriaAntes,
    auditoriaDepois: auditarPublicados(publicados.filter((r) => !despublicadosIds.has(r.id))),
    afetados: planos.length,
    despublicados: despublicadosIds.size,
    porFonte,
  };
}

export async function registrarSyncLog(summary: SyncSourceSummary): Promise<void> {
  const sql = getSql();
  await sql`
    INSERT INTO sync_logs (
      fonte,
      encontrados,
      inseridos,
      atualizados,
      encerrados,
      status,
      detalhes
    ) VALUES (
      ${summary.fonte},
      ${summary.encontrados},
      ${summary.inseridos},
      ${summary.atualizados},
      ${summary.encerrados},
      ${summary.status},
      ${summary.detalhes}
    )
  `;
}

export async function listarStatusSync() {
  const sql = getSql();
  let tabelaRevisoesPronta = true;
  try {
    await sql`
      CREATE TABLE IF NOT EXISTS torneio_revisoes (
        torneio_id uuid PRIMARY KEY,
        contato_organizador text,
        motivo_recusa text,
        revisado_em timestamptz,
        atualizado_em timestamptz NOT NULL DEFAULT now()
      )
    `;
  } catch {
    tabelaRevisoesPronta = false;
  }
  const [logs, porPlataforma, porEsporte, totais, pendentesRows] = await Promise.all([
    sql`
      SELECT id, fonte, executado_em, encontrados, inseridos, atualizados, encerrados, status, detalhes
      FROM sync_logs
      ORDER BY executado_em DESC
      LIMIT 15
    `,
    sql`
      SELECT plataforma_origem, COUNT(*)::int AS total
      FROM torneios
      WHERE status = 'publicado'
      GROUP BY plataforma_origem
      ORDER BY total DESC, plataforma_origem ASC
    `,
    sql`
      SELECT esporte, COUNT(*)::int AS total
      FROM torneios
      WHERE status = 'publicado'
      GROUP BY esporte
      ORDER BY total DESC
    `,
    sql`
      SELECT
        COUNT(*) FILTER (WHERE status = 'publicado')::int AS publicados,
        COUNT(*) FILTER (WHERE status = 'encerrado')::int AS encerrados
      FROM torneios
    `,
    tabelaRevisoesPronta
      ? sql`
          SELECT COUNT(*)::int AS pendentes
          FROM torneios t
          LEFT JOIN torneio_revisoes r ON r.torneio_id = t.id
          WHERE t.ingestion_method = 'manual_submit'
            AND t.verification_status IN ('pending_review', 'needs_update')
            AND r.revisado_em IS NULL
        `
      : sql`
          SELECT COUNT(*)::int AS pendentes
          FROM torneios
          WHERE ingestion_method = 'manual_submit'
            AND verification_status IN ('pending_review', 'needs_update')
        `,
  ]);

  return {
    logs,
    porPlataforma,
    porEsporte,
    totais: totais[0] ?? { publicados: 0, encerrados: 0 },
    pendentes: Number((pendentesRows[0] as { pendentes?: number } | undefined)?.pendentes ?? 0),
  };
}

function isHostPublicoSeguro(hostname: string): boolean {
  const h = hostname.toLowerCase();
  if (
    h === 'localhost' ||
    h === '127.0.0.1' ||
    h === '::1' ||
    h.endsWith('.local') ||
    h.startsWith('10.') ||
    h.startsWith('192.168.') ||
    /^172\.(1[6-9]|2\d|3[0-1])\./.test(h) ||
    h === '169.254.169.254'
  ) {
    return false;
  }
  return h.includes('.');
}

function extrairJsonLdEvento(html: string): {
  titulo?: string;
  descricao?: string;
  data_inicio?: string;
  data_fim?: string;
  local_nome?: string;
  cidade?: string;
  estado?: string;
  imagem_url?: string;
  valor_inscricao?: string;
} {
  const scripts = html.matchAll(/<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi);
  for (const m of scripts) {
    try {
      const parsed = JSON.parse(m[1].trim()) as unknown;
      const items = Array.isArray(parsed)
        ? parsed
        : parsed && typeof parsed === 'object' && Array.isArray((parsed as { '@graph'?: unknown[] })['@graph'])
          ? ((parsed as { '@graph': unknown[] })['@graph'])
          : [parsed];

      for (const item of items) {
        if (!item || typeof item !== 'object') continue;
        const obj = item as Record<string, unknown>;
        const tipo = String(obj['@type'] ?? '').toLowerCase();
        if (!tipo.includes('event')) continue;

        const titulo = typeof obj.name === 'string' ? stripHtml(obj.name) : undefined;
        const descricao = typeof obj.description === 'string' ? stripHtml(obj.description) : undefined;
        const data_inicio = normalizarDataISO(typeof obj.startDate === 'string' ? obj.startDate : '') ?? undefined;
        const data_fim = normalizarDataISO(typeof obj.endDate === 'string' ? obj.endDate : '') ?? undefined;

        let local_nome: string | undefined;
        let cidade: string | undefined;
        let estado: string | undefined;
        if (obj.location && typeof obj.location === 'object') {
          const loc = obj.location as Record<string, unknown>;
          if (typeof loc.name === 'string') local_nome = stripHtml(loc.name);
          if (loc.address && typeof loc.address === 'object') {
            const addr = loc.address as Record<string, unknown>;
            if (typeof addr.addressLocality === 'string') cidade = stripHtml(addr.addressLocality);
            if (typeof addr.addressRegion === 'string') {
              estado = normalizarUFEstrita(addr.addressRegion) ?? undefined;
            }
          }
        }

        let imagem_url: string | undefined;
        if (typeof obj.image === 'string') {
          imagem_url = normalizarUrlSegura(obj.image) ?? undefined;
        } else if (Array.isArray(obj.image) && typeof obj.image[0] === 'string') {
          imagem_url = normalizarUrlSegura(obj.image[0]) ?? undefined;
        }

        let valor_inscricao: string | undefined;
        if (obj.offers && typeof obj.offers === 'object') {
          const off = (Array.isArray(obj.offers) ? obj.offers[0] : obj.offers) as Record<string, unknown> | undefined;
          if (off && (typeof off.price === 'number' || typeof off.price === 'string')) {
            const num = Number(off.price);
            if (!Number.isNaN(num) && num > 0) {
              valor_inscricao = `R$ ${num.toFixed(2).replace('.', ',')}`;
            }
          }
        }

        return {
          titulo,
          descricao,
          data_inicio,
          data_fim,
          local_nome,
          cidade,
          estado,
          imagem_url,
          valor_inscricao,
        };
      }
    } catch {
      // ignora JSON-LD malformado
    }
  }
  return {};
}

function extrairDatasTextoHtml(texto: string): { data_inicio?: string; data_fim?: string } {
  const matches = Array.from(texto.matchAll(/\b(\d{1,2})\/(\d{1,2})\/(202[6-9])\b/g));
  if (matches.length === 0) return {};
  const d1 = normalizarDataISO(`${matches[0][1]}/${matches[0][2]}/${matches[0][3]}`) ?? undefined;
  const d2 =
    matches.length > 1
      ? normalizarDataISO(`${matches[1][1]}/${matches[1][2]}/${matches[1][3]}`) ?? d1
      : d1;
  return { data_inicio: d1, data_fim: d2 };
}

function extrairCidadeUfTextoHtml(texto: string): { cidade?: string; estado?: string } {
  const m = texto.match(
    /\b([A-ZÀ-Ú][a-zà-ú]+(?:\s+(?:de|da|do|das|dos|[A-ZÀ-Ú][a-zà-ú]+)){0,3})\s*[-/]\s*([A-Z]{2})\b/
  );
  if (!m) return {};
  const uf = normalizarUFEstrita(m[2]);
  if (!uf) return {};
  return { cidade: m[1].trim(), estado: uf };
}

export async function previewTournamentUrl(
  rawUrl: string,
  fetchImpl: typeof fetch = fetch
) {
  const safeUrl = normalizarUrlSegura(rawUrl);
  if (!safeUrl) {
    throw new Error('URL inválida. Informe um link completo começando com https://');
  }

  const parsed = new URL(safeUrl);
  if (!isHostPublicoSeguro(parsed.hostname)) {
    throw new Error('Endereço não permitido para prévia externa.');
  }

  const plataforma = detectarPlataforma(safeUrl);
  if (parsed.hostname === 'letzplay.me' || parsed.hostname.endsWith('.letzplay.me')) {
    // Termos da fonte vedam leitura automatizada sem licença escrita:
    // o link é aceito como destino, os dados vêm do organizador.
    return {
      leitura_automatica: false,
      esporte_identificado: false,
      esporte: null,
      aviso: 'Link aceito. Complete os dados do torneio abaixo para conferência antes da publicação.',
      plataforma_origem: plataforma,
      source_platform: mapearSourcePlatform(plataforma, safeUrl),
      link_inscricao: safeUrl,
    };
  }
  const sourcePlatform = mapearSourcePlatform(plataforma, safeUrl);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 9000);
  try {
    const res = await fetchImpl(safeUrl, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; HubDasRaquetesBot/1.0)',
        Accept: 'text/html,application/xhtml+xml',
      },
      signal: controller.signal,
    });

    if (!res.ok) {
      return {
        leitura_automatica: false,
        esporte_identificado: false,
        esporte: null,
        aviso: `A plataforma ${plataforma} não permitiu leitura automática (HTTP ${res.status}). Plataforma detectada automaticamente — selecione o esporte e complete os campos abaixo (ou cole o texto do WhatsApp/Instagram).`,
        plataforma_origem: plataforma,
        source_platform: sourcePlatform,
        link_inscricao: safeUrl,
      };
    }

    const html = await res.text();

    if (plataforma === 'Sympla') {
      const symplaItem = parseSymplaEventHtml(html, safeUrl);
      if (symplaItem) {
        return {
          leitura_automatica: true,
          esporte_identificado: true,
          aviso: 'Dados completos extraídos automaticamente da página pública da Sympla.',
          source_platform: sourcePlatform,
          ...symplaItem,
        };
      }
    }

    const jsonLd = extrairJsonLdEvento(html);

    const meta = (key: string) => {
      const m =
        html.match(new RegExp(`<meta[^>]+(?:property|name)=["']${key}["'][^>]+content=["']([^"']+)["']`, 'i')) ||
        html.match(new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["']${key}["']`, 'i'));
      return m ? stripHtml(m[1]) : '';
    };

    const titleTag = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    const titulo =
      jsonLd.titulo ||
      meta('og:title') ||
      meta('twitter:title') ||
      (titleTag ? stripHtml(titleTag[1]) : '');
    const descricao = jsonLd.descricao || meta('og:description') || meta('description') || '';
    const imagem = jsonLd.imagem_url || normalizarUrlSegura(meta('og:image') || meta('twitter:image'));

    const textoCorpoLimpo = stripHtml(html).slice(0, 6000);
    const textoBase = `${titulo} ${descricao} ${textoCorpoLimpo.slice(0, 1500)}`;
    const esporte = classificarEsporte(titulo, descricao || textoCorpoLimpo.slice(0, 800));
    const esporteIdentificado = esporte !== null;

    const datasExtraidas = extrairDatasTextoHtml(`${titulo} ${descricao} ${textoCorpoLimpo}`);
    const localExtraido = extrairCidadeUfTextoHtml(`${titulo} ${descricao} ${textoCorpoLimpo}`);

    let aviso: string;
    if (titulo && esporteIdentificado) {
      aviso = `Metadados públicos lidos de ${plataforma}. Revise data, cidade e categorias antes de salvar.`;
    } else if (titulo) {
      aviso = `Metadados públicos lidos de ${plataforma}. Selecione a modalidade (Beach Tennis, Tênis, Padel ou Pickleball) antes de salvar.`;
    } else {
      aviso = `Página carregada sem metadados públicos estruturados (${plataforma}). Complete os dados abaixo ou cole o texto do WhatsApp/Instagram.`;
    }

    return {
      leitura_automatica: Boolean(titulo),
      esporte_identificado: esporteIdentificado,
      aviso,
      titulo,
      esporte,
      data_inicio: jsonLd.data_inicio || datasExtraidas.data_inicio,
      data_fim: jsonLd.data_fim || datasExtraidas.data_fim,
      cidade: jsonLd.cidade || localExtraido.cidade,
      estado: jsonLd.estado || localExtraido.estado,
      local_nome: jsonLd.local_nome,
      plataforma_origem: plataforma,
      source_platform: sourcePlatform,
      link_inscricao: safeUrl,
      descricao: descricao || null,
      imagem_url: imagem ?? null,
      valor_inscricao: jsonLd.valor_inscricao || extrairValorInscricao(textoBase),
      categorias: extrairCategorias(textoBase),
      modalidades: extrairModalidades(textoBase, esporte),
    };
  } catch {
    return {
      leitura_automatica: false,
      esporte_identificado: false,
      esporte: null,
      aviso: `Não foi possível ler automaticamente ${plataforma}. Complete os campos abaixo ou cole o texto do WhatsApp/Instagram.`,
      plataforma_origem: plataforma,
      source_platform: sourcePlatform,
      link_inscricao: safeUrl,
    };
  } finally {
    clearTimeout(timer);
  }
}
