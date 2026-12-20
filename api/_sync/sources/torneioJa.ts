import {
  cidadeRealValida,
  classificarEsporte,
  extrairCategorias,
  extrairCidadeUfDeTexto,
  extrairModalidades,
  gerarExternalKey,
  getMinActiveDateISO,
  isTorneioVigenteD1,
  normalizarDataISO,
  normalizarTextoComparacao,
  normalizarUFEstrita,
  normalizarUrlSegura,
  stripHtml,
  temLocalizacaoEData,
} from '../normalizer.js';
import type { TorneioNormalizado } from '../types.js';

const USER_AGENT =
  'Mozilla/5.0 (compatible; HubDasRaquetesBot/1.0; +https://github.com/aleboica/hubdasraquetes)';

function decodificarEntidades(html: string): string {
  return html
    .replace(/&ordf;/gi, 'ª')
    .replace(/&ordm;/gi, 'º')
    .replace(/&ccedil;/gi, 'ç')
    .replace(/&atilde;/gi, 'ã')
    .replace(/&otilde;/gi, 'õ')
    .replace(/&eacute;/gi, 'é')
    .replace(/&iacute;/gi, 'í')
    .replace(/&aacute;/gi, 'á')
    .replace(/&ocirc;/gi, 'ô')
    .replace(/&ecirc;/gi, 'ê')
    .replace(/&agrave;/gi, 'à')
    .replace(/&uuml;/gi, 'ü')
    .replace(/&nbsp;/gi, ' ');
}

export interface LocalTorneioJa {
  cidade: string;
  estado: string;
  arena: string | null;
  endereco: string | null;
}

const PALAVRAS_ARENA =
  /\b(arena|clube|club|quadra|quadras|complexo|centro|ginasio|estadio|beach|praia|resort|hotel|parque)\b/;
const PALAVRAS_ENDERECO =
  /\b(rua|avenida|av\.|rodovia|estrada|alameda|travessa|bairro|n[°ºo]\s*\d|km\s*\d)/;

/**
 * O campo "Local:" do TorneioJá mistura cidade, arena e endereço:
 * - "Barra Velha - SC"
 * - "Indaial/SC - Arena Winner - Rua Dr. Blumenau, n° 1707, bairro do Sol - Indaial - SC"
 * - "Laguna - Itapiruba Praia Sul - SC"  (cidade - bairro/praia - UF)
 * - "Arena Winner - Indaial - SC"        (arena - cidade - UF)
 * A UF real é o último segmento; a cidade é o primeiro segmento que não é
 * arena/endereço. Sem UF escrita, retorna null (nada de SC de reserva).
 */
