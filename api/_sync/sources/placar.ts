import {
  gerarExternalKey,
  getMinActiveDateISO,
  getTodayISO,
  isTorneioVigenteD1,
  normalizarModalidadesPadrao,
  normalizarUFEstrita,
  normalizarUrlSegura,
  stripHtml,
} from '../normalizer.js';
import type { EsporteSync, TorneioNormalizado } from '../types.js';

// Placar.app: página pública de compartilhamento por torneio
// (play.placar.app/share/t/<id>, robots sem disallow; verificado 20/12/2026,
// ex. id 860 aberto). Não há listagem pública: monitor incremental de IDs
// recentes em janela deslizante por data, lote pequeno, parar em 403/429.
// Sem prazo de inscrição na página: prazo fica null, nunca inventado.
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
  domingo: 0, segunda: 1, 'terça': 2, terca: 2, quarta: 3,
  quinta: 4, sexta: 5, 'sábado': 6, sabado: 6,
};
const BLOQUEIO_NOME = /\b(interno|s[óo]cios|membros|clubistas|interclubes|condom[íi]nio)\b/i;

function inferirAno(dia: number, mes: number, diaSemana: string, hojeISO: string): string | null {
  const alvo = DIAS_SEMANA[diaSemana.toLowerCase()];
  if (alvo === undefined) return null;
  const anoHoje = Number(hojeISO.slice(0, 4));
  for (const ano of [anoHoje, anoHoje + 1]) {
    const d = new Date(Date.UTC(ano, mes - 1, dia));
    if (d.getUTCDay() === alvo) {
      return `${ano}-${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}`;
    }
  }
  return null; // ambíguo: não inventar
}

export function parsePlacarShareHtml(
  html: string,
  id: number,
  hojeISO = getTodayISO(),
  minDateD1 = getMinActiveDateISO()
): TorneioNormalizado | null {
  const og = html.match(/property=["']og:title["'][^>]+content=["']([^"']+)["']/i)?.[1]?.trim();
  if (!og || og === 'Placar') return null; // id inexistente/não publicado
  const titulo = stripHtml(og);
  if (!titulo || BLOQUEIO_NOME.test(titulo)) return null;

  const texto = stripHtml(html).replace(/\s+/g, ' ');
  if (!/Inscrições abertas/i.test(texto)) return null;

  const esporte: EsporteSync | null = /BEACH T[ÊE]NIS/i.test(texto)
    ? 'Beach Tennis'
    : /P[ÁA]DEL/i.test(texto)
      ? 'Padel'
      : /PICKLEBALL/i.test(texto)
        ? 'Pickleball'
        : /T[ÊE]NIS/i.test(texto)
          ? 'Tênis'
          : null;
  if (!esporte) return null;

  const m = texto.match(
    /(Segunda|Terça|Terca|Quarta|Quinta|Sexta|Sábado|Sabado|Domingo)(?:-feira)?\s+(\d{1,2}) de (\w{3})\.?\s+a\s+(?:\w+(?:-feira)?\s+)?(\d{1,2}) de (\w{3})/i
  );
  if (!m) return null;
  const mesInicio = MESES[m[3].toLowerCase()];
  const mesFim = MESES[m[5].toLowerCase()];
  if (!mesInicio || !mesFim) return null;
  const dataInicio = inferirAno(Number(m[2]), mesInicio, m[1], hojeISO);
  if (!dataInicio) return null;
  let anoFim = Number(dataInicio.slice(0, 4));
  if (mesFim < mesInicio) anoFim++;
  const dataFim = `${anoFim}-${String(mesFim).padStart(2, '0')}-${String(Number(m[4])).padStart(2, '0')}`;
  if (!isTorneioVigenteD1(dataInicio, dataFim, minDateD1)) return null;

  const organizador = texto.match(/Organizador\s+(.+?)\s+(?:Quadra|Sobre o evento|Clubes? sede)/)?.[1]?.trim() || '';
  const sede = texto.match(/Clubes? sede\s+(.+?),\s*([A-Z]{2})\b/);
  const uf = normalizarUFEstrita(sede?.[2]);
  let clube = organizador;
  let cidade = '';
  if (sede) {
    const resto = sede[1].trim();
    if (organizador && resto.startsWith(organizador)) {
      cidade = resto.slice(organizador.length).trim();
    } else {
      const partes = resto.split(/\s+/);
      cidade = partes.slice(-2).join(' ');
      clube = partes.slice(0, -2).join(' ');
    }
  }
  if (!cidade || !uf) return null;

  const imagem = normalizarUrlSegura(
    html.match(/property=["']og:image["'][^>]+content=["']([^"']+)["']/i)?.[1]
  );
  const url = `https://play.placar.app/share/t/${id}`;

  return {
    external_key: gerarExternalKey('placar', String(id)),
    titulo: titulo.slice(0, 140),
    esporte,
    data_inicio: dataInicio,
    data_fim: dataFim,
    prazo_inscricao: null,
    cidade,
    estado: uf,
    local_nome: clube || `${cidade} - ${uf}`,
    endereco: null,
    categorias: [],
    modalidades: normalizarModalidadesPadrao([], esporte),
    plataforma_origem: 'Placar.app',
    source_platform: 'placar_app',
    source_url: url,
    source_external_id: String(id),
    ingestion_method: 'url_parser',
    verification_status: 'verified',
    link_inscricao: `https://subscriptions.placar.app/tournaments/${id}`,
    valor_inscricao: null,
    premiacao: null,
    descricao: null,
    imagem_url: imagem,
    campos_explicitos: { estado: true, local_nome: Boolean(clube) },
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
    detalhes: `Janela de ids ${idMinimo}–${idMaximoEsperado} (${lidos} páginas públicas lidas); ${itens.length} torneios futuros com inscrições abertas. Sem prazo exposto na fonte: prazo não inventado.${bloqueado ? ' Leitura interrompida por bloqueio no meio da janela.' : ''}`,
  };
}
