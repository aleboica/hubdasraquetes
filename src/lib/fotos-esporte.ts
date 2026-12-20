import type { Torneio } from '@/types/database';

/**
 * Banco de fotos por esporte para os cards (8 por modalidade, Pexels,
 * licença livre para uso comercial). A foto 1 de cada esporte é a do hero.
 * Sem isso, todos os cards de uma modalidade mostravam a mesma imagem.
 */
const BANCO: Record<string, string[]> = {
  'Beach Tennis': Array.from(
    { length: 8 },
    (_, i) => `/assets/img/esportes/banco/beach-tennis-${i + 1}.svg`
  ),
  Tênis: Array.from({ length: 8 }, (_, i) => `/assets/img/esportes/banco/tenis-${i + 1}.svg`),
  Padel: Array.from({ length: 8 }, (_, i) => `/assets/img/esportes/banco/padel-${i + 1}.svg`),
  Pickleball: Array.from(
    { length: 8 },
    (_, i) => `/assets/img/esportes/banco/pickleball-${i + 1}.svg`
  ),
};

/** Imagem genérica de plataforma (logo/default/share) não é foto do torneio. */
const IMAGEM_GENERICA =
  /(logo|logotipo|default|padrao|placeholder|share|sharing|social[-_]?card|brand|favicon|icon|avatar|sem[-_]?imagem|no[-_]?image|generic|generica|og[-_]?image|meta[-_]?image|thumb[-_]?default|letzplay|tenis[-_]?integrado|oticket|sympla|ticket[-_]?sports|tournify|grippo|gripo|rankedin|boraproplay|sportscore)/i;

/** Imagem oficial do torneio, só quando parece foto do evento (não logo da plataforma). */
export function imagemOficialValida(torneio: Torneio): string | null {
  const url = (torneio.imagem_url ?? '').trim();
  if (!/^https?:\/\//i.test(url)) return null;
  if (IMAGEM_GENERICA.test(url)) return null;
  return url;
}

function hashEstavel(texto: string): number {
  let h = 5381;
  for (let i = 0; i < texto.length; i += 1) {
    h = ((h << 5) + h + texto.charCodeAt(i)) >>> 0;
  }
  return h;
}

/** Índice inicial no banco: estável por estado + torneio. */
function indiceBase(torneio: Torneio, total: number): number {
  return hashEstavel(`${torneio.estado ?? ''}|${torneio.id}|${torneio.titulo}`) % total;
}

/** Foto do card isolado (imagem oficial válida tem prioridade). */
export function fotoDoTorneio(torneio: Torneio): string {
  const oficial = imagemOficialValida(torneio);
  if (oficial) return oficial;
  const banco = BANCO[torneio.esporte] ?? BANCO['Beach Tennis'];
  return banco[indiceBase(torneio, banco.length)];
}

/**
 * Fotos da lista na ordem da grade: escolha estável por estado + torneio,
 * avançando no banco quando repetiria um dos 4 cards anteriores (uma linha).
 */
export function fotosDaLista(torneios: Torneio[]): Map<string, string> {
  const resultado = new Map<string, string>();
  const ultimas: string[] = [];
  for (const torneio of torneios) {
    const oficial = imagemOficialValida(torneio);
    if (oficial) {
      resultado.set(torneio.id, oficial);
      ultimas.push(oficial);
      continue;
    }
    const banco = BANCO[torneio.esporte] ?? BANCO['Beach Tennis'];
    let idx = indiceBase(torneio, banco.length);
    for (let tentativas = 0; tentativas < banco.length; tentativas += 1) {
      if (!ultimas.slice(-4).includes(banco[idx])) break;
      idx = (idx + 1) % banco.length;
    }
    resultado.set(torneio.id, banco[idx]);
    ultimas.push(banco[idx]);
  }
  return resultado;
}
