-- Função SQL no Neon para limpeza automática de torneios já encerrados
-- Deleta qualquer torneio cuja data final (ou data_inicio, se data_fim for nula) seja anterior a hoje.
-- A tabela torneios_favoritos possui ON DELETE CASCADE, garantindo integridade referencial.

CREATE OR REPLACE FUNCTION public.limpar_torneios_antigos()
RETURNS INTEGER
LANGUAGE plpgsql
AS $$
DECLARE
  total_deletados INTEGER := 0;
BEGIN
  WITH deletados AS (
    DELETE FROM public.torneios
    WHERE COALESCE(data_fim, data_inicio) < CURRENT_DATE
    RETURNING id
  )
  SELECT COUNT(*)::INTEGER INTO total_deletados FROM deletados;

  RETURN total_deletados;
END;
$$;
