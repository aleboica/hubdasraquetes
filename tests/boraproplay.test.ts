import assert from 'node:assert/strict';
import {
  documentoFirestore,
  extrairIdCompartilhamento,
  normalizarTorneioBoraProPlay,
  parseCidadeUf,
  parseUrlPagina,
} from '../api/_sync/sources/boraProPlay.js';

// Link compartilhado público resolve para a rota interna com torneioRef.
assert.equal(
  extrairIdCompartilhamento('https://boraproplay.app.link/redirect?id=lymqype4'),
  'lymqype4'
);
assert.equal(extrairIdCompartilhamento('on1b9c38'), 'on1b9c38');
assert.equal(extrairIdCompartilhamento('https://exemplo.com/redirect?id=lymqype4'), null);
assert.deepEqual(
  parseUrlPagina('TorneioDetalhe?arenaItem=eySWfoVAxZFxlUPCgU8O&paginaOrigem=Arena&torneioRef=baU8OC6Wt5RIj8nluDTq'),
  {
    pagina: 'TorneioDetalhe',
    torneioRef: 'baU8OC6Wt5RIj8nluDTq',
    arenaItem: 'eySWfoVAxZFxlUPCgU8O',
  }
);
assert.deepEqual(parseCidadeUf('Ponta Porã - MS'), { cidade: 'Ponta Porã', uf: 'MS' });
assert.deepEqual(parseCidadeUf('Santos'), { cidade: 'Santos', uf: null });

function docTorneio(campos: Record<string, unknown>) {
  const fields: Record<string, Record<string, unknown>> = {};
  for (const [k, v] of Object.entries(campos)) {
    if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(v)) fields[k] = { timestampValue: v };
    else if (typeof v === 'boolean') fields[k] = { booleanValue: v };
    else fields[k] = { stringValue: String(v) };
  }
  return documentoFirestore({
    name: 'projects/bora-pro-play-ric13/databases/(default)/documents/torneio/abc123XYZ9',
    fields,
  });
}

const base = {
  nomeTorneio: 'Open de Beach Tennis Arena Praia',
  visivel: 'Todos',
  modalidadeTorneio: 'Beach Tennis',
  dataInicioJogos: '2027-02-10T12:00:00Z',
  dataFimJogos: '2027-02-12T12:00:00Z',
  dataFimInscricoes: '2027-02-05T12:00:00Z',
  cidadeTorneio: 'Santos - SP',
  nomeLocal: 'Arena Praia',
};
const link = 'https://boraproplay.app.link/redirect?id=lymqype4';
const hoje = '2026-12-21';
const d1 = '2026-12-22';

// Torneio público, futuro, inscrição aberta, cidade/UF reais: entra.
const ok = normalizarTorneioBoraProPlay(docTorneio(base), null, ['Feminino C'], link, hoje, d1);
assert.ok(ok.item);
assert.equal(ok.item.cidade, 'Santos');
assert.equal(ok.item.estado, 'SP');
assert.equal(ok.item.esporte, 'Beach Tennis');
assert.equal(ok.item.prazo_inscricao, '2027-02-05');
assert.equal(ok.item.source_platform, 'boraproplay');
assert.deepEqual(ok.item.categorias, ['Feminino C']);
assert.deepEqual(ok.item.modalidades, []);

// Sem UF no torneio, usa a UF real da arena pública; sem arena, não inventa.
const semUf = normalizarTorneioBoraProPlay(
  docTorneio({ ...base, cidadeTorneio: 'Santos' }),
  { nome: 'Arena Praia', cidade: 'Santos', uf: 'SP', endereco: null },
  [],
  link,
  hoje,
  d1
);
assert.equal(semUf.item?.estado, 'SP');
assert.equal(
  normalizarTorneioBoraProPlay(docTorneio({ ...base, cidadeTorneio: 'Santos' }), null, [], link, hoje, d1)
    .item,
  null
);

// Fora das regras: visibilidade restrita, interno, já começou, prazo vencido
// ou ausente, esporte fora das raquetes do Hub.
for (const campos of [
  { ...base, visivel: 'Arena' },
  { ...base, nomeTorneio: 'Ranking Interno dos Alunos' },
  { ...base, dataInicioJogos: '2026-12-21T12:00:00Z', dataFimJogos: '2026-12-21T12:00:00Z' },
  { ...base, dataFimInscricoes: '2026-12-20T12:00:00Z' },
  { ...base, modalidadeTorneio: 'Futevôlei' },
]) {
  assert.equal(normalizarTorneioBoraProPlay(docTorneio(campos), null, [], link, hoje, d1).item, null);
}
const semPrazo = { ...base } as Record<string, unknown>;
delete semPrazo.dataFimInscricoes;
assert.equal(normalizarTorneioBoraProPlay(docTorneio(semPrazo), null, [], link, hoje, d1).item, null);

console.log('boraproplay: ok');
