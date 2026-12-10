import 'dotenv/config';
import { config as loadDotenv } from 'dotenv';
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

loadDotenv({ path: resolve(process.cwd(), '.env.local'), override: false });
loadDotenv({ path: resolve(process.cwd(), '.env'), override: false });

import { executarSincronizacaoCompleta } from './runner.js';
import { coletarTorneiosCobrapa } from './sources/cobrapa.js';
import { coletarTorneiosCsvFeeds } from './sources/csvFeed.js';
import { coletarTorneiosItfBeachTennis } from './sources/itfBeachTennis.js';
import { coletarTorneiosOTicketPlay } from './sources/oticketPlay.js';
import { coletarTorneiosPickleballIntegrado } from './sources/pickleballIntegrado.js';
import { coletarTorneiosRankingBt } from './sources/rankingBt.js';
import { coletarTorneiosSympla } from './sources/sympla.js';
import { coletarTorneiosTenisIntegrado } from './sources/tenisIntegrado.js';
import { coletarTorneiosTorneioJa } from './sources/torneioJa.js';
import type { TorneioNormalizado } from './types.js';

const SNAPSHOT_DIR = resolve(process.cwd(), 'node_modules/.tmp/sync-dist');
const SNAPSHOT_PATH = resolve(SNAPSHOT_DIR, 'snapshot_publicas.json');
const BATCH_SIZE_SQL = 40;

