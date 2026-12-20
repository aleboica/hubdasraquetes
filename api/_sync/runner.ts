import {
  limparTorneiosAntigos,
  registrarIngestionLog,
  registrarSyncLog,
  upsertTorneios,
} from './db.js';
import { coletarTorneiosCobrapa } from './sources/cobrapa.js';
import { coletarTorneiosCsvFeeds } from './sources/csvFeed.js';
import { coletarTorneiosItfBeachTennis } from './sources/itfBeachTennis.js';
import { coletarTorneiosOTicketPlay } from './sources/oticketPlay.js';
import { coletarTorneiosPickleballIntegrado } from './sources/pickleballIntegrado.js';
import { coletarTorneiosRankingBt } from './sources/rankingBt.js';
import { coletarTorneiosSympla } from './sources/sympla.js';
import { coletarTorneiosTenisIntegrado } from './sources/tenisIntegrado.js';
import { coletarTorneiosTorneioJa } from './sources/torneioJa.js';
import type { SyncRunReport, SyncSourceSummary, TorneioNormalizado } from './types.js';

interface FonteColeta {
  nome: string;
  slug: string;
  executar: () => Promise<{ itens: TorneioNormalizado[]; detalhes: string }>;
}

export async function executarSincronizacaoCompleta(): Promise<SyncRunReport> {
  const fontes: SyncSourceSummary[] = [];
  const encerrados = await limparTorneiosAntigos();

  const listaFontes: FonteColeta[] = [
    {
      nome: 'Tênis Integrado (CBT / Federações)',
      slug: 'tenis_integrado',
      executar: () => coletarTorneiosTenisIntegrado(12),
    },
    {
      nome: 'TorneioJá (Beach Tennis / Raquetes)',
      slug: 'torneio_ja',
      executar: () => coletarTorneiosTorneioJa(),
    },
    {
      nome: 'Pickleball Integrado (CBP / Federações)',
      slug: 'pickleball_integrado',
      executar: () => coletarTorneiosPickleballIntegrado(12),
    },
    {
      nome: 'COBRAPA (Padel Brasil)',
      slug: 'cobrapa',
      executar: () => coletarTorneiosCobrapa(12),
    },
    {
      nome: 'ITF Beach Tennis Tour Brasil',
      slug: 'itf_bt',
      executar: () => coletarTorneiosItfBeachTennis(),
    },
    {
      nome: 'OTicket Play (API pública)',
      slug: 'oticket_play',
      executar: () => coletarTorneiosOTicketPlay(),
    },
    {
      nome: 'Ranking BT (Litoral SP / LetzPlay)',
      slug: 'ranking_bt',
      executar: () => coletarTorneiosRankingBt(),
    },
    {
      nome: 'Sympla (público)',
      slug: 'sympla',
      executar: () => coletarTorneiosSympla(50),
    },
  ];

  if (process.env.SYNC_CSV_URLS && process.env.SYNC_CSV_URLS.trim().length > 0) {
    listaFontes.push({
      nome: 'Feeds CSV / Google Sheets',
      slug: 'manual_form',
      executar: () => coletarTorneiosCsvFeeds(),
    });
  }

  for (let idx = 0; idx < listaFontes.length; idx++) {
    const f = listaFontes[idx];
    try {
      const resultado = await f.executar();
      const { inseridos, atualizados, duplicados } = await upsertTorneios(resultado.itens, {
        ingestionMethod: 'api_feed',
        verificationStatus: 'verified',
        sourcePlatformOverride: f.slug,
      });
      const summary: SyncSourceSummary = {
        fonte: f.nome,
        encontrados: resultado.itens.length,
        inseridos,
        atualizados,
        encerrados: idx === 0 ? encerrados : 0,
        status: 'ok',
        detalhes: resultado.detalhes,
      };
      await Promise.all([
        registrarSyncLog(summary),
        registrarIngestionLog({
          source_platform: f.slug,
          ingestion_method: 'api_feed',
          status: 'ok',
          received_count: resultado.itens.length,
          inserted_count: inseridos,
          updated_count: atualizados,
          skipped_duplicates: duplicados,
          details: resultado.detalhes,
        }),
      ]);
      fontes.push(summary);
    } catch (err) {
      const summary: SyncSourceSummary = {
        fonte: f.nome,
        encontrados: 0,
        inseridos: 0,
        atualizados: 0,
        encerrados: idx === 0 ? encerrados : 0,
        status: 'erro',
        detalhes: err instanceof Error ? err.message : `Erro ao coletar ${f.nome}`,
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