export function extrairLocalTorneioJa(localRaw: string | null | undefined): LocalTorneioJa | null {
  if (!localRaw) return null;
  const limpo = stripHtml(decodificarEntidades(localRaw)).replace(/\s+/g, ' ').trim();
  if (!limpo) return null;

  const segmentos = limpo
    .split(/\s+-\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
  if (segmentos.length === 0) return null;

  let estado: string | null = null;
  let resto = segmentos;
  const ultimo = segmentos[segmentos.length - 1];
  const ufUltimo = normalizarUFEstrita(ultimo);
  if (ufUltimo && segmentos.length > 1) {
    estado = ufUltimo;
    resto = segmentos.slice(0, -1);
  }

  // Primeiro segmento pode vir como "Cidade/UF".
  let cidade: string | null = null;
  const primeiro = resto[0] ?? '';
  if (primeiro.includes('/')) {
    const [cidadeParte, ufParte] = primeiro.split('/').map((s) => s.trim());
    const uf = normalizarUFEstrita(ufParte);
    if (uf && cidadeRealValida(cidadeParte)) {
      cidade = cidadeParte;
      estado = estado ?? uf;
      resto = resto.slice(1);
    }
  }

  if (!cidade) {
    const normPrimeiro = normalizarTextoComparacao(primeiro);
    if (resto.length > 1 && PALAVRAS_ARENA.test(normPrimeiro) && !PALAVRAS_ENDERECO.test(normPrimeiro)) {
      // "Arena X - Cidade - UF": cidade é o último segmento restante.
      const candidato = resto[resto.length - 1];
      if (cidadeRealValida(candidato) && !PALAVRAS_ENDERECO.test(normalizarTextoComparacao(candidato))) {
        cidade = candidato;
        resto = resto.slice(0, -1);
      }
    }
    if (!cidade && cidadeRealValida(primeiro) && !PALAVRAS_ENDERECO.test(normPrimeiro)) {
      cidade = primeiro;
      resto = resto.slice(1);
    }
  }

  if (!cidade || !estado) return null;

  // Segmentos restantes: arena e/ou endereço (descarta repetição da cidade).
  const arenaPartes: string[] = [];
  const enderecoPartes: string[] = [];
  for (const seg of resto) {
    if (normalizarTextoComparacao(seg) === normalizarTextoComparacao(cidade)) continue;
    if (PALAVRAS_ENDERECO.test(normalizarTextoComparacao(seg))) enderecoPartes.push(seg);
    else arenaPartes.push(seg);
  }

  return {
    cidade,
    estado,
    arena: arenaPartes.length > 0 ? arenaPartes.join(' - ') : null,
    endereco: enderecoPartes.length > 0 ? enderecoPartes.join(', ') : null,
  };
}

/** UF escrita junto da cidade conhecida num texto ("EM INDAIAL-SC", "Garopaba/sc"). */
function ufParaCidadeEmTexto(cidade: string, texto: string): string | null {
  const normCidade = normalizarTextoComparacao(cidade).trim();
  const normTexto = normalizarTextoComparacao(texto);
  const escapada = normCidade.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const m = normTexto.match(new RegExp(`${escapada}\\s*[-/]\\s*([a-z]{2})\\b`));
  return m ? normalizarUFEstrita(m[1]) : null;
}

interface CamposTorneioJa {
  id: string;
  link: string;
  titulo: string;
  localRaw: string;
  observacoes: string;
  dataInicio: string | null;
  dataFim: string | null;
  prazo: string | null;
  situacao: string;
  imagemUrl: string | null;
}

function montarTorneioJa(campos: CamposTorneioJa, minDateD1: string): TorneioNormalizado | null {
  const { titulo, dataInicio } = campos;
  if (!titulo || titulo.replace(/[.\-\s]/g, '').length < 3) return null;
  if (!dataInicio) return null;
  const dataFim = campos.dataFim && campos.dataFim >= dataInicio ? campos.dataFim : dataInicio;
  if (!isTorneioVigenteD1(dataInicio, dataFim, minDateD1)) return null;

  // 1) Campo Local estruturado. 2) "Cidade - UF" no título/observações.
  // 3) Cidade do Local + UF escrita junto dela no título/observações.
  let local = extrairLocalTorneioJa(campos.localRaw);
  if (!local) {
    const doTitulo = extrairCidadeUfDeTexto(titulo);
    if (doTitulo && cidadeRealValida(doTitulo.cidade)) {
      local = { cidade: doTitulo.cidade, estado: doTitulo.estado, arena: null, endereco: null };
    }
  }
  if (!local && campos.localRaw) {
    const cidadeCandidata = campos.localRaw.split(/\s+-\s+/)[0]?.split('/')[0]?.trim() ?? '';
    if (cidadeRealValida(cidadeCandidata)) {
      const uf =
        ufParaCidadeEmTexto(cidadeCandidata, titulo) ??
        ufParaCidadeEmTexto(cidadeCandidata, campos.observacoes);
      if (uf) local = { cidade: cidadeCandidata, estado: uf, arena: null, endereco: null };
    }
  }
  if (!local) return null;
  if (!temLocalizacaoEData({ cidade: local.cidade, estado: local.estado, data_inicio: dataInicio })) {
    return null;
  }

  const textoEvidencia = `${titulo} ${campos.observacoes}`;
  // TorneioJá é uma plataforma de Beach Tennis (ranking/regras BT no menu);
  // só muda se título/observações disserem outro esporte explicitamente.
  const esporte = classificarEsporte(titulo, campos.observacoes) ?? 'Beach Tennis';

  return {
    external_key: gerarExternalKey('torneioja', campos.id),
    titulo,
    esporte,
    data_inicio: dataInicio,
    data_fim: dataFim,
    prazo_inscricao: campos.prazo,
    cidade: local.cidade,
    estado: local.estado,
    local_nome: local.arena ?? `${local.cidade} - ${local.estado}`,
    endereco: local.endereco,
    categorias: extrairCategorias(textoEvidencia, { semPadrao: true }),
    modalidades: extrairModalidades(textoEvidencia, esporte, { semPadrao: true }),
    plataforma_origem: 'Torneios Já',
    link_inscricao: campos.link,
    valor_inscricao: null,
    premiacao: campos.situacao ? `Status no TorneioJá: ${campos.situacao}` : null,
    descricao: `Torneio público listado no TorneioJá em ${local.cidade} - ${local.estado}. Inscrições e chaves oficiais direto na plataforma.`,
    imagem_url: campos.imagemUrl,
  };
}

function extrairCamposBloco(bloco: string): CamposTorneioJa | null {
  const linkMatch = bloco.match(/href="(https:\/\/torneioja\.com\.br\/torneio\/(\d+))"/i);
  if (!linkMatch) return null;

  const headerMatch = bloco.match(/<div class="box-header"[^>]*>([\s\S]*?)<\/div>/i);
  const titulo = headerMatch ? stripHtml(decodificarEntidades(headerMatch[1])) : '';

  const situacaoMatch = bloco.match(/Situa[çc][ãa]o:\s*<i[^>]*>([\s\S]*?)<\/i>/i);
  const situacao = situacaoMatch
    ? normalizarTextoComparacao(stripHtml(situacaoMatch[1]))
    : '';
  if (situacao.includes('encerrad') || situacao.includes('cancelad') || situacao.includes('finalizad')) {
    return null;
  }

  const localMatch = bloco.match(/Local:\s*([^<\n]+)/i);
  const localRaw = localMatch ? stripHtml(decodificarEntidades(localMatch[1])) : '';

  const dataMatch = bloco.match(
    /Data:\s*(\d{2}\/\d{2}\/\d{4})(?:\s*(?:at[ée]|a|-)\s*(\d{2}\/\d{2}\/\d{4}))?/i
  );
  const dataInicio = dataMatch ? normalizarDataISO(dataMatch[1]) : null;
  const dataFim = dataMatch?.[2] ? normalizarDataISO(dataMatch[2]) : dataInicio;

  const prazoMatch = bloco.match(/Data Final Inscri[çc][õo]es:\s*(\d{2}\/\d{2}\/\d{4})/i);
  const prazo = prazoMatch ? normalizarDataISO(prazoMatch[1]) : null;

  const imgMatch = bloco.match(/src="(\/imagens\/torneio\/[^"]+)"/i);
  const imagemUrl = imgMatch ? normalizarUrlSegura(`https://torneioja.com.br${imgMatch[1]}`) : null;

  const obsMatch = bloco.match(/Observa[çc][õo]es:\s*([\s\S]*?)(?:<\/div>|$)/i);
  const observacoes = obsMatch ? stripHtml(decodificarEntidades(obsMatch[1])) : '';

  return {
    id: linkMatch[2],
    link: linkMatch[1],
    titulo,
    localRaw,
    observacoes,
    dataInicio,
    dataFim,
    prazo,
    situacao,
    imagemUrl,
  };
}

