import {
  gerarExternalKey,
  getMinActiveDateISO,
  getTodayISO,
  isTorneioVigenteD1,
  extrairCidadeUfTexto,
  normalizarTextoComparacao,
  normalizarUFEstrita,
  stripHtml,
  temLocalizacaoReal,
} from '../normalizer.js';
import type { EsporteSync, TorneioNormalizado } from '../types.js';

const USER_AGENT =
  'Mozilla/5.0 (compatible; HubDasRaquetesBot/1.0; +https://github.com/aleboica/hubdasraquetes)';

interface CategoriaTI {
  id: number;
  label: string;
  esporte: EsporteSync;
  categoriasPadrao: string[];
}

const CATEGORIAS_TI: CategoriaTI[] = [
  { id: 24, label: 'Beach Tennis', esporte: 'Beach Tennis', categoriasPadrao: ['Iniciante', 'D', 'C', 'B', 'A', 'Open'] },
  { id: 22, label: 'Classes', esporte: 'Tênis', categoriasPadrao: ['1ª Classe', '2ª Classe', '3ª Classe', '4ª Classe', '5ª Classe'] },
  { id: 2, label: 'Juvenil', esporte: 'Tênis', categoriasPadrao: ['12 Anos', '14 Anos', '16 Anos', '18 Anos'] },
  { id: 5, label: 'Senior', esporte: 'Tênis', categoriasPadrao: ['35+', '45+', '55+', '65+'] },
  { id: 17, label: 'Profissional', esporte: 'Tênis', categoriasPadrao: ['Profissional', 'Open'] },
  { id: 29, label: 'Tennis Kids', esporte: 'Tênis', categoriasPadrao: ['Kids', '8 Anos', '9 Anos', '10 Anos'] },
  { id: 4, label: 'Cadeira de Rodas', esporte: 'Tênis', categoriasPadrao: ['Cadeira de Rodas'] },
];

