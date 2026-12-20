import {
  extrairCidadeUfDeTexto,
  getMinActiveDateISO,
  isTorneioVigenteD1,
  normalizarDataISO,
  normalizarLinhaCsv,
  normalizarTextoComparacao,
  normalizarUFEstrita,
  normalizarUrlSegura,
  parseCsvRows,
  temLocalizacaoEData,
} from '../normalizer.js';
import type { TorneioNormalizado } from '../types.js';

/**
 * Colunas alternativas aceitas nos feeds CSV/Google Sheets. As chaves já vêm
 * normalizadas por parseCsvRows (sem acento, minúsculas, "_" no lugar de
 * espaços/pontuação), então "Cidade Sede", "cidade-sede" e "CIDADE_SEDE"
 * chegam todas como "cidade_sede".
 */
const ALIASES: Record<string, string[]> = {
  titulo: ['nome_torneio', 'titulo', 'nome', 'torneio', 'evento', 'nome_do_torneio', 'nome_evento', 'title', 'name'],
  link: ['url_torneio', 'link_inscricao', 'link', 'url', 'inscricao', 'url_evento', 'link_evento', 'site'],
  esporte: ['esporte', 'modalidade_esportiva', 'esporte_torneio', 'sport'],
  cidade: ['cidade', 'municipio', 'cidade_sede', 'sede', 'localidade', 'city', 'cidade_evento', 'cidade_do_torneio'],
  estado: ['estado', 'uf', 'sigla_uf', 'estado_sigla', 'uf_estado', 'state', 'estado_evento'],
  localizacao: ['localizacao', 'cidade_uf', 'cidade_estado', 'onde', 'local_cidade', 'cidade_e_estado'],
  local_nome: ['local_nome', 'local', 'arena', 'clube', 'venue', 'quadra', 'centro_esportivo', 'nome_local', 'nome_arena'],
  endereco: ['endereco', 'endereco_completo', 'logradouro', 'address'],
  data_inicio: [
    'data_inicio', 'data', 'inicio', 'data_do_torneio', 'data_evento', 'data_do_evento',
    'dia', 'quando', 'start_date', 'data_comeco', 'comeco', 'data_inicial',
  ],
  data_fim: ['data_fim', 'fim', 'data_final', 'data_termino', 'termino', 'end_date'],
  prazo: ['prazo_inscricao', 'prazo', 'inscricoes_ate', 'inscricao_ate', 'deadline', 'data_limite'],
};

function pegar(row: Record<string, string>, aliases: string[]): string {
  for (const alias of aliases) {
    const valor = (row[alias] ?? '').trim();
    if (valor) return valor;
  }
  return '';
}

const MESES_PT: Record<string, string> = {
  janeiro: '01', fevereiro: '02', marco: '03', abril: '04', maio: '05', junho: '06',
  julho: '07', agosto: '08', setembro: '09', outubro: '10', novembro: '11', dezembro: '12',
  jan: '01', fev: '02', mar: '03', abr: '04', mai: '05', jun: '06',
  jul: '07', ago: '08', set: '09', out: '10', nov: '11', dez: '12',
};

/**
 * Data em qualquer formato comum de planilha: ISO, DD/MM/YYYY, DD-MM-YYYY,
 * DD.MM.YYYY, YYYY/MM/DD e por extenso ("12 de fevereiro de 2027", "12/fev/2027").
 * Intervalo ("12 a 14/02/2027") devolve início e fim. Sem ano explícito, null:
 * ano não se inventa.
 */
export function parseDataCsv(valor: string): { inicio: string; fim: string | null } | null {
  const s = valor.trim();
  if (!s) return null;

  const intervalo = s.match(
    /\b(\d{1,2})(?:[/.\-](\d{1,2}))?\s*(?:a|ate|até|-|–)\s*(\d{1,2})[/.\-](\d{1,2})[/.\-](20\d{2})\b/i
  );
  if (intervalo) {
    const fim = normalizarDataISO(`${intervalo[3]}/${intervalo[4]}/${intervalo[5]}`);
    const inicio = normalizarDataISO(
      `${intervalo[1]}/${intervalo[2] ?? intervalo[4]}/${intervalo[5]}`
    );
    if (inicio && fim && inicio <= fim) return { inicio, fim };
  }

  const iso = normalizarDataISO(s);
  if (iso) return { inicio: iso, fim: null };

  const invertida = s.match(/\b(20\d{2})[/.\-](\d{1,2})[/.\-](\d{1,2})\b/);
  if (invertida) {
    const d = normalizarDataISO(`${invertida[3]}/${invertida[2]}/${invertida[1]}`);
    if (d) return { inicio: d, fim: null };
  }

  const numerica = s.match(/\b(\d{1,2})[/.\-](\d{1,2})[/.\-](20\d{2})\b/);
  if (numerica) {
    const d = normalizarDataISO(`${numerica[1]}/${numerica[2]}/${numerica[3]}`);
    if (d) return { inicio: d, fim: null };
  }

  const norm = normalizarTextoComparacao(s);
  const extenso = norm.match(
    /\b(\d{1,2})(?:\s*(?:a|ate|-|–)\s*(\d{1,2}))?\s*(?:de\s+|[/.\-]\s*)(janeiro|fevereiro|marco|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro|jan|fev|mar|abr|mai|jun|jul|ago|set|out|nov|dez)(?:\s+de\s+|[/.\-]\s*)(20\d{2})\b/
  );
  if (extenso) {
    const mes = MESES_PT[extenso[3]];
    const inicio = `${extenso[4]}-${mes}-${extenso[1].padStart(2, '0')}`;
    const fim = extenso[2] ? `${extenso[4]}-${mes}-${extenso[2].padStart(2, '0')}` : null;
    return { inicio, fim: fim && fim >= inicio ? fim : null };
  }

  return null;
}

