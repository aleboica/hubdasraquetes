import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  classificarCidadeSP,
  ehElegivelVitrineSP,
  zonaDaCidadeSP,
} from '../src/lib/regiao-sp.js';

describe('Classificação de regiões de SP (regiao-sp.ts)', () => {
  it('Cotia é Capital, não Interior nem Grande SP', () => {
    assert.equal(classificarCidadeSP('Cotia'), 'capital');
    assert.equal(classificarCidadeSP('cotia'), 'capital');
    assert.equal(classificarCidadeSP(' Cotia '), 'capital');
  });

  it('Cotia é Zona Oeste pela própria cidade', () => {
    assert.equal(zonaDaCidadeSP('Cotia'), 'Zona Oeste');
    assert.equal(zonaDaCidadeSP('São Paulo'), null);
    assert.equal(zonaDaCidadeSP('Campinas'), null);
  });

  it('Cotia entra na vitrine por ser Capital; Grande SP segue elegível', () => {
    assert.equal(ehElegivelVitrineSP('Cotia'), true);
    assert.equal(ehElegivelVitrineSP('São Paulo'), true);
    assert.equal(ehElegivelVitrineSP('Guarulhos'), true);
    assert.equal(ehElegivelVitrineSP('Campinas'), false);
    assert.equal(ehElegivelVitrineSP('Santos'), false);
  });

  it('demais regiões não mudam', () => {
    assert.equal(classificarCidadeSP('São Paulo'), 'capital');
    assert.equal(classificarCidadeSP('Ubatuba'), 'litoral-norte');
    assert.equal(classificarCidadeSP('Santos'), 'litoral-sul');
    assert.equal(classificarCidadeSP('Guarulhos'), 'interior');
    assert.equal(classificarCidadeSP('Campinas'), 'interior');
  });
});
