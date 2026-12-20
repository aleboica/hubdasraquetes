-- Migração 003: Unificação de Formatos, Plataformas e Regra Estrita D+1 (America/Sao_Paulo)
-- Hub das Raquetes (Neon Postgres)

CREATE OR REPLACE FUNCTION public.limpar_torneios_antigos()
RETURNS integer
LANGUAGE plpgsql
AS $function$
DECLARE
  v_amanha_brt date := ((now() AT TIME ZONE 'America/Sao_Paulo')::date + 1);
  total_deletados integer := 0;
BEGIN
  -- Regra estrita D+1 (America/Sao_Paulo): apenas torneios com data_inicio >= hoje + 1 permanecem ativos.
  -- Para flexibilizar no futuro para torneios multi-dia em andamento, troque "data_inicio < v_amanha_brt"
  -- por "COALESCE(data_fim, data_inicio) < v_amanha_brt".
  WITH deletados AS (
    DELETE FROM public.torneios
    WHERE data_inicio < v_amanha_brt
       OR (prazo_inscricao IS NOT NULL AND prazo_inscricao < (v_amanha_brt - 1))
    RETURNING id
  )
  SELECT COUNT(*)::integer INTO total_deletados FROM deletados;

  RETURN total_deletados;
END;
$function$;