export function parseCardsTorneioJa(
  html: string,
  minDateD1: string
): { itens: TorneioNormalizado[]; semLocalOuData: { id: string; link: string }[]; totalCards: number } {
  const blocos = html.split(/<div class="box box-default">/i).slice(1);
  const itens: TorneioNormalizado[] = [];
  const semLocalOuData: { id: string; link: string }[] = [];
  const vistos = new Set<string>();

  for (const bloco of blocos) {
    const campos = extrairCamposBloco(bloco);
    if (!campos || vistos.has(campos.id)) continue;
    vistos.add(campos.id);
    const item = montarTorneioJa(campos, minDateD1);
    if (item) {
      itens.push(item);
    } else if (
      campos.dataInicio &&
      isTorneioVigenteD1(campos.dataInicio, campos.dataFim, minDateD1) &&
      campos.titulo.replace(/[.\-\s]/g, '').length >= 3
    ) {
      // Futuro mas sem localização no card: tenta a página de detalhe.
      semLocalOuData.push({ id: campos.id, link: campos.link });
    }
  }
  return { itens, semLocalOuData, totalCards: blocos.length };
}

/**
 * Página de detalhe do TorneioJá: mesmo bloco "Informações do Torneio"
 * (Local/Data/prazo/situação) + Observações, onde arena/cidade/UF e
 * categorias costumam estar escritas. Sem JSON-LD/meta de localização.
 */
