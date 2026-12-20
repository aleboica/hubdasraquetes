import {
  gerarExternalKey,
  getMinActiveDateISO,
  isTorneioVigenteD1,
  normalizarTextoComparacao,
} from '../normalizer.js';
import type { TorneioNormalizado } from '../types.js';

const USER_AGENT =
  'Mozilla/5.0 (compatible; HubDasRaquetesBot/1.0; +https://github.com/aleboica/hubdasraquetes)';

const MONTHS_EN: Record<string, string> = {
  jan: '01',
  feb: '02',
  mar: '03',
  apr: '04',
  may: '05',
  jun: '06',
  jul: '07',
  aug: '08',
  sep: '09',
  oct: '10',
  nov: '11',
  dec: '12',
};

const CIDADE_UF_ITF: Record<string, string> = {
  'sao paulo': 'SP',
  campinas: 'SP',
  santos: 'SP',
  guaruja: 'SP',
  valinhos: 'SP',
  ribeirao: 'SP',
  'ribeirao preto': 'SP',
  jundiai: 'SP',
  sorocaba: 'SP',
  niteroi: 'RJ',
  'rio de janeiro': 'RJ',
  buzios: 'RJ',
  saquarema: 'RJ',
  'xangri-la': 'RS',
  'porto alegre': 'RS',
  gramado: 'RS',
  florianopolis: 'SC',
  'balneario camboriu': 'SC',
  itajai: 'SC',
  blumenau: 'SC',
  joinville: 'SC',
  curitiba: 'PR',
  maringa: 'PR',
  londrina: 'PR',
  'belo horizonte': 'MG',
  uberaba: 'MG',
  uberlandia: 'MG',
  aracaju: 'SE',
  salvador: 'BA',
  recife: 'PE',
  fortaleza: 'CE',
  natal: 'RN',
  'joao pessoa': 'PB',
  maceio: 'AL',
  vitoria: 'ES',
  'vila velha': 'ES',
  brasilia: 'DF',
  goiania: 'GO',
  cuiaba: 'MT',
  'campo grande': 'MS',
  manaus: 'AM',
  belem: 'PA',
};

interface ItfItem {
  tournamentKey?: string;
  tournamentName?: string;
  dates?: string;
  location?: string;
  hostNation?: string;
  hostNationCode?: string;
  category?: string;
  prizeMoney?: string;
  tournamentLink?: string;
}

function parseItfDates(raw: string): { inicio: string; fim: string } | null {
  // Ex: "18 Dec to 20 Dec 2026" ou "28 Dec 2026 to 02 Jan 2027"
  const m = raw.match(
    /(\d{1,2})\s+([A-Za-z]{3})(?:\s+(\d{4}))?\s+to\s+(\d{1,2})\s+([A-Za-z]{3})\s+(\d{4})/i
  );
  if (!m) return null;

  const d1 = m[1].padStart(2, '0');
  const mon1 = MONTHS_EN[m[2].toLowerCase()];
  const y2 = Number(m[6]);
  const d2 = m[4].padStart(2, '0');
  const mon2 = MONTHS_EN[m[5].toLowerCase()];
  if (!mon1 || !mon2) return null;

  const y1 = m[3] ? Number(m[3]) : Number(mon1) > Number(mon2) ? y2 - 1 : y2;
  return {
    inicio: `${y1}-${mon1}-${d1}`,
    fim: `${y2}-${mon2}-${d2}`,
  };
}

function inferirUfCidadeBrasil(cidade: string): string {
  const norm = normalizarTextoComparacao(cidade).trim();
  if (CIDADE_UF_ITF[norm]) return CIDADE_UF_ITF[norm];
  for (const [k, uf] of Object.entries(CIDADE_UF_ITF)) {
    if (norm.includes(k)) return uf;
  }
  return 'SP';
}

