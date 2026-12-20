import {
  extrairCidadeUfDeTexto,
  gerarExternalKey,
  getMinActiveDateISO,
  getTodayISO,
  isTorneioVigenteD1,
  stripHtml,
  temLocalizacaoEData,
} from '../normalizer.js';
import type { EsporteSync, TorneioNormalizado } from '../types.js';

// Monitores honestos de fontes sem torneio brasileiro aberto enumerável hoje
// (verificado em 20/12/2026). Rodam no cron diário e nunca inventam dado:
// localização e data são vitais — torneio só entra com cidade/UF real, data
// futura e sinal de inscrição aberta na própria página pública permitida.
const USER_AGENT =
  'Mozilla/5.0 (compatible; HubDasRaquetesBot/1.0; +https://github.com/aleboica/hubdasraquetes)';

async function fetchTexto(url: string, timeoutMs = 9000): Promise<{ status: number; texto: string }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      headers: { 'User-Agent': USER_AGENT, Accept: 'text/html' },
      signal: controller.signal,
    });
    return { status: res.status, texto: res.ok ? await res.text() : '' };
  } catch {
    return { status: 0, texto: '' };
  } finally {
    clearTimeout(timer);
  }
}

// Playtomic: robots veda /api, /search, /activities/* e /tournaments/*;
// a lista pública por clube é permitida. Único clube brasileiro confirmado
// (Academia Santo Padel Nacional, São Paulo/SP) estava sem torneios em
// 20/12/2026 ("Nenhum resultado" na lista) e não há enumeração pública de
// clubes do Brasil. A cidade/UF/arena do clube são do cadastro verificado
// abaixo; se a página do clube expuser endereço/cidade, ela prevalece.
// Torneio listado só entra se o card da lista trouxer título, data futura e
// sinal de inscrição aberta — o detalhe é vedado no robots e não é lido.
export interface ClubePlaytomic {
  slug: string;
  nome: string;
  cidade: string;
  uf: string;
  esporte: EsporteSync;
}

const PLAYTOMIC_CLUBES_BR: ClubePlaytomic[] = [
  {
    slug: 'academia-santo-padel-nacional',
    nome: 'Academia Santo Padel Nacional',
    cidade: 'São Paulo',
    uf: 'SP',
    esporte: 'Padel',
  },
];

const MESES_PT: Record<string, number> = {
  jan: 1, fev: 2, mar: 3, abr: 4, mai: 5, jun: 6,
  jul: 7, ago: 8, set: 9, out: 10, nov: 11, dez: 12,
  janeiro: 1, fevereiro: 2, 'março': 3, marco: 3, abril: 4, maio: 5, junho: 6,
  julho: 7, agosto: 8, setembro: 9, outubro: 10, novembro: 11, dezembro: 12,
};

function dataPtValida(ano: number, mes: number, dia: number): string | null {
  const d = new Date(Date.UTC(ano, mes - 1, dia));
  if (d.getUTCFullYear() !== ano || d.getUTCMonth() !== mes - 1 || d.getUTCDate() !== dia) return null;
  return `${ano}-${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}`;
}

