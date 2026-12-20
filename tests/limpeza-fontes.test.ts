import assert from 'node:assert/strict';
import { planejarLimpeza, type RegistroLimpeza } from '../api/_sync/limpezaFontes.js';

const base: RegistroLimpeza = {
  id: '00000000-0000-4000-8000-000000000001',
  titulo: 'Etapa Teste',
  data_inicio: '2027-02-10',
  prazo_inscricao: '2027-02-10',
  cidade: 'São Paulo',
  estado: 'SP',
  local_nome: 'São Paulo · CBBT / SPBT Tour',
  categorias: ['Iniciante', 'D', 'C', 'B', 'A', 'Open'],
  modalidades: ['Dupla Masculina', 'Dupla Feminina', 'Mista'],
  descricao: 'Etapa listada no calendário público da Confederação Brasileira de Beach Tennis (CBBT).',
  plataforma_origem: 'CBBT / SPBT Tour',
  source_platform: 'cbbt_spbt',
  status: 'publicado',
  link_inscricao: 'https://cbbtennis.com.br/torneios-2/',
};

// Assinatura completa do código antigo: limpa tudo e despublica (cidade padrão).
const plano = planejarLimpeza(base);
assert.ok(plano);
assert.equal(plano.limparPrazo, true);
assert.equal(plano.limparCategorias, true);
assert.equal(plano.limparModalidades, true);
assert.equal(plano.limparLocal, true);
assert.equal(plano.limparDescricao, true);
assert.equal(plano.despublicar, true);

// Cidade real com padrões inventados nos outros campos: limpa, mas não despublica.
const cidadeReal = planejarLimpeza({
  ...base,
  cidade: 'Santos',
  local_nome: 'Santos - SP',
  descricao: null,
  source_platform: 'pro_torneios',
  plataforma_origem: 'Pró Torneios',
  link_inscricao: 'https://protorneios.com.br/torneio/x',
  categorias: ['Iniciante', 'C', 'B', 'Open'],
});
assert.ok(cidadeReal);
assert.equal(cidadeReal.despublicar, false);
assert.equal(cidadeReal.limparLocal, true);

// Torneio real em São Paulo com prazo e categorias de verdade: não toca.
assert.equal(
  planejarLimpeza({
    ...base,
    prazo_inscricao: '2027-02-01',
    local_nome: 'Arena Paulista',
    categorias: ['C', 'B'],
    modalidades: ['Dupla Feminina'],
    descricao: 'Etapa oficial com regulamento publicado.',
  }),
  null
);

// Outra fonte nunca entra, mesmo com a assinatura.
assert.equal(
  planejarLimpeza({ ...base, source_platform: 'letzplay', plataforma_origem: 'LetzPlay', link_inscricao: 'https://letzplay.me/x' }),
  null
);

// COBRAPA antigo "Brasil - PR": sem localização real, despublica.
const cobrapa = planejarLimpeza({
  ...base, cidade: 'Brasil', estado: 'PR', local_nome: 'Arena X',
  source_platform: 'cobrapa', plataforma_origem: 'COBRAPA',
  link_inscricao: 'https://www.cobrapa.com.br/agenda-torneios/,1/x',
  categorias: ['1ª', '2ª', '3ª', '4ª', '5ª', 'Open'],
});
assert.ok(cobrapa);
assert.equal(cobrapa.despublicar, true);
assert.equal(cobrapa.limparCategorias, true);

// TorneioJá agenda "Santa Catarina/SC": despublica.
const agenda = planejarLimpeza({
  ...base, cidade: 'Santa Catarina', estado: 'SC', local_nome: 'Agenda Oficial TorneioJá',
  source_platform: 'torneio_ja', plataforma_origem: 'Torneios Já',
  link_inscricao: 'https://torneioja.com.br/torneio/1', descricao: null,
});
assert.ok(agenda);
assert.equal(agenda.despublicar, true);

// Cidade real, prazo real, categorias reais em outra fonte: não toca.
assert.equal(
  planejarLimpeza({
    ...base, cidade: 'Curitiba', estado: 'PR', local_nome: 'Arena Padel',
    prazo_inscricao: '2027-02-01', categorias: ['2ª'], modalidades: ['Dupla Masculina'],
    source_platform: 'cobrapa', plataforma_origem: 'COBRAPA',
    link_inscricao: 'https://www.cobrapa.com.br/agenda-torneios/,2/x', descricao: null,
  }),
  null
);

console.log('limpeza-fontes: ok');
