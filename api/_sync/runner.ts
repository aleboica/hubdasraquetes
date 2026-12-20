import {
  limparRegistrosInventados,
  limparTorneiosAntigos,
  registrarIngestionLog,
  registrarSyncLog,
  upsertTorneios,
} from './db.js';
import { getMinActiveDateISO } from './normalizer.js';
import { coletarTorneiosBoraProPlay } from './sources/boraProPlay.js';
import { coletarTorneiosCbbtSpbt } from './sources/cbbtSpbt.js';
import { coletarTorneiosCobrapa } from './sources/cobrapa.js';
import { coletarTorneiosGripo } from './sources/gripo.js';
import { coletarTorneiosPlaytomic, coletarTorneiosSportScore } from './sources/monitores.js';
import { coletarTorneiosPlacar } from './sources/placar.js';
import { coletarTorneiosCsvFeeds } from './sources/csvFeed.js';
import { coletarTorneiosItfBeachTennis } from './sources/itfBeachTennis.js';
import { coletarTorneiosLetzPlayAuto } from './sources/letzPlayAuto.js';
import { coletarTorneiosFip, coletarTorneiosItfWorldTennis, coletarTorneiosTournify } from './sources/internacionais.js';
import { coletarTorneiosOTicketPlay } from './sources/oticketPlay.js';
import { coletarTorneiosPickleballIntegrado } from './sources/pickleballIntegrado.js';
import { coletarTorneiosProTorneios } from './sources/proTorneios.js';
import { coletarTorneiosRankedIn } from './sources/rankedIn.js';
import { coletarTorneiosRankingBt } from './sources/rankingBt.js';
import { coletarTorneiosSympla } from './sources/sympla.js';
import { coletarTorneiosTenisIntegrado } from './sources/tenisIntegrado.js';
import { coletarTorneiosTicketSports } from './sources/ticketSports.js';
import { coletarTorneiosTorneioJa } from './sources/torneioJa.js';
import type { SyncRunReport, SyncSourceSummary, TorneioNormalizado } from './types.js';

interface FonteColeta {
  nome: string;
  slug: string;
  naoInventarModalidades?: boolean;
  executar: () => Promise<{ itens: TorneioNormalizado[]; detalhes: string; permitirZero?: boolean }>;
}