function gerarSqlUpsertMcpLote(
  itens: TorneioNormalizado[],
  registrarLog: boolean,
  totalColetado: number,
  fontesResumo: Array<{ fonte: string; status: string; encontrados: number; detalhes: string }>
): string {
  const safeJson = JSON.stringify(itens).replace(/\$sync_json\$/g, '');
  const resumoFontes = fontesResumo
    .map((f) => `${f.fonte}: ${f.encontrados} (${f.status})`)
    .join(' | ')
    .replace(/'/g, "''")
    .slice(0, 600);

  const cteLog = registrarLog
    ? `,
log_row AS (
  INSERT INTO public.sync_logs (fonte, encontrados, inseridos, atualizados, encerrados, status, detalhes)
  SELECT
    'Automação Diária (8 plataformas públicas)',
    ${totalColetado},
    r.inseridos,
    r.atualizados,
    0,
    'ok',
    '${resumoFontes}'
  FROM resumo r
  RETURNING id
)`
    : '';

  return `WITH dados AS (
  SELECT *
  FROM jsonb_to_recordset($sync_json$${safeJson}$sync_json$::jsonb) AS x(
    external_key text,
    titulo text,
    esporte text,
    data_inicio date,
    data_fim date,
    prazo_inscricao date,
    cidade text,
    estado text,
    local_nome text,
    endereco text,
    categorias text[],
    modalidades text[],
    plataforma_origem text,
    link_inscricao text,
    valor_inscricao text,
    premiacao text,
    descricao text,
    imagem_url text
  )
),
upserted AS (
  INSERT INTO public.torneios (
    external_key, titulo, esporte, data_inicio, data_fim, prazo_inscricao,
    cidade, estado, local_nome, endereco, categorias, modalidades,
    plataforma_origem, link_inscricao, valor_inscricao, premiacao,
    descricao, imagem_url, status, ultima_sincronizacao
  )
  SELECT
    d.external_key, d.titulo, d.esporte, d.data_inicio, d.data_fim, d.prazo_inscricao,
    d.cidade, d.estado, d.local_nome, d.endereco, COALESCE(d.categorias, ARRAY[]::text[]), COALESCE(d.modalidades, ARRAY[]::text[]),
    d.plataforma_origem, d.link_inscricao, d.valor_inscricao, d.premiacao,
    d.descricao, d.imagem_url, 'publicado', now()
  FROM dados d
  WHERE NOT EXISTS (
    SELECT 1 FROM public.torneios t
    WHERE LOWER(RTRIM(t.link_inscricao, '/')) = LOWER(RTRIM(d.link_inscricao, '/'))
      AND t.external_key IS DISTINCT FROM d.external_key
  )
  ON CONFLICT (external_key) DO UPDATE SET
    titulo = EXCLUDED.titulo,
    esporte = COALESCE(NULLIF(public.torneios.esporte, ''), EXCLUDED.esporte),
    data_inicio = EXCLUDED.data_inicio,
    data_fim = EXCLUDED.data_fim,
    prazo_inscricao = COALESCE(EXCLUDED.prazo_inscricao, public.torneios.prazo_inscricao),
    cidade = EXCLUDED.cidade,
    estado = EXCLUDED.estado,
    local_nome = EXCLUDED.local_nome,
    endereco = COALESCE(EXCLUDED.endereco, public.torneios.endereco),
    categorias = EXCLUDED.categorias,
    modalidades = EXCLUDED.modalidades,
    plataforma_origem = EXCLUDED.plataforma_origem,
    link_inscricao = EXCLUDED.link_inscricao,
    valor_inscricao = COALESCE(EXCLUDED.valor_inscricao, public.torneios.valor_inscricao),
    premiacao = COALESCE(EXCLUDED.premiacao, public.torneios.premiacao),
    descricao = COALESCE(EXCLUDED.descricao, public.torneios.descricao),
    imagem_url = COALESCE(EXCLUDED.imagem_url, public.torneios.imagem_url),
    status = 'publicado',
    ultima_sincronizacao = now()
  RETURNING (xmax = 0) AS inserted
),
resumo AS (
  SELECT
    COUNT(*) FILTER (WHERE inserted)::int AS inseridos,
    COUNT(*) FILTER (WHERE NOT inserted)::int AS atualizados
  FROM upserted
)${cteLog}
SELECT r.inseridos, r.atualizados, (SELECT COUNT(*)::int FROM dados) AS processados
FROM resumo r;
`;
}

function gravarLotesSqlMcp(
  itensUnicos: TorneioNormalizado[],
  fontesResumo: Array<{ fonte: string; status: string; encontrados: number; detalhes: string }>
): string[] {
  mkdirSync(SNAPSHOT_DIR, { recursive: true });
  for (const nome of readdirSync(SNAPSHOT_DIR)) {
    if (/^upsert_publicas(_\d+)?\.sql$/.test(nome)) {
      rmSync(resolve(SNAPSHOT_DIR, nome), { force: true });
    }
  }

  const arquivos: string[] = [];
  const totalLotes = Math.max(1, Math.ceil(itensUnicos.length / BATCH_SIZE_SQL));
  for (let i = 0; i < totalLotes; i++) {
    const slice = itensUnicos.slice(i * BATCH_SIZE_SQL, (i + 1) * BATCH_SIZE_SQL);
    if (slice.length === 0) continue;
    const isUltimo = i === totalLotes - 1;
    const filePath = resolve(SNAPSHOT_DIR, `upsert_publicas_${i + 1}.sql`);
    writeFileSync(
      filePath,
      gerarSqlUpsertMcpLote(slice, isUltimo, itensUnicos.length, fontesResumo),
      'utf8'
    );
    arquivos.push(filePath);
  }
  return arquivos;
}

interface FonteResultado {
  fonte: string;
  status: 'ok' | 'erro';
  encontrados: number;
  detalhes: string;
  itens: TorneioNormalizado[];
}

async function coletarSomenteSemBanco(): Promise<void> {
  const fontes = [
    { nome: 'Tênis Integrado (CBT / Federações)', fn: () => coletarTorneiosTenisIntegrado(12) },
    { nome: 'TorneioJá (Beach Tennis / Raquetes)', fn: () => coletarTorneiosTorneioJa() },
    { nome: 'Pickleball Integrado (CBP / Federações)', fn: () => coletarTorneiosPickleballIntegrado(12) },
    { nome: 'COBRAPA (Padel Brasil)', fn: () => coletarTorneiosCobrapa(12) },
    { nome: 'ITF Beach Tennis Tour Brasil', fn: () => coletarTorneiosItfBeachTennis() },
    { nome: 'OTicket Play (API pública)', fn: () => coletarTorneiosOTicketPlay() },
    { nome: 'Ranking BT (Litoral SP / LetzPlay)', fn: () => coletarTorneiosRankingBt() },
    { nome: 'Sympla (público)', fn: () => coletarTorneiosSympla(50) },
  ];

  if (process.env.SYNC_CSV_URLS && process.env.SYNC_CSV_URLS.trim().length > 0) {
    fontes.push({ nome: 'Feeds CSV / Google Sheets', fn: () => coletarTorneiosCsvFeeds() });
  }

  const resultados: FonteResultado[] = [];
  const todosPorChave = new Map<string, TorneioNormalizado>();

  for (const f of fontes) {
    try {
      const r = await f.fn();
      for (const item of r.itens) {
        if (!todosPorChave.has(item.external_key)) {
          todosPorChave.set(item.external_key, item);
        }
      }
      resultados.push({
        fonte: f.nome,
        status: 'ok',
        encontrados: r.itens.length,
        detalhes: r.detalhes,
        itens: r.itens,
      });
      console.log(`[sync_diario] OK  ${f.nome}: ${r.itens.length} torneio(s)`);
    } catch (err) {
      const detalhes = err instanceof Error ? err.message : `Erro ao coletar ${f.nome}`;
      resultados.push({
        fonte: f.nome,
        status: 'erro',
        encontrados: 0,
        detalhes,
        itens: [],
      });
      console.log(`[sync_diario] ERR ${f.nome}: ${detalhes}`);
    }
  }

  const itensUnicos = Array.from(todosPorChave.values());
  const fontesResumo = resultados.map(({ fonte, status, encontrados, detalhes }) => ({
    fonte,
    status,
    encontrados,
    detalhes,
  }));

  mkdirSync(dirname(SNAPSHOT_PATH), { recursive: true });
  writeFileSync(
    SNAPSHOT_PATH,
    JSON.stringify(
      {
        coletado_em: new Date().toISOString(),
        total_unicos: itensUnicos.length,
        fontes: fontesResumo,
        itens: itensUnicos,
      },
      null,
      2
    ),
    'utf8'
  );
  const arquivosLote = gravarLotesSqlMcp(itensUnicos, fontesResumo);

  console.log(
    `[sync_diario] MODO_COLETA_MCP: DATABASE_URL ausente no .env. ${itensUnicos.length} torneios únicos salvos em ${arquivosLote.length} lote(s) SQL:`
  );
  for (const arq of arquivosLote) {
    console.log(`  - ${arq}`);
  }
}

export async function runSyncDiario(argv: string[] = process.argv.slice(2)): Promise<void> {
  if (argv.includes('--from-snapshot')) {
    const snap = JSON.parse(readFileSync(SNAPSHOT_PATH, 'utf8')) as {
      itens: TorneioNormalizado[];
      fontes: Array<{ fonte: string; status: string; encontrados: number; detalhes: string }>;
    };
    const arquivosLote = gravarLotesSqlMcp(snap.itens ?? [], snap.fontes ?? []);
    console.log(`[sync_diario] ${arquivosLote.length} lote(s) SQL gerados a partir do snapshot:`);
    for (const arq of arquivosLote) console.log(`  - ${arq}`);
    return;
  }

  const collectOnly = argv.includes('--collect-only');
  const hasDatabaseUrl = Boolean(process.env.DATABASE_URL?.trim());

  if (!collectOnly && hasDatabaseUrl) {
    console.log('[sync_diario] Executando limpeza automática (data_fim < hoje) + sync completo no Neon...');
    const report = await executarSincronizacaoCompleta();
    console.log(
      `[sync_diario] Concluído: ${report.encerrados_automaticamente} antigo(s) deletado(s) | ${report.total_encontrados} encontrados | ${report.total_inseridos} novos | ${report.total_atualizados} atualizados.`
    );
    for (const f of report.fontes) {
      console.log(
        `  - [${f.status.toUpperCase()}] ${f.fonte}: ${f.encontrados} encontrados (${f.inseridos} novos, ${f.atualizados} atualizados)`
      );
    }
    return;
  }

  await coletarSomenteSemBanco();
}

const isMain =
  process.argv[1] !== undefined &&
  import.meta.url === pathToFileURL(process.argv[1]).href;

if (isMain) {
  runSyncDiario().catch((err) => {
    console.error('[sync_diario] Erro fatal:', err instanceof Error ? err.message : err);
    process.exitCode = 1;
  });
}
