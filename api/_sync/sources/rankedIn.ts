import {
  cidadeRealValida,
  classificarEsporte,
  extrairCidadeUfDeTexto,
  gerarExternalKey,
  getMinActiveDateISO,
  isTorneioVigenteD1,
  normalizarDataISO,
  normalizarTextoComparacao,
  normalizarUFEstrita,
  normalizarUrlSegura,
  temLocalizacaoEData,
} from '../normalizer.js';
import type { EsporteSync, TorneioNormalizado } from '../types.js';

const USER_AGENT =
  'Mozilla/5.0 (compatible; HubDasRaquetesBot/1.0; +https://github.com/aleboica/hubdasraquetes)';

/**
 * A API pública da RankedIn já respondeu em formatos variados (PascalCase,
 * camelCase, local aninhado em Venue/Club/Organization, endereço como texto).
 * Todos os campos abaixo são lidos como evidência; nenhum é presumido.
 */
export interface RankedInTournament {
  Id?: number | string;
  id?: number | string;
  Name?: string;
  name?: string;
  Title?: string;
  StartDate?: string;
  startDate?: string;
  DateFrom?: string;
  BeginDate?: string;
  EndDate?: string;
  endDate?: string;
  DateTo?: string;
  RegistrationDeadline?: string;
  EntryDeadline?: string;
  Deadline?: string;
  City?: string;
  city?: string;
  CityName?: string;
  State?: string;
  state?: string;
  StateCode?: string;
  Region?: string;
  RegionName?: string;
  Location?: string;
  location?: string;
  VenueName?: string;
  Address?: string | RankedInEndereco;
  address?: string | RankedInEndereco;
  Venue?: RankedInLocal;
  Club?: RankedInLocal;
  Organization?: RankedInLocal;
  Country?: string;
  CountryShort?: string;
  CountryCode?: string;
  Sport?: number;
  SportName?: string;
  sportName?: string;
  Categories?: (string | { Name?: string })[];
  ImageUrl?: string;
  JoinUrl?: string;
  Url?: string;
  url?: string;
}

interface RankedInEndereco {
  City?: string;
  city?: string;
  State?: string;
  Region?: string;
  Street?: string;
  AddressLine?: string;
}

interface RankedInLocal {
  Name?: string;
  City?: string;
  city?: string;
  State?: string;
  Region?: string;
  Address?: string | RankedInEndereco;
}

function texto(...valores: (string | undefined | null)[]): string {
  for (const v of valores) {
    if (typeof v === 'string' && v.trim()) return v.trim();
  }
  return '';
}

function mapearEsporteRankedIn(item: RankedInTournament, titulo: string): EsporteSync | null {
  const sportText = normalizarTextoComparacao(
    `${item.SportName ?? item.sportName ?? ''} ${titulo}`
  );
  if (sportText.includes('beach tennis') || sportText.includes('beach tenis')) return 'Beach Tennis';
  if (sportText.includes('pickleball')) return 'Pickleball';
  if (sportText.includes('padel')) return 'Padel';
  if (sportText.includes('tennis') || sportText.includes('tenis')) return 'Tênis';
  return classificarEsporte(titulo, item.SportName ?? item.sportName ?? '');
}

interface LocalRankedIn {
  cidade: string;
  estado: string;
  arena: string;
  endereco: string | null;
}

/**
 * Procura cidade/UF em todos os campos de localização que a API pode trazer:
 * City/State diretos, endereço aninhado, Venue/Club/Organization e texto
 * livre de Location/Address ("Arena X, Cidade - UF"). Sem evidência, null.
 */
function extrairLocalRankedIn(ev: RankedInTournament): LocalRankedIn | null {
  const enderecos: (string | RankedInEndereco | undefined)[] = [
    ev.Address,
    ev.address,
    ev.Venue?.Address,
    ev.Club?.Address,
    ev.Organization?.Address,
  ];
  const arena = texto(ev.VenueName, ev.Venue?.Name, ev.Club?.Name, ev.Organization?.Name);

  const cidadesCandidatas = [
    texto(ev.City, ev.city, ev.CityName),
    ...enderecos.map((e) => (typeof e === 'object' ? texto(e.City, e.city) : '')),
    texto(ev.Venue?.City, ev.Venue?.city, ev.Club?.City, ev.Club?.city, ev.Organization?.City),
  ].filter(Boolean);

  const ufsCandidatas = [
    ev.State, ev.state, ev.StateCode, ev.Region, ev.RegionName,
    ...enderecos.flatMap((e) => (typeof e === 'object' ? [e.State, e.Region] : [])),
    ev.Venue?.State, ev.Venue?.Region, ev.Club?.State, ev.Club?.Region, ev.Organization?.State,
  ]
    .map((v) => normalizarUFEstrita(v ?? ''))
    .filter((v): v is string => Boolean(v));

  const enderecoTexto = texto(
    ...enderecos.map((e) =>
      typeof e === 'string' ? e : texto(e?.Street, e?.AddressLine)
    )
  );

  // 1) Cidade e UF em campos próprios (a UF pode vir como nome do estado).
  const cidadeCampo = cidadesCandidatas.find((c) => cidadeRealValida(c)) ?? '';
  if (cidadeCampo && ufsCandidatas.length > 0) {
    // Campo de cidade às vezes traz "Cidade - UF" junto: separa sem inventar.
    const junto = extrairCidadeUfDeTexto(cidadeCampo);
    return {
      cidade: junto ? junto.cidade : cidadeCampo,
      estado: junto ? junto.estado : ufsCandidatas[0],
      arena,
      endereco: enderecoTexto || null,
    };
  }

  // 2) Texto livre: Location, Address como string, ou a própria cidade com UF.
  for (const fonte of [ev.Location, ev.location, ...enderecos.filter((e) => typeof e === 'string'), cidadeCampo]) {
    const achado = extrairCidadeUfDeTexto(fonte ?? '');
    if (achado) {
      return { ...achado, arena, endereco: enderecoTexto || null };
    }
  }

  // 3) Cidade em campo próprio + UF só no texto livre (ou vice-versa).
  if (cidadeCampo) {
    const deTexto = extrairCidadeUfDeTexto(texto(ev.Location, ev.location));
    if (deTexto) return { cidade: cidadeCampo, estado: deTexto.estado, arena, endereco: enderecoTexto || null };
  }
  return null;
}

