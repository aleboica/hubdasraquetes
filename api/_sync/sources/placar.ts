import {
  cidadeRealValida,
  extrairCidadeUfDeTexto,
  extrairModalidades,
  gerarExternalKey,
  getMinActiveDateISO,
  getTodayISO,
  isTorneioVigenteD1,
  normalizarUFEstrita,
  normalizarUrlSegura,
  stripHtml,
  temLocalizacaoEData,
} from '../normalizer.js';
import type { EsporteSync, TorneioNormalizado } from '../types.js';

// Placar.app: página pública de compartilhamento por torneio
// (play.placar.app/share/t/<id>, robots sem disallow; verificado 20/12/2026).
// Não há listagem pública: monitor incremental de IDs recentes em janela
// deslizante por data, lote pequeno, parar em 403/429.
// Sem prazo de inscrição na página: prazo fica null, nunca inventado.
//
// Estrutura real conferida nos ids 855/858/860/862 (20/12/2026):
// - status no topo e no rodapé: "Inscrições abertas" OU "Últimas vagas";
// - data no topo: "Quinta 14 de jan a 17 de jan" (sem ano; o ano sai do dia
//   da semana) e no rodapé: "Qui 14/01 a Dom 17/01";
// - "Clubes sede" é uma lista DOM: <span class="grow">Arena</span>
//   <span>Cidade, UF</span> por sede (pode haver mais de uma);
// - "Categorias" é lista DOM de chips explícitos; valor no rodapé
//   ("A partir de R$ 110,00").
// Localização e data são vitais: procura em sede (DOM), JSON-LD/meta,
// descrição do organizador, título — nessa ordem de confiança — e descarta
// sem cidade/UF real ou sem data. Sem categoria entra do mesmo jeito.
const USER_AGENT =
  'Mozilla/5.0 (compatible; HubDasRaquetesBot/1.0; +https://github.com/aleboica/hubdasraquetes)';

// Âncora verificada: id 860 era o torneio aberto mais recente em 20/12/2026
// (~10 ids/semana na amostra). Janela cobre passado recente + próximos ids.
const ANCORA_ID = 860;
const ANCORA_DATA = '2026-12-20';

const MESES: Record<string, number> = {
  jan: 1, fev: 2, mar: 3, abr: 4, mai: 5, jun: 6,
  jul: 7, ago: 8, set: 9, out: 10, nov: 11, dez: 12,
};
const DIAS_SEMANA: Record<string, number> = {
  domingo: 0, dom: 0, segunda: 1, seg: 1, 'terça': 2, terca: 2, ter: 2,
  quarta: 3, qua: 3, quinta: 4, qui: 4, sexta: 5, sex: 5,
  'sábado': 6, sabado: 6, sab: 6, 'sáb': 6,
};
const BLOQUEIO_NOME = /\b(interno|s[óo]cios|membros|clubistas|interclubes|condom[íi]nio)\b/i;

function dataValidaISO(ano: number, mes: number, dia: number): string | null {
  if (mes < 1 || mes > 12 || dia < 1 || dia > 31) return null;
  const d = new Date(Date.UTC(ano, mes - 1, dia));
  if (d.getUTCFullYear() !== ano || d.getUTCMonth() !== mes - 1 || d.getUTCDate() !== dia) return null;
  return `${ano}-${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}`;
}

/** Ano de uma data sem ano: o dia da semana desambigua; sem ele, o próximo ano em que a data ainda não passou. */
function inferirAno(
  dia: number,
  mes: number,
  diaSemana: string | null,
  hojeISO: string
): string | null {
  const anoHoje = Number(hojeISO.slice(0, 4));
  const alvo = diaSemana ? DIAS_SEMANA[diaSemana.toLowerCase()] : undefined;
  for (const ano of [anoHoje, anoHoje + 1]) {
    const iso = dataValidaISO(ano, mes, dia);
    if (!iso) continue;
    if (alvo !== undefined) {
      if (new Date(Date.UTC(ano, mes - 1, dia)).getUTCDay() === alvo) return iso;
    } else if (iso >= hojeISO) {
      return iso;
    }
  }
  return null; // ambíguo/inválido: não inventar
}

