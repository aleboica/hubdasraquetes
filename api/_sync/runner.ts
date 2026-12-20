import {
  limparTorneiosAntigos,
  registrarSyncLog,
  upsertTorneios,
} from './db.js';
import { coletarTorneiosCobrapa } from './sources/cobrapa.js';
import { coletarTorneiosCsvFeeds } from './sources/csvFeed.js';
import { coletarTorneiosItfBeachTennis } from './sources/itfBeachTennis.js';
import { coletarTorneiosFip, coletarTorneiosItfWorldTennis, coletarTorneiosTournify } from './sources/internacionais.js';
import { coletarTorneiosLetzPlayAuto } from './sources/letzPlayAuto.js';
import { coletarTorneiosOTicketPlay } from './sources/oticketPlay.js';
import { coletarTorneiosPickleballIntegrado } from './sources/pickleballIntegrado.js';
import { coletarTorneiosRankingBt } from './sources/rankingBt.js';
import { coletarTorneiosSympla } from './sources/sympla.js';
import { coletarTorneiosTenisIntegrado } from './sources/tenisIntegrado.js';
import { coletarTorneiosTorneioJa } from './sources/torneioJa.js';
import type { SyncRunReport, SyncSourceSummary, TorneioNormalizado } from './types.js';

interface FonteColeta {
  nome: string;
  executar: () => Promise<{ itens: TorneioNormalizado[]; detalhes: string; permitirZero?: boolean }>;
}

export async function executarSincronizacaoCompleta(
  opcoes: { somente?: string } = {}
): Promise<SyncRunReport> {
  const fontes: SyncSourceSummary[] = [];
  const encerrados = await limparTorneiosAntigos();

  const listaFontes: FonteColeta[] = [
    {
      nome: 'Tênis Integrado (CBT / Federações)',
      executar: () => coletarTorneiosTenisIntegrado(12),
    },
    {
      nome: 'TorneioJá (Beach Tennis / Raquetes)',
      executar: () => coletarTorneiosTorneioJa(),
    },
    {
      nome: 'Pickleball Integrado (CBP / Federações)',
      executar: () => coletarTorneiosPickleballIntegrado(12),
    },
    {
      nome: 'COBRAPA (Padel Brasil)',
      executar: () => coletarTorneiosCobrapa(12),
    },
    {
      nome: 'ITF Beach Tennis Tour Brasil',
      executar: () => coletarTorneiosItfBeachTennis(),
    },
    {
      nome: 'OTicket Play (API pública)',
      executar: () => coletarTorneiosOTicketPlay(),
    },
    {
      nome: 'Ranking BT (Litoral SP / LetzPlay)',
      executar: () => coletarTorneiosRankingBt(),
    },
    {
      nome: 'ITF World Tennis Tour Brasil (M/F)',
      executar: () => coletarTorneiosItfWorldTennis(),
    },
    {
      nome: 'FIP Padel (calendário público, Brasil)',
      executar: () => coletarTorneiosFip(),
    },
    {
      nome: 'Tournify (Explore público, Brasil)',
      executar: () => coletarTorneiosTournify(),
    },
    {
      nome: 'Sympla (público)',
      executar: () => coletarTorneiosSympla(50),
    },
  ];

  // LetzPlay roda em cron próprio (logo depois do sync geral) para não
  // estourar o tempo da função nem derrubar as outras fontes.
  const fonteLetzPlay: FonteColeta = {
    nome: 'LetzPlay (hubs públicos)',
    executar: () => coletarTorneiosLetzPlayAuto(),
  };

  if (process.env.SYNC_CSV_URLS && process.env.SYNC_CSV_URLS.trim().length > 0) {
    listaFontes.push({
      nome: 'Feeds CSV / Google Sheets',
      executar: () => coletarTorneiosCsvFeeds(),
    });
  }

  const fontesParaRodar =
    opcoes.somente === 'letzplay' ? [fonteLetzPlay] : listaFontes;

  for (let idx = 0; idx < fontesParaRodar.length; idx++) {
    const f = fontesParaRodar[idx];
    try {
      const resultado = await f.executar();
      const { inseridos, atualizados } = await upsertTorneios(resultado.itens);
      const summary: SyncSourceSummary = {
        fonte: f.nome,
        encontrados: resultado.itens.length,
        inseridos,
        atualizados,
        encerrados: idx === 0 ? encerrados : 0,
        // Zero encontrado nunca é "ok" silencioso: vira alerta parcial no log/painel.
        status: resultado.itens.length === 0 && !resultado.permitirZero ? 'parcial' : 'ok',
        detalhes:
          resultado.itens.length === 0 && !resultado.permitirZero
            ? `ALERTA: fonte retornou 0 torneios — verificar se o portal mudou ou bloqueou a leitura. ${resultado.detalhes}`
            : resultado.detalhes,
      };
      await registrarSyncLog(summary);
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
