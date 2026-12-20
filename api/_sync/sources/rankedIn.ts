import {
  classificarEsporte,
  gerarExternalKey,
  getMinActiveDateISO,
  isTorneioVigenteD1,
  normalizarDataISO,
  normalizarTextoComparacao,
  normalizarUFEstrita,
} from '../normalizer.js';
import type { EsporteSync, TorneioNormalizado } from '../types.js';

const USER_AGENT =
  'Mozilla/5.0 (compatible; HubDasRaquetesBot/1.0; +https://github.com/aleboica/hubdasraquetes)';

interface RankedInTournament {
  Id?: number;
  Name?: string;
  StartDate?: string;
  EndDate?: string;
  City?: string;
  State?: string;
  Region?: string;
  Address?: { City?: string; State?: string; Region?: string };
  Country?: string;
  CountryShort?: string;
  Sport?: number;
  SportName?: string;
  JoinUrl?: string;
  Url?: string;
}

function mapearEsporteRankedIn(item: RankedInTournament): EsporteSync | null {
  const sportText = normalizarTextoComparacao(`${item.SportName ?? ''} ${item.Name ?? ''}`);
  if (sportText.includes('beach tennis') || sportText.includes('beach tenis')) return 'Beach Tennis';
  if (sportText.includes('pickleball')) return 'Pickleball';
  if (sportText.includes('padel')) return 'Padel';
  if (sportText.includes('tennis') || sportText.includes('tenis')) return 'Tênis';
  return classificarEsporte(item.Name ?? '', item.SportName ?? '');
}

export async function coletarTorneiosRankedIn(): Promise<{
  itens: TorneioNormalizado[];
  detalhes: string;
  permitirZero?: boolean;
}> {
  const minDateD1 = getMinActiveDateISO();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10000);

  try {
    // Endpoint público de listagem da RankedIn (filtrado por país Brasil no código)
    const url =
      'https://api.rankedin.com/v1/Organization/GetPublicTournaments?country=BRA&take=100&skip=0';
    const res = await fetch(url, {
      headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
      signal: controller.signal,
    });

    if (!res.ok) {
      // Endpoint fora do ar (404 em 20/12/2026) é defeito, não zero genuíno:
      // lança para o runner registrar erro/alerta, nunca ok silencioso.
      throw new Error(`RankedIn retornou HTTP ${res.status} na listagem pública; verificar endpoint.`);
    }

    const data = (await res.json()) as { Payload?: RankedInTournament[]; Items?: RankedInTournament[] } | RankedInTournament[];
    const lista = Array.isArray(data)
      ? data
      : Array.isArray(data.Payload)
        ? data.Payload
        : Array.isArray(data.Items)
          ? data.Items
          : [];

    const itens: TorneioNormalizado[] = [];
    for (const ev of lista) {
      if (!ev.Id || !ev.Name) continue;
      const pais = normalizarTextoComparacao(`${ev.Country ?? ''} ${ev.CountryShort ?? ''}`);
      if (pais && !pais.includes('bra') && !pais.includes('brasil') && !pais.includes('brazil')) {
        continue;
      }

      const esporte = mapearEsporteRankedIn(ev);
      if (!esporte) continue;

      const dataInicio = normalizarDataISO(ev.StartDate);
      if (!dataInicio) continue;
      const dataFim = normalizarDataISO(ev.EndDate) ?? dataInicio;
      if (!isTorneioVigenteD1(dataInicio, dataFim, minDateD1)) continue;

      const cidade = (ev.City || ev.Address?.City || '').trim();
      const estado =
        normalizarUFEstrita(ev.State ?? '') ??
        normalizarUFEstrita(ev.Region ?? '') ??
        normalizarUFEstrita(ev.Address?.State ?? '') ??
        normalizarUFEstrita(ev.Address?.Region ?? '');
      // Sem cidade/UF informados pela API, não entra (nada de São Paulo/SP padrão).
      if (!cidade || !estado) continue;
      const link =
        ev.JoinUrl ||
        ev.Url ||
        `https://www.rankedin.com/en/tournament/${ev.Id}`;
      const fullLink = link.startsWith('http') ? link : `https://www.rankedin.com${link}`;

      itens.push({
        external_key: gerarExternalKey('rankedin', String(ev.Id)),
        titulo: ev.Name.trim().slice(0, 140),
        esporte,
        data_inicio: dataInicio,
        data_fim: dataFim,
        prazo_inscricao: null,
        cidade,
        estado,
        local_nome: '',
        endereco: null,
        categorias: [],
        modalidades: [],
        plataforma_origem: 'RankedIn',
        source_platform: 'rankedin',
        source_url: fullLink,
        source_external_id: String(ev.Id),
        ingestion_method: 'api_feed',
        verification_status: 'verified',
        link_inscricao: fullLink,
        valor_inscricao: null,
        premiacao: null,
        descricao: null,
        imagem_url: null,
      });
    }

    return {
      itens,
      permitirZero: true,
      detalhes: `${lista.length} eventos públicos analisados na RankedIn; ${itens.length} torneios D+1 no Brasil extraídos.`,
    };
  } catch (err) {
    throw err instanceof Error ? err : new Error('Falha ao consultar RankedIn.');
  } finally {
    clearTimeout(timer);
  }
}