export function parseRankedInTorneios(
  lista: RankedInTournament[],
  minDateD1: string
): TorneioNormalizado[] {
  const itens: TorneioNormalizado[] = [];

  for (const ev of lista) {
    const id = ev.Id ?? ev.id;
    const titulo = texto(ev.Name, ev.name, ev.Title);
    if (id === undefined || id === null || id === '' || !titulo) continue;

    const pais = normalizarTextoComparacao(
      `${ev.Country ?? ''} ${ev.CountryShort ?? ''} ${ev.CountryCode ?? ''}`
    ).trim();
    const paisEstrangeiro =
      pais.length > 0 && !/\b(bra|brasil|brazil|br)\b/.test(pais);

    const esporte = mapearEsporteRankedIn(ev, titulo);
    if (!esporte) continue;

    const dataInicio = normalizarDataISO(
      texto(ev.StartDate, ev.startDate, ev.DateFrom, ev.BeginDate) || null
    );
    if (!dataInicio) continue;
    const dataFim =
      normalizarDataISO(texto(ev.EndDate, ev.endDate, ev.DateTo) || null) ?? dataInicio;
    if (!isTorneioVigenteD1(dataInicio, dataFim, minDateD1)) continue;

    const local = extrairLocalRankedIn(ev);
    // Sem cidade/UF evidenciados em nenhum campo, não entra. País estrangeiro
    // explícito também não entra, mesmo se houver texto parecido com UF.
    if (!local || paisEstrangeiro) continue;
    if (!temLocalizacaoEData({ cidade: local.cidade, estado: local.estado, data_inicio: dataInicio })) {
      continue;
    }

    const linkBruto = texto(ev.JoinUrl, ev.Url, ev.url) || `https://www.rankedin.com/en/tournament/${id}`;
    const fullLink = linkBruto.startsWith('http')
      ? linkBruto
      : `https://www.rankedin.com${linkBruto.startsWith('/') ? '' : '/'}${linkBruto}`;

    const categorias = Array.isArray(ev.Categories)
      ? ev.Categories
          .map((c) => (typeof c === 'string' ? c : c?.Name ?? '').trim())
          .filter(Boolean)
          .slice(0, 12)
      : [];

    itens.push({
      external_key: gerarExternalKey('rankedin', String(id)),
      titulo: titulo.slice(0, 140),
      esporte,
      data_inicio: dataInicio,
      data_fim: dataFim,
      // Prazo só quando a API informa um campo de prazo explícito.
      prazo_inscricao: normalizarDataISO(
        texto(ev.RegistrationDeadline, ev.EntryDeadline, ev.Deadline) || null
      ),
      cidade: local.cidade,
      estado: local.estado,
      local_nome: local.arena,
      endereco: local.endereco,
      categorias,
      modalidades: [],
      plataforma_origem: 'RankedIn',
      source_platform: 'rankedin',
      source_url: fullLink,
      source_external_id: String(id),
      ingestion_method: 'api_feed',
      verification_status: 'verified',
      link_inscricao: fullLink,
      valor_inscricao: null,
      premiacao: null,
      descricao: null,
      imagem_url: normalizarUrlSegura(ev.ImageUrl),
    });
  }

  return itens;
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
    // Endpoint público de listagem da RankedIn (filtrado por país Brasil no código).
    // Em 2026-12-20 respondeu HTTP 404: a API pública atual exige chave por
    // organização, então a fonte gera zero até haver acesso autorizado.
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

    const data = (await res.json()) as
      | { Payload?: RankedInTournament[]; Items?: RankedInTournament[]; payload?: RankedInTournament[]; items?: RankedInTournament[] }
      | RankedInTournament[];
    const lista = Array.isArray(data)
      ? data
      : Array.isArray(data.Payload)
        ? data.Payload
        : Array.isArray(data.Items)
          ? data.Items
          : Array.isArray(data.payload)
            ? data.payload
            : Array.isArray(data.items)
              ? data.items
              : [];

    const itens = parseRankedInTorneios(lista, minDateD1);

    return {
      itens,
      permitirZero: true,
      detalhes: `${lista.length} eventos públicos analisados na RankedIn; ${itens.length} torneios D+1 no Brasil com localização e data extraídos.`,
    };
  } catch (err) {
    throw err instanceof Error ? err : new Error('Falha ao consultar RankedIn.');
  } finally {
    clearTimeout(timer);
  }
}
