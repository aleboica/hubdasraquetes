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
    // Evita duplicidade caso o mesmo link oficial já exista sob outra external_key (ex.: Ranking BT x LetzPlay)
    const existentePorLink = await sql`
      SELECT id, external_key
      FROM torneios
      WHERE LOWER(RTRIM(link_inscricao, '/')) = LOWER(RTRIM(${t.link_inscricao}, '/'))
        AND external_key IS DISTINCT FROM ${t.external_key}
      LIMIT 1
    `;

    if (existentePorLink.length > 0) {
      const existingId = (existentePorLink[0] as { id: string }).id;
      await sql`
        UPDATE torneios
        SET
          titulo = COALESCE(NULLIF(BTRIM(${t.titulo}), ''), titulo),
          esporte = COALESCE(NULLIF(BTRIM(esporte), ''), ${t.esporte}),
          data_inicio = COALESCE(${t.data_inicio}::date, data_inicio),
          data_fim = COALESCE(${t.data_fim}::date, data_fim),
          prazo_inscricao = COALESCE(${t.prazo_inscricao}::date, prazo_inscricao),
          cidade = CASE WHEN NULLIF(BTRIM(${t.cidade}), '') IS NOT NULL AND ${t.cidade} <> 'A confirmar' THEN ${t.cidade} ELSE cidade END,
          estado = CASE WHEN NULLIF(BTRIM(${t.estado}), '') IS NOT NULL AND ${t.estado} <> 'BR' THEN ${t.estado} ELSE estado END,
          valor_inscricao = COALESCE(${t.valor_inscricao}, valor_inscricao),
          premiacao = COALESCE(${t.premiacao}, premiacao),
          descricao = COALESCE(${t.descricao}, descricao),
          imagem_url = COALESCE(${t.imagem_url}, imagem_url),
          ultima_sincronizacao = now()
        WHERE id = ${existingId}
      `;
      atualizados += 1;
      continue;
    }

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
        esporte = COALESCE(NULLIF(torneios.esporte, ''), EXCLUDED.esporte),
        data_inicio = EXCLUDED.data_inicio,
        data_fim = EXCLUDED.data_fim,
        prazo_inscricao = COALESCE(EXCLUDED.prazo_inscricao, torneios.prazo_inscricao),
        cidade = CASE WHEN EXCLUDED.cidade <> 'A confirmar' THEN EXCLUDED.cidade ELSE torneios.cidade END,
        estado = CASE WHEN EXCLUDED.estado <> 'BR' THEN EXCLUDED.estado ELSE torneios.estado END,
        local_nome = CASE WHEN EXCLUDED.cidade <> 'A confirmar' THEN EXCLUDED.local_nome ELSE torneios.local_nome END,
        endereco = COALESCE(EXCLUDED.endereco, torneios.endereco),
        categorias = CASE WHEN COALESCE(array_length(EXCLUDED.categorias, 1), 0) > 0 THEN EXCLUDED.categorias ELSE torneios.categorias END,
        modalidades = CASE WHEN COALESCE(array_length(EXCLUDED.modalidades, 1), 0) > 0 THEN EXCLUDED.modalidades ELSE torneios.modalidades END,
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

export async function limparTorneiosAntigos(): Promise<number> {
  const sql = getSql();
  try {
    const rows = await sql`SELECT public.limpar_torneios_antigos() AS deletados`;
    return Number((rows[0] as { deletados?: number } | undefined)?.deletados ?? 0);
  } catch {
    // Fallback direto caso o ambiente/branch ainda não tenha a função SQL criada
    const rows = await sql`
      DELETE FROM torneios
      WHERE COALESCE(data_fim, data_inicio) < CURRENT_DATE
      RETURNING id
    `;
    return rows.length;
  }
}

export async function encerrarTorneiosPassados(): Promise<number> {
  return limparTorneiosAntigos();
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

export async function previewTournamentUrl(
  rawUrl: string,
  fetchImpl: typeof fetch = fetch
) {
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
    const res = await fetchImpl(safeUrl, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; HubDasRaquetesBot/1.0)',
        Accept: 'text/html,application/xhtml+xml',
      },
      signal: controller.signal,
    });

    if (!res.ok) {
      return {
        leitura_automatica: false,
        esporte_identificado: false,
        esporte: null,
        aviso: `A plataforma ${plataforma} não permitiu leitura automática (HTTP ${res.status}). Plataforma detectada automaticamente — selecione o esporte (Tênis, Beach Tennis ou Pickleball) e preencha os campos abaixo para publicar.`,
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
          esporte_identificado: true,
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
    const esporte = classificarEsporte(titulo, descricao);
    const esporteIdentificado = esporte !== null;

    let aviso: string;
    if (titulo && esporteIdentificado) {
      aviso = `Metadados públicos lidos de ${plataforma}. Revise data, cidade e categorias antes de salvar.`;
    } else if (titulo) {
      aviso = `Metadados públicos lidos de ${plataforma}, mas a modalidade não foi identificada automaticamente. Selecione o esporte (Tênis, Beach Tennis ou Pickleball) antes de salvar.`;
    } else {
      aviso = `Página carregada sem metadados públicos estruturados. Selecione o esporte (Tênis, Beach Tennis ou Pickleball) e complete os dados abaixo.`;
    }

    return {
      leitura_automatica: Boolean(titulo),
      esporte_identificado: esporteIdentificado,
      aviso,
      titulo,
      esporte,
      plataforma_origem: plataforma,
      link_inscricao: safeUrl,
      descricao: descricao || null,
      imagem_url: imagem,
      valor_inscricao: extrairValorInscricao(textoBase),
      categorias: extrairCategorias(textoBase),
      modalidades: extrairModalidades(textoBase, esporte),
    };
  } catch {
    return {
      leitura_automatica: false,
      esporte_identificado: false,
      esporte: null,
      aviso: `Não foi possível ler automaticamente ${plataforma}. A plataforma foi detectada pela URL — selecione o esporte (Tênis, Beach Tennis ou Pickleball) e complete os dados abaixo.`,
      plataforma_origem: plataforma,
      link_inscricao: safeUrl,
    };
  } finally {
    clearTimeout(timer);
  }
}
