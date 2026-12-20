import {
  gerarExternalKey,
  getMinActiveDateISO,
  getTodayISO,
  isTorneioVigenteD1,
  extrairCidadeUfTexto,
  normalizarTextoComparacao,
  stripHtml,
  temLocalizacaoReal,
} from '../normalizer.js';
import type { TorneioNormalizado } from '../types.js';

const USER_AGENT =
  'Mozilla/5.0 (compatible; HubDasRaquetesBot/1.0; +https://github.com/aleboica/hubdasraquetes)';

const MESES_SLUG: Record<number, string> = {
  1: 'janeiro',
  2: 'fevereiro',
  3: 'marco',
  4: 'abril',
  5: 'maio',
  6: 'junho',
  7: 'julho',
  8: 'agosto',
  9: 'setembro',
  10: 'outubro',
  11: 'novembro',
  12: 'dezembro',
};

const MESES_ABREV: Record<string, string> = {
  JAN: '01',
  FEV: '02',
  MAR: '03',
  ABR: '04',
  MAI: '05',
  JUN: '06',
  JUL: '07',
  AGO: '08',
  SET: '09',
  OUT: '10',
  NOV: '11',
  DEZ: '12',
};

function inferirCidadeUfPadel(titulo: string, local: string): { cidade: string; estado: string } | null {
  const texto = `${titulo} ${local}`;

  // Padrão explícito: "Cidade - UF" ou "Cidade/UF"
  const explicit = texto.match(/([A-ZÀ-Ú][a-zà-ú]+(?:\s+[A-ZÀ-Úa-zà-ú]+){0,3})\s*[-/]\s*(AC|AL|AP|AM|BA|CE|DF|ES|GO|MA|MT|MS|MG|PA|PB|PR|PE|PI|RJ|RN|RS|RO|RR|SC|SP|SE|TO)\b/);
  if (explicit) {
    return { cidade: explicit[1].trim(), estado: explicit[2].toUpperCase() };
  }

  const norm = normalizarTextoComparacao(texto);
  if (norm.includes('curitiba') || norm.includes('cwb') || norm.includes('fppr')) {
    return { cidade: 'Curitiba', estado: 'PR' };
  }
  if (norm.includes('fortaleza')) return { cidade: 'Fortaleza', estado: 'CE' };
  if (norm.includes('ponta pora')) return { cidade: 'Ponta Porã', estado: 'MS' };
  if (norm.includes('campo grande')) return { cidade: 'Campo Grande', estado: 'MS' };
  if (norm.includes('santa rosa')) return { cidade: 'Santa Rosa', estado: 'RS' };
  if (norm.includes('porto alegre') || norm.includes('gaucha')) {
    return { cidade: 'Porto Alegre', estado: 'RS' };
  }
  if (norm.includes('florianopolis') || norm.includes('balneario') || norm.includes('joinville')) {
    return { cidade: 'Florianópolis', estado: 'SC' };
  }
  if (norm.includes('sao paulo')) return { cidade: 'São Paulo', estado: 'SP' };
  if (norm.includes('sul-mato-grossense')) return { cidade: 'Campo Grande', estado: 'MS' };

  // Busca aprofundada no texto do card; sem evidência, não entra
  // (antes entrava como "Brasil - PR", cidade inventada).
  return extrairCidadeUfTexto(texto);
}

