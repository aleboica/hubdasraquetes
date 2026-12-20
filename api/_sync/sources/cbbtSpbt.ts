import {
  gerarExternalKey,
  getMinActiveDateISO,
  isTorneioVigenteD1,
  normalizarDataISO,
  normalizarModalidadesPadrao,
  normalizarUF,
  normalizarUFEstrita,
  normalizarUrlSegura,
  stripHtml,
} from '../normalizer.js';
import type { TorneioNormalizado } from '../types.js';

const USER_AGENT =
  'Mozilla/5.0 (compatible; HubDasRaquetesBot/1.0; +https://github.com/aleboica/hubdasraquetes)';

export async function coletarTorneiosCbbtSpbt(): Promise<{
  itens: TorneioNormalizado[];
  detalhes: string;
  permitirZero?: boolean;
}> {
  const minDateD1 = getMinActiveDateISO();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10000);

  try {
    const res = await fetch('https://cbbtennis.com.br/torneios-2/', {
      headers: {
        'User-Agent': USER_AGENT,
        Accept: 'text/html,application/xhtml+xml',
      },
      signal: controller.signal,
    });
    if (!res.ok) {
      return {
        itens: [],
        permitirZero: true,
        detalhes: `CBBT retornou HTTP ${res.status}.`,
      };
    }

    const html = await res.text();
    const linhas = stripHtml(html)
      .split(/\r?\n/)
      .map((l) => l.replace(/\s+/g, ' ').trim())
      .filter((l) => l.length >= 10);

    const porChave = new Map<string, TorneioNormalizado>();

    for (const linha of linhas) {
      const mData = linha.match(
        /\b(\d{1,2})\/(\d{1,2})\/(202[6-9])(?:\s*(?:a|ate|até|-)\s*(\d{1,2})\/(\d{1,2})\/(202[6-9]))?\b/i
      );
      if (!mData) continue;

      const dataInicio = normalizarDataISO(`${mData[1]}/${mData[2]}/${mData[3]}`);
      if (!dataInicio) continue;
      const dataFim =
        mData[4] && mData[5] && mData[6]
          ? normalizarDataISO(`${mData[4]}/${mData[5]}/${mData[6]}`) ?? dataInicio
          : dataInicio;

      if (!isTorneioVigenteD1(dataInicio, dataFim, minDateD1)) continue;

      let cidade = 'São Paulo';
      let estado = 'SP';
      const mLocal = linha.match(
        /\b([A-ZÀ-Ú][A-Za-zÀ-ú'´`]+(?:\s+(?:de|da|do|das|dos|[A-ZÀ-Ú][A-Za-zÀ-ú'´`]+)){0,3})\s*[-/]\s*([A-Z]{2})\b/
      );
      if (mLocal) {
        const uf = normalizarUFEstrita(mLocal[2]);
        if (uf) {
          cidade = mLocal[1].trim();
          estado = uf;
        }
      }

      const titulo = linha
        .replace(mData[0], '')
        .replace(/^[-–|:\s]+/, '')
        .trim()
        .slice(0, 120);
      if (titulo.length < 4) continue;

      const link = normalizarUrlSegura('https://cbbtennis.com.br/torneios-2/')!;
      const key = gerarExternalKey('cbbt_spbt', `${dataInicio}-${cidade}-${titulo.slice(0, 40)}`);
      if (porChave.has(key)) continue;

      porChave.set(key, {
        external_key: key,
        titulo,
        esporte: 'Beach Tennis',
        data_inicio: dataInicio,
        data_fim: dataFim,
        prazo_inscricao: dataInicio,
        cidade,
        estado: normalizarUF(estado),
        local_nome: `${cidade} · CBBT / SPBT Tour`,
        endereco: null,
        categorias: ['Iniciante', 'D', 'C', 'B', 'A', 'Open'],
        modalidades: normalizarModalidadesPadrao([], 'Beach Tennis'),
        plataforma_origem: 'CBBT / SPBT Tour',
        source_platform: 'cbbt_spbt',
        source_url: link,
        source_external_id: key,
        ingestion_method: 'api_feed',
        verification_status: 'verified',
        link_inscricao: link,
        valor_inscricao: null,
        premiacao: 'Etapa oficial CBBT / SPBT Tour',
        descricao: 'Etapa listada no calendário público da Confederação Brasileira de Beach Tennis (CBBT).',
        imagem_url: null,
      });
    }

    const itens = Array.from(porChave.values());
    return {
      itens,
      permitirZero: true,
      detalhes: `${linhas.length} linhas do calendário CBBT analisadas; ${itens.length} etapas D+1 extraídas (deduplicadas via dedupe_key).`,
    };
  } catch (err) {
    return {
      itens: [],
      permitirZero: true,
      detalhes: err instanceof Error ? err.message : 'Falha ao consultar CBBT.',
    };
  } finally {
    clearTimeout(timer);
  }
}
