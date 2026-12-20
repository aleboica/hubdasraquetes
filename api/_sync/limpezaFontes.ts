// Limpeza de registros gravados pelos coletores antes da correção de
// localização/data (20/12/2026), que preenchiam dado inventado: cidade
// padrão (São Paulo/SP, Brasil/PR, Brasil/SC, Santa Catarina/SC), prazo =
// data de início, categorias/modalidades fixas e local/descrição genéricos.
//
// Vale para TODAS as fontes exceto LetzPlay (frente separada, não tocar).
// A classificação é conservadora: só marca como inventado o que bate com os
// padrões exatos que o código antigo gerava, combinados entre si — ou o que
// não tem localização real (cidade genérica/UF inválida), que pela regra da
// usuária não pode ficar publicado. Um torneio real em São Paulo/SP com
// prazo e categorias de verdade não é tocado. Nada é apagado: campo
// inventado é zerado e registro sem localização real é despublicado
// (rascunho/pending_review) para conferência.

import { temLocalizacaoReal } from './normalizer.js';

export const FONTES_LIMPEZA = [
  'ticket_sports', 'pro_torneios', 'cbbt_spbt', 'rankedin',
  'tenis_integrado', 'torneio_ja', 'pickleball_integrado', 'cobrapa',
  'itf_bt', 'oticket_play', 'ranking_bt', 'tournify', 'sympla',
  'gripo', 'placar_app', 'boraproplay', 'manual_form',
] as const;

export interface RegistroLimpeza {
  id: string;
  titulo: string;
  data_inicio: string;
  prazo_inscricao: string | null;
  cidade: string;
  estado: string;
  local_nome: string | null;
  categorias: string[] | null;
  modalidades: string[] | null;
  descricao: string | null;
  plataforma_origem: string | null;
  source_platform: string | null;
  status: string;
  link_inscricao: string | null;
}

export interface PlanoLimpeza {
  id: string;
  titulo: string;
  fonte: string;
  motivos: string[];
  limparPrazo: boolean;
  limparCategorias: boolean;
  limparModalidades: boolean;
  limparLocal: boolean;
  limparDescricao: boolean;
  despublicar: boolean;
}

const CATEGORIAS_FIXAS: string[][] = [
  ['Iniciante', 'D', 'C', 'B', 'A', 'Open'],
  ['Iniciante', 'C', 'B', 'Open'],
  ['1ª', '2ª', '3ª', '4ª', '5ª', 'Open'],
  ['Iniciante', '3.0', '3.5', '4.0', '4.5', 'Open'],
  ['1ª Classe', '2ª Classe', '3ª Classe', '4ª Classe', '5ª Classe'],
  ['12 Anos', '14 Anos', '16 Anos', '18 Anos'],
  ['35+', '45+', '55+', '65+'],
  ['35+', '50+', '60+'],
];
const MODALIDADES_FIXAS: string[][] = [
  ['Dupla Masculina', 'Dupla Feminina', 'Mista'],
  ['Simples', 'Dupla Masculina', 'Dupla Feminina'],
  ['Simples', 'Dupla Masculina', 'Dupla Feminina', 'Mista'],
  ['Dupla Masculina', 'Dupla Feminina'],
  ['Simples', 'Duplas'],
  ['Duplas Masculina', 'Duplas Feminina'],
];

function mesmoConjunto(a: string[] | null, b: string[]): boolean {
  if (!a || a.length !== b.length) return false;
  const sa = [...a].sort();
  const sb = [...b].sort();
  return sa.every((v, i) => v === sb[i]);
}

function dataISO(valor: string | null): string {
  return (valor ?? '').slice(0, 10);
}

export function fonteDoRegistro(r: RegistroLimpeza): string | null {
  if (r.source_platform === 'letzplay') return null;
  if (r.source_platform && (FONTES_LIMPEZA as readonly string[]).includes(r.source_platform)) {
    return r.source_platform;
  }
  const origem = (r.plataforma_origem ?? '').toLowerCase();
  const link = (r.link_inscricao ?? '').toLowerCase();
  if (origem.includes('letzplay') || link.includes('letzplay.')) return null;
  if (origem.includes('ticket sports') || link.includes('ticketsports.com.br')) return 'ticket_sports';
  if (origem.includes('pró torneios') || origem.includes('pro torneios') || link.includes('protorneios.com.br')) return 'pro_torneios';
  if (origem.includes('cbbt') || origem.includes('spbt') || link.includes('cbbtennis.com.br')) return 'cbbt_spbt';
  if (origem.includes('rankedin') || link.includes('rankedin.com')) return 'rankedin';
  if (origem.includes('tênis integrado') || origem.includes('tenis integrado') || link.includes('tenisintegrado.com.br')) return 'tenis_integrado';
  if (origem.includes('torneios já') || origem.includes('torneiojá') || link.includes('torneioja.com.br')) return 'torneio_ja';
  if (origem.includes('pickleball integrado') || link.includes('pickleballintegrado.com.br')) return 'pickleball_integrado';
  if (origem.includes('cobrapa') || link.includes('cobrapa.com.br')) return 'cobrapa';
  if (origem.includes('oticket') || link.includes('oticketplay.com.br')) return 'oticket_play';
  if (origem.includes('ranking bt') || link.includes('rankingbt.com.br')) return 'ranking_bt';
  if (origem.includes('sympla') || link.includes('sympla.com.br')) return 'sympla';
  if (origem.includes('tournify') || link.includes('tournify')) return 'tournify';
  if (origem.includes('itf') || origem.includes('fip') || link.includes('itftennis.com') || link.includes('padelfip.com')) return 'itf_bt';
  if (origem.includes('gripo') || link.includes('gripo.app')) return 'gripo';
  if (origem.includes('placar') || link.includes('placar.app')) return 'placar_app';
  if (origem.includes('boraproplay') || link.includes('boraproplay')) return 'boraproplay';
  if (!temLocalizacaoReal(r.cidade, r.estado)) return 'manual_form';
  return null;
}

