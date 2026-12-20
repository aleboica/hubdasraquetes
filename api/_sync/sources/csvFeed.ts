import {
  getMinActiveDateISO,
  isTorneioVigenteD1,
  normalizarLinhaCsv,
  normalizarUrlSegura,
  parseCsvRows,
} from '../normalizer.js';
import type { TorneioNormalizado } from '../types.js';

export async function coletarTorneiosCsvFeeds(): Promise<{
  itens: TorneioNormalizado[];
  detalhes: string;
}> {
  const rawUrls = process.env.SYNC_CSV_URLS || '';
  const urls = rawUrls
    .split(',')
    .map((u) => normalizarUrlSegura(u))
    .filter((u): u is string => Boolean(u));

  if (urls.length === 0) {
    return {
      itens: [],
      detalhes: 'Nenhum feed CSV/Google Sheets configurado em SYNC_CSV_URLS.',
    };
  }

  const minDateD1 = getMinActiveDateISO();
  const itens: TorneioNormalizado[] = [];
  let feedsOk = 0;

  for (const url of urls) {
    try {
      const res = await fetch(url, {
        headers: { 'User-Agent': 'HubDasRaquetesBot/1.0' },
      });
      if (!res.ok) continue;
      const text = await res.text();
      const rows = parseCsvRows(text);
      feedsOk += 1;

      for (const row of rows) {
        const norm = normalizarLinhaCsv(row, 'feed-csv');
        if (!norm) continue;
        if (!isTorneioVigenteD1(norm.data_inicio, norm.data_fim, minDateD1)) continue;
        itens.push(norm);
      }
    } catch {
      // ignora feed inacessível sem quebrar demais fontes
    }
  }

  return {
    itens,
    detalhes: `${feedsOk}/${urls.length} feeds CSV processados; ${itens.length} torneios futuros encontrados.`,
  };
}
