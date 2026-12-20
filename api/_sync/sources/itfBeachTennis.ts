import {
  cidadeRealValida,
  extrairCidadeUfDeTexto,
  gerarExternalKey,
  getMinActiveDateISO,
  isTorneioVigenteD1,
  normalizarDataISO,
  normalizarTextoComparacao,
  normalizarUFEstrita,
  temLocalizacaoEData,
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

/**
 * Cidade brasileira citada literalmente (location ou nome do torneio) ->
 * UF daquela cidade. Cidade fora desta lista e sem UF escrita no payload
 * NÃO entra como "SP": o torneio é descartado até a fonte dizer onde é.
 */
const CIDADE_UF_ITF: Record<string, string> = {
  'sao paulo': 'SP',
  campinas: 'SP',
  santos: 'SP',
  guaruja: 'SP',
  valinhos: 'SP',
  'ribeirao preto': 'SP',
  jundiai: 'SP',
  sorocaba: 'SP',
  indaiatuba: 'SP',
  ubatuba: 'SP',
  ilhabela: 'SP',
  'sao sebastiao': 'SP',
  bertioga: 'SP',
  'praia grande': 'SP',
  'sao jose do rio preto': 'SP',
  araraquara: 'SP',
  bauru: 'SP',
  piracicaba: 'SP',
  americana: 'SP',
  niteroi: 'RJ',
  'rio de janeiro': 'RJ',
  buzios: 'RJ',
  saquarema: 'RJ',
  'cabo frio': 'RJ',
  'xangri-la': 'RS',
  atlantida: 'RS',
  torres: 'RS',
  'capao da canoa': 'RS',
  'porto alegre': 'RS',
  gramado: 'RS',
  florianopolis: 'SC',
  'balneario camboriu': 'SC',
  'praia do rosa': 'SC',
  garopaba: 'SC',
  imbituba: 'SC',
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
  guarapari: 'ES',
  brasilia: 'DF',
  goiania: 'GO',
  cuiaba: 'MT',
  'campo grande': 'MS',
  dourados: 'MS',
  'ponta pora': 'MS',
  manaus: 'AM',
  belem: 'PA',
  'sao luis': 'MA',
  teresina: 'PI',
  palmas: 'TO',
  'porto velho': 'RO',
  'rio branco': 'AC',
  macapa: 'AP',
  'boa vista': 'RR',
};

export interface ItfItem {
  tournamentKey?: string;
  tournamentName?: string;
  dates?: string;
  location?: string;
  hostNation?: string;
  hostNationCode?: string;
  category?: string;
  prizeMoney?: string;
  tournamentLink?: string;
  // Campos que a API pode trazer e hoje eram ignorados:
  city?: string;
  venue?: string;
  venueName?: string;
  address?: string;
  state?: string;
  region?: string;
  startDate?: string;
  endDate?: string;
  [key: string]: unknown;
}

export function parseItfDates(raw: string): { inicio: string; fim: string } | null {
  // "18 Dec to 20 Dec 2026" / "28 Dec 2026 to 02 Jan 2027"
  const m = raw.match(
    /(\d{1,2})\s+([A-Za-z]{3})(?:\s+(\d{4}))?\s+to\s+(\d{1,2})\s+([A-Za-z]{3})\s+(\d{4})/i
  );
  if (m) {
    const mon1 = MONTHS_EN[m[2].toLowerCase()];
    const mon2 = MONTHS_EN[m[5].toLowerCase()];
    if (!mon1 || !mon2) return null;
    const y2 = Number(m[6]);
    const y1 = m[3] ? Number(m[3]) : Number(mon1) > Number(mon2) ? y2 - 1 : y2;
    return {
      inicio: `${y1}-${mon1}-${m[1].padStart(2, '0')}`,
      fim: `${y2}-${mon2}-${m[4].padStart(2, '0')}`,
    };
  }
  // "18-20 Dec 2026"
  const sameMonth = raw.match(/(\d{1,2})\s*[-–]\s*(\d{1,2})\s+([A-Za-z]{3})\s+(\d{4})/i);
  if (sameMonth) {
    const mon = MONTHS_EN[sameMonth[3].toLowerCase()];
    if (!mon) return null;
    return {
      inicio: `${sameMonth[4]}-${mon}-${sameMonth[1].padStart(2, '0')}`,
      fim: `${sameMonth[4]}-${mon}-${sameMonth[2].padStart(2, '0')}`,
    };
  }
  // "18 Dec 2026" (dia único)
  const single = raw.match(/(\d{1,2})\s+([A-Za-z]{3})\s+(\d{4})/i);
  if (single) {
    const mon = MONTHS_EN[single[2].toLowerCase()];
    if (!mon) return null;
    const iso = `${single[3]}-${mon}-${single[1].padStart(2, '0')}`;
    return { inicio: iso, fim: iso };
  }
  return null;
}

function ufDeCidadeConhecida(cidade: string): string | null {
  const norm = normalizarTextoComparacao(cidade).trim();
  if (CIDADE_UF_ITF[norm]) return CIDADE_UF_ITF[norm];
  const chaves = Object.keys(CIDADE_UF_ITF).sort((a, b) => b.length - a.length);
  for (const chave of chaves) {
    if (new RegExp(`(^|[^a-z0-9])${chave.replace(/-/g, '\\-')}([^a-z0-9]|$)`).test(norm)) {
      return CIDADE_UF_ITF[chave];
    }
  }
  return null;
}

/**
 * Localização de um item ITF, procurando em todos os campos do payload:
 * location/city/venue/address/state/region e o próprio nome do torneio
 * ("BT50 Campinas", "Santos - SP"). Formatos aceitos: "Cidade - UF",
 * "Cidade/UF", "Cidade, UF", "Cidade, Brazil" (UF pela cidade conhecida)
 * e cidade conhecida citada no nome. Sem cidade real + UF: null.
 */
export function extrairLocalizacaoItf(
  ev: ItfItem
): { cidade: string; estado: string; arena: string | null } | null {
  const arena =
    (typeof ev.venueName === 'string' && ev.venueName.trim()) ||
    (typeof ev.venue === 'string' && ev.venue.trim()) ||
    null;

  const candidatos = [ev.location, ev.city, ev.address, ev.venue, ev.venueName]
    .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
    .map((v) => v.trim());

  for (const candidato of candidatos) {
    const explicito = extrairCidadeUfDeTexto(candidato);
    if (explicito && cidadeRealValida(explicito.cidade)) {
      return { ...explicito, arena };
    }
    // "Cidade, Brazil" / "Cidade, Brasil" / só "Cidade"
    const cidade = candidato
      .split(',')
      .map((s) => s.trim())
      .filter((s) => s && !/^(brazil|brasil)$/i.test(s))[0];
    if (cidade && cidadeRealValida(cidade)) {
      const ufEscrita = normalizarUFEstrita(ev.state) ?? normalizarUFEstrita(ev.region);
      const uf = ufEscrita ?? ufDeCidadeConhecida(cidade);
      if (uf) return { cidade, estado: uf, arena };
    }
  }

  // Qualquer outro campo string do payload com "Cidade - UF" escrito.
  for (const valor of Object.values(ev)) {
    if (typeof valor !== 'string') continue;
    const explicito = extrairCidadeUfDeTexto(valor);
    if (explicito && cidadeRealValida(explicito.cidade)) {
      return { ...explicito, arena };
    }
  }

  // Cidade conhecida citada no nome do torneio.
  if (ev.tournamentName) {
    const uf = ufDeCidadeConhecida(ev.tournamentName);
    if (uf) {
      const normNome = normalizarTextoComparacao(ev.tournamentName);
      const chave = Object.keys(CIDADE_UF_ITF)
        .sort((a, b) => b.length - a.length)
        .find((k) => CIDADE_UF_ITF[k] === uf && normNome.includes(k));
      if (chave) {
        const cidade = chave.replace(/\b\w/g, (c) => c.toUpperCase());
        return { cidade, estado: uf, arena };
      }
    }
  }

  return null;
}

export function parseItensItfBeachTennis(
  items: ItfItem[],
  minDateD1: string
): TorneioNormalizado[] {
  const itens: TorneioNormalizado[] = [];

  for (const ev of items) {
    const nacao = normalizarTextoComparacao(ev.hostNation || '');
    const isBrasil =
      ev.hostNationCode === 'BRA' || nacao === 'brazil' || nacao === 'brasil';
    if (!isBrasil || !ev.tournamentName) continue;

    const datas =
      (ev.dates ? parseItfDates(ev.dates) : null) ??
      (() => {
        const inicio = normalizarDataISO(ev.startDate);
        if (!inicio) return null;
        const fim = normalizarDataISO(ev.endDate) ?? inicio;
        return { inicio, fim: fim >= inicio ? fim : inicio };
      })();
    if (!datas || !isTorneioVigenteD1(datas.inicio, datas.fim, minDateD1)) continue;

    const local = extrairLocalizacaoItf(ev);
    if (!local) continue;
    if (
      !temLocalizacaoEData({
        cidade: local.cidade,
        estado: local.estado,
        data_inicio: datas.inicio,
      })
    ) {
      continue;
    }

    const categoria = (ev.category || '').trim();
    const premiacao =
      ev.prizeMoney && ev.prizeMoney !== '$0'
        ? `Premiação ITF ${ev.prizeMoney}${categoria ? ` (${categoria})` : ''}`
        : categoria
          ? `Etapa Oficial ITF Beach Tennis Tour (${categoria})`
          : 'Etapa Oficial ITF Beach Tennis Tour';
    const link = ev.tournamentLink
      ? ev.tournamentLink.startsWith('http')
        ? ev.tournamentLink
        : `https://www.itftennis.com${ev.tournamentLink}`
      : 'https://www.itftennis.com/en/tournament-calendar/beach-tennis-tour-calendar/';
    const keyId = ev.tournamentKey || ev.tournamentLink || `${ev.tournamentName}-${datas.inicio}`;

    itens.push({
      external_key: gerarExternalKey('itf-bt', keyId),
      titulo: `${ev.tournamentName} (ITF Beach Tennis)`,
      esporte: 'Beach Tennis',
      data_inicio: datas.inicio,
      data_fim: datas.fim,
      // A API de calendário não publica prazo de inscrição; sem inventar.
      prazo_inscricao: null,
      cidade: local.cidade,
      estado: local.estado,
      local_nome: local.arena ?? `ITF Beach Tennis Tour · ${local.cidade}`,
      endereco: typeof ev.address === 'string' && ev.address.trim() ? ev.address.trim() : null,
      categorias: categoria ? [categoria] : [],
      modalidades: [],
      plataforma_origem: 'ITF / CBT',
      link_inscricao: link,
      valor_inscricao: null,
      premiacao,
      descricao: `Etapa oficial do circuito mundial ITF Beach Tennis Tour realizada no Brasil (${local.cidade} - ${local.estado}).`,
      imagem_url: null,
    });
  }

  return itens;
}

export async function coletarTorneiosItfBeachTennis(): Promise<{
  itens: TorneioNormalizado[];
  detalhes: string;
  permitirZero?: boolean;
}> {
  const minDateD1 = getMinActiveDateISO();
  const urls = [
    `https://www.world.tennis/tennis/api/TournamentApi/GetCalendar?circuitCode=BT&take=250&dateFrom=${minDateD1}`,
    `https://www.itftennis.com/tennis/api/TournamentApi/GetCalendar?circuitCode=BT&take=250&dateFrom=${minDateD1}`,
  ];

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
    const itens = parseItensItfBeachTennis(items, minDateD1);

    return {
      itens,
      detalhes: `${items.length} etapas mundiais analisadas; ${itens.length} torneios oficiais ITF Beach Tennis no Brasil com localização e data extraídos.`,
    };
  } catch (err) {
    return {
      itens: [],
      detalhes: err instanceof Error ? err.message : 'Falha ao consultar ITF.',
    };
  }
}
