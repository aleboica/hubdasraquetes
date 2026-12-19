// Endpoint NOVO e isolado do "Destaque da semana" (autorizado pela usuária
// em 2026-12-19): busca, no servidor, a imagem pública (og:image) da página
// oficial de inscrição do torneio destacado. Não altera nenhuma rota,
// importador, auth ou schema existente. Qualquer falha retorna imagem null
// e o front usa a foto da modalidade.

const TIMEOUT_MS = 4000;
const MAX_BYTES = 512 * 1024;
const MAX_REDIRECIONAMENTOS = 3;

/** Só https, host público com domínio, sem credenciais nem porta custom. */
export function validarUrlPublica(raw: string): URL | null {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:') return null;
  if (url.username || url.password) return null;
  if (url.port && url.port !== '443') return null;
  const host = url.hostname.toLowerCase();
  if (!host.includes('.')) return null;
  if (host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) {
    return null;
  }
  // IP literal (v4 ou v6) nunca: evita apontar para rede interna.
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host) || host.includes(':')) return null;
  return url;
}

export function extrairImagemOg(html: string, base: URL): string | null {
  const metas = html.match(/<meta[^>]+>/gi) ?? [];
  for (const meta of metas) {
    const ehOg =
      /property\s*=\s*["']og:image(?::url)?["']/i.test(meta) ||
      /name\s*=\s*["']twitter:image["']/i.test(meta);
    if (!ehOg) continue;
    const conteudo = meta.match(/content\s*=\s*["']([^"']+)["']/i)?.[1]?.trim();
    if (!conteudo) continue;
    try {
      const resolvida = new URL(conteudo.replace(/&amp;/g, '&'), base);
      if (validarUrlPublica(resolvida.toString())) return resolvida.toString();
    } catch {
      // segue para a próxima meta
    }
  }
  return null;
}

async function buscarHtml(urlInicial: URL): Promise<{ html: string; urlFinal: URL } | null> {
  let url = urlInicial;
  for (let i = 0; i <= MAX_REDIRECIONAMENTOS; i += 1) {
    const resposta = await fetch(url, {
      redirect: 'manual',
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: {
        'user-agent': 'HubDasRaquetes/1.0 (+https://hubdasraquetes.vercel.app)',
        accept: 'text/html,application/xhtml+xml',
      },
    });
    if (resposta.status >= 300 && resposta.status < 400) {
      const destino = resposta.headers.get('location');
      if (!destino) return null;
      const proxima = validarUrlPublica(new URL(destino, url).toString());
      if (!proxima) return null;
      url = proxima;
      continue;
    }
    if (!resposta.ok) return null;
    const tipo = resposta.headers.get('content-type') ?? '';
    if (!tipo.includes('text/html') && !tipo.includes('application/xhtml')) return null;
    const leitor = resposta.body?.getReader();
    if (!leitor) return null;
    const decodificador = new TextDecoder();
    let html = '';
    let lidos = 0;
    for (;;) {
      const { done, value } = await leitor.read();
      if (done) break;
      lidos += value.byteLength;
      html += decodificador.decode(value, { stream: true });
      if (lidos >= MAX_BYTES) {
        await leitor.cancel().catch(() => undefined);
        break;
      }
    }
    return { html, urlFinal: url };
  }
  return null;
}

export async function GET(request: Request): Promise<Response> {
  const alvo = new URL(request.url).searchParams.get('url') ?? '';
  const url = validarUrlPublica(alvo);
  const cabecalhos = {
    'cache-control': 'public, s-maxage=86400, stale-while-revalidate=604800',
  };
  if (!url) {
    return Response.json({ imagem: null }, { status: 400, headers: cabecalhos });
  }
  try {
    const resultado = await buscarHtml(url);
    const imagem = resultado ? extrairImagemOg(resultado.html, resultado.urlFinal) : null;
    return Response.json({ imagem }, { headers: cabecalhos });
  } catch {
    return Response.json({ imagem: null }, { headers: cabecalhos });
  }
}
