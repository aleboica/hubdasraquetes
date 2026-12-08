import { neon } from '@neondatabase/serverless';
import type { SyncSourceSummary, TorneioNormalizado } from './types.js';
import {
  classificarEsporte,
  detectarPlataforma,
  extrairCategorias,
  extrairModalidades,
  extrairValorInscricao,
  normalizarUrlSegura,
  stripHtml,
} from './normalizer.js';
import { parseSymplaEventHtml } from './sources/sympla.js';

function getSql() {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error('Variável de ambiente DATABASE_URL não configurada no servidor.');
  }
  return neon(databaseUrl);
}

export async function upsertTorneios(itens: TorneioNormalizado[]): Promise<{
  inseridos: number;
  atualizados: number;
}> {
  if (itens.length === 0) return { inseridos: 0, atualizados: 0 };
  const sql = getSql();

  let inseridos = 0;
  let atualizados = 0;

  for (const t of itens) {
    const rows = await sql`
      INSERT INTO torneios (
        external_key,
        titulo,
        esporte,
        data_inicio,
        data_fim,
        prazo_inscricao,
        cidade,
        estado,
        local_nome,
        endereco,
        categorias,
        modalidades,
        plataforma_origem,
        link_inscricao,
        valor_inscricao,
        premiacao,
        descricao,
        imagem_url,
        status,
        ultima_sincronizacao
      ) VALUES (
        ${t.external_key},
        ${t.titulo},
        ${t.esporte},
        ${t.data_inicio},
        ${t.data_fim},
        ${t.prazo_inscricao},
        ${t.cidade},
        ${t.estado},
        ${t.local_nome},
        ${t.endereco},
        ${t.categorias},
        ${t.modalidades},
        ${t.plataforma_origem},
        ${t.link_inscricao},
        ${t.valor_inscricao},
        ${t.premiacao},
        ${t.descricao},
        ${t.imagem_url},
        'publicado',
        now()
      )
      ON CONFLICT (external_key) DO UPDATE SET
        titulo = EXCLUDED.titulo,
        esporte = EXCLUDED.esporte,
        data_inicio = EXCLUDED.data_inicio,
        data_fim = EXCLUDED.data_fim,
        prazo_inscricao = COALESCE(EXCLUDED.prazo_inscricao, torneios.prazo_inscricao),
        cidade = EXCLUDED.cidade,
        estado = EXCLUDED.estado,
        local_nome = EXCLUDED.local_nome,
        endereco = COALESCE(EXCLUDED.endereco, torneios.endereco),
        categorias = EXCLUDED.categorias,
        modalidades = EXCLUDED.modalidades,
        plataforma_origem = EXCLUDED.plataforma_origem,
        link_inscricao = EXCLUDED.link_inscricao,
        valor_inscricao = COALESCE(EXCLUDED.valor_inscricao, torneios.valor_inscricao),
        premiacao = COALESCE(EXCLUDED.premiacao, torneios.premiacao),
        descricao = COALESCE(EXCLUDED.descricao, torneios.descricao),
        imagem_url = COALESCE(EXCLUDED.imagem_url, torneios.imagem_url),
        status = 'publicado',
        ultima_sincronizacao = now()
      RETURNING (xmax = 0) AS inserted
    `;

    const inserted = Boolean((rows[0] as { inserted?: boolean } | undefined)?.inserted);
    if (inserted) inseridos += 1;
    else atualizados += 1;
  }

  return { inseridos, atualizados };
}

export async function encerrarTorneiosPassados(): Promise<number> {
  const sql = getSql();
  const rows = await sql`
    UPDATE torneios
    SET status = 'encerrado', ultima_sincronizacao = now()
    WHERE status = 'publicado'
      AND COALESCE(data_fim, data_inicio) < CURRENT_DATE
    RETURNING id
  `;
  return rows.length;
}

export async function registrarSyncLog(summary: SyncSourceSummary): Promise<void> {
  const sql = getSql();
  await sql`
    INSERT INTO sync_logs (
      fonte,
      encontrados,
      inseridos,
      atualizados,
      encerrados,
      status,
      detalhes
    ) VALUES (
      ${summary.fonte},
      ${summary.encontrados},
      ${summary.inseridos},
      ${summary.atualizados},
      ${summary.encerrados},
      ${summary.status},
      ${summary.detalhes}
    )
  `;
}

