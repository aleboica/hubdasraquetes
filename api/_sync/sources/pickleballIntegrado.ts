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
import type { TorneioNormalizado } from '../types.js';

const USER_AGENT =
  'Mozilla/5.0 (compatible; HubDasRaquetesBot/1.0; +https://github.com/aleboica/hubdasraquetes)';

const CATEGORIAS_PK = [
  { id: 0, label: 'Geral / Open', categorias: ['Iniciante', '3.0', '3.5', '4.0', '4.5', 'Open'] },
  { id: 22, label: 'Classes', categorias: ['Iniciante', '3.0', '3.5', '4.0', '4.5', 'Open'] },
  { id: 5, label: 'Seniors', categorias: ['35+', '50+', '60+'] },
  { id: 2, label: 'Juvenil', categorias: ['Juvenil', 'Sub-18'] },
  { id: 29, label: 'Pickleball Kids', categorias: ['Kids'] },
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
  let paginasOk = 0;

  for (let i = 0; i < alvos.length; i += 6) {
    const lote = alvos.slice(i, i + 6);
    await Promise.all(
      lote.map(async ({ cat, ano, mes }) => {
        const url = `https://pickleballintegrado.com.br/new_torneio/index3/0/${cat.id}/${ano}/${mes}`;
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 9000);
        try {
          const res = await fetch(url, {
            headers: { 'User-Agent': USER_AGENT, Accept: 'text/html' },
            signal: controller.signal,
          });
          if (!res.ok) return;
          const html = await res.text();
          paginasOk += 1;

          const trRegex = /<tr\b[^>]*>([\s\S]*?)<\/tr>/gi;
          let trMatch: RegExpExecArray | null;
          while ((trMatch = trRegex.exec(html)) !== null) {
            const rowHtml = trMatch[1];
            const idMatch = rowHtml.match(/\/torneio_painel_info\/index\/(\d+)/i);
            if (!idMatch) continue;
            const id = idMatch[1];

            const tds = Array.from(rowHtml.matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi)).map((m) => m[1]);
            if (tds.length < 5) continue;

            const firstCol = tds[0];
            const tituloMatch = firstCol.match(/<div class="name-info"[^>]*>([\s\S]*?)<\/div>/i);
            const titulo = tituloMatch ? stripHtml(tituloMatch[1]) : '';
            if (!titulo) continue;

            const statusCol = normalizarTextoComparacao(stripHtml(firstCol));
            if (statusCol.includes('cancelado') || statusCol.includes('finalizado')) continue;

            const orgMatch = firstCol.match(/Criado por\s*<a[^>]*>([\s\S]*?)<\/a>/i);
            const organizador = orgMatch ? stripHtml(orgMatch[1]) : 'CBP / Federação';

            const cidadeUfTexto = stripHtml(tds[1]);
            const cidadeUf = cidadeUfTexto.split(/\s*-\s*/);
            let cidade = (cidadeUf[0] || '').trim();
            let estado =
              normalizarUFEstrita(cidadeUf[1]) ??
              normalizarUFEstrita(organizador.match(/\(([A-Z]{2})\)/)?.[1]) ??
              '';
            if (!temLocalizacaoReal(cidade, estado)) {
              const aprofundada = extrairCidadeUfTexto(`${cidadeUfTexto} ${titulo} ${organizador}`);
              if (aprofundada) ({ cidade, estado } = aprofundada);
            }
            if (!temLocalizacaoReal(cidade, estado)) continue;

            const datasInsc = parseRangeDatas(stripHtml(tds[3]), ano);
            const datasTorn = parseRangeDatas(stripHtml(tds[4]), ano);
            if (!datasTorn || !isTorneioVigenteD1(datasTorn.inicio, datasTorn.fim, minDateD1)) continue;

            const key = gerarExternalKey('pickleballintegrado', id);
            if (!porChave.has(key)) {
              porChave.set(key, {
                external_key: key,
                titulo,
                esporte: 'Pickleball',
                data_inicio: datasTorn.inicio,
                data_fim: datasTorn.fim,
                prazo_inscricao: datasInsc?.fim ?? null,
                cidade,
                estado,
                local_nome: `${organizador} · ${cidade}`,
                endereco: null,
                categorias: [],
                modalidades: [],
                plataforma_origem: 'Pickleball Integrado',
                link_inscricao: `https://pickleballintegrado.com.br/torneio_painel_info/index/${id}`,
                valor_inscricao: null,
                premiacao: `Chancela ${organizador} · ${cat.label}`,
                descricao: `Torneio oficial de Pickleball (${cat.label}) organizado por ${organizador}. Inscrições e regulamento no Pickleball Integrado.`,
                imagem_url: null,
              });
            }
          }
        } catch {
          // ignora página individual com timeout
        } finally {
          clearTimeout(timer);
        }
      })
    );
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
      `${paginasOk}/${alvos.length} tabelas mensais do Pickleball Integrado (CBP) lidas; ${itens.length} torneios futuros extraídos.` +
      (itens.length === 0
        ? ' Calendário sem torneio futuro publicado agora (temporada encerrada) — zero esperado, monitorado diariamente.'
        : ''),
  };
}
