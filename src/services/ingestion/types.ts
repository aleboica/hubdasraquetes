import type { Esporte } from '@/lib/constants';
import type { IngestionLog, IngestionMethod, IngestionSource, VerificationStatus } from '@/types/database';

export interface PendingPlatformOption {
  slug: string;
  label: string;
  priority: 'high' | 'low';
  integrationType: 'automatica' | 'url_pdf' | 'formulario_parceria';
  defaultMethod: IngestionMethod;
  hint: string;
}

export const PENDING_PLATFORMS_CATALOG: readonly PendingPlatformOption[] = [
  {
    slug: 'sportscore',
    label: 'SportScore',
    priority: 'high',
    integrationType: 'formulario_parceria',
    defaultMethod: 'manual_submit',
    hint: 'Maior massa de Padel fora do Hub; bloqueia leitura automática.',
  },
  {
    slug: 'gripo',
    label: 'Gripo',
    priority: 'high',
    integrationType: 'formulario_parceria',
    defaultMethod: 'manual_submit',
    hint: 'Descoberta fechada dentro do app, sem listagem pública.',
  },
  {
    slug: 'boraproplay',
    label: 'BoraProPlay',
    priority: 'high',
    integrationType: 'formulario_parceria',
    defaultMethod: 'manual_submit',
    hint: 'Somente app; link compartilhado não expõe nome, data nem cidade.',
  },
  {
    slug: 'placar_app',
    label: 'Placar.app',
    priority: 'high',
    integrationType: 'formulario_parceria',
    defaultMethod: 'manual_submit',
    hint: 'Descoberta fechada dentro do app.',
  },
  {
    slug: 'ranking_brasil',
    label: 'Ranking Brasil',
    priority: 'high',
    integrationType: 'formulario_parceria',
    defaultMethod: 'manual_submit',
    hint: 'Ranking Brasil / Mundo do Atleta (sem listagem pública coletável).',
  },
  {
    slug: 'pro_torneios',
    label: 'Pró Torneios',
    priority: 'high',
    integrationType: 'url_pdf',
    defaultMethod: 'url_parser',
    hint: 'Tem página pública individual por torneio (use o leitor de URL).',
  },
  {
    slug: 'ticket_sports',
    label: 'Ticket Sports',
    priority: 'high',
    integrationType: 'formulario_parceria',
    defaultMethod: 'api_feed',
    hint: 'API restrita a parceiros; suporta link público ou webhook /api/ingest/ticket_sports.',
  },
  {
    slug: 'cbbt_spbt',
    label: 'CBBT / SPBT Tour',
    priority: 'high',
    integrationType: 'url_pdf',
    defaultMethod: 'pdf_import',
    hint: 'Calendário divulgado em PDF e Instagram (com deduplicação automática).',
  },
  {
    slug: 'playtomic',
    label: 'Playtomic',
    priority: 'low',
    integrationType: 'formulario_parceria',
    defaultMethod: 'manual_submit',
    hint: 'Volume reduzido de torneios abertos no Brasil hoje.',
  },
  {
    slug: 'rankedin',
    label: 'RankedIn',
    priority: 'low',
    integrationType: 'url_pdf',
    defaultMethod: 'url_parser',
    hint: 'Usado por circuitos específicos de Padel e Pickleball.',
  },
] as const;

export const FORMATOS_INGESTAO = [
  'Simples',
  'Dupla Masculina',
  'Dupla Feminina',
  'Mista',
  'Super 8',
  'Rei/Rainha da Praia',
] as const;

export interface TournamentDraft {
  titulo: string;
  esporte: Esporte | '';
  plataforma_origem: string;
  source_platform?: string;
  data_inicio: string;
  data_fim: string;
  prazo_inscricao?: string;
  cidade: string;
  estado: string;
  local_nome: string;
  endereco?: string;
  modalidades: string[];
  categorias: string[];
  valor_inscricao?: string;
  premiacao?: string;
  descricao?: string;
  link_inscricao: string;
  verification_status?: VerificationStatus;
  contato_organizador?: string;
  confirmacao_aberto?: boolean;
}

export interface BatchPreviewItem {
  id: string;
  draft: TournamentDraft;
  dedupeKey: string;
  isIntraDuplicate: boolean;
  isDbDuplicate: boolean;
  selected: boolean;
  validationError?: string;
}

export interface SourceStatusRow extends IngestionSource {
  activeCount: number;
  pendingReviewCount: number;
  effectiveLastUpdate: string | null;
}

export interface AdminSourcesDashboardData {
  sources: SourceStatusRow[];
  logs: IngestionLog[];
  totalActiveTournaments: number;
  totalPendingReview: number;
}
