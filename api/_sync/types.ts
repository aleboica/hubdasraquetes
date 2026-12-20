export type EsporteSync = 'Beach Tennis' | 'Tênis' | 'Padel' | 'Pickleball';

export type StatusTorneioSync = 'publicado' | 'rascunho' | 'encerrado' | 'cancelado';

export type IngestionMethodSync =
  | 'api_feed'
  | 'url_parser'
  | 'pdf_import'
  | 'manual_submit'
  | 'admin_batch';

export type VerificationStatusSync = 'verified' | 'pending_review' | 'needs_update';

export interface TorneioNormalizado {
  external_key: string;
  titulo: string;
  esporte: EsporteSync;
  data_inicio: string; // YYYY-MM-DD
  data_fim: string | null; // YYYY-MM-DD
  prazo_inscricao: string | null; // YYYY-MM-DD
  cidade: string;
  estado: string; // UF 2 letras
  local_nome: string;
  endereco: string | null;
  categorias: string[];
  modalidades: string[];
  plataforma_origem: string;
  link_inscricao: string;
  valor_inscricao: string | null;
  premiacao: string | null;
  descricao: string | null;
  imagem_url: string | null;
  source_platform?: string;
  source_url?: string | null;
  source_external_id?: string | null;
  ingestion_method?: IngestionMethodSync;
  verification_status?: VerificationStatusSync;
  dedupe_key?: string;
  /** Status explícito vindo da fonte (quando omitido, novos entram como 'publicado' e existentes preservam o status atual) */
  status?: StatusTorneioSync | null;
  /** Metadados opcionais para evitar sobrescrever campos válidos com fallbacks em atualizações parciais */
  campos_explicitos?: {
    estado?: boolean;
    local_nome?: boolean;
    categorias?: boolean;
    modalidades?: boolean;
    status?: boolean;
  };
}

export interface SyncSourceSummary {
  fonte: string;
  encontrados: number;
  inseridos: number;
  atualizados: number;
  encerrados: number;
  status: 'ok' | 'parcial' | 'erro' | 'sucesso_ingestao_manual' | 'sucesso_ingestao_html_local';
  detalhes: string;
}

export interface SyncRunReport {
  executado_em: string;
  fuso_horario?: string;
  data_minima_vigente_d1?: string;
  encerrados_automaticamente: number;
  fontes: SyncSourceSummary[];
  total_encontrados: number;
  total_inseridos: number;
  total_atualizados: number;
  total_duplicados_ignorados?: number;
  limpeza_localizacao?: {
    publicados_antes: number;
    sem_localizacao_antes: number;
    publicados_depois: number;
    sem_localizacao_depois: number;
    afetados: number;
    despublicados: number;
    por_fonte: Record<string, number>;
    sem_localizacao_por_fonte_depois: Record<string, number>;
  } | null;
}