export async function coletarTorneiosItfBeachTennis(): Promise<{
  itens: TorneioNormalizado[];
  detalhes: string;
  permitirZero?: boolean;
}> {
<<<<<<< HEAD
  const minDateD1 = getMinActiveDateISO();
  const url = `https://www.itftennis.com/tennis/api/TournamentApi/GetCalendar?circuitCode=BT&take=250&dateFrom=${minDateD1}`;
=======
  const hoje = getTodayISO();
  // Diagnóstico 20/12/2026: a ITF migrou para world.tennis e o anti-bot
  // (Incapsula) devolve HTML de desafio para leitura automática nos dois
  // domínios. Tentamos os dois; se ambos bloquearem, é zero monitorado —
  // as etapas brasileiras também chegam via Tênis Integrado/CBT e LetzPlay.
  const urls = [
    `https://www.world.tennis/tennis/api/TournamentApi/GetCalendar?circuitCode=BT&take=250&dateFrom=${hoje}`,
    `https://www.itftennis.com/tennis/api/TournamentApi/GetCalendar?circuitCode=BT&take=250&dateFrom=${hoje}`,
  ];
>>>>>>> 5cffb14d13fac125349c9f243421eb68ef1571f6

  try {
    let text: string | null = null;
    for (const url of urls) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 12000);
      try {
        const res = await fetch(url, {
          headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
          signal: controller.signal,
        });
        if (!res.ok) continue;
        const body = await res.text();
        if (body.trim().startsWith('<')) continue;
        text = body;
        break;
      } catch {
        // tenta o próximo domínio
      } finally {
        clearTimeout(timer);
      }
    }
    if (!text) {
      return {
        itens: [],
        permitirZero: true,
        detalhes:
          'ITF Beach Tennis: API pública bloqueada pelo anti-bot nos domínios world.tennis/itftennis.com hoje; ' +
          'etapas brasileiras seguem entrando via Tênis Integrado/CBT e LetzPlay. Monitorado diariamente.',
      };
    }

    const json = JSON.parse(text) as { items?: ItfItem[] };
    const items = json.items ?? [];
    const itens: TorneioNormalizado[] = [];

    for (const ev of items) {
      const isBrasil =
        ev.hostNationCode === 'BRA' ||
        normalizarTextoComparacao(ev.hostNation || '') === 'brazil';
      if (!isBrasil || !ev.tournamentName || !ev.dates) continue;

      const datas = parseItfDates(ev.dates);
      if (!datas || !isTorneioVigenteD1(datas.inicio, datas.fim, minDateD1)) continue;

      const cidade = (ev.location || 'Brasil').trim();
      const estado = inferirUfCidadeBrasil(cidade);
      const categoria = (ev.category || 'ITF BT').trim();
      const premiacao =
        ev.prizeMoney && ev.prizeMoney !== '$0'
          ? `Premiação ITF ${ev.prizeMoney} (${categoria})`
          : `Etapa Oficial ITF Beach Tennis Tour (${categoria})`;
      const link = ev.tournamentLink
        ? `https://www.itftennis.com${ev.tournamentLink}`
        : 'https://www.itftennis.com/en/tournament-calendar/beach-tennis-tour-calendar/';
      const keyId = ev.tournamentKey || ev.tournamentLink || `${ev.tournamentName}-${datas.inicio}`;

      itens.push({
        external_key: gerarExternalKey('itf-bt', keyId),
        titulo: `${ev.tournamentName} (ITF Beach Tennis)`,
        esporte: 'Beach Tennis',
        data_inicio: datas.inicio,
        data_fim: datas.fim,
        prazo_inscricao: datas.inicio,
        cidade,
        estado,
        local_nome: `ITF Beach Tennis Tour · ${cidade}`,
        endereco: null,
        categorias: [categoria, 'Pro', 'Open'],
        modalidades: ['Dupla Masculina', 'Dupla Feminina'],
        plataforma_origem: 'ITF / CBT',
        link_inscricao: link,
        valor_inscricao: null,
        premiacao,
        descricao: `Etapa oficial do circuito mundial ITF Beach Tennis Tour realizada no Brasil (${cidade} - ${estado}).`,
        imagem_url: null,
      });
    }

    return {
      itens,
      detalhes: `${items.length} etapas mundiais analisadas; ${itens.length} torneios oficiais ITF Beach Tennis no Brasil extraídos.`,
    };
  } catch (err) {
    return {
      itens: [],
      detalhes: err instanceof Error ? err.message : 'Falha ao consultar ITF.',
    };
  }
}
