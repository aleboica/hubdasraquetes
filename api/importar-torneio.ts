import { timingSafeEqual } from 'node:crypto';
import {
  listarStatusSync,
  previewTournamentUrl,
  registrarSyncLog,
  upsertTorneios,
} from './_sync/db.js';
import {
  detectarPlataforma,
  gerarExternalKey,
  normalizarDataISO,
  normalizarLinhaCsv,
  normalizarUF,
  normalizarUrlSegura,
  parseCsvRows,
} from './_sync/normalizer.js';
import { executarSincronizacaoCompleta } from './_sync/runner.js';
import type { EsporteSync, TorneioNormalizado } from './_sync/types.js';

const ESPORTES_VALIDOS = new Set<EsporteSync>([
  'Beach Tennis',
  'Tênis',
  'Padel',
  'Pickleball',
]);

function tokensIguais(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

function autorizarAdmin(request: Request): boolean {
  const expected = process.env.ADMIN_SYNC_TOKEN?.trim();
  if (!expected) return false;

  const headerToken = request.headers.get('x-admin-token')?.trim() ?? '';
  const auth = request.headers.get('authorization') ?? '';
  const bearer = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
  const provided = headerToken || bearer;
  if (!provided) return false;
  return tokensIguais(provided, expected);
}

export async function GET(request: Request): Promise<Response> {
  if (!autorizarAdmin(request)) {
    return Response.json(
      { ok: false, error: 'Token administrativo inválido ou ADMIN_SYNC_TOKEN não configurado.' },
      { status: 401 }
    );
  }

  try {
    const status = await listarStatusSync();
    return Response.json({ ok: true, ...status }, { status: 200 });
  } catch (err) {
    return Response.json(
      { ok: false, error: err instanceof Error ? err.message : 'Erro ao consultar status.' },
      { status: 500 }
    );
  }
}

export async function POST(request: Request): Promise<Response> {
  if (!autorizarAdmin(request)) {
    return Response.json(
      { ok: false, error: 'Token administrativo inválido ou ADMIN_SYNC_TOKEN não configurado.' },
      { status: 401 }
    );
  }

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return Response.json({ ok: false, error: 'JSON inválido no corpo da requisição.' }, { status: 400 });
  }

  const action = String(body.action ?? '');

  try {
    if (action === 'preview_url') {
      const url = String(body.url ?? '');
      const preview = await previewTournamentUrl(url);
      return Response.json({ ok: true, preview }, { status: 200 });
    }

    if (action === 'upsert_one') {
      const t = (body.torneio ?? {}) as Record<string, unknown>;
      const titulo = String(t.titulo ?? '').trim();
      const linkSeguro = normalizarUrlSegura(String(t.link_inscricao ?? ''));
      const dataInicio = normalizarDataISO(String(t.data_inicio ?? ''));
      const esporteRaw = String(t.esporte ?? 'Beach Tennis') as EsporteSync;
      const esporte: EsporteSync = ESPORTES_VALIDOS.has(esporteRaw) ? esporteRaw : 'Beach Tennis';

      if (!titulo || !linkSeguro || !dataInicio) {
        return Response.json(
          { ok: false, error: 'Preencha pelo menos título, link válido (https://) e data de início.' },
          { status: 400 }
        );
      }

      const dataFim = normalizarDataISO(String(t.data_fim ?? '')) ?? dataInicio;
      const prazo = normalizarDataISO(String(t.prazo_inscricao ?? ''));
      const cidade = String(t.cidade ?? 'São Paulo').trim() || 'São Paulo';
      const estado = normalizarUF(String(t.estado ?? 'SP'));
      const localNome = String(t.local_nome ?? '').trim() || `${cidade} - ${estado}`;
      const plataforma =
        String(t.plataforma_origem ?? '').trim() || detectarPlataforma(linkSeguro);

      const categorias = Array.isArray(t.categorias)
        ? t.categorias.map((c) => String(c).trim()).filter(Boolean)
        : String(t.categorias ?? '')
            .split(/[,|;]/)
            .map((c) => c.trim())
            .filter(Boolean);

      const modalidades = Array.isArray(t.modalidades)
        ? t.modalidades.map((m) => String(m).trim()).filter(Boolean)
        : ['Duplas Masculina', 'Duplas Feminina', 'Duplas Mista'];

      const normalizado: TorneioNormalizado = {
        external_key: gerarExternalKey('manual', `${linkSeguro}|${dataInicio}`),
        titulo,
        esporte,
        data_inicio: dataInicio,
        data_fim: dataFim,
        prazo_inscricao: prazo,
        cidade,
        estado,
        local_nome: localNome,
        endereco: String(t.endereco ?? '').trim() || null,
        categorias: categorias.length > 0 ? categorias : ['Iniciante', 'C', 'B', 'Open'],
        modalidades: modalidades.length > 0 ? modalidades : ['Duplas Masculina', 'Duplas Feminina', 'Duplas Mista'],
        plataforma_origem: plataforma,
        link_inscricao: linkSeguro,
        valor_inscricao: String(t.valor_inscricao ?? '').trim() || null,
        premiacao: String(t.premiacao ?? '').trim() || null,
        descricao: String(t.descricao ?? '').trim() || null,
        imagem_url: normalizarUrlSegura(String(t.imagem_url ?? '')),
      };

      const { inseridos, atualizados } = await upsertTorneios([normalizado]);
      await registrarSyncLog({
        fonte: `Importação por link (${plataforma})`,
        encontrados: 1,
        inseridos,
        atualizados,
        encerrados: 0,
        status: 'ok',
        detalhes: titulo,
      });

      return Response.json(
        { ok: true, inseridos, atualizados, torneio: normalizado },
        { status: 200 }
      );
    }

    if (action === 'upsert_csv') {
      const csvText = String(body.csv ?? '');
      const rows = parseCsvRows(csvText);
      const itens: TorneioNormalizado[] = [];
      let ignorados = 0;

      for (const r of rows) {
        const norm = normalizarLinhaCsv(r, 'import-csv');
        if (norm) itens.push(norm);
        else ignorados += 1;
      }

      if (itens.length === 0) {
        return Response.json(
          {
            ok: false,
            error:
              'Nenhuma linha válida encontrada. Confira as colunas obrigatórias: titulo, data_inicio, link_inscricao.',
          },
          { status: 400 }
        );
      }

      const { inseridos, atualizados } = await upsertTorneios(itens);
      await registrarSyncLog({
        fonte: 'Importação em lote (CSV)',
        encontrados: itens.length,
        inseridos,
        atualizados,
        encerrados: 0,
        status: ignorados > 0 ? 'parcial' : 'ok',
        detalhes: `${itens.length} linhas válidas processadas${ignorados > 0 ? `; ${ignorados} ignoradas por falta de campos obrigatórios` : ''}.`,
      });

      return Response.json(
        { ok: true, encontrados: itens.length, inseridos, atualizados, ignorados },
        { status: 200 }
      );
    }

    if (action === 'run_sync') {
      const report = await executarSincronizacaoCompleta();
      return Response.json({ ok: true, ...report }, { status: 200 });
    }

    return Response.json({ ok: false, error: `Ação desconhecida: ${action}` }, { status: 400 });
  } catch (err) {
    return Response.json(
      { ok: false, error: err instanceof Error ? err.message : 'Erro interno ao processar importação.' },
      { status: 500 }
    );
  }
}