export function planejarLimpeza(r: RegistroLimpeza): PlanoLimpeza | null {
  const fonte = fonteDoRegistro(r);
  if (!fonte) return null;

  const semLocalizacao = !temLocalizacaoReal(r.cidade, r.estado);
  const prazoInventado =
    !!r.prazo_inscricao && dataISO(r.prazo_inscricao) === dataISO(r.data_inicio);
  const categoriasFixas = CATEGORIAS_FIXAS.some((c) => mesmoConjunto(r.categorias, c));
  const modalidadesPadrao = MODALIDADES_FIXAS.some((m) => mesmoConjunto(r.modalidades, m));

  const local = (r.local_nome ?? '').trim();
  const localGenerico =
    local === `${r.cidade} - ${r.estado}` ||
    local === `${r.cidade} · CBBT / SPBT Tour` ||
    local === `${r.cidade} · RankedIn` ||
    local === 'Agenda Oficial TorneioJá' ||
    /^(ITF|Circuito FIP|ITF World Tennis Tour|ITF Beach Tennis Tour) · /.test(local) ||
    (/^.+ · .+$/.test(local) && local.endsWith(`· ${r.cidade}`));

  const descricao = (r.descricao ?? '').trim();
  const descricaoGenerica =
    descricao === 'Etapa listada no calendário público da Confederação Brasileira de Beach Tennis (CBBT).' ||
    descricao === `Torneio público listado na RankedIn (${r.cidade}).` ||
    descricao.startsWith('Torneio público listado no TorneioJá em ') ||
    descricao.startsWith('Etapa pública publicada no OTicket Play (') ||
    descricao.startsWith('Etapa oficial do circuito mundial ITF Beach Tennis Tour') ||
    descricao.startsWith('Etapa oficial ITF World Tennis Tour no Brasil') ||
    descricao.startsWith('Etapa oficial do circuito FIP no Brasil') ||
    descricao.startsWith('Torneio oficial listado na agenda nacional da COBRAPA') ||
    descricao.startsWith('Etapa agendada oficialmente no calendário público do TorneioJá');

  const assinaturaAntiga =
    prazoInventado &&
    (categoriasFixas || modalidadesPadrao || localGenerico || descricaoGenerica);
  if (!assinaturaAntiga && !semLocalizacao) return null;

  const motivos: string[] = [];
  if (semLocalizacao) {
    motivos.push(`sem localização real (cidade "${r.cidade}", UF "${r.estado}")`);
  }
  if (assinaturaAntiga) {
    motivos.push('prazo_inscricao igual à data de início (padrão antigo)');
    if (categoriasFixas) motivos.push('categorias fixas do coletor antigo');
    if (modalidadesPadrao) motivos.push('modalidades padrão fixas');
    if (localGenerico) motivos.push(`local genérico "${local}"`);
    if (descricaoGenerica) motivos.push('descrição genérica do coletor antigo');
  }

  const cidadePadraoInventada =
    semLocalizacao ||
    (r.cidade === 'São Paulo' && r.estado === 'SP' && (localGenerico || descricaoGenerica) && assinaturaAntiga);
  if (cidadePadraoInventada && !semLocalizacao) {
    motivos.push('cidade São Paulo/SP com local/descrição genéricos: provável padrão inventado');
  }

  return {
    id: r.id,
    titulo: r.titulo,
    fonte,
    motivos,
    limparPrazo: assinaturaAntiga && prazoInventado,
    limparCategorias: assinaturaAntiga && categoriasFixas,
    limparModalidades: assinaturaAntiga && modalidadesPadrao,
    limparLocal: (assinaturaAntiga || semLocalizacao) && localGenerico,
    limparDescricao: assinaturaAntiga && descricaoGenerica,
    despublicar: cidadePadraoInventada && r.status === 'publicado',
  };
}

export interface AuditoriaPublicados {
  publicadosVigentes: number;
  semLocalizacao: number;
  semData: number;
  publicadosPorFonte: Record<string, number>;
  semLocalizacaoPorFonte: Record<string, number>;
}

export function auditarPublicados(rows: RegistroLimpeza[]): AuditoriaPublicados {
  const publicadosPorFonte: Record<string, number> = {};
  const semLocalizacaoPorFonte: Record<string, number> = {};
  let semLocalizacao = 0;
  let semData = 0;
  for (const r of rows) {
    const fonte = r.source_platform || r.plataforma_origem || 'desconhecida';
    publicadosPorFonte[fonte] = (publicadosPorFonte[fonte] ?? 0) + 1;
    if (!temLocalizacaoReal(r.cidade, r.estado)) {
      semLocalizacao += 1;
      semLocalizacaoPorFonte[fonte] = (semLocalizacaoPorFonte[fonte] ?? 0) + 1;
    }
    if (!r.data_inicio || Number.isNaN(Date.parse(r.data_inicio))) semData += 1;
  }
  return {
    publicadosVigentes: rows.length,
    semLocalizacao,
    semData,
    publicadosPorFonte,
    semLocalizacaoPorFonte,
  };
}