interface DatasPlacar {
  inicio: string;
  fim: string;
}

function extrairDatas(html: string, texto: string, hojeISO: string): DatasPlacar | null {
  // 1) JSON-LD / meta com datas ISO explícitas (startDate/endDate), se existirem.
  const isoInicio = html.match(/"startDate"\s*:\s*"(\d{4}-\d{2}-\d{2})/i)?.[1];
  if (isoInicio) {
    const isoFim = html.match(/"endDate"\s*:\s*"(\d{4}-\d{2}-\d{2})/i)?.[1] ?? isoInicio;
    if (isoFim >= isoInicio) return { inicio: isoInicio, fim: isoFim };
  }

  // 2) Topo: "Quinta 14 de jan a 17 de jan", com ano opcional em cada ponta,
  //    ou dia único "Sábado 17 de jan".
  const faixa = texto.match(
    /(Segunda|Terça|Terca|Quarta|Quinta|Sexta|Sábado|Sabado|Domingo)(?:-feira)?\s+(\d{1,2}) de (\w{3,9})\.?(?: de (\d{4}))?\s+a\s+(?:(Segunda|Terça|Terca|Quarta|Quinta|Sexta|Sábado|Sabado|Domingo)(?:-feira)?\s+)?(\d{1,2}) de (\w{3,9})\.?(?: de (\d{4}))?/i
  );
  if (faixa) {
    const mesInicio = MESES[faixa[3].toLowerCase().slice(0, 3)];
    const mesFim = MESES[faixa[7].toLowerCase().slice(0, 3)];
    if (mesInicio && mesFim) {
      const inicio = faixa[4]
        ? dataValidaISO(Number(faixa[4]), mesInicio, Number(faixa[2]))
        : inferirAno(Number(faixa[2]), mesInicio, faixa[1], hojeISO);
      if (inicio) {
        let anoFim = faixa[8] ? Number(faixa[8]) : Number(inicio.slice(0, 4));
        if (!faixa[8] && mesFim < mesInicio) anoFim++;
        const fim = dataValidaISO(anoFim, mesFim, Number(faixa[6]));
        if (fim && fim >= inicio) return { inicio, fim };
      }
    }
  }
  const unico = texto.match(
    /(Segunda|Terça|Terca|Quarta|Quinta|Sexta|Sábado|Sabado|Domingo)(?:-feira)?\s+(\d{1,2}) de (\w{3,9})\.?(?: de (\d{4}))?/i
  );
  if (unico) {
    const mes = MESES[unico[3].toLowerCase().slice(0, 3)];
    if (mes) {
      const inicio = unico[4]
        ? dataValidaISO(Number(unico[4]), mes, Number(unico[2]))
        : inferirAno(Number(unico[2]), mes, unico[1], hojeISO);
      if (inicio) return { inicio, fim: inicio };
    }
  }

  // 3) Rodapé: "Qui 14/01 a Dom 17/01" (ano opcional), ou "14/01/2027 a 17/01/2027".
  const numerica = texto.match(
    /(?:(Seg|Ter|Qua|Qui|Sex|S[áa]b|Dom)\s+)?(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?\s+a\s+(?:(Seg|Ter|Qua|Qui|Sex|S[áa]b|Dom)\s+)?(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?/i
  );
  if (numerica) {
    const inicio = numerica[4]
      ? dataValidaISO(Number(numerica[4]), Number(numerica[3]), Number(numerica[2]))
      : inferirAno(Number(numerica[2]), Number(numerica[3]), numerica[1] ?? null, hojeISO);
    if (inicio) {
      let anoFim = numerica[8] ? Number(numerica[8]) : Number(inicio.slice(0, 4));
      if (!numerica[8] && Number(numerica[7]) < Number(numerica[3])) anoFim++;
      const fim = dataValidaISO(anoFim, Number(numerica[7]), Number(numerica[6]));
      if (fim && fim >= inicio) return { inicio, fim };
    }
  }
  const numericaUnica = texto.match(/\b(\d{1,2})\/(\d{1,2})\/(\d{4})\b/);
  if (numericaUnica) {
    const inicio = dataValidaISO(
      Number(numericaUnica[3]),
      Number(numericaUnica[2]),
      Number(numericaUnica[1])
    );
    if (inicio) return { inicio, fim: inicio };
  }
  return null;
}

interface SedePlacar {
  arena: string;
  cidade: string;
  estado: string;
}

/** Sedes do DOM: linhas "<span class=grow>Arena</span><span>Cidade, UF</span>" dentro do bloco "Clubes sede". */
function extrairSedesDom(html: string): SedePlacar[] {
  const idx = html.search(/Clubes?\s+sede/i);
  if (idx < 0) return [];
  const bloco = html.slice(idx, idx + 6000);
  const fimBloco = bloco.search(/<\/details>/i);
  const trecho = fimBloco >= 0 ? bloco.slice(0, fimBloco) : bloco;
  const sedes: SedePlacar[] = [];
  const re = /<span[^>]*class="[^"]*\bgrow\b[^"]*"[^>]*>([\s\S]*?)<\/span>\s*<span[^>]*>([\s\S]*?)<\/span>/gi;
  for (const m of trecho.matchAll(re)) {
    const arena = stripHtml(m[1]).replace(/\s+/g, ' ').trim();
    const local = stripHtml(m[2]).replace(/\s+/g, ' ').trim();
    const parsed = local.match(/^(.+?)\s*[-–,]\s*([A-Za-zÀ-ú ]{2,30})$/);
    if (!parsed) continue;
    const cidade = parsed[1].trim();
    const estado = normalizarUFEstrita(parsed[2].trim());
    if (estado && cidadeRealValida(cidade)) sedes.push({ arena, cidade, estado });
  }
  return sedes;
}

/** Chips DOM do bloco "Categorias" (explícitos na página). */
function extrairCategoriasDom(html: string): string[] {
  const idx = html.search(/>Categorias</i);
  if (idx < 0) return [];
  const bloco = html.slice(idx, idx + 8000);
  const fimBloco = bloco.search(/<\/details>/i);
  const trecho = fimBloco >= 0 ? bloco.slice(0, fimBloco) : bloco;
  const cats: string[] = [];
  for (const m of trecho.matchAll(/<span[^>]*class="[^"]*rounded-lg[^"]*"[^>]*>([\s\S]*?)<\/span>/gi)) {
    const cat = stripHtml(m[1]).replace(/\s+/g, ' ').trim();
    if (cat && cat.length <= 40 && !cats.includes(cat)) cats.push(cat);
  }
  return cats.slice(0, 24);
}

function metaContent(html: string, prop: string): string {
  const re = new RegExp(
    `<meta[^>]+(?:property|name)=["']${prop}["'][^>]+content=["']([^"']*)["']`,
    'i'
  );
  const reInv = new RegExp(
    `<meta[^>]+content=["']([^"']*)["'][^>]+(?:property|name)=["']${prop}["']`,
    'i'
  );
  return stripHtml(html.match(re)?.[1] ?? html.match(reInv)?.[1] ?? '').trim();
}

interface LocalPlacar {
  cidade: string;
  estado: string;
  arena: string;
  endereco: string | null;
  outrasSedes: SedePlacar[];
}

function extrairLocalizacao(html: string, texto: string, titulo: string): LocalPlacar | null {
  // 1) Clubes sede (DOM) — fonte mais confiável da página.
  const sedes = extrairSedesDom(html);
  if (sedes.length > 0) {
    return {
      cidade: sedes[0].cidade,
      estado: sedes[0].estado,
      arena: sedes[0].arena,
      endereco: null,
      outrasSedes: sedes.slice(1),
    };
  }

  // 2) JSON-LD location (name/addressLocality/addressRegion/streetAddress).
  const ldCidade = html.match(/"addressLocality"\s*:\s*"([^"]+)"/i)?.[1]?.trim();
  const ldUf = normalizarUFEstrita(html.match(/"addressRegion"\s*:\s*"([^"]+)"/i)?.[1]);
  if (ldCidade && ldUf && cidadeRealValida(ldCidade)) {
    return {
      cidade: ldCidade,
      estado: ldUf,
      arena: html.match(/"location"\s*:\s*\{[^}]*"name"\s*:\s*"([^"]+)"/i)?.[1]?.trim() ?? '',
      endereco: html.match(/"streetAddress"\s*:\s*"([^"]+)"/i)?.[1]?.trim() || null,
      outrasSedes: [],
    };
  }

  // 3) Texto corrido do bloco "Clubes sede" (sem DOM reconhecível): só aceita
  //    se o trecho após o rótulo tiver separador claro antes da cidade, para
  //    não colar o nome do clube na cidade ("Padel Leste São Lourenço do Sul").
  const sedeTexto = texto.match(/Clubes?\s+sede\s+(.+?)(?:Categorias|Itens adicionais|Inscrições|Últimas vagas|$)/i)?.[1];
  if (sedeTexto) {
    const comSeparador = sedeTexto.match(/(?:[-–—|:]\s*)([A-ZÀ-Ú][^,]{1,50}?),\s*([A-Z]{2})\b/);
    const uf = normalizarUFEstrita(comSeparador?.[2]);
    if (comSeparador && uf && cidadeRealValida(comSeparador[1].trim())) {
      return { cidade: comSeparador[1].trim(), estado: uf, arena: '', endereco: null, outrasSedes: [] };
    }
  }

  // 4) Rótulos explícitos e metadados: "Local:", "Endereço:", og:description.
  const rotulado = texto.match(/(?:Local|Endereço|Endereco|Sede)\s*:\s*([^.]{3,120})/i)?.[1];
  for (const candidato of [rotulado, metaContent(html, 'og:description'), metaContent(html, 'description')]) {
    const achado = extrairCidadeUfDeTexto(candidato);
    if (achado) {
      return { ...achado, arena: '', endereco: rotulado?.trim() || null, outrasSedes: [] };
    }
  }

  // 5) Descrição do organizador (ex.: "Arena ... na Praia do Cassino, Rio
  //    Grande-RS") e, por último, o título.
  const organizador = texto.match(/Organizador\s+(.+?)\s+(?:Deixe uma mensagem|Sobre o evento)/)?.[1];
  for (const candidato of [organizador, titulo]) {
    const achado = extrairCidadeUfDeTexto(candidato);
    if (achado) return { ...achado, arena: '', endereco: null, outrasSedes: [] };
  }
  return null;
}

export function parsePlacarShareHtml(
  html: string,
  id: number,
  hojeISO = getTodayISO(),
  minDateD1 = getMinActiveDateISO()
): TorneioNormalizado | null {
  const titulo = metaContent(html, 'og:title') || metaContent(html, 'title');
  if (!titulo || titulo === 'Placar' || BLOQUEIO_NOME.test(titulo)) return null;

  const texto = stripHtml(html).replace(/\s+/g, ' ');
  // Aberto de verdade: "Inscrições abertas" ou "Últimas vagas" (id 855).
  // Encerrado/fechado explícito nunca entra.
  if (/inscri[çc][õo]es\s+(encerradas|fechadas)/i.test(texto)) return null;
  if (!/inscri[çc][õo]es\s+abertas|[úu]ltimas\s+vagas/i.test(texto)) return null;

  const esporte: EsporteSync | null = /beach\s*t[êe]nis|beach\s*tennis/i.test(texto)
    ? 'Beach Tennis'
    : /p[áa]del/i.test(texto)
      ? 'Padel'
      : /pickleball/i.test(texto)
        ? 'Pickleball'
        : /t[êe]nis/i.test(texto)
          ? 'Tênis'
          : null;
  if (!esporte) return null;

  const datas = extrairDatas(html, texto, hojeISO);
  if (!datas || !isTorneioVigenteD1(datas.inicio, datas.fim, minDateD1)) return null;

  const local = extrairLocalizacao(html, texto, titulo);
  if (!local || !temLocalizacaoEData({ cidade: local.cidade, estado: local.estado, data_inicio: datas.inicio })) {
    return null; // sem cidade/UF real após procurar em tudo: descarta
  }

  const categorias = extrairCategoriasDom(html);
  // Modalidade só do que está escrito nas categorias; sem evidência, [].
  const modalidades = extrairModalidades(categorias.join(' '), esporte, { semPadrao: true });
  const valor = texto.match(/a partir de\s+(R\$\s*[\d.]+,\d{2})/i)?.[1]?.replace(/\s+/g, ' ') ?? null;
  const imagem = normalizarUrlSegura(metaContent(html, 'og:image'));
  const url = `https://play.placar.app/share/t/${id}`;
  const descricao =
    local.outrasSedes.length > 0
      ? `Também com sede em ${local.outrasSedes
          .map((s) => `${s.arena ? `${s.arena} (${s.cidade}/${s.estado})` : `${s.cidade}/${s.estado}`}`)
          .join('; ')}.`
      : null;

  return {
    external_key: gerarExternalKey('placar', String(id)),
    titulo: titulo.slice(0, 140),
    esporte,
    data_inicio: datas.inicio,
    data_fim: datas.fim,
    prazo_inscricao: null, // não exposto na página pública; nunca inventar
    cidade: local.cidade,
    estado: local.estado,
    local_nome: local.arena || `${local.cidade} - ${local.estado}`,
    endereco: local.endereco,
    categorias,
    modalidades,
    plataforma_origem: 'Placar.app',
    source_platform: 'placar_app',
    source_url: url,
    source_external_id: String(id),
    ingestion_method: 'url_parser',
    verification_status: 'verified',
    link_inscricao: `https://subscriptions.placar.app/tournaments/${id}`,
    valor_inscricao: valor ? `A partir de ${valor}` : null,
    premiacao: null,
    descricao,
    imagem_url: imagem,
    campos_explicitos: {
      estado: true,
      local_nome: Boolean(local.arena),
      categorias: categorias.length > 0,
      modalidades: modalidades.length > 0,
    },
  };
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function coletarTorneiosPlacar(): Promise<{
  itens: TorneioNormalizado[];
  detalhes: string;
  permitirZero?: boolean;
}> {
  const hoje = getTodayISO();
  const diasDesdeAncora = Math.max(
    0,
    Math.floor((Date.parse(hoje) - Date.parse(ANCORA_DATA)) / 86400000)
  );
  const idMaximoEsperado = ANCORA_ID + diasDesdeAncora * 3 + 30;
  const idMinimo = Math.max(1, idMaximoEsperado - 90);
  const ids: number[] = [];
  for (let id = idMinimo; id <= idMaximoEsperado; id++) ids.push(id);

  const itens: TorneioNormalizado[] = [];
  let lidos = 0;
  let bloqueado = false;

  for (let i = 0; i < ids.length && !bloqueado; i += 5) {
    const lote = ids.slice(i, i + 5);
    const resultados = await Promise.all(
      lote.map(async (id) => {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 8000);
        try {
          const res = await fetch(`https://play.placar.app/share/t/${id}`, {
            headers: { 'User-Agent': USER_AGENT, Accept: 'text/html' },
            signal: controller.signal,
          });
          if (res.status === 403 || res.status === 429) return 'bloqueado' as const;
          if (!res.ok) return null;
          lidos++;
          return parsePlacarShareHtml(await res.text(), id);
        } catch {
          return null;
        } finally {
          clearTimeout(timer);
        }
      })
    );
    for (const r of resultados) {
      if (r === 'bloqueado') bloqueado = true;
      else if (r) itens.push(r);
    }
    if (i + 5 < ids.length) await sleep(600);
  }

  if (bloqueado && itens.length === 0) {
    throw new Error('Placar.app bloqueou a leitura pública (403/429); monitor interrompido sem insistir.');
  }

  return {
    itens,
    permitirZero: true,
    detalhes: `Janela de ids ${idMinimo}–${idMaximoEsperado} (${lidos} páginas públicas lidas); ${itens.length} torneios futuros com inscrições abertas e cidade/UF/data da sede. Sem prazo exposto na fonte: prazo não inventado.${bloqueado ? ' Leitura interrompida por bloqueio no meio da janela.' : ''}`,
  };
}