export function parseDetalheTorneioJa(
  html: string,
  link: string,
  minDateD1: string,
  tituloFallback = ''
): TorneioNormalizado | null {
  const idMatch = link.match(/\/torneio\/(\d+)/);
  if (!idMatch) return null;

  // O <h1> do detalhe é genérico ("Torneio"); o título fica no box-header.
  let titulo = tituloFallback;
  for (const m of html.matchAll(/<div class="box-header"[^>]*>([\s\S]*?)<\/div>/gi)) {
    const candidato = stripHtml(decodificarEntidades(m[1]));
    if (
      candidato.replace(/[.\-\s]/g, '').length >= 3 &&
      !normalizarTextoComparacao(candidato).includes('informacoes do torneio')
    ) {
      titulo = candidato;
      break;
    }
  }

  const infoIdx = html.search(/Informa[çc][õo]es do Torneio/i);
  const trecho = infoIdx >= 0 ? html.slice(infoIdx) : html;
  const campos = extrairCamposBloco(
    `<a href="${link}">x</a><div class="box-header">${titulo}</div>${trecho}`
  );
  if (!campos) return null;
  return montarTorneioJa({ ...campos, titulo }, minDateD1);
}

async function fetchHtmlTorneioJa(url: string, timeoutMs = 12000): Promise<string | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      headers: { 'User-Agent': USER_AGENT, Accept: 'text/html' },
      signal: controller.signal,
    });
    if (!res.ok) return null;
    return await res.text();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function coletarTorneiosTorneioJa(): Promise<{
  itens: TorneioNormalizado[];
  detalhes: string;
}> {
  const minDateD1 = getMinActiveDateISO();
  const html = await fetchHtmlTorneioJa('https://torneioja.com.br/torneios');
  if (!html) {
    return { itens: [], detalhes: 'TorneioJá não respondeu à listagem pública.' };
  }

  const { itens, semLocalOuData, totalCards } = parseCardsTorneioJa(html, minDateD1);
  const porChave = new Map<string, TorneioNormalizado>();
  for (const item of itens) porChave.set(item.external_key, item);

  // Agenda (Save The Date): só traz título/data/link, SEM localização.
  // Antes isso entrava como "Santa Catarina - SC" inventado; agora cada
  // etapa que só está na agenda é confirmada na página de detalhe.
  const paraDetalhe = new Map<string, { link: string; titulo: string }>();
  for (const pendente of semLocalOuData) {
    paraDetalhe.set(pendente.id, { link: pendente.link, titulo: '' });
  }

  let agendaFuturos = 0;
  const htmlAgenda = await fetchHtmlTorneioJa('https://torneioja.com.br/agenda_torneios');
  if (htmlAgenda) {
    const evRegex =
      /\{title:\s*'([^']+)',\s*start:\s*'(\d{4}-\d{2}-\d{2})[^']*',\s*end:\s*'(\d{4}-\d{2}-\d{2})[^']*',\s*url:\s*'(https:\/\/torneioja\.com\.br\/torneio\/(\d+))'/gi;
    let evMatch: RegExpExecArray | null;
    while ((evMatch = evRegex.exec(htmlAgenda)) !== null) {
      const titulo = stripHtml(decodificarEntidades(evMatch[1]));
      const dataInicio = evMatch[2];
      const dataFim = evMatch[3] >= dataInicio ? evMatch[3] : dataInicio;
      const link = evMatch[4];
      const id = evMatch[5];
      if (!titulo || titulo.replace(/[.\-\s]/g, '').length < 3) continue;
      if (!isTorneioVigenteD1(dataInicio, dataFim, minDateD1)) continue;
      agendaFuturos += 1;
      if (porChave.has(gerarExternalKey('torneioja', id))) continue;
      if (!paraDetalhe.has(id)) paraDetalhe.set(id, { link, titulo });
    }
  }

  let recuperadosDetalhe = 0;
  let descartadosSemLocal = 0;
  const pendentes = Array.from(paraDetalhe.values()).slice(0, 40);
  for (let i = 0; i < pendentes.length; i += 4) {
    const lote = pendentes.slice(i, i + 4);
    const resultados = await Promise.all(
      lote.map(async ({ link, titulo }) => {
        const detalheHtml = await fetchHtmlTorneioJa(link, 9000);
        return detalheHtml ? parseDetalheTorneioJa(detalheHtml, link, minDateD1, titulo) : null;
      })
    );
    for (const item of resultados) {
      if (item && !porChave.has(item.external_key)) {
        porChave.set(item.external_key, item);
        recuperadosDetalhe += 1;
      } else if (!item) {
        descartadosSemLocal += 1;
      }
    }
  }

  const lista = Array.from(porChave.values());
  return {
    itens: lista,
    detalhes:
      `${totalCards} cards públicos + ${agendaFuturos} etapas futuras da agenda TorneioJá; ` +
      `${lista.length} torneios futuros com localização e data ` +
      `(${recuperadosDetalhe} confirmados na página de detalhe; ${descartadosSemLocal} descartados sem cidade/UF mesmo após o detalhe).`,
  };
}
