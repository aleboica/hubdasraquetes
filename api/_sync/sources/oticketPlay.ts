import {
  classificarEsporte,
  gerarExternalKey,
  getMinActiveDateISO,
  isTorneioVigenteD1,
  extrairCidadeUfTexto,
  normalizarDataISO,
  normalizarUFEstrita,
  normalizarUrlSegura,
  temLocalizacaoReal,
} from '../normalizer.js';
import type { TorneioNormalizado } from '../types.js';

const USER_AGENT =
  'Mozilla/5.0 (compatible; HubDasRaquetesBot/1.0; +https://github.com/aleboica/hubdasraquetes)';

interface OTicketEvent {
  id?: number;
  name?: string;
  date?: string;
  end_date?: string;
  state?: string;
  city?: string;
  place?: string;
  custom_url?: string;
  modality?: number;
  app_image?: string;
  producer_fantasy_name?: string;
  registration_end_max?: string;
}

async function fetchJson(url: string): Promise<OTicketEvent[]> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10000);
  try {
    const res = await fetch(url, {
      headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
      signal: controller.signal,
    });
    if (!res.ok) return [];
    const data = (await res.json()) as { result?: OTicketEvent[] };
    return Array.isArray(data.result) ? data.result : [];
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

export async function coletarTorneiosOTicketPlay(): Promise<{
  itens: TorneioNormalizado[];
  detalhes: string;
  permitirZero?: boolean;
}> {
  const minDateD1 = getMinActiveDateISO();

  // modality=2 corresponde a Beach Tennis/Raquete no OTicket Play; consultamos também lista geral filtrando por raquete
  const [mod2, geral] = await Promise.all([
    fetchJson('https://api.oticketplay.com.br/events?modality=2&status=upcoming_and_ongoing&limit=200'),
    fetchJson('https://api.oticketplay.com.br/events?status=upcoming_and_ongoing&limit=200'),
  ]);

  const porChave = new Map<string, TorneioNormalizado>();
  const candidatos = [...mod2, ...geral];

  for (const ev of candidatos) {
    if (!ev.id || !ev.name) continue;
    const esporte = ev.modality === 2 ? (classificarEsporte(ev.name) ?? 'Beach Tennis') : classificarEsporte(ev.name);
    if (!esporte) continue;

    const dataInicio = normalizarDataISO(ev.date);
    if (!dataInicio) continue;
    const dataFim = normalizarDataISO(ev.end_date) ?? dataInicio;
    if (!isTorneioVigenteD1(dataInicio, dataFim, minDateD1)) continue;

    // Localização vital: cidade/UF da API ou do texto do local; sem isso, fora.
    let cidade = (ev.city || '').trim();
    let estado = normalizarUFEstrita(ev.state) ?? '';
    if (!temLocalizacaoReal(cidade, estado)) {
      const aprofundada = extrairCidadeUfTexto(
        [ev.place, ev.name, ev.producer_fantasy_name].filter(Boolean).join(' · ')
      );
      if (aprofundada) ({ cidade, estado } = aprofundada);
    }
    if (!temLocalizacaoReal(cidade, estado)) continue;

    const link = ev.custom_url
      ? `https://oticketplay.com.br/event/${ev.custom_url}`
      : `https://oticketplay.com.br/events`;
    const imagem = ev.app_image
      ? normalizarUrlSegura(`https://img.oticketplay.com.br/unsafe/fit-in/1200x1200/${ev.app_image}`)
      : null;

    const key = gerarExternalKey('oticketplay', String(ev.id));
    if (!porChave.has(key)) {
      porChave.set(key, {
        external_key: key,
        titulo: ev.name.trim(),
        esporte,
        data_inicio: dataInicio,
        data_fim: dataFim,
        prazo_inscricao: normalizarDataISO(ev.registration_end_max),
        cidade,
        estado,
        local_nome: (ev.place || ev.producer_fantasy_name || `${cidade} - ${estado}`).trim(),
        endereco: null,
        categorias: [],
        modalidades: [],
        plataforma_origem: 'OTicket Play',
        link_inscricao: link,
        valor_inscricao: null,
        premiacao: ev.producer_fantasy_name ? `Produção ${ev.producer_fantasy_name}` : null,
        descricao: `Etapa pública publicada no OTicket Play (${cidade} - ${estado}).`,
        imagem_url: imagem,
      });
    }
  }

  const itens = Array.from(porChave.values());
  // Diagnóstico 20/12/2026: API pública viva, mas modality=2 (raquete) está
  // vazia e a lista geral só tem corrida de rua — zero genuíno, não falha.
  // Se a API parar de responder (geral vazio), aí sim é alerta.
  const apiViva = geral.length > 0;
  return {
    itens,
    permitirZero: apiViva,
    detalhes:
      `${mod2.length} eventos em modality=2 e ${geral.length} gerais analisados na API do OTicket Play; ` +
      `${itens.length} torneios de raquete futuros encontrados.` +
      (itens.length === 0 && apiViva
        ? ' API respondendo, mas sem torneio de raquete futuro hoje (só corrida) — zero esperado, monitorado diariamente.'
        : ''),
  };
}