export async function listarStatusSync() {
  const sql = getSql();
  const [logs, porPlataforma, porEsporte, totais] = await Promise.all([
    sql`
      SELECT id, fonte, executado_em, encontrados, inseridos, atualizados, encerrados, status, detalhes
      FROM sync_logs
      ORDER BY executado_em DESC
      LIMIT 15
    `,
    sql`
      SELECT plataforma_origem, COUNT(*)::int AS total
      FROM torneios
      WHERE status = 'publicado'
      GROUP BY plataforma_origem
      ORDER BY total DESC, plataforma_origem ASC
    `,
    sql`
      SELECT esporte, COUNT(*)::int AS total
      FROM torneios
      WHERE status = 'publicado'
      GROUP BY esporte
      ORDER BY total DESC
    `,
    sql`
      SELECT
        COUNT(*) FILTER (WHERE status = 'publicado')::int AS publicados,
        COUNT(*) FILTER (WHERE status = 'encerrado')::int AS encerrados
      FROM torneios
    `,
  ]);

  return {
    logs,
    porPlataforma,
    porEsporte,
    totais: totais[0] ?? { publicados: 0, encerrados: 0 },
  };
}

function isHostPublicoSeguro(hostname: string): boolean {
  const h = hostname.toLowerCase();
  if (
    h === 'localhost' ||
    h === '127.0.0.1' ||
    h === '::1' ||
    h.endsWith('.local') ||
    h.startsWith('10.') ||
    h.startsWith('192.168.') ||
    /^172\.(1[6-9]|2\d|3[0-1])\./.test(h) ||
    h === '169.254.169.254'
  ) {
    return false;
  }
  return h.includes('.');
}

export async function previewTournamentUrl(rawUrl: string) {
  const safeUrl = normalizarUrlSegura(rawUrl);
  if (!safeUrl) {
    throw new Error('URL inválida. Informe um link completo começando com https://');
  }

  const parsed = new URL(safeUrl);
  if (!isHostPublicoSeguro(parsed.hostname)) {
    throw new Error('Endereço não permitido para prévia externa.');
  }

  const plataforma = detectarPlataforma(safeUrl);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 9000);
  try {
    const res = await fetch(safeUrl, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; HubDasRaquetesBot/1.0)',
        Accept: 'text/html,application/xhtml+xml',
      },
      signal: controller.signal,
    });

    if (!res.ok) {
      return {
        leitura_automatica: false,
        aviso: `A plataforma ${plataforma} não permitiu leitura automática (HTTP ${res.status}). Plataforma detectada automaticamente — preencha os campos abaixo para publicar.`,
        plataforma_origem: plataforma,
        link_inscricao: safeUrl,
      };
    }

    const html = await res.text();

    // Se for Sympla, aproveita parser estruturado completo
    if (plataforma === 'Sympla') {
      const symplaItem = parseSymplaEventHtml(html, safeUrl);
      if (symplaItem) {
        return {
          leitura_automatica: true,
          aviso: 'Dados completos extraídos automaticamente da página pública da Sympla.',
          ...symplaItem,
        };
      }
    }

    const meta = (key: string) => {
      const m =
        html.match(new RegExp(`<meta[^>]+(?:property|name)=["']${key}["'][^>]+content=["']([^"']+)["']`, 'i')) ||
        html.match(new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["']${key}["']`, 'i'));
      return m ? stripHtml(m[1]) : '';
    };

    const titleTag = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    const titulo = meta('og:title') || meta('twitter:title') || (titleTag ? stripHtml(titleTag[1]) : '');
    const descricao = meta('og:description') || meta('description') || '';
    const imagem = normalizarUrlSegura(meta('og:image') || meta('twitter:image'));

    const textoBase = `${titulo} ${descricao}`;
    const esporte = classificarEsporte(titulo, descricao) ?? 'Beach Tennis';

    return {
      leitura_automatica: Boolean(titulo),
      aviso: titulo
        ? `Metadados públicos lidos de ${plataforma}. Revise data, cidade e categorias antes de salvar.`
        : `Página carregada sem metadados públicos estruturados. Complete os dados abaixo.`,
      titulo,
      esporte,
      plataforma_origem: plataforma,
      link_inscricao: safeUrl,
      descricao: descricao || null,
      imagem_url: imagem,
      valor_inscricao: extrairValorInscricao(textoBase),
      categorias: extrairCategorias(textoBase),
      modalidades: extrairModalidades(textoBase),
    };
  } catch {
    return {
      leitura_automatica: false,
      aviso: `Não foi possível ler automaticamente ${plataforma}. A plataforma foi detectada pela URL — basta completar os dados abaixo.`,
      plataforma_origem: plataforma,
      link_inscricao: safeUrl,
    };
  } finally {
    clearTimeout(timer);
  }
}
