import assert from 'node:assert/strict';
import { avaliarEnvioAutomatico, validarDadosAprovacao } from '../api/_sync/aprovacao.js';

const hoje = '2026-12-20';
const valido = {
  titulo: 'Open Teste de Padel',
  esporte: 'Padel',
  data_inicio: '2027-01-20',
  data_fim: '2027-01-21',
  prazo_inscricao: '2027-01-15',
  cidade: 'São Paulo',
  estado: 'SP',
  local_nome: 'Arena Teste',
  categorias: 'Iniciante, C, B',
  modalidades: ['Dupla Masculina', 'Dupla Feminina'],
  link_inscricao: 'https://example.com/torneio-teste',
  contato_organizador: 'organizador@example.com',
  confirmacao_aberto: true,
};

const aprovado = validarDadosAprovacao(valido, hoje);
assert.equal(aprovado.ok, true);
if (aprovado.ok) {
  assert.equal(aprovado.torneio.estado, 'SP');
  assert.deepEqual(aprovado.torneio.categorias, ['Iniciante', 'C', 'B']);
  assert.ok(aprovado.dedupeKey.includes('2027-01-20'));
}

assert.equal(
  validarDadosAprovacao({ ...valido, data_inicio: '2026-12-20', data_fim: '2026-12-20' }, hoje).ok,
  false,
  'torneio que começa hoje não pode ser aprovado'
);
assert.equal(
  validarDadosAprovacao({ ...valido, prazo_inscricao: '2026-12-19' }, hoje).ok,
  false,
  'prazo vencido não pode ser aprovado'
);
assert.equal(
  validarDadosAprovacao({ ...valido, estado: 'XX' }, hoje).ok,
  false,
  'UF inválida não pode virar SP silenciosamente'
);
assert.equal(
  validarDadosAprovacao({ ...valido, cidade: 'A confirmar' }, hoje).ok,
  false,
  'cidade genérica não pode ser aprovada'
);
assert.equal(
  validarDadosAprovacao({ ...valido, modalidades: [] }, hoje).ok,
  false,
  'formato não pode ser inventado na aprovação'
);


const automatico = avaliarEnvioAutomatico(valido, {}, hoje);
assert.equal(automatico.publicarAutomaticamente, true, 'envio válido publica automaticamente');
assert.deepEqual(automatico.motivosFila, []);

for (const [nome, envio, contexto] of [
  ['começa hoje', { ...valido, data_inicio: '2026-12-20', data_fim: '2026-12-20', prazo_inscricao: '2026-12-20' }, {}],
  ['prazo vencido', { ...valido, prazo_inscricao: '2026-12-19' }, {}],
  ['UF inválida', { ...valido, estado: 'XX' }, {}],
  ['duplicado', valido, { duplicado: 'Possível duplicidade com torneio já publicado.' }],
  ['só sócios', { ...valido, titulo: 'Open Teste só para sócios' }, {}],
  ['link encurtado', { ...valido, link_inscricao: 'https://bit.ly/torneio' }, {}],
  ['muitos envios', valido, { enviosRecentesContato: 3 }],
] as const) {
  const decisao = avaliarEnvioAutomatico(envio, contexto, hoje);
  assert.equal(decisao.publicarAutomaticamente, false, `${nome} vai para a fila`);
  assert.ok(decisao.motivosFila.length > 0, `${nome} tem motivo claro`);
  assert.ok(decisao.torneio, `${nome} continua registrável na fila`);
}

console.log('aprovacao-organizador: ok');
