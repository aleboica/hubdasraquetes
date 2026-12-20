import { timingSafeEqual } from 'node:crypto';
import { getSql } from './_sync/db.js';
import { auditarPublicados, planejarLimpeza, type RegistroLimpeza } from './_sync/limpezaFontes.js';

// Rota administrativa de limpeza dos registros com dado inventado gravados
// pelos coletores antes da correção de localização/data de 20/12/2026.
// Vale para todas as fontes exceto LetzPlay (frente separada, não tocar);
// a auditoria conta também o LetzPlay, sem alterar nada dele.
//
// Uso (token administrativo, o mesmo do painel /sincronizar):
//   POST /api/limpeza-fontes            -> auditoria (dry-run), não grava nada
//   POST /api/limpeza-fontes {"apply":true} -> aplica a limpeza
//
// A limpeza zera prazo/categorias/modalidades/local/descrição inventados e
// despublica (status 'rascunho', pending_review) o registro cuja cidade
// São Paulo/SP parece o padrão inventado, para conferência manual. Nada é
// apagado.

export const maxDuration = 60;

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

export async function POST(request: Request): Promise<Response> {
  if (!autorizarAdmin(request)) {
    return Response.json(
      { ok: false, error: 'Token administrativo inválido ou ADMIN_SYNC_TOKEN não configurado.' },
      { status: 401 }
    );
  }

  let apply = false;
  try {
    const body = (await request.json()) as Record<string, unknown>;
    apply = body.apply === true;
  } catch {
    apply = false;
  }

  try {
    const sql = getSql();
    const rows = (await sql`
      SELECT id, titulo, data_inicio::text AS data_inicio,
             prazo_inscricao::text AS prazo_inscricao, cidade, estado, local_nome,
             categorias, modalidades, descricao, plataforma_origem, source_platform,
             status, link_inscricao
      FROM torneios
      WHERE data_inicio >= ((now() AT TIME ZONE 'America/Sao_Paulo')::date + 1)
      ORDER BY data_inicio ASC
    `) as unknown as RegistroLimpeza[];

    const publicadosVigentes = rows.filter((r) => r.status === 'publicado');
    const auditoriaAntes = auditarPublicados(publicadosVigentes);

    const planos = rows
      .map((r) => planejarLimpeza(r))
      .filter((p): p is NonNullable<typeof p> => p !== null);

    let aplicados = 0;
    if (apply) {
      for (const p of planos) {
        await sql`
          UPDATE torneios SET
            prazo_inscricao = CASE WHEN ${p.limparPrazo} THEN NULL ELSE prazo_inscricao END,
            categorias = CASE WHEN ${p.limparCategorias} THEN ARRAY[]::text[] ELSE categorias END,
            modalidades = CASE WHEN ${p.limparModalidades} THEN ARRAY[]::text[] ELSE modalidades END,
            local_nome = CASE WHEN ${p.limparLocal} THEN '' ELSE local_nome END,
            descricao = CASE WHEN ${p.limparDescricao} THEN NULL ELSE descricao END,
            status = CASE WHEN ${p.despublicar} THEN 'rascunho' ELSE status END,
            verification_status = CASE WHEN ${p.despublicar} THEN 'pending_review' ELSE verification_status END
          WHERE id = ${p.id}
        `;
        aplicados += 1;
      }
    }

    return Response.json(
      {
        ok: true,
        dryRun: !apply,
        registrosFuturos: rows.length,
        auditoriaAntes,
        auditoriaDepois: apply
          ? auditarPublicados(
              publicadosVigentes.filter(
                (r) => !planos.some((p) => p.id === r.id && p.despublicar)
              )
            )
          : null,
        afetados: planos.length,
        aplicados,
        despublicar: planos.filter((p) => p.despublicar).length,
        planos,
      },
      { status: 200 }
    );
  } catch (err) {
    return Response.json(
      { ok: false, error: err instanceof Error ? err.message : 'Erro na limpeza das fontes.' },
      { status: 500 }
    );
  }
}
