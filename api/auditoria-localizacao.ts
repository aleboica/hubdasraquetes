import { getSql } from './_sync/db.js';
import { auditarPublicados, planejarLimpeza, type RegistroLimpeza } from './_sync/limpezaFontes.js';

// Auditoria pública só de contadores (sem títulos nem dados pessoais):
// quantos torneios publicados vigentes, quantos sem localização real/data,
// por fonte, e o resumo da última limpeza registrada no sync.
export const maxDuration = 30;

export async function GET(): Promise<Response> {
  try {
    const sql = getSql();
    const rows = (await sql`
      SELECT id, titulo, data_inicio::text AS data_inicio,
             prazo_inscricao::text AS prazo_inscricao, cidade, estado, local_nome,
             categorias, modalidades, descricao, plataforma_origem, source_platform,
             status, link_inscricao
      FROM torneios
      WHERE status = 'publicado'
        AND data_inicio >= ((now() AT TIME ZONE 'America/Sao_Paulo')::date + 1)
      ORDER BY data_inicio ASC
    `) as unknown as RegistroLimpeza[];
    const logs = (await sql`
      SELECT created_at, source_platform, details FROM ingestion_logs
      WHERE source_platform IN ('daily_cron', 'limpeza_localizacao')
      ORDER BY created_at DESC LIMIT 3
    `) as unknown as { created_at: string; details: string | null }[];
    return Response.json(
      {
        ok: true,
        auditoria: auditarPublicados(rows),
        planosLimpeza: (() => {
          const planos = rows
            .map((r) => planejarLimpeza(r))
            .filter((p): p is NonNullable<typeof p> => p !== null);
          const porFonte: Record<string, number> = {};
          const despublicarPorFonte: Record<string, number> = {};
          for (const p of planos) {
            porFonte[p.fonte] = (porFonte[p.fonte] ?? 0) + 1;
            if (p.despublicar) despublicarPorFonte[p.fonte] = (despublicarPorFonte[p.fonte] ?? 0) + 1;
          }
          return { total: planos.length, porFonte, despublicarPorFonte };
        })(),
        ultimosSyncs: logs,
      },
      { status: 200, headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err) {
    return Response.json(
      { ok: false, error: err instanceof Error ? err.message : 'Erro na auditoria.' },
      { status: 500 }
    );
  }
}
