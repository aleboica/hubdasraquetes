export type EsporteSync = 'Beach Tennis' | 'Tênis' | 'Padel' | 'Pickleball';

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
}

export interface SyncSourceSummary {
  fonte: string;
  encontrados: number;
  inseridos: number;
  atualizados: number;
  encerrados: number;
  status: 'ok' | 'parcial' | 'erro';
  detalhes: string;
}

export interface SyncRunReport {
  executado_em: string;
  encerrados_automaticamente: number;
  fontes: SyncSourceSummary[];
  total_encontrados: number;
  total_inseridos: number;
  total_atualizados: number;
}
