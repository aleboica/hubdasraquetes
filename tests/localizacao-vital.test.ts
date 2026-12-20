import assert from 'node:assert/strict';
import {
  cidadeRealValida,
  extrairCidadeUfDeTexto,
  temLocalizacaoEData,
} from '../api/_sync/normalizer.js';

assert.equal(cidadeRealValida('Santos'), true);
assert.equal(cidadeRealValida('São José dos Campos'), true);
assert.equal(cidadeRealValida('A confirmar'), false);
assert.equal(cidadeRealValida('Brasil'), false);
assert.equal(cidadeRealValida('Online'), false);
assert.equal(cidadeRealValida('Hub jasports'), false);
assert.equal(cidadeRealValida(''), false);
assert.equal(cidadeRealValida(null), false);

assert.equal(
  temLocalizacaoEData({ cidade: 'Santos', estado: 'SP', data_inicio: '2027-02-10' }),
  true
);
assert.equal(
  temLocalizacaoEData({ cidade: 'A confirmar', estado: 'BR', data_inicio: '2027-02-10' }),
  false
);
assert.equal(
  temLocalizacaoEData({ cidade: 'Brasil', estado: 'PR', data_inicio: '2027-02-10' }),
  false
);
assert.equal(temLocalizacaoEData({ cidade: 'Santos', estado: 'SP', data_inicio: '' }), false);
assert.equal(
  temLocalizacaoEData({ cidade: 'Santos', estado: 'XX', data_inicio: '2027-02-10' }),
  false
);
assert.equal(
  temLocalizacaoEData({ cidade: 'Santos', estado: 'São Paulo', data_inicio: '10/02/2027' }),
  true
);

assert.deepEqual(extrairCidadeUfDeTexto('Etapa em Arroio Grande - RS, arena central'), {
  cidade: 'Arroio Grande',
  estado: 'RS',
});
assert.deepEqual(extrairCidadeUfDeTexto('Open de Beach Tennis — Santos/SP'), {
  cidade: 'Santos',
  estado: 'SP',
});
assert.equal(extrairCidadeUfDeTexto('Torneio de Beach Tennis sem local'), null);
assert.equal(extrairCidadeUfDeTexto('Jogo 3 - XX'), null);

console.log('localizacao-vital: ok');