/**
 * Prepara uma linha do feed para o normalizador: mapeia colunas alternativas
 * para os nomes canônicos e resolve cidade/UF onde quer que estejam escritos
 * (colunas próprias, coluna combinada "Cidade - UF", endereço, local ou
 * título). Retorna null quando não há localização ou data evidenciadas —
 * linha assim não entra, em vez de ganhar São Paulo/SP padrão.
 */
export function prepararLinhaCsvFeed(
  row: Record<string, string>
): Record<string, string> | null {
  const titulo = pegar(row, ALIASES.titulo);
  const dataBruta = pegar(row, ALIASES.data_inicio);
  const data = parseDataCsv(dataBruta);
  if (!titulo || !data) return null;

  let cidade = pegar(row, ALIASES.cidade);
  let estado = normalizarUFEstrita(pegar(row, ALIASES.estado));
  const localizacao = pegar(row, ALIASES.localizacao);
  const localNome = pegar(row, ALIASES.local_nome);
  const endereco = pegar(row, ALIASES.endereco);

  // Cidade escrita junto com a UF ("Santos - SP" na coluna cidade).
  if (cidade) {
    const junto = extrairCidadeUfDeTexto(cidade);
    if (junto) {
      cidade = junto.cidade;
      estado = estado ?? junto.estado;
    }
  }
  // Coluna combinada, endereço, local e título, nessa ordem de confiança.
  if (!cidade || !estado) {
    for (const fonte of [localizacao, endereco, localNome, titulo]) {
      const achado = extrairCidadeUfDeTexto(fonte);
      if (!achado) continue;
      cidade = cidade || achado.cidade;
      estado = estado ?? achado.estado;
      if (cidade && estado) break;
    }
  }
  if (!cidade || !estado) return null;
  if (!temLocalizacaoEData({ cidade, estado, data_inicio: data.inicio })) return null;

  const dataFimBruta = pegar(row, ALIASES.data_fim);
  const dataFim = parseDataCsv(dataFimBruta)?.inicio ?? data.fim;
  const prazo = parseDataCsv(pegar(row, ALIASES.prazo))?.inicio ?? null;

  // "modalidade" às vezes é o esporte, às vezes o formato de jogo
  // ("Dupla Mista"): só aproveita como esporte se disser o esporte; senão
  // limpa para o normalizador classificar pelo título.
  const modalidadeBruta = (row.modalidade ?? '').trim();
  const esporteFeed =
    pegar(row, ALIASES.esporte) ||
    (/beach|padel|pickle|tenis|tennis/i.test(normalizarTextoComparacao(modalidadeBruta))
      ? modalidadeBruta
      : '');

  return {
    ...row,
    nome_torneio: titulo,
    url_torneio: pegar(row, ALIASES.link),
    esporte: esporteFeed,
    modalidade: esporteFeed,
    cidade,
    estado,
    local_nome: localNome,
    endereco,
    data_inicio: data.inicio,
    data_fim: dataFim ?? '',
    prazo_inscricao: prazo ?? '',
  };
}

/** Texto CSV inteiro -> torneios com localização e data (sem inventar nada). */
export function parseCsvFeedTexto(texto: string, minDateD1: string): TorneioNormalizado[] {
  const itens: TorneioNormalizado[] = [];
  for (const row of parseCsvRows(texto)) {
    const preparada = prepararLinhaCsvFeed(row);
    if (!preparada) continue;
    const norm = normalizarLinhaCsv(preparada, 'feed-csv', { exigirCidade: true });
    if (!norm) continue;
    // Defesa final: localização/data reais e vigência D+1.
    if (!temLocalizacaoEData(norm)) continue;
    if (!isTorneioVigenteD1(norm.data_inicio, norm.data_fim, minDateD1)) continue;
    // Categoria/modalidade/local que o normalizador preencheria por padrão
    // não são evidência do feed: sem coluna explícita, ficam vazios.
    if (!norm.campos_explicitos?.categorias) norm.categorias = [];
    if (!norm.campos_explicitos?.modalidades) norm.modalidades = [];
    if (!norm.campos_explicitos?.local_nome) norm.local_nome = '';
    itens.push(norm);
  }
  return itens;
}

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
      feedsOk += 1;
      itens.push(...parseCsvFeedTexto(text, minDateD1));
    } catch {
      // ignora feed inacessível sem quebrar demais fontes
    }
  }

  return {
    itens,
    detalhes: `${feedsOk}/${urls.length} feeds CSV processados; ${itens.length} torneios futuros com localização e data encontrados.`,
  };
}
