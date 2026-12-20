import type { Esporte } from '@/lib/constants';

export type TipoConta = 'atleta' | 'organizador' | 'arena' | 'marca';

export interface Perfil {
  id: string;
  nome: string;
  email: string;
  tipo_conta: TipoConta;
  whatsapp: string | null;
  cidade: string | null;
  estado: string | null;
  esportes_favoritos: string[];
  categoria_principal: string | null;
  created_at: string;
}

export interface ArenaOrganizador {
  id: string;
  usuario_id: string | null;
  nome: string;
  tipo: 'arena' | 'clube' | 'organizador' | 'federacao';
  cidade: string;
  estado: string;
  endereco: string | null;
  esportes: string[];
  whatsapp: string | null;
  instagram: string | null;
  site_url: string | null;
  logo_url: string | null;
  verificado: boolean;
  created_at: string;
}

export type StatusTorneio = 'publicado' | 'rascunho' | 'encerrado' | 'cancelado';

export type IngestionMethod =
  | 'api_feed'
  | 'url_parser'
  | 'pdf_import'
  | 'manual_submit'
  | 'admin_batch';

export type VerificationStatus = 'verified' | 'pending_review' | 'needs_update';

export interface Torneio {
  id: string;
  organizador_id: string | null;
  arena_id: string | null;
  titulo: string;
  esporte: Esporte;
  data_inicio: string;
  data_fim: string | null;
  prazo_inscricao: string | null;
  cidade: string;
  estado: string;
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
  destaque: boolean;
  status: StatusTorneio;
  cliques_inscricao: number;
  compartilhamentos_whatsapp: number;
  ultima_sincronizacao: string;
  created_at: string;
  external_key?: string | null;
  source_platform?: string | null;
  source_url?: string | null;
  source_external_id?: string | null;
  ingestion_method?: IngestionMethod;
  verification_status?: VerificationStatus;
  dedupe_key?: string | null;
}

export interface IngestionSource {
  slug: string;
  name: string;
  display_label: string;
  aliases: string[];
  priority: 'high' | 'medium' | 'low';
  integration_type: 'automatica' | 'url_pdf' | 'formulario_parceria';
  default_method: IngestionMethod;
  auto_readable: boolean;
  official_url: string | null;
  sports: string[];
  notes: string | null;
  last_synced_at: string | null;
  active: boolean;
  created_at: string;
}

export interface IngestionLog {
  id: string;
  source_platform: string;
  ingestion_method: IngestionMethod;
  status: string;
  received_count: number;
  inserted_count: number;
  updated_count: number;
  skipped_duplicates: number;
  details: string | null;
  created_at: string;
}

export type StatusAtleta = 'interessado' | 'buscando_dupla' | 'inscrito';

export interface TorneioFavorito {
  id: string;
  usuario_id: string;
  torneio_id: string;
  status_atleta: StatusAtleta;
  nome_dupla: string | null;
  observacoes: string | null;
  created_at: string;
}

export interface MarcaParceira {
  id: string;
  nome: string;
  segmento: string | null;
  descricao: string | null;
  logo_url: string | null;
  site_url: string | null;
  esportes: string[];
  ativa: boolean;
  created_at: string;
}