/** Datas explícitas no card: ISO/datetime, dd/mm/aaaa ou "14 de janeiro de 2027". */
function extrairDatasCard(htmlCard: string, textoCard: string): { inicio: string; fim: string } | null {
  const isos = Array.from(htmlCard.matchAll(/datetime=["'](\d{4}-\d{2}-\d{2})/gi)).map((m) => m[1]);
  if (isos.length > 0) {
    const ordenadas = [...isos].sort();
    return { inicio: ordenadas[0], fim: ordenadas[ordenadas.length - 1] };
  }
  const numericas = Array.from(textoCard.matchAll(/\b(\d{1,2})\/(\d{1,2})\/(\d{4})\b/g))
    .map((m) => dataPtValida(Number(m[3]), Number(m[2]), Number(m[1])))
    .filter((d): d is string => Boolean(d))
    .sort();
  if (numericas.length > 0) return { inicio: numericas[0], fim: numericas[numericas.length - 1] };
  const porExtenso = Array.from(
    textoCard.matchAll(/\b(\d{1,2})(?:\s+de)?\s+(janeiro|fevereiro|mar[çc]o|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro|jan|fev|mar|abr|mai|jun|jul|ago|set|out|nov|dez)\.?(?:\s+de)?\s+(\d{4})\b/gi)
  )
    .map((m) => dataPtValida(Number(m[3]), MESES_PT[m[2].toLowerCase()] ?? 0, Number(m[1])))
    .filter((d): d is string => Boolean(d))
    .sort();
  if (porExtenso.length > 0) return { inicio: porExtenso[0], fim: porExtenso[porExtenso.length - 1] };
  return null;
}

export interface ResultadoPlaytomic {
  itens: TorneioNormalizado[];
  listados: number;
  semSinalAbertoOuData: number;
}

/** Extrai torneios da lista pública do clube (sem ler o detalhe vedado). */
export function extrairTorneiosPlaytomicHtml(
  html: string,
  clube: ClubePlaytomic,
  _hojeISO = getTodayISO(),
  minDateD1 = getMinActiveDateISO()
): ResultadoPlaytomic {
  // Cidade/UF da própria página (JSON-LD/endereço), se expostos, prevalecem
  // sobre o cadastro do clube; arena é o nome do clube.
  const ldCidade = html.match(/"addressLocality"\s*:\s*"([^"]+)"/i)?.[1]?.trim();
  const ldUf = html.match(/"addressRegion"\s*:\s*"([^"]+)"/i)?.[1]?.trim();
  const daPagina = ldCidade && ldUf ? extrairCidadeUfDeTexto(`${ldCidade}, ${ldUf}`) : null;
  const cidade = daPagina?.cidade ?? clube.cidade;
  const estado = daPagina?.estado ?? clube.uf;
  const endereco = html.match(/"streetAddress"\s*:\s*"([^"]+)"/i)?.[1]?.trim() || null;

  const itens: TorneioNormalizado[] = [];
  const vistos = new Set<string>();
  let listados = 0;
  let semSinalAbertoOuData = 0;

  for (const m of html.matchAll(
    /<a[^>]+href="([^"]*\/activities\/tournaments\/([0-9a-f-]{36})[^"]*)"[^>]*>([\s\S]*?)<\/a>/gi
  )) {
    const id = m[2];
    if (vistos.has(id)) continue;
    vistos.add(id);
    listados++;
    const textoCard = stripHtml(m[3]).replace(/\s+/g, ' ').trim();
    const datas = extrairDatasCard(m[3], textoCard);
    const sinalAberto = /inscri[çc][õo]es?\s+abertas?|inscrever|vagas\s+abertas?|aberto/i.test(textoCard);
    // Título: texto do card sem datas e sem o chamado de inscrição.
    const titulo = textoCard
      .replace(/\b\d{1,2}\/\d{1,2}\/\d{4}\b/g, ' ')
      .replace(/\b\d{1,2}(?:\s+de)?\s+(?:janeiro|fevereiro|mar[çc]o|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro|jan|fev|mar|abr|mai|jun|jul|ago|set|out|nov|dez)\.?(?:\s+de)?\s+\d{4}\b/gi, ' ')
      .replace(/inscri[çc][õo]es?\s+abertas?|inscrever-se|vagas\s+abertas?/gi, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (
      !datas ||
      !sinalAberto ||
      titulo.length < 4 ||
      !isTorneioVigenteD1(datas.inicio, datas.fim, minDateD1) ||
      !temLocalizacaoEData({ cidade, estado, data_inicio: datas.inicio })
    ) {
      semSinalAbertoOuData++;
      continue;
    }
    const esporte: EsporteSync = /beach\s*t[êe]nis/i.test(titulo)
      ? 'Beach Tennis'
      : /pickleball/i.test(titulo)
        ? 'Pickleball'
        : /t[êe]nis/i.test(titulo)
          ? 'Tênis'
          : clube.esporte;
    const url = m[1].startsWith('http') ? m[1] : `https://playtomic.com${m[1].startsWith('/') ? '' : '/'}${m[1]}`;
    itens.push({
      external_key: gerarExternalKey('playtomic', id),
      titulo: titulo.slice(0, 140),
      esporte,
      data_inicio: datas.inicio,
      data_fim: datas.fim,
      prazo_inscricao: null, // lista não expõe prazo; nunca inventar
      cidade,
      estado,
      local_nome: clube.nome,
      endereco,
      categorias: [],
      modalidades: [],
      plataforma_origem: 'Playtomic',
      source_platform: 'playtomic',
      source_url: url,
      source_external_id: id,
      ingestion_method: 'url_parser',
      verification_status: 'verified',
      link_inscricao: url,
      valor_inscricao: null,
      premiacao: null,
      descricao: null,
      imagem_url: null,
      campos_explicitos: { estado: true, local_nome: true },
    });
  }
  return { itens, listados, semSinalAbertoOuData };
}

export async function coletarTorneiosPlaytomic(): Promise<{
  itens: TorneioNormalizado[];
  detalhes: string;
  permitirZero?: boolean;
}> {
  const achados: string[] = [];
  const itens: TorneioNormalizado[] = [];
  for (const clube of PLAYTOMIC_CLUBES_BR) {
    const { status, texto } = await fetchTexto(
      `https://playtomic.com/pt/clubs/${clube.slug}/competitions/tournaments`
    );
    if (status === 403 || status === 429) {
      achados.push(`${clube.slug}: bloqueado (HTTP ${status}), leitura interrompida sem insistir`);
      break;
    }
    if (status !== 200) {
      achados.push(`${clube.slug}: HTTP ${status || 'sem resposta'}`);
      continue;
    }
    const resultado = extrairTorneiosPlaytomicHtml(texto, clube);
    itens.push(...resultado.itens);
    achados.push(
      resultado.listados === 0
        ? `${clube.slug} (${clube.cidade}/${clube.uf}): nenhum torneio listado`
        : `${clube.slug} (${clube.cidade}/${clube.uf}): ${resultado.listados} torneio(s) listado(s), ${resultado.itens.length} com data futura e inscrição aberta no card${resultado.semSinalAbertoOuData ? `, ${resultado.semSinalAbertoOuData} sem data/sinal de abertura na lista (detalhe vedado no robots, requer conferência)` : ''}`
    );
  }
  return {
    itens,
    permitirZero: true,
    detalhes: `Monitor Playtomic (clubes brasileiros conhecidos): ${achados.join('; ')}. Sem enumeração pública de clubes do Brasil; novos clubes entram por link compartilhado pela usuária/organizador.`,
  };
}

// SportScore central (sportscore.com.br): Cloudflare responde 403 para tudo,
// inclusive robots/sitemap (verificado em 20/12/2026). O tenant relevante
// (COBRAPA) já é fonte própria do Hub. Monitor registra o bloqueio sem
// tentar contornar; destrava com feed/parceria ou link vindo do aparelho.
// Sem listagem pública enumerável não há cidade/UF/data para extrair —
// nenhum torneio é importado nem inventado a partir daqui.
export async function coletarTorneiosSportScore(): Promise<{
  itens: TorneioNormalizado[];
  detalhes: string;
  permitirZero?: boolean;
}> {
  const { status } = await fetchTexto('https://www.sportscore.com.br/robots.txt');
  return {
    itens: [],
    permitirZero: true,
    detalhes:
      status === 403 || status === 429
        ? `SportScore central segue bloqueado para leitura pública (HTTP ${status} Cloudflare, inclusive robots.txt). Tenant COBRAPA já sincroniza como fonte própria; demais clubes só com feed/parceria ou link de inscrição compartilhado.`
        : `SportScore central respondeu HTTP ${status || 'sem resposta'} ao robots.txt; sem listagem pública enumerável verificada (com cidade/UF e data), nenhum torneio importado nesta rodada.`,
  };
}
