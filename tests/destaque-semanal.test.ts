import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  escolherDestaqueSemanal,
  segundaDaSemana,
  type TorneioDestaqueElegivel,
} from '../src/lib/destaque-semanal.js';

function torneio(
  parcial: Partial<TorneioDestaqueElegivel> & { id: string }
): TorneioDestaqueElegivel {
  return {
    cidade: 'São Paulo',
    estado: 'SP',
    data_inicio: '2027-03-10',
    prazo_inscricao: '2027-03-01',
    local_nome: 'Arena Central',
    endereco: 'Rua Exemplo, 100',
    categorias: ['A', 'B'],
    premiacao: null,
    imagem_url: null,
    status: 'publicado',
    ...parcial,
  };
}

// 24/12/2026 é quinta-feira; a segunda da semana é 21/12/2026.
const QUINTA = new Date(2026, 11, 24);
const SEGUNDA_SEGUINTE = new Date(2026, 11, 28);
const OUTRA_SEGUNDA = new Date(2027, 0, 4);

describe('Destaque automático toda segunda, só capital (destaque-semanal.ts)', () => {
  it('segunda da semana cai na segunda-feira', () => {
    assert.equal(segundaDaSemana(QUINTA).getDay(), 1);
    assert.equal(segundaDaSemana(QUINTA).getDate(), 21);
    assert.equal(segundaDaSemana(SEGUNDA_SEGUINTE).getDate(), 28);
  });

  it('só entra cidade de São Paulo: Grande SP e Cotia ficam fora', () => {
    const lista = [
      torneio({ id: 'guarulhos', cidade: 'Guarulhos' }),
      torneio({ id: 'cotia', cidade: 'Cotia' }),
      torneio({ id: 'campinas', cidade: 'Campinas' }),
      torneio({ id: 'capital' }),
    ];
    assert.equal(escolherDestaqueSemanal(lista, QUINTA)?.id, 'capital');
  });

  it('sem elegível na capital, vitrine some (null), sem pegar outra cidade', () => {
    const lista = [torneio({ id: 'osasco', cidade: 'Osasco' })];
    assert.equal(escolherDestaqueSemanal(lista, QUINTA), null);
  });

  it('começando hoje, prazo vencido ou não publicado não entra', () => {
    const lista = [
      torneio({ id: 'hoje', data_inicio: '2026-12-24' }),
      torneio({ id: 'vencido', prazo_inscricao: '2026-12-20' }),
      torneio({ id: 'rascunho', status: 'rascunho' }),
      torneio({ id: 'ok' }),
    ];
    assert.equal(escolherDestaqueSemanal(lista, QUINTA)?.id, 'ok');
  });

  it('troca na segunda e não repete em semanas seguidas', () => {
    const lista = [
      torneio({ id: 'a', data_inicio: '2027-03-10' }),
      torneio({ id: 'b', data_inicio: '2027-03-17' }),
      torneio({ id: 'c', data_inicio: '2027-03-24' }),
    ];
    const semana1 = escolherDestaqueSemanal(lista, QUINTA)?.id;
    const semana2 = escolherDestaqueSemanal(lista, SEGUNDA_SEGUINTE)?.id;
    const semana3 = escolherDestaqueSemanal(lista, OUTRA_SEGUNDA)?.id;
    assert.notEqual(semana1, semana2);
    assert.notEqual(semana2, semana3);
    // Mesma semana, mesmo torneio para todo mundo.
    assert.equal(escolherDestaqueSemanal(lista, new Date(2026, 11, 27))?.id, semana1);
  });

  it('se o da semana sai da base, cai no próximo elegível da capital', () => {
    const lista = [
      torneio({ id: 'a', data_inicio: '2027-03-10' }),
      torneio({ id: 'b', data_inicio: '2027-03-17' }),
    ];
    const escolhido = escolherDestaqueSemanal(lista, QUINTA);
    const restante = lista.filter((t) => t.id !== escolhido?.id);
    assert.equal(escolherDestaqueSemanal(restante, QUINTA)?.id, restante[0].id);
  });
});
