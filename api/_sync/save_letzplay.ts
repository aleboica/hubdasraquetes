import 'dotenv/config';
import { config as loadDotenv } from 'dotenv';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

loadDotenv({ path: resolve(process.cwd(), '.env.local'), override: false });
loadDotenv({ path: resolve(process.cwd(), '.env'), override: false });
import { limparTorneiosAntigos, registrarSyncLog, upsertTorneios } from './db.js';
import {
  gerarExternalKey,
  getTodayISO,
  normalizarDataISO,
  normalizarEsporteExplicito,
  normalizarUFEstrita,
  normalizarUrlSegura,
} from './normalizer.js';
import {
  extrairCidadeUfLetzPlay,
  extrairSlugHub,
  inferirEsporteLetzPlay,
  parseLetzPlayDatas,
} from './sources/letzPlay.js';
import type { TorneioNormalizado } from './types.js';

const CURRENT_DIR = dirname(fileURLToPath(import.meta.url));
const CWD_RAW_JSON = resolve(process.cwd(), 'api/_sync/config/torneios_letzplay_raw.json');
export const DEFAULT_RAW_JSON_PATH = existsSync(CWD_RAW_JSON)
  ? CWD_RAW_JSON
  : resolve(CURRENT_DIR, './config/torneios_letzplay_raw.json');

export interface TorneioRawHtmlLocal {
  external_key?: string;
  titulo?: string;
  data_raw?: string;
  data_inicio?: string;
  data_fim?: string | null;
  prazo_inscricao?: string | null;
  status?: string;
  plataforma_origem?: string;
  link_inscricao?: string;
  esporte?: string;
  cidade?: string;
  estado?: string;
  local_nome?: string;
  categorias?: string[];
}

export function temDataInscricaoNegativa(texto: string | null | undefined): boolean {
  if (!texto) return false;
  return /(?:^|[^\d])-\s*\d+\s*dias?\b/i.test(texto);
}

export interface ResultadoPreparacaoSave {
  itens: TorneioNormalizado[];
  ignorados: { indice: number; titulo: string; motivo: string }[];
}

export interface SaveLetzPlayCliOptions {
  filePath: string;
  dryRun: boolean;
}

export function parseSaveArgs(argv: string[]): SaveLetzPlayCliOptions {
  let filePath = DEFAULT_RAW_JSON_PATH;
  let dryRun = false;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--dry-run') {
      dryRun = true;
    } else if ((arg === '--file' || arg === '--input') && argv[i + 1]) {
      filePath = resolve(process.cwd(), argv[i + 1]);
      i += 1;
    }
  }

  return { filePath, dryRun };
}

function normalizarExternalKey(rawKey: string | undefined, linkSeguro: string): string | null {
  const limpa = (rawKey ?? '').trim().toLowerCase();
  if (/^letzplay:[a-z0-9_-]+$/i.test(limpa)) {
    return limpa;
  }
  const idChave = limpa.match(/(\d+)$/);
  if (idChave) {
    return gerarExternalKey('letzplay', idChave[1]);
  }
  const idUrl = linkSeguro.match(/\/(?:tourneys|tournaments|t)\/(\d+)/i);
  if (idUrl) {
    return gerarExternalKey('letzplay', idUrl[1]);
  }
  return null;
}

/**
 * Converte a lista bruta gerada pelo parse_letzplay para TorneioNormalizado[],
 * aplicando o parser puro de datas (ISO 8601 + virada de ano), deduplicação por external_key
 * e classificação de modalidade sem fallback cego para Beach Tennis.
 */