function parseCardsCobrapa(
  html: string,
  ano: number,
  mesPadrao: number,
  hoje: string
): TorneioNormalizado[] {
  const itens: TorneioNormalizado[] = [];
  const cardRegex =
    /<a\s+href="(https:\/\/www\.cobrapa\.com\.br\/agenda-torneios\/,(\d+)\/[^"]+)"[^>]*>([\s\S]*?)<\/a>/gi;

  let m: RegExpExecArray | null;
  while ((m = cardRegex.exec(html)) !== null) {
    const link = m[1];
    const id = m[2];
    const inner = m[3];

    const h2 = inner.match(/<h2[^>]*>([\s\S]*?)<\/h2>/i);
    const titulo = h2 ? stripHtml(h2[1]) : '';
    if (!titulo) continue;

    const pMatch = inner.match(/<p[^>]*>([\s\S]*?)<\/p>/i);
    const descricao = pMatch ? stripHtml(pMatch[1]) : '';

    const localMatch = inner.match(/fa-map-marker-alt[^>]*><\/i>([\s\S]*?)<\/div>/i);
    const localNome = localMatch ? stripHtml(localMatch[1]) : '';

    const badgeMatch = inner.match(/<div class="badge">([\s\S]*?)<\/div>/i);
    const badgeHtml = badgeMatch ? badgeMatch[1] : '';
    const dias = Array.from(badgeHtml.matchAll(/<h5[^>]*>\s*(\d{1,2})\s*<\/h5>/gi)).map((x) =>
      x[1].padStart(2, '0')
    );
    const mesesBadge = Array.from(badgeHtml.matchAll(/\b(JAN|FEV|MAR|ABR|MAI|JUN|JUL|AGO|SET|OUT|NOV|DEZ)\b/gi)).map(
      (x) => MESES_ABREV[x[1].toUpperCase()] ?? String(mesPadrao).padStart(2, '0')
    );

    const diaIni = dias[0] ?? '01';
    const diaFim = dias[1] ?? diaIni;
    const mesIni = mesesBadge[0] ?? String(mesPadrao).padStart(2, '0');
    const mesFim = mesesBadge[1] ?? mesIni;
    const anoFim = Number(mesFim) < Number(mesIni) ? ano + 1 : ano;

    const dataInicio = `${ano}-${mesIni}-${diaIni}`;
    const dataFim = `${anoFim}-${mesFim}-${diaFim}`;
    if (!isTorneioVigenteD1(dataInicio, dataFim, hoje)) continue;

    const local = inferirCidadeUfPadel(titulo, `${localNome} ${descricao}`);
    if (!local || !temLocalizacaoReal(local.cidade, local.estado)) continue;
    const { cidade, estado } = local;

    itens.push({
      external_key: gerarExternalKey('cobrapa', id),
      titulo,
      esporte: 'Padel',
      data_inicio: dataInicio,
      data_fim: dataFim,
      prazo_inscricao: null,
      cidade,
      estado,
      local_nome: localNome || `${cidade} - ${estado}`,
      endereco: null,
      categorias: [],
      modalidades: [],
      plataforma_origem: 'COBRAPA',
      link_inscricao: link,
      valor_inscricao: null,
      premiacao: descricao || 'Etapa oficial no calendário da Confederação Brasileira de Padel',
      descricao:
        descricao ||
        'Torneio oficial listado na agenda nacional da COBRAPA (Confederação Brasileira de Padel).',
      imagem_url: null,
    });
  }

  return itens;
}

export async function coletarTorneiosCobrapa(mesesAFrente = 12): Promise<{
  itens: TorneioNormalizado[];
  detalhes: string;
}> {
  const hoje = getTodayISO();
  const minDateD1 = getMinActiveDateISO(hoje);
  const [anoAtual, mesAtual] = hoje.split('-').map(Number);

  const mesesAlvo: { ano: number; mes: number }[] = [];
  for (let offset = 0; offset <= mesesAFrente; offset++) {
    const d = new Date(Date.UTC(anoAtual, mesAtual - 1 + offset, 1));
    mesesAlvo.push({ ano: d.getUTCFullYear(), mes: d.getUTCMonth() + 1 });
  }

  const porChave = new Map<string, TorneioNormalizado>();
  let mesesLidos = 0;

  for (let i = 0; i < mesesAlvo.length; i += 4) {
    const lote = mesesAlvo.slice(i, i + 4);
    const resultados = await Promise.all(
      lote.map(async ({ ano, mes }) => {
        const slug = MESES_SLUG[mes];
        const ym = `${ano}${String(mes).padStart(2, '0')}`;
        const url = `https://www.cobrapa.com.br/agenda-torneios/${ym}/eventos-${slug}-${ano}.html`;
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 9000);
        try {
          const res = await fetch(url, {
            headers: { 'User-Agent': USER_AGENT, Accept: 'text/html' },
            signal: controller.signal,
          });
          if (!res.ok) return [];
          const html = await res.text();
          mesesLidos += 1;
          return parseCardsCobrapa(html, ano, mes, minDateD1);
        } catch {
          return [];
        } finally {
          clearTimeout(timer);
        }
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
    detalhes: `${mesesLidos}/${mesesAlvo.length} meses da agenda COBRAPA lidos; ${itens.length} torneios futuros de Padel extraídos.`,
  };
}
