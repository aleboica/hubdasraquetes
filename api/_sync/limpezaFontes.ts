// Limpeza de registros gravados pelos coletores Ticket Sports, Pró Torneios,
// CBBT/SPBT e RankedIn antes da correção 1eb8f57, que preenchiam dado
// inventado: cidade São Paulo/SP padrão, prazo = data de início, categorias
// e modalidades fixas e local/descrição genéricos.
//
// A classificação é conservadora: só marca como inventado o que bate com os
// padrões exatos que o código antigo gerava, combinados entre si. Um torneio
// real em São Paulo/SP com prazo e categorias de verdade não é tocado.

export const FONTES_LIMPEZA = ['ticket_sports', 'pro_torneios', 'cbbt_spbt', 'rankedin'] as const;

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
  /** Cidade/UF parecem o padrão inventado: sai do site até conferência. */
  despublicar: boolean;
}

const CATEGORIAS_FIXAS = ['Iniciante', 'D', 'C', 'B', 'A', 'Open'];
const CATEGORIAS_PADRAO_EXTRACAO = ['Iniciante', 'C', 'B', 'Open'];
const MODALIDADES_PADRAO_DUPLAS = ['Dupla Masculina', 'Dupla Feminina', 'Mista'];
const MODALIDADES_PADRAO_TENIS = ['Simples', 'Dupla Masculina', 'Dupla Feminina'];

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
  if (r.source_platform && (FONTES_LIMPEZA as readonly string[]).includes(r.source_platform)) {
    return r.source_platform;
  }
  const origem = (r.plataforma_origem ?? '').toLowerCase();
  const link = (r.link_inscricao ?? '').toLowerCase();
  if (origem.includes('ticket sports') || link.includes('ticketsports.com.br')) return 'ticket_sports';
  if (origem.includes('pró torneios') || origem.includes('pro torneios') || link.includes('protorneios.com.br')) return 'pro_torneios';
  if (origem.includes('cbbt') || origem.includes('spbt') || link.includes('cbbtennis.com.br')) return 'cbbt_spbt';
  if (origem.includes('rankedin') || link.includes('rankedin.com')) return 'rankedin';
  return null;
}

export function planejarLimpeza(r: RegistroLimpeza): PlanoLimpeza | null {
  const fonte = fonteDoRegistro(r);
  if (!fonte) return null;

  const prazoInventado =
    !!r.prazo_inscricao && dataISO(r.prazo_inscricao) === dataISO(r.data_inicio);
  const categoriasFixas = mesmoConjunto(r.categorias, CATEGORIAS_FIXAS);
  const categoriasPadrao = mesmoConjunto(r.categorias, CATEGORIAS_PADRAO_EXTRACAO);
  const modalidadesPadrao =
    mesmoConjunto(r.modalidades, MODALIDADES_PADRAO_DUPLAS) ||
    mesmoConjunto(r.modalidades, MODALIDADES_PADRAO_TENIS);

  const local = (r.local_nome ?? '').trim();
  const localGenerico =
    local === `${r.cidade} - ${r.estado}` ||
    local === `${r.cidade} · CBBT / SPBT Tour` ||
    local === `${r.cidade} · RankedIn`;

  const descricao = (r.descricao ?? '').trim();
  const descricaoGenerica =
    descricao === 'Etapa listada no calendário público da Confederação Brasileira de Beach Tennis (CBBT).' ||
    descricao === `Torneio público listado na RankedIn (${r.cidade}).`;

  // Assinatura do código antigo: prazo copiado do início combinado com pelo
  // menos um outro padrão fixo. Sem essa combinação, não há evidência
  // suficiente e o registro fica como está.
  const assinaturaAntiga =
    prazoInventado &&
    (categoriasFixas || categoriasPadrao || modalidadesPadrao || localGenerico || descricaoGenerica);
  if (!assinaturaAntiga) return null;

  const motivos: string[] = ['prazo_inscricao igual à data de início (padrão antigo)'];
  if (categoriasFixas) motivos.push('categorias fixas Iniciante/D/C/B/A/Open');
  if (categoriasPadrao) motivos.push('categorias padrão Iniciante/C/B/Open');
  if (modalidadesPadrao) motivos.push('modalidades padrão fixas');
  if (localGenerico) motivos.push(`local genérico "${local}"`);
  if (descricaoGenerica) motivos.push('descrição genérica do coletor antigo');

  const cidadePadraoInventada =
    r.cidade === 'São Paulo' && r.estado === 'SP' && (localGenerico || descricaoGenerica);
  if (cidadePadraoInventada) {
    motivos.push('cidade São Paulo/SP com local/descrição genéricos: provável padrão inventado');
  }

  return {
    id: r.id,
    titulo: r.titulo,
    fonte,
    motivos,
    limparPrazo: prazoInventado,
    limparCategorias: categoriasFixas || categoriasPadrao,
    limparModalidades: modalidadesPadrao,
    limparLocal: localGenerico,
    limparDescricao: descricaoGenerica,
    despublicar: cidadePadraoInventada && r.status === 'publicado',
  };
}