export async function executarSincronizacaoCompleta(
  opcoes: { somente?: string } = {}
): Promise<SyncRunReport> {
  const fontes: SyncSourceSummary[] = [];
  const minDateD1 = getMinActiveDateISO();
  let totalDuplicados = 0;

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
      nome: 'ITF World Tennis Tour Brasil (M/F)',
      slug: 'itf_bt',
      executar: () => coletarTorneiosItfWorldTennis(),
    },
    {
      nome: 'FIP Padel (calendário público, Brasil)',
      slug: 'cobrapa',
      executar: () => coletarTorneiosFip(),
    },
    {
      nome: 'Tournify (Explore público, Brasil)',
      slug: 'tournify',
      executar: () => coletarTorneiosTournify(),
    },
    {
      nome: 'Sympla (público)',
      slug: 'sympla',
      executar: () => coletarTorneiosSympla(50),
    },
    {
      nome: 'Ticket Sports (web pública)',
      slug: 'ticket_sports',
      naoInventarModalidades: true,
      executar: () => coletarTorneiosTicketSports(20),
    },
    {
      nome: 'RankedIn (Brasil público)',
      slug: 'rankedin',
      naoInventarModalidades: true,
      executar: () => coletarTorneiosRankedIn(),
    },
    {
      nome: 'CBBT / SPBT Tour (calendário público)',
      slug: 'cbbt_spbt',
      naoInventarModalidades: true,
      executar: () => coletarTorneiosCbbtSpbt(),
    },
    {
      nome: 'BoraProPlay (monitor público)',
      slug: 'boraproplay',
      naoInventarModalidades: true,
      executar: () => coletarTorneiosBoraProPlay(),
    },
    {
      nome: 'Pró Torneios (páginas públicas)',
      slug: 'pro_torneios',
      naoInventarModalidades: true,
      executar: () => coletarTorneiosProTorneios(16),
    },
    {
      nome: 'Gripo (listagem pública)',
      slug: 'gripo',
      executar: () => coletarTorneiosGripo(),
    },
    {
      nome: 'Placar.app (páginas públicas)',
      slug: 'placar_app',
      naoInventarModalidades: true,
      executar: () => coletarTorneiosPlacar(),
    },
    {
      nome: 'Playtomic (monitor Brasil)',
      slug: 'playtomic',
      executar: () => coletarTorneiosPlaytomic(),
    },
    {
      nome: 'SportScore (monitor)',
      slug: 'sportscore',
      executar: () => coletarTorneiosSportScore(),
    },
  ];

  // LetzPlay roda em cron próprio (logo depois do sync geral) para não
  // estourar o tempo da função nem derrubar as outras fontes.
  const fonteLetzPlay: FonteColeta = {
    nome: 'LetzPlay (hubs públicos)',
    slug: 'letzplay',
    naoInventarModalidades: true,
    // Rotação diária de hubs (padrão restaurado): ler todos os 107 hubs
    // numa rodada multiplicou os 403 (97 bloqueios em 20/12 22h56 UTC).
    executar: () => coletarTorneiosLetzPlayAuto(),
  };

  if (process.env.SYNC_CSV_URLS && process.env.SYNC_CSV_URLS.trim().length > 0) {
    listaFontes.push({
      nome: 'Feeds CSV / Google Sheets',
      slug: 'manual_form',
      executar: () => coletarTorneiosCsvFeeds(),
    });
  }

  // 1. Executa sincronização de todas as fontes automáticas e feeds ativos
  const fontesFiltradas = opcoes.somente
    ? [...listaFontes, fonteLetzPlay].filter((f) => f.slug === opcoes.somente)
    : [];
  const fontesParaRodar = fontesFiltradas.length > 0 ? fontesFiltradas : listaFontes;

  // Limpeza localização/data no início: despublica sem localização real e
  // zera prazo/categoria/modalidade inventados (exceto LetzPlay). Rodar
  // antes das fontes garante a limpeza mesmo se a rodada estourar o tempo;
  // os coletores com guarda não reintroduzem dado inventado.
  let limpezaLocalizacao: SyncRunReport['limpeza_localizacao'] = null;
  if (opcoes.somente !== 'letzplay') {
    try {
      const limpeza = await limparRegistrosInventados();
      limpezaLocalizacao = {
        publicados_antes: limpeza.auditoriaAntes.publicadosVigentes,
        sem_localizacao_antes: limpeza.auditoriaAntes.semLocalizacao,
        publicados_depois: limpeza.auditoriaDepois.publicadosVigentes,
        sem_localizacao_depois: limpeza.auditoriaDepois.semLocalizacao,
        afetados: limpeza.afetados,
        despublicados: limpeza.despublicados,
        por_fonte: limpeza.porFonte,
        sem_localizacao_por_fonte_depois: limpeza.auditoriaDepois.semLocalizacaoPorFonte,
      };
      console.log('[limpeza-localizacao] ' + JSON.stringify(limpezaLocalizacao));
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error('[Hub das Raquetes] Limpeza localização/data falhou:', err);
      await registrarIngestionLog({
        source_platform: 'limpeza_localizacao',
        ingestion_method: 'api_feed',
        status: 'error',
        received_count: 0,
        inserted_count: 0,
        updated_count: 0,
        skipped_duplicates: 0,
        details: `Limpeza localização/data falhou: ${msg}`,
      }).catch(() => undefined);
    }
  }

  for (let idx = 0; idx < fontesParaRodar.length; idx++) {
    const f = fontesParaRodar[idx];
    try {
      const resultado = await f.executar();
      const { inseridos, atualizados, duplicados } = await upsertTorneios(resultado.itens, {
        ingestionMethod: 'api_feed',
        verificationStatus: 'verified',
        sourcePlatformOverride: f.slug,
        naoInventarModalidades: f.naoInventarModalidades,
      });
      totalDuplicados += duplicados;

      const summary: SyncSourceSummary = {
        fonte: f.nome,
        encontrados: resultado.itens.length,
        inseridos,
        atualizados,
        encerrados: 0,
        status: resultado.itens.length === 0 && !resultado.permitirZero ? 'parcial' : 'ok',
        detalhes:
          resultado.itens.length === 0 && !resultado.permitirZero
            ? `ALERTA: fonte retornou 0 torneios — verificar se o portal mudou ou bloqueou a leitura. ${resultado.detalhes}`
            : resultado.detalhes,
      };
      console.log('[sync-fonte] ' + JSON.stringify(summary));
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
      const msg = err instanceof Error ? err.message : `Erro ao coletar ${f.nome}`;
      const summary: SyncSourceSummary = {
        fonte: f.nome,
        encontrados: 0,
        inseridos: 0,
        atualizados: 0,
        encerrados: 0,
        status: 'erro',
        detalhes: msg,
      };
      console.log('[sync-fonte] ' + JSON.stringify(summary));
      await Promise.all([
        registrarSyncLog(summary),
        registrarIngestionLog({
          source_platform: f.slug,
          ingestion_method: 'api_feed',
          status: 'error',
          received_count: 0,
          inserted_count: 0,
          updated_count: 0,
          skipped_duplicates: 0,
          details: msg,
        }),
      ]);
      fontes.push(summary);
    }
  }

  // 2. Rotina obrigatória de limpeza automática D+1 (remove torneios com data_inicio < hoje + 1 em America/Sao_Paulo)
  const encerrados = await limparTorneiosAntigos();
  if (fontes[0]) {
    fontes[0].encerrados = encerrados;
  }

  const totalEncontrados = fontes.reduce((acc, f) => acc + f.encontrados, 0);
  const totalInseridos = fontes.reduce((acc, f) => acc + f.inseridos, 0);
  const totalAtualizados = fontes.reduce((acc, f) => acc + f.atualizados, 0);

  // 3 & 4. Atualiza carimbo global de última atualização e registra resumo consolidado em ingestion_logs
  await registrarIngestionLog({
    source_platform: 'daily_cron',
    ingestion_method: 'api_feed',
    status: 'ok',
    received_count: totalEncontrados,
    inserted_count: totalInseridos,
    updated_count: totalAtualizados,
    skipped_duplicates: totalDuplicados,
    details:
      `Sync matinal D+1 (>= ${minDateD1} BRT): +${totalInseridos} novos, ~${totalAtualizados} atualizados, =${totalDuplicados} duplicatas ignoradas, -${encerrados} expirados removidos.` +
      (limpezaLocalizacao
        ? ` Limpeza localização/data: publicados ${limpezaLocalizacao.publicados_antes}->${limpezaLocalizacao.publicados_depois}, sem localização ${limpezaLocalizacao.sem_localizacao_antes}->${limpezaLocalizacao.sem_localizacao_depois}, ${limpezaLocalizacao.afetados} registros limpos, ${limpezaLocalizacao.despublicados} despublicados.`
        : ''),
  });

  console.log(
    '[sync-geral] ' +
      JSON.stringify({
        total_encontrados: totalEncontrados,
        total_inseridos: totalInseridos,
        total_atualizados: totalAtualizados,
        encerrados,
        fontes: fontes.map((f) => ({
          fonte: f.fonte,
          encontrados: f.encontrados,
          inseridos: f.inseridos,
          atualizados: f.atualizados,
          status: f.status,
          detalhes: f.detalhes.slice(0, 220),
        })),
      })
  );

  return {
    executado_em: new Date().toISOString(),
    fuso_horario: 'America/Sao_Paulo',
    data_minima_vigente_d1: minDateD1,
    encerrados_automaticamente: encerrados,
    fontes,
    total_encontrados: totalEncontrados,
    total_inseridos: totalInseridos,
    total_atualizados: totalAtualizados,
    total_duplicados_ignorados: totalDuplicados,
    limpeza_localizacao: limpezaLocalizacao,
  };
}