export function prepararTorneiosParaSalvar(
  payload: unknown,
  hojeISO = getTodayISO()
): ResultadoPreparacaoSave {
  const lista: unknown[] = Array.isArray(payload) ? payload : [];
  const porChave = new Map<string, TorneioNormalizado>();
  const ignorados: { indice: number; titulo: string; motivo: string }[] = [];

  for (let idx = 0; idx < lista.length; idx++) {
    const entry = lista[idx];
    if (!entry || typeof entry !== 'object') {
      ignorados.push({ indice: idx, titulo: '(inválido)', motivo: 'item não é objeto JSON' });
      continue;
    }

    const raw = entry as TorneioRawHtmlLocal;
    const titulo = String(raw.titulo ?? '').trim();
    if (!titulo) {
      ignorados.push({ indice: idx, titulo: '(vazio)', motivo: 'titulo ausente' });
      continue;
    }

    const linkSeguro = normalizarUrlSegura(String(raw.link_inscricao ?? ''));
    if (!linkSeguro) {
      ignorados.push({ indice: idx, titulo, motivo: 'link_inscricao inválido ou ausente' });
      continue;
    }

    const externalKey = normalizarExternalKey(raw.external_key, linkSeguro);
    if (!externalKey) {
      ignorados.push({ indice: idx, titulo, motivo: 'external_key (letzplay:<id>) não identificado' });
      continue;
    }

    // Deduplicação por external_key
    if (porChave.has(externalKey)) {
      continue;
    }

    // Descarta torneios com contagem negativa de inscrição (ex.: "-34 dias", "-6 dias")
    const textoStatusData = [raw.data_raw, raw.prazo_inscricao, raw.status]
      .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
      .join(' ');
    if (temDataInscricaoNegativa(textoStatusData)) {
      ignorados.push({
        indice: idx,
        titulo,
        motivo: `descartado: data de inscrição negativa detectada ("${textoStatusData.trim()}")`,
      });
      continue;
    }

    const inicioDireto = normalizarDataISO(raw.data_inicio);
    const fimDireto = normalizarDataISO(raw.data_fim ?? undefined);
    const parsedRaw = raw.data_raw ? parseLetzPlayDatas(String(raw.data_raw), hojeISO) : null;

    const dataInicio = inicioDireto ?? parsedRaw?.dataInicio ?? null;
    const dataFim = fimDireto ?? parsedRaw?.dataFim ?? null;

    if (!dataInicio) {
      ignorados.push({
        indice: idx,
        titulo,
        motivo: `descartado: sem data de início válida ("${raw.data_raw ?? ''}")`,
      });
      continue;
    }

    const fimComparacao = dataFim ?? dataInicio;
    if (fimComparacao < hojeISO) {
      ignorados.push({
        indice: idx,
        titulo,
        motivo: `torneio já encerrado (${fimComparacao} < ${hojeISO})`,
      });
      continue;
    }

    const hubSlug = extrairSlugHub(linkSeguro);
    const esporteExplicito = raw.esporte ? normalizarEsporteExplicito(raw.esporte) : null;
    const esporte = esporteExplicito ?? inferirEsporteLetzPlay(titulo, hubSlug);
    if (!esporte) {
      ignorados.push({
        indice: idx,
        titulo,
        motivo: 'modalidade não identificada (sem fallback automático para Beach Tennis)',
      });
      continue;
    }

    const extraidoLocal = extrairCidadeUfLetzPlay(titulo, raw.local_nome ?? '', hubSlug);
    const cidade = (raw.cidade ?? '').trim() || extraidoLocal.cidade;
    const estado = normalizarUFEstrita(raw.estado) ?? extraidoLocal.estado;

    const categorias = Array.isArray(raw.categorias)
      ? raw.categorias.map((c) => String(c).trim()).filter(Boolean)
      : [];

    porChave.set(externalKey, {
      external_key: externalKey,
      titulo,
      esporte,
      data_inicio: dataInicio,
      data_fim: dataFim,
      prazo_inscricao: null,
      cidade,
      estado,
      local_nome:
        (raw.local_nome ?? '').trim() ||
        (cidade !== 'A confirmar' ? `${cidade} - ${estado}` : `Hub ${hubSlug} · LetzPlay`),
      endereco: null,
      categorias,
      modalidades:
        esporte === 'Tênis'
          ? ['Simples Masculino', 'Simples Feminino', 'Duplas']
          : ['Duplas Masculina', 'Duplas Feminina', 'Duplas Mista'],
      plataforma_origem: (raw.plataforma_origem ?? '').trim() || 'LetzPlay',
      link_inscricao: linkSeguro,
      valor_inscricao: null,
      premiacao: null,
      descricao: `Torneio LetzPlay importado via HTML local (${cidade}/${estado}).`,
      imagem_url: null,
    });
  }

  return {
    itens: Array.from(porChave.values()),
    ignorados,
  };
}