async function fetchHtml(url: string, timeoutMs = 10000): Promise<string | null> {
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

/**
 * Converte formatos do Tênis Integrado:
 * - "03/12 a 06/12/2026" -> { inicio: "2026-12-03", fim: "2026-12-06" }
 * - "28/12/2026 a 03/01/2027" -> { inicio: "2026-12-28", fim: "2027-01-03" }
 * - "15/01/2027" -> { inicio: "2027-01-15", fim: "2027-01-15" }
 */
function parseRangeDatasTI(texto: string, anoFallback: number): { inicio: string; fim: string } | null {
  const clean = texto.replace(/\s+/g, ' ').trim();

  const fullRange = clean.match(/(\d{2})\/(\d{2})\/(\d{4})\s*a\s*(\d{2})\/(\d{2})\/(\d{4})/i);
  if (fullRange) {
    return {
      inicio: `${fullRange[3]}-${fullRange[2]}-${fullRange[1]}`,
      fim: `${fullRange[6]}-${fullRange[5]}-${fullRange[4]}`,
    };
  }

  const shortRange = clean.match(/(\d{2})\/(\d{2})\s*a\s*(\d{2})\/(\d{2})\/(\d{4})/i);
  if (shortRange) {
    const mesIni = Number(shortRange[2]);
    const mesFim = Number(shortRange[4]);
    const anoFim = Number(shortRange[5]);
    const anoIni = mesIni > mesFim ? anoFim - 1 : anoFim;
    return {
      inicio: `${anoIni}-${shortRange[2]}-${shortRange[1]}`,
      fim: `${anoFim}-${shortRange[4]}-${shortRange[3]}`,
    };
  }

  const single = clean.match(/(\d{2})\/(\d{2})\/(\d{4})/);
  if (single) {
    const iso = `${single[3]}-${single[2]}-${single[1]}`;
    return { inicio: iso, fim: iso };
  }

  const singleShort = clean.match(/(\d{2})\/(\d{2})/);
  if (singleShort) {
    const iso = `${anoFallback}-${singleShort[2]}-${singleShort[1]}`;
    return { inicio: iso, fim: iso };
  }

  return null;
}

function parseRowsTI(
  html: string,
  cat: CategoriaTI,
  ano: number,
  hoje: string
): TorneioNormalizado[] {
  const itens: TorneioNormalizado[] = [];
  const trRegex = /<tr\b[^>]*>([\s\S]*?)<\/tr>/gi;
  let trMatch: RegExpExecArray | null;

  while ((trMatch = trRegex.exec(html)) !== null) {
    const rowHtml = trMatch[1];
    const idMatch = rowHtml.match(/\/torneio_painel_info\/index\/(\d+)/i);
    if (!idMatch) continue;
    const id = idMatch[1];

    const tdRegex = /<td\b[^>]*>([\s\S]*?)<\/td>/gi;
    const tds: string[] = [];
    let tdMatch: RegExpExecArray | null;
    while ((tdMatch = tdRegex.exec(rowHtml)) !== null) {
      tds.push(tdMatch[1]);
    }
    if (tds.length < 5) continue;

    const firstCol = tds[0];
    const tituloMatch = firstCol.match(/<div class="name-info"[^>]*>([\s\S]*?)<\/div>/i);
    const titulo = tituloMatch ? stripHtml(tituloMatch[1]) : '';
    if (!titulo) continue;

    const statusCol = normalizarTextoComparacao(stripHtml(firstCol));
    if (statusCol.includes('cancelado') || statusCol.includes('finalizado')) continue;

    const orgMatch = firstCol.match(/Criado por\s*<a[^>]*>([\s\S]*?)<\/a>/i);
    const organizador = orgMatch ? stripHtml(orgMatch[1]) : 'CBT / Federação';

    const circuitoMatch = firstCol.match(/<span class="text-light-gray[^"]*"[^>]*>([\s\S]*?)<\/span>/i);
    const circuito = circuitoMatch ? stripHtml(circuitoMatch[1]) : cat.label;

    const cidadeUfTexto = stripHtml(tds[1]);
    const localParts = cidadeUfTexto.split(/\s*-\s*/);
    let cidade = (localParts[0] || '').trim();
    let estado =
      normalizarUFEstrita(localParts[1]) ??
      normalizarUFEstrita(organizador.match(/\(([A-Z]{2})\)/)?.[1]) ??
      '';
    if (!temLocalizacaoReal(cidade, estado)) {
      const aprofundada = extrairCidadeUfTexto(`${cidadeUfTexto} ${titulo} ${organizador}`);
      if (aprofundada) ({ cidade, estado } = aprofundada);
    }
    if (!temLocalizacaoReal(cidade, estado)) continue;

    const inscricaoTexto = stripHtml(tds[3]);
    const datasTexto = stripHtml(tds[4]);

    const datasTorneio = parseRangeDatasTI(datasTexto, ano);
    if (!datasTorneio) continue;
    if (!isTorneioVigenteD1(datasTorneio.inicio, datasTorneio.fim, hoje)) continue;

    const datasInscricao = parseRangeDatasTI(inscricaoTexto, ano);

    const isBeach =
      cat.esporte === 'Beach Tennis' ||
      normalizarTextoComparacao(`${titulo} ${circuito}`).includes('beach');

    const linkOficial = `https://tenisintegrado.com.br/torneio_painel_info/index/${id}`;

    itens.push({
      external_key: gerarExternalKey('tenisintegrado', id),
      titulo,
      esporte: isBeach ? 'Beach Tennis' : 'Tênis',
      data_inicio: datasTorneio.inicio,
      data_fim: datasTorneio.fim,
      prazo_inscricao: datasInscricao?.fim ?? null,
      cidade,
      estado,
      local_nome: `${organizador} · ${cidade}`,
      endereco: null,
      categorias: [],
      modalidades: [],
      plataforma_origem: 'Tênis Integrado',
      link_inscricao: linkOficial,
      valor_inscricao: null,
      premiacao: circuito ? `Chancela ${organizador} · ${circuito}` : `Chancela ${organizador}`,
      descricao: `Torneio oficial ${cat.label} organizado por ${organizador} (${circuito}). Inscrições e regulamento oficial no Tênis Integrado.`,
      imagem_url: null,
    });
  }

  return itens;
}

export async function coletarTorneiosTenisIntegrado(mesesAFrente = 6): Promise<{
  itens: TorneioNormalizado[];
  detalhes: string;
}> {
  const hoje = getTodayISO();
  const minDateD1 = getMinActiveDateISO(hoje);
  const [anoAtual, mesAtual] = hoje.split('-').map(Number);

  const alvos: { cat: CategoriaTI; ano: number; mes: number }[] = [];
  for (let offset = 0; offset <= mesesAFrente; offset++) {
    const d = new Date(Date.UTC(anoAtual, mesAtual - 1 + offset, 1));
    const ano = d.getUTCFullYear();
    const mes = d.getUTCMonth() + 1;
    for (const cat of CATEGORIAS_TI) {
      alvos.push({ cat, ano, mes });
    }
  }

  const porChave = new Map<string, TorneioNormalizado>();
  let paginasOk = 0;

  // Lotes de 6 requisições paralelas (rápido dentro do timeout da Vercel e educado com o servidor)
  for (let i = 0; i < alvos.length; i += 6) {
    const lote = alvos.slice(i, i + 6);
    const resultados = await Promise.all(
      lote.map(async ({ cat, ano, mes }) => {
        const url = `https://tenisintegrado.com.br/new_torneio/index3/0/${cat.id}/${ano}/${mes}`;
        const html = await fetchHtml(url, 9000);
        if (!html) return [];
        paginasOk += 1;
        return parseRowsTI(html, cat, ano, minDateD1);
      })
    );
    for (const lista of resultados) {
      for (const item of lista) {
        if (!porChave.has(item.external_key)) {
          porChave.set(item.external_key, item);
        }
      }
    }
  }

  const itens = Array.from(porChave.values());
  return {
    itens,
    detalhes: `${paginasOk}/${alvos.length} tabelas mensais (CBT/Federações) lidas; ${itens.length} torneios futuros extraídos.`,
  };
}
