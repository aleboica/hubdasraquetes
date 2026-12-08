import {
  encerrarTorneiosPassados,
  registrarSyncLog,
  upsertTorneios,
} from './db.js';
import { coletarTorneiosCsvFeeds } from './sources/csvFeed.js';
import { coletarTorneiosSympla } from './sources/sympla.js';
import type { SyncRunReport, SyncSourceSummary } from './types.js';

export async function executarSincronizacaoCompleta(): Promise<SyncRunReport> {
  const fontes: SyncSourceSummary[] = [];
  const encerrados = await encerrarTorneiosPassados();

  // 1. Conector Público Sympla
  try {
    const sympla = await coletarTorneiosSympla(24);
    const { inseridos, atualizados } = await upsertTorneios(sympla.itens);
    const summary: SyncSourceSummary = {
      fonte: 'Sympla (público)',
      encontrados: sympla.itens.length,
      inseridos,
      atualizados,
      encerrados,
      status: 'ok',
      detalhes: sympla.detalhes,
    };
    await registrarSyncLog(summary);
    fontes.push(summary);
  } catch (err) {
    const summary: SyncSourceSummary = {
      fonte: 'Sympla (público)',
      encontrados: 0,
      inseridos: 0,
      atualizados: 0,
      encerrados,
      status: 'erro',
      detalhes: err instanceof Error ? err.message : 'Erro desconhecido ao coletar Sympla',
    };
    await registrarSyncLog(summary);
    fontes.push(summary);
  }

  // 2. Feeds CSV / Google Sheets configurados em SYNC_CSV_URLS (LetzPlay, OTicket Play, SPBT, etc.)
  if (process.env.SYNC_CSV_URLS && process.env.SYNC_CSV_URLS.trim().length > 0) {
    try {
      const csv = await coletarTorneiosCsvFeeds();
      const { inseridos, atualizados } = await upsertTorneios(csv.itens);
      const summary: SyncSourceSummary = {
        fonte: 'Feeds CSV / Google Sheets',
        encontrados: csv.itens.length,
        inseridos,
        atualizados,
        encerrados: 0,
        status: 'ok',
        detalhes: csv.detalhes,
      };
      await registrarSyncLog(summary);
      fontes.push(summary);
    } catch (err) {
      const summary: SyncSourceSummary = {
        fonte: 'Feeds CSV / Google Sheets',
        encontrados: 0,
        inseridos: 0,
        atualizados: 0,
        encerrados: 0,
        status: 'erro',
        detalhes: err instanceof Error ? err.message : 'Erro desconhecido nos feeds CSV',
      };
      await registrarSyncLog(summary);
      fontes.push(summary);
    }
  }

  return {
    executado_em: new Date().toISOString(),
    encerrados_automaticamente: encerrados,
    fontes,
    total_encontrados: fontes.reduce((acc, f) => acc + f.encontrados, 0),
    total_inseridos: fontes.reduce((acc, f) => acc + f.inseridos, 0),
    total_atualizados: fontes.reduce((acc, f) => acc + f.atualizados, 0),
  };
}
