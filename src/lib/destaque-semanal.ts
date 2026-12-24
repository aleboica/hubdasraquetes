import { normalizarCidadeSP } from './regiao-sp.js';

/**
 * Automação do torneio destaque (regra da Alessandra, 24/12/2026):
 * - só torneio da cidade de São Paulo, capital (não Grande SP, não Cotia);
 * - troca sozinho toda segunda-feira, em America/Sao_Paulo, por outro
 *   torneio da capital;
 * - elegível só futuro, ainda não começado, inscrição aberta, público,
 *   com data e localização reais;
 * - escolha determinística pela semana, igual para todos, rodando o
 *   ciclo pelos elegíveis sem repetir em semanas seguidas enquanto
 *   houver outro;
 * - se o da semana começar, fechar ou sair da base, ele deixa de ser
 *   elegível e a mesma conta da semana cai no próximo da capital;
 * - sem nenhum elegível na capital, retorna null e a vitrine some.
 */

export interface TorneioDestaqueElegivel {
  id: string;
  cidade: string;
  estado: string;
  data_inicio: string;
  prazo_inscricao?: string | null;
  local_nome?: string | null;
  endereco?: string | null;
  categorias?: string[] | null;
  premiacao?: string | null;
  imagem_url?: string | null;
  status?: string | null;
}

function dataLocal(iso: string): Date {
  const [ano, mes, dia] = iso.slice(0, 10).split('-').map(Number);
  return new Date(ano, (mes ?? 1) - 1, dia ?? 1);
}

/** Segunda-feira da semana de `hoje` (data local de São Paulo). */
export function segundaDaSemana(hoje: Date): Date {
  const segunda = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate());
  const deslocamento = (segunda.getDay() + 6) % 7; // seg=0 ... dom=6
  segunda.setDate(segunda.getDate() - deslocamento);
  return segunda;
}

/** Número da semana contando segundas desde uma segunda de referência. */
export function indiceDaSemana(hoje: Date): number {
  const referencia = new Date(2024, 0, 1); // 01/01/2024 foi segunda-feira
  const segunda = segundaDaSemana(hoje);
  return Math.round((segunda.getTime() - referencia.getTime()) / (7 * 86_400_000));
}

export function ehCapitalSaoPaulo(cidade: string, estado: string): boolean {
  return estado.toUpperCase() === 'SP' && normalizarCidadeSP(cidade) === 'sao paulo';
}

export function elegivelDestaque(t: TorneioDestaqueElegivel, hoje: Date): boolean {
  if (!ehCapitalSaoPaulo(t.cidade ?? '', t.estado ?? '')) return false;
  if (t.status && t.status !== 'publicado') return false;
  if (!t.data_inicio) return false;
  // Começando hoje já conta como começado: inscrição fechada, sai.
  if (dataLocal(t.data_inicio) <= hoje) return false;
  if (t.prazo_inscricao && dataLocal(t.prazo_inscricao) < hoje) return false;
  return true;
}

function completude(t: TorneioDestaqueElegivel): number {
  return (
    (t.local_nome &&
    t.local_nome.trim().toLowerCase() !== `${t.cidade} - ${t.estado}`.toLowerCase()
      ? 2
      : 0) +
    (t.endereco ? 2 : 0) +
    Math.min(t.categorias?.length ?? 0, 4) +
    (t.premiacao ? 2 : 0) +
    (t.imagem_url ? 2 : 0) +
    (t.prazo_inscricao ? 1 : 0)
  );
}

/**
 * Escolhe o destaque da semana. A lista elegível é ordenada de forma
 * estável (mais completos primeiro) e o índice gira uma posição por
 * semana: com 2+ elegíveis, nunca repete em semanas seguidas e roda
 * o ciclo inteiro antes de voltar ao primeiro.
 */
export function escolherDestaqueSemanal<T extends TorneioDestaqueElegivel>(
  torneios: T[],
  hoje: Date
): T | null {
  const elegiveis = torneios
    .filter((t) => elegivelDestaque(t, hoje))
    .sort(
      (a, b) =>
        completude(b) - completude(a) ||
        a.data_inicio.localeCompare(b.data_inicio) ||
        a.id.localeCompare(b.id)
    );
  if (elegiveis.length === 0) return null;
  const indice = ((indiceDaSemana(hoje) % elegiveis.length) + elegiveis.length) % elegiveis.length;
  return elegiveis[indice];
}
