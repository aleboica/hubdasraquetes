import {
  classificarEsporte,
  gerarExternalKey,
  getMinActiveDateISO,
  isTorneioVigenteD1,
  normalizarDataISO,
  normalizarTextoComparacao,
  normalizarUF,
  normalizarUrlSegura,
  stripHtml,
} from '../normalizer.js';
import type { TorneioNormalizado } from '../types.js';

const USER_AGENT =
  'Mozilla/5.0 (compatible; HubDasRaquetesBot/1.0; +https://github.com/aleboica/hubdasraquetes)';

export async function coletarTorneiosTorneioJa(): Promise<{
  itens: TorneioNormalizado[];
  detalhes: string;
}> {
  const minDateD1 = getMinActiveDateISO();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);

  try {
    const res = await fetch('https://torneioja.com.br/torneios', {
      headers: { 'User-Agent': USER_AGENT, Accept: 'text/html' },
      signal: controller.signal,
    });
    if (!res.ok) {
      return { itens: [], detalhes: `TorneioJá retornou HTTP ${res.status}.` };
    }

    const html = await res.text();
    const blocos = html.split(/<div class="box box-default">/i).slice(1);
    const porChave = new Map<string, TorneioNormalizado>();

    for (const bloco of blocos) {
      const linkMatch = bloco.match(/href="(https:\/\/torneioja\.com\.br\/torneio\/(\d+))"/i);
      if (!linkMatch) continue;
      const link = linkMatch[1];
      const id = linkMatch[2];

      const headerMatch = bloco.match(/<div class="box-header"[^>]*>([\s\S]*?)<\/div>/i);
      const titulo = headerMatch ? stripHtml(headerMatch[1]) : '';
      if (!titulo || titulo.replace(/[.-\s]/g, '').length < 3) continue;

      const situacaoMatch = bloco.match(/Situa[çc][ãa]o:\s*<i[^>]*>([\s\S]*?)<\/i>/i);
      const situacao = situacaoMatch ? normalizarTextoComparacao(stripHtml(situacaoMatch[1])) : '';
      if (situacao.includes('encerrad') || situacao.includes('cancelad') || situacao.includes('finalizad')) {
        continue;
      }

      const localMatch = bloco.match(/Local:\s*([^<\n]+)/i);
      const localRaw = localMatch ? stripHtml(localMatch[1]) : 'Brasil - SC';
      const localParts = localRaw.split(/\s*[-/]\s*/);
      const cidade = (localParts[0] || 'Brasil').trim();
      const estado = normalizarUF(localParts[1] || 'SC');

      const dataMatch = bloco.match(
        /Data:\s*(\d{2}\/\d{2}\/\d{4})(?:\s*(?:at[ée]|a|-)\s*(\d{2}\/\d{2}\/\d{4}))?/i
      );
      const dataInicio = dataMatch ? normalizarDataISO(dataMatch[1]) : null;
      if (!dataInicio) continue;
      const dataFim = (dataMatch?.[2] ? normalizarDataISO(dataMatch[2]) : null) ?? dataInicio;
      if (!isTorneioVigenteD1(dataInicio, dataFim, minDateD1)) continue;

      const prazoMatch = bloco.match(/Data Final Inscri[çc][õo]es:\s*(\d{2}\/\d{2}\/\d{4})/i);
      const prazo = prazoMatch ? normalizarDataISO(prazoMatch[1]) : dataInicio;

      const imgMatch = bloco.match(/src="(\/imagens\/torneio\/[^"]+)"/i);
      const imagemUrl = imgMatch
        ? normalizarUrlSegura(`https://torneioja.com.br${imgMatch[1]}`)
        : null;

      // TorneioJá é focado majoritariamente em Beach Tennis, com etapas pontuais de Tênis/Padel/Pickleball
      const esporteDetectado = classificarEsporte(titulo) ?? 'Beach Tennis';
      const key = gerarExternalKey('torneioja', id);

      if (!porChave.has(key)) {
        porChave.set(key, {
          external_key: key,
          titulo,
          esporte: esporteDetectado,
          data_inicio: dataInicio,
          data_fim: dataFim,
          prazo_inscricao: prazo,
          cidade,
          estado,
          local_nome: `${cidade} - ${estado}`,
          endereco: null,
          categorias: ['Iniciante', 'D', 'C', 'B', 'A', 'Open'],
          modalidades: ['Dupla Masculina', 'Dupla Feminina', 'Mista'],
          plataforma_origem: 'Torneios Já',
          link_inscricao: link,
          valor_inscricao: null,
          premiacao: situacao ? `Status no TorneioJá: ${situacao}` : null,
          descricao: `Torneio público listado no TorneioJá em ${cidade} - ${estado}. Inscrições e chaves oficiais direto na plataforma.`,
          imagem_url: imagemUrl,
        });
      }
    }

    // 2. Complementa com a Agenda oficial (Save The Date / 2027) em /agenda_torneios
    let extraAgenda = 0;
    try {
      const resAgenda = await fetch('https://torneioja.com.br/agenda_torneios', {
        headers: { 'User-Agent': USER_AGENT, Accept: 'text/html' },
        signal: controller.signal,
      });
      if (resAgenda.ok) {
        const htmlAgenda = await resAgenda.text();
        const evRegex =
          /\{title:\s*'([^']+)',\s*start:\s*'(\d{4}-\d{2}-\d{2})[^']*',\s*end:\s*'(\d{4}-\d{2}-\d{2})[^']*',\s*url:\s*'(https:\/\/torneioja\.com\.br\/torneio\/(\d+))'/gi;
        let evMatch: RegExpExecArray | null;
        while ((evMatch = evRegex.exec(htmlAgenda)) !== null) {
          const titulo = stripHtml(evMatch[1]);
          const dataInicio = evMatch[2];
          const dataFim = evMatch[3] >= dataInicio ? evMatch[3] : dataInicio;
          const link = evMatch[4];
          const id = evMatch[5];

          if (!titulo || titulo.replace(/[.-\s]/g, '').length < 3) continue;
          if (!isTorneioVigenteD1(dataInicio, dataFim, minDateD1)) continue;

          const key = gerarExternalKey('torneioja', id);
          if (porChave.has(key)) continue;

          const esporteDetectado = classificarEsporte(titulo) ?? 'Beach Tennis';
          porChave.set(key, {
            external_key: key,
            titulo,
            esporte: esporteDetectado,
            data_inicio: dataInicio,
            data_fim: dataFim,
            prazo_inscricao: dataInicio,
            cidade: 'Santa Catarina',
            estado: 'SC',
            local_nome: 'Agenda Oficial TorneioJá',
            endereco: null,
            categorias: ['Iniciante', 'D', 'C', 'B', 'A', 'Open'],
            modalidades: ['Dupla Masculina', 'Dupla Feminina', 'Mista'],
            plataforma_origem: 'Torneios Já',
            link_inscricao: link,
            valor_inscricao: null,
            premiacao: 'Save The Date confirmado no TorneioJá',
            descricao: `Etapa agendada oficialmente no calendário público do TorneioJá. Acesse a página oficial para conferir arena, categorias e abertura de inscrições.`,
            imagem_url: null,
          });
          extraAgenda += 1;
        }
      }
    } catch {
      // Agenda complementar opcional; mantém resultados principais de /torneios
    }

    const itens = Array.from(porChave.values());
    return {
      itens,
      detalhes: `${blocos.length} cards públicos + ${extraAgenda} etapas futuras da agenda TorneioJá; ${itens.length} torneios futuros extraídos.`,
    };
  } catch (err) {
    return {
      itens: [],
      detalhes: err instanceof Error ? err.message : 'Falha ao consultar TorneioJá.',
    };
  } finally {
    clearTimeout(timer);
  }
}
