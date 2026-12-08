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
