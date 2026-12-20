import {
  cidadeRealValida,
  extrairCategorias,
  extrairCidadeUfDeTexto,
  extrairModalidades,
  gerarExternalKey,
  getMinActiveDateISO,
  getTodayISO,
  isTorneioVigenteD1,
  normalizarDataISO,
  normalizarTextoComparacao,
  normalizarUFEstrita,
  stripHtml,
  temLocalizacaoEData,
} from '../normalizer.js';
import type { TorneioNormalizado } from '../types.js';

const USER_AGENT =
  'Mozilla/5.0 (compatible; HubDasRaquetesBot/1.0; +https://github.com/aleboica/hubdasraquetes)';

// Calendários mensais por tipo de ranking. O id só escolhe a tabela;
// categoria/modalidade do torneio vêm do texto da linha, nunca da tabela.
const CATEGORIAS_PK = [
  { id: 0, label: 'Geral / Open' },
  { id: 22, label: 'Classes' },
  { id: 5, label: 'Seniors' },
  { id: 2, label: 'Juvenil' },
  { id: 29, label: 'Pickleball Kids' },
];

function parseRangeDatas(texto: string, anoFallback: number): { inicio: string; fim: string } | null {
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

function cidadePlausivel(cidade: string | null | undefined): cidade is string {
  if (!cidade || !cidadeRealValida(cidade)) return false;
  const norm = normalizarTextoComparacao(cidade).trim();
  if (/\d/.test(norm)) return false;
  const primeira = norm.split(/\s+/)[0];
  return !['arena', 'clube', 'hotel', 'complexo', 'quadra', 'open', 'torneio', 'copa'].includes(primeira);
}

function parCidadeUf(texto: string | null | undefined): { cidade: string; estado: string } | null {
  const par = extrairCidadeUfDeTexto(texto);
  if (!par || !cidadePlausivel(par.cidade)) return null;
  return { cidade: par.cidade.trim(), estado: par.estado };
}

export interface LinhaPickleball {
  id: string;
  titulo: string;
  organizador: string;
  cidade: string;
  estado: string | null;
  datasInsc: { inicio: string; fim: string } | null;
  datasTorn: { inicio: string; fim: string } | null;
  textoLinha: string;
}

/**
 * Linha da tabela mensal: Nome | Local ("Cidade - UF") | nº inscrições |
 * período de inscrições | período do torneio. A coluna Local já afirma
 * cidade/UF; título e página de detalhe são os resgates quando ela falha.
 * A UF entre parênteses do organizador ("FPP (SP)") é da federação, não
 * necessariamente do local do torneio: nunca é usada como UF do torneio.
 */
export function parseLinhaPickleball(rowHtml: string, anoPagina: number): LinhaPickleball | null {
  const idMatch = rowHtml.match(/\/torneio_painel_info\/index\/(\d+)/i);
  if (!idMatch) return null;

  const tds = Array.from(rowHtml.matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi)).map((m) => m[1]);
  if (tds.length < 5) return null;

  const firstCol = tds[0];
  const tituloMatch = firstCol.match(/<div class="name-info"[^>]*>([\s\S]*?)<\/div>/i);
  const titulo = tituloMatch ? stripHtml(tituloMatch[1]) : '';
  if (!titulo) return null;

  const statusCol = normalizarTextoComparacao(stripHtml(firstCol));
  if (statusCol.includes('cancelado') || statusCol.includes('finalizado')) return null;

  const orgMatch = firstCol.match(/Criado por\s*<a[^>]*>([\s\S]*?)<\/a>/i);
  const organizador = orgMatch ? stripHtml(orgMatch[1]) : '';

  const localTexto = stripHtml(tds[1]).trim();
  const parLocal = parCidadeUf(localTexto);
  const partesLocal = localTexto.split(/\s*-\s*/);
  const cidade = parLocal?.cidade ?? (partesLocal[0] || '').trim();
  const estado = parLocal?.estado ?? normalizarUFEstrita(partesLocal[1]);

  return {
    id: idMatch[1],
    titulo,
    organizador,
    cidade,
    estado,
    datasInsc: parseRangeDatas(stripHtml(tds[3]), anoPagina),
    datasTorn: parseRangeDatas(stripHtml(tds[4]), anoPagina),
    textoLinha: stripHtml(rowHtml),
  };
}