export async function runSaveLetzPlay(argv: string[] = process.argv.slice(2)): Promise<void> {
  const { filePath, dryRun } = parseSaveArgs(argv);

  if (!existsSync(filePath)) {
    throw new Error(
      `Arquivo JSON não encontrado em: ${filePath}. Execute primeiro "npm run parse_letzplay".`
    );
  }

  console.log(
    `[save_letzplay] Modo: ${dryRun ? 'DRY-RUN (não grava no Neon)' : 'GRAVAÇÃO NO NEON (upsert)'}`
  );
  console.log(`[save_letzplay] Arquivo lido: ${filePath}`);

  const rawContent = readFileSync(filePath, 'utf8');
  const parsed: unknown = JSON.parse(rawContent);
  const { itens, ignorados } = prepararTorneiosParaSalvar(parsed);

  console.log(`[save_letzplay] Válidos: ${itens.length} | Ignorados: ${ignorados.length}`);

  if (ignorados.length > 0) {
    console.log('\n[save_letzplay] Registros ignorados:');
    for (const ig of ignorados) {
      console.log(`  - [#${ig.indice}] ${ig.titulo}: ${ig.motivo}`);
    }
  }

  if (itens.length > 0) {
    console.log('\n[save_letzplay] Registros prontos para upsert:');
    console.log(
      JSON.stringify(
        itens.map((t) => ({
          external_key: t.external_key,
          titulo: t.titulo,
          esporte: t.esporte,
          data_inicio: t.data_inicio,
          data_fim: t.data_fim,
          cidade: t.cidade,
          estado: t.estado,
          plataforma_origem: t.plataforma_origem,
          link_inscricao: t.link_inscricao,
        })),
        null,
        2
      )
    );
  }

  if (dryRun) {
    console.log('\n[save_letzplay] --dry-run ativo: nenhuma limpeza ou gravação efetuada no banco Neon.');
    return;
  }

  console.log('\n[save_letzplay] Executando limpeza automática de torneios antigos no Neon (data_fim < hoje)...');
  const removidosAntigos = await limparTorneiosAntigos();
  console.log(`[save_letzplay] Limpeza concluída: ${removidosAntigos} torneio(s) antigo(s) removido(s).`);

  const { inseridos, atualizados } = await upsertTorneios(itens);
  const detalhes = `Ingestão HTML local LetzPlay (${filePath}): ${removidosAntigos} antigo(s) removido(s), ${itens.length} válidos (${inseridos} novos, ${atualizados} atualizados${ignorados.length > 0 ? `, ${ignorados.length} ignorados` : ''}).`;

  await registrarSyncLog({
    fonte: 'LetzPlay (HTML Local)',
    encontrados: itens.length,
    inseridos,
    atualizados,
    encerrados: removidosAntigos,
    status: 'sucesso_ingestao_html_local',
    detalhes,
  });

  console.log(
    `\n[save_letzplay] Concluído no Neon: ${removidosAntigos} antigo(s) deletado(s), ${inseridos} inserido(s), ${atualizados} atualizado(s) (status: sucesso_ingestao_html_local).`
  );
}

const isMain =
  process.argv[1] !== undefined &&
  import.meta.url === pathToFileURL(process.argv[1]).href;

if (isMain) {
  runSaveLetzPlay().catch((err) => {
    console.error('[save_letzplay] Erro fatal:', err instanceof Error ? err.message : err);
    process.exitCode = 1;
  });
}
