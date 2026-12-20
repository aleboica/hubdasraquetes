import type { TorneioNormalizado } from '../types.js';

// Monitores honestos de fontes sem torneio brasileiro aberto enumerável hoje
// (verificado em 20/12/2026). Rodam no cron diário, retornam zero com
// explicação e entram sozinhos quando houver torneio — nunca inventam dado.
const USER_AGENT =
  'Mozilla/5.0 (compatible; HubDasRaquetesBot/1.0; +https://github.com/aleboica/hubdasraquetes)';

async function fetchTexto(url: string, timeoutMs = 9000): Promise<{ status: number; texto: string }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      headers: { 'User-Agent': USER_AGENT, Accept: 'text/html' },
      signal: controller.signal,
    });
    return { status: res.status, texto: res.ok ? await res.text() : '' };
  } catch {
    return { status: 0, texto: '' };
  } finally {
    clearTimeout(timer);
  }
}

// Playtomic: robots veda /api, /search, /activities/* e /tournaments/*;
// a lista pública por clube é permitida. Único clube brasileiro confirmado
// (Academia Santo Padel Nacional, São Paulo/SP) estava sem torneios em
// 20/12/2026 e não há enumeração pública de clubes do Brasil.
const PLAYTOMIC_CLUBES_BR = [
  { slug: 'academia-santo-padel-nacional', cidade: 'São Paulo', uf: 'SP' },
];

export async function coletarTorneiosPlaytomic(): Promise<{
  itens: TorneioNormalizado[];
  detalhes: string;
  permitirZero?: boolean;
}> {
  const achados: string[] = [];
  for (const clube of PLAYTOMIC_CLUBES_BR) {
    const { status, texto } = await fetchTexto(
      `https://playtomic.com/pt/clubs/${clube.slug}/competitions/tournaments`
    );
    if (status !== 200) {
      achados.push(`${clube.slug}: HTTP ${status || 'sem resposta'}`);
      continue;
    }
    const links = new Set(texto.match(/\/pt\/activities\/tournaments\/[0-9a-f-]{36}/g) ?? []);
    achados.push(
      links.size === 0
        ? `${clube.slug}: nenhum torneio listado`
        : `${clube.slug}: ${links.size} torneio(s) listado(s) — detalhe vedado no robots, requer conferência`
    );
  }
  return {
    itens: [],
    permitirZero: true,
    detalhes: `Monitor Playtomic (clubes brasileiros conhecidos): ${achados.join('; ')}. Sem enumeração pública de clubes do Brasil; novos clubes entram por link compartilhado pela usuária/organizador.`,
  };
}

// SportScore central (sportscore.com.br): Cloudflare responde 403 para tudo,
// inclusive robots/sitemap (verificado em 20/12/2026). O tenant relevante
// (COBRAPA) já é fonte própria do Hub. Monitor registra o bloqueio sem
// tentar contornar; destrava com feed/parceria ou link vindo do aparelho.
export async function coletarTorneiosSportScore(): Promise<{
  itens: TorneioNormalizado[];
  detalhes: string;
  permitirZero?: boolean;
}> {
  const { status } = await fetchTexto('https://www.sportscore.com.br/robots.txt');
  return {
    itens: [],
    permitirZero: true,
    detalhes:
      status === 403
        ? 'SportScore central segue bloqueado para leitura pública (HTTP 403 Cloudflare, inclusive robots.txt). Tenant COBRAPA já sincroniza como fonte própria; demais clubes só com feed/parceria ou link de inscrição compartilhado.'
        : `SportScore central respondeu HTTP ${status || 'sem resposta'} ao robots.txt; sem listagem pública enumerável verificada, nenhum torneio importado nesta rodada.`,
  };
}