export interface DetalhePickleball {
  cidade?: string;
  estado?: string;
  dataInicio?: string;
  dataFim?: string;
  prazoInscricao?: string;
}

/**
 * Página pública do torneio (torneio_painel_info): cabeçalho afirma
 * "<Título> <Cidade>-<UF> Criado por ...", "Período Previsto DD/MM/YYYY a
 * DD/MM/YYYY" e "Inscrições abertas até DD/MM/YYYY". Só esses trechos
 * ancorados são lidos — o topo da página tem o endereço da empresa do
 * sistema ("... Porto Alegre - RS"), que não é o local do torneio.
 */
export function extrairDetalhePickleball(html: string, titulo?: string): DetalhePickleball {
  const txt = stripHtml(html).replace(/\s+/g, ' ');
  const out: DetalhePickleball = {};

  const idxCriadoPor = txt.indexOf('Criado por');
  if (idxCriadoPor > 0) {
    // O par cidade/UF do cabeçalho é o ÚLTIMO antes de "Criado por"
    // ("<Título> <Cidade>-<UF> Criado por ..."); pares anteriores no
    // trecho são do endereço da empresa do sistema, no topo da página.
    let trecho = txt.slice(Math.max(0, idxCriadoPor - 200), idxCriadoPor);
    // Com o título conhecido, só o que vem depois dele é o cabeçalho
    // "<Cidade>-<UF>" (sem isso o título cola no nome da cidade).
    if (titulo) {
      const idxTitulo = trecho.lastIndexOf(titulo);
      if (idxTitulo >= 0) trecho = trecho.slice(idxTitulo + titulo.length);
    }
    const pares = Array.from(
      trecho.matchAll(
        /([A-ZÀ-Ú][A-Za-zÀ-ú'.]+(?:\s+(?:de|do|da|dos|das|e)\s+[A-ZÀ-Ú][A-Za-zÀ-ú'.]+|\s+[A-ZÀ-Ú][A-Za-zÀ-ú'.]+){0,3})\s*-\s*([A-Z]{2})\b/g
      )
    );
    for (let i = pares.length - 1; i >= 0; i--) {
      const cidade = pares[i][1].trim();
      const estado = normalizarUFEstrita(pares[i][2]);
      if (estado && cidadePlausivel(cidade)) {
        out.cidade = cidade;
        out.estado = estado;
        break;
      }
    }
  }

  const periodo = txt.match(
    /Per[ií]odo Previsto\s+(\d{2})\/(\d{2})\/(\d{4})\s+a\s+(\d{2})\/(\d{2})\/(\d{4})/i
  );
  if (periodo) {
    out.dataInicio = `${periodo[3]}-${periodo[2]}-${periodo[1]}`;
    out.dataFim = `${periodo[6]}-${periodo[5]}-${periodo[4]}`;
  }

  const prazo = txt.match(/Inscri[çc][õo]es abertas at[ée]\s+(\d{2})\/(\d{2})\/(\d{4})/i);
  if (prazo) out.prazoInscricao = `${prazo[3]}-${prazo[2]}-${prazo[1]}`;

  return out;
}

/** Categorias só com evidência no texto da linha (rótulos de ranking inclusos). */
function extrairCategoriasPickleball(texto: string): string[] {
  const cats = extrairCategorias(texto, { semPadrao: true });
  const norm = normalizarTextoComparacao(texto);
  if (/\bseniors?\b|\bsenior\b/.test(norm)) cats.push('Seniors');
  if (/\bjuvenil\b/.test(norm)) cats.push('Juvenil');
  if (/\bkids\b/.test(norm)) cats.push('Kids');
  return Array.from(new Set(cats));
}

/**
 * Monta o torneio a partir da linha (+ detalhe, quando buscado).
 * Sem cidade real + UF válida + data após a busca completa: null.
 * Com localização e data entra mesmo sem categoria/modalidade/prazo.
 */
export function montarTorneioPickleball(
  linha: LinhaPickleball,
  minDateD1 = getMinActiveDateISO(),
  detalhe?: DetalhePickleball
): TorneioNormalizado | null {
  let cidade = cidadePlausivel(linha.cidade) ? linha.cidade : '';
  let estado = linha.estado ?? '';

  if (!cidade || !estado) {
    const pares = [parCidadeUf(linha.titulo)].filter(
      (p): p is { cidade: string; estado: string } => p !== null
    );
    if (detalhe?.cidade && detalhe?.estado) {
      pares.push({ cidade: detalhe.cidade, estado: detalhe.estado });
    }
    if (cidade && !estado) {
      const confirma = pares.find(
        (p) => normalizarTextoComparacao(p.cidade) === normalizarTextoComparacao(cidade)
      );
      if (confirma) estado = confirma.estado;
    } else if (!cidade && pares.length > 0) {
      const compativel = estado ? pares.find((p) => p.estado === estado) : pares[0];
      if (compativel) {
        cidade = compativel.cidade;
        estado = compativel.estado;
      }
    }
  }

  const dataInicio = linha.datasTorn?.inicio ?? normalizarDataISO(detalhe?.dataInicio);
  const dataFim = linha.datasTorn?.fim ?? normalizarDataISO(detalhe?.dataFim) ?? dataInicio;
  if (!dataInicio || !isTorneioVigenteD1(dataInicio, dataFim, minDateD1)) return null;
  if (!temLocalizacaoEData({ cidade, estado, data_inicio: dataInicio })) return null;
  const estadoFinal = normalizarUFEstrita(estado)!;

  const categorias = extrairCategoriasPickleball(linha.textoLinha);
  const modalidades = extrairModalidades(linha.textoLinha, 'Pickleball', { semPadrao: true });

  return {
    external_key: gerarExternalKey('pickleballintegrado', linha.id),
    titulo: linha.titulo,
    esporte: 'Pickleball',
    data_inicio: dataInicio,
    data_fim: dataFim,
    // Prazo só quando a tabela/detalhe afirma; sem ele, null.
    prazo_inscricao: linha.datasInsc?.fim ?? normalizarDataISO(detalhe?.prazoInscricao),
    cidade,
    estado: estadoFinal,
    // A fonte não afirma arena na tabela; organizador não é local.
    local_nome: `${cidade} - ${estadoFinal}`,
    endereco: null,
    categorias,
    modalidades,
    plataforma_origem: 'Pickleball Integrado',
    link_inscricao: `https://pickleballintegrado.com.br/torneio_painel_info/index/${linha.id}`,
    valor_inscricao: null,
    premiacao: linha.organizador ? `Chancela ${linha.organizador}` : null,
    descricao: linha.organizador
      ? `Torneio oficial de Pickleball organizado por ${linha.organizador}. Inscrições e regulamento no Pickleball Integrado.`
      : 'Torneio oficial de Pickleball. Inscrições e regulamento no Pickleball Integrado.',
    imagem_url: null,
    campos_explicitos: {
      estado: true,
      local_nome: false,
      categorias: categorias.length > 0,
      modalidades: modalidades.length > 0,
    },
  };
}

async function fetchHtml(url: string, timeoutMs = 9000): Promise<string | null> {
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

export async function coletarTorneiosPickleballIntegrado(mesesAFrente = 12): Promise<{
  itens: TorneioNormalizado[];
  detalhes: string;
  permitirZero?: boolean;
}> {
  const hoje = getTodayISO();
  const minDateD1 = getMinActiveDateISO(hoje);
  const [anoAtual, mesAtual] = hoje.split('-').map(Number);

  const alvos: { cat: (typeof CATEGORIAS_PK)[number]; ano: number; mes: number }[] = [];
  for (let offset = 0; offset <= mesesAFrente; offset++) {
    const d = new Date(Date.UTC(anoAtual, mesAtual - 1 + offset, 1));
    const ano = d.getUTCFullYear();
    const mes = d.getUTCMonth() + 1;
    for (const cat of CATEGORIAS_PK) {
      alvos.push({ cat, ano, mes });
    }
  }

  const porChave = new Map<string, TorneioNormalizado>();
  const linhasSemLocalOuData = new Map<string, LinhaPickleball>();
  let paginasOk = 0;

  const registrar = (item: TorneioNormalizado) => {
    const existente = porChave.get(item.external_key);
    if (!existente) {
      porChave.set(item.external_key, item);
      return;
    }
    // Mesmo torneio em vários calendários: une categorias/modalidades
    // afirmadas em cada linha, sem inventar nada.
    existente.categorias = Array.from(new Set([...existente.categorias, ...item.categorias]));
    existente.modalidades = Array.from(new Set([...existente.modalidades, ...item.modalidades]));
  };

  for (let i = 0; i < alvos.length; i += 6) {
    const lote = alvos.slice(i, i + 6);
    await Promise.all(
      lote.map(async ({ cat, ano, mes }) => {
        const url = `https://pickleballintegrado.com.br/new_torneio/index3/0/${cat.id}/${ano}/${mes}`;
        const html = await fetchHtml(url);
        if (!html) return;
        paginasOk += 1;

        const trRegex = /<tr\b[^>]*>([\s\S]*?)<\/tr>/gi;
        let trMatch: RegExpExecArray | null;
        while ((trMatch = trRegex.exec(html)) !== null) {
          const linha = parseLinhaPickleball(trMatch[1], ano);
          if (!linha) continue;
          const item = montarTorneioPickleball(linha, minDateD1);
          if (item) {
            registrar(item);
          } else if (!linhasSemLocalOuData.has(linha.id)) {
            // Pode ter caído só por cidade/UF/data ausentes na tabela:
            // a página de detalhe afirma os três. Só vale resgatar quem
            // ainda pode ser futuro (sem data ou data vigente).
            const inicio = linha.datasTorn?.inicio;
            if (!inicio || inicio >= minDateD1) {
              linhasSemLocalOuData.set(linha.id, linha);
            }
          }
        }
      })
    );
  }

  // Resgate pela página de detalhe, em lotes pequenos, só para linhas
  // futuras que a tabela deixou sem localização ou sem data.
  let resgatados = 0;
  let descartados = 0;
  const pendentes = Array.from(linhasSemLocalOuData.values()).filter(
    (linha) => !porChave.has(gerarExternalKey('pickleballintegrado', linha.id))
  );
  for (let i = 0; i < pendentes.length; i += 4) {
    const lote = pendentes.slice(i, i + 4);
    const resultados = await Promise.all(
      lote.map(async (linha) => {
        const html = await fetchHtml(
          `https://pickleballintegrado.com.br/torneio_painel_info/index/${linha.id}`
        );
        if (!html) return null;
        return montarTorneioPickleball(linha, minDateD1, extrairDetalhePickleball(html, linha.titulo));
      })
    );
    for (const item of resultados) {
      if (item) {
        registrar(item);
        resgatados += 1;
      } else {
        descartados += 1;
      }
    }
  }

  if (paginasOk === 0) {
    throw new Error('Pickleball Integrado: nenhuma tabela mensal respondeu.');
  }
  const itens = Array.from(porChave.values());
  // Diagnóstico 20/12/2026: calendário lido, mas só há torneios finalizados
  // de 2026 — a temporada 2027 ainda não foi publicada no sistema.
  return {
    itens,
    permitirZero: true,
    detalhes:
      `${paginasOk}/${alvos.length} tabelas mensais do Pickleball Integrado (CBP) lidas; ${itens.length} torneios futuros com cidade/UF e data extraídos` +
      (resgatados > 0 ? ` (${resgatados} com localização/data resgatadas da página de detalhe)` : '') +
      (descartados > 0 ? `; ${descartados} descartados sem localização/data afirmadas` : '') +
      '.' +
      (itens.length === 0
        ? ' Calendário sem torneio futuro publicado agora (temporada encerrada) — zero esperado, monitorado diariamente.'
        : ''),
  };
}
