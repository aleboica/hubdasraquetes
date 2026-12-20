import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  coletarTorneiosLetzPlayAuto,
  extrairLinksTorneiosHub,
  extrairPrazoInscricaoLetzPlay,
  hubsDoDia,
  torneioFechadoParaMembros,
} from '../api/_sync/sources/letzPlayAuto.js';

const HOJE = '2026-12-19';

function detalheHtml(titulo: string, corpo: string): string {
  return `<html><head><meta property="og:title" content="Informações do Torneio ${titulo}"></head>
  <body><h2 class="title with-avatar">${titulo}</h2>${corpo}</body></html>`;
}

describe('LetzPlay automático — hubs públicos', () => {
  it('extrai links do hub com categorias em andamento', () => {
    const html = `
      <a href="/CBBT/tourneys/111"><img alt="Open Beach Tennis Futuro"></a>
      <p>21 Categorias · 21 em andamento · 222 Inscritos</p>
      <a href="/CBBT/tourneys/222"><img alt="Open Beach Tennis Passado"></a>
      <p>19 Categorias · 0 em andamento · 450 Inscritos</p>`;
    const links = extrairLinksTorneiosHub(html);
    assert.equal(links.length, 2);
    assert.equal(links[0].categoriasAbertas, 21);
    assert.equal(links[1].categoriasAbertas, 0);
  });

  it('extrai prazo de inscrição e detecta torneio fechado para membros', () => {
    assert.equal(
      extrairPrazoInscricaoLetzPlay('Inscrições até 10/jan e Jogos de 17/jan até 19/jan', HOJE),
      '2027-01-10'
    );
    assert.equal(torneioFechadoParaMembros('Torneio exclusivo para sócios do clube'), true);
    assert.equal(
      torneioFechadoParaMembros('Sócios R$ 70 · Não sócios R$ 80 · aberto ao público'),
      false
    );
    assert.equal(torneioFechadoParaMembros('Open de Beach Tennis para todos'), false);
  });

  it('rotação diária inclui prioritários e cobre todos os hubs no ciclo', () => {
    const vistos = new Set<string>();
    for (let d = 19; d <= 25; d++) {
      for (const h of hubsDoDia(`2026-12-${d}`)) vistos.add(h);
    }
    assert.ok(vistos.has('CBBT'));
    assert.ok(vistos.size >= 100);
  });

  it('coleta só torneio futuro aberto ao público, descartando começado e fechado', async () => {
    const hubHtml = `
      <a href="/CBBT/tourneys/111"><img alt="Open Beach Tennis Futuro - Campinas / SP"></a><p>10 Categorias · 10 em andamento</p>
      <a href="/CBBT/tourneys/222"><img alt="Open Beach Tennis Começado"></a><p>10 Categorias · 10 em andamento</p>
      <a href="/CBBT/tourneys/333"><img alt="Interno Beach Tennis Sócios"></a><p>5 Categorias · 5 em andamento</p>
      <a href="/CBBT/tourneys/444"><img alt="Open Beach Tennis Encerrado"></a><p>5 Categorias · 0 em andamento</p>`;
    const paginas: Record<string, string> = {
      'https://letzplay.me/CBBT/tourneys': hubHtml,
      'https://letzplay.me/CBBT/tourneys/111': detalheHtml(
        'Open Beach Tennis Futuro - Campinas / SP',
        '<p>Feminino • Inscrições até 10/jan e Jogos de 17/jan até 19/jan</p>' +
          '<h3 class="subtitle-label">Endereço</h3><div class="row"><p>Arena X - Campinas - SP</p></div>'
      ),
      'https://letzplay.me/CBBT/tourneys/222': detalheHtml(
        'Open Beach Tennis Começado',
        '<p>Inscrições até 16/dez e Jogos de 17/dez até 19/dez</p>'
      ),
      'https://letzplay.me/CBBT/tourneys/333': detalheHtml(
        'Interno Beach Tennis Sócios',
        '<p>Torneio exclusivo para sócios. Inscrições até 10/jan e Jogos de 17/jan até 19/jan</p>'
      ),
    };
    const fetchImpl = (async (url: string) => {
      const body = paginas[String(url)];
      return {
        ok: Boolean(body),
        status: body ? 200 : 404,
        text: async () => body ?? '',
      } as Response;
    }) as typeof fetch;

    const { itens, detalhes } = await coletarTorneiosLetzPlayAuto({
      fetchImpl,
      hojeISO: HOJE,
      hubs: ['CBBT'],
      pausaMs: 0,
    });

    assert.equal(itens.length, 1);
    assert.equal(itens[0].external_key, 'letzplay:111');
    assert.equal(itens[0].data_inicio, '2027-01-17');
    assert.equal(itens[0].prazo_inscricao, '2027-01-10');
    assert.equal(itens[0].cidade, 'Campinas');
    assert.match(detalhes, /1 fechados para membros/);
  });

  it('ignora link de categoria (/tournaments/<id>) da listagem filter=open', () => {
    const html = `
      <a href="/CBBT/tournaments/493744"><img alt="Open - Dupla Feminina 30+"></a>
      <a href="/CBBT/tourneys/111"><img alt="Open Beach Tennis Futuro"></a>
      <p>10 Categorias · 10 em andamento</p>`;
    const links = extrairLinksTorneiosHub(html);
    assert.equal(links.length, 1);
    assert.equal(links[0].id, '111');
  });

  it('retry lento recupera hub que respondeu 403 na primeira passada', async () => {
    let chamadasHub = 0;
    const hubHtml = `
      <a href="/CBBT/tourneys/111"><img alt="Open Beach Tennis Futuro - Campinas / SP"></a><p>10 Categorias · 10 em andamento</p>`;
    const fetchImpl = (async (url: string) => {
      const u = String(url);
      if (u.endsWith('/CBBT/tourneys')) {
        chamadasHub += 1;
        if (chamadasHub === 1) {
          return { ok: false, status: 403, text: async () => 'Your request was blocked.' } as Response;
        }
        return { ok: true, status: 200, text: async () => hubHtml } as Response;
      }
      return {
        ok: true,
        status: 200,
        text: async () =>
          detalheHtml(
            'Open Beach Tennis Futuro - Campinas / SP',
            '<p>Feminino • Inscrições até 10/jan e Jogos de 17/jan até 19/jan</p>' +
              '<h3 class="subtitle-label">Endereço</h3><div class="row"><p>Arena X - Campinas - SP</p></div>'
          ),
      } as Response;
    }) as typeof fetch;

    const { itens, detalhes } = await coletarTorneiosLetzPlayAuto({
      fetchImpl,
      hojeISO: HOJE,
      hubs: ['CBBT'],
      pausaMs: 0,
    });
    assert.equal(itens.length, 1);
    assert.match(detalhes, /1 recuperados no retry lento/);
  });

  it('falha alto quando nenhum hub responde (nada de zero silencioso)', async () => {
    const fetchImpl = (async () =>
      ({ ok: false, status: 403, text: async () => '' }) as Response) as typeof fetch;
    await assert.rejects(
      coletarTorneiosLetzPlayAuto({ fetchImpl, hojeISO: HOJE, hubs: ['CBBT'], pausaMs: 0 }),
      /nenhum dos 1 hubs/
    );
  });
});

import { extrairFipBrasil, extrairTournifyBrasil, parseDatasEn } from '../api/_sync/sources/internacionais.js';
describe('internacionais', () => { it('datas EN, FIP Brasil, Tournify BR', () => {
  assert.deepEqual(parseDatasEn('18 Dec to 20 Dec 2026'), { inicio: '2026-12-18', fim: '2026-12-20' });
  assert.deepEqual(parseDatasEn('December 20 - December 30, 2026'), { inicio: '2026-12-20', fim: '2026-12-30' });
  const fip = extrairFipBrasil('<div>Sao Paulo - Brazil 10 Jan to 12 Jan 2027</div><div>Madrid - Spain 1 Feb to 3 Feb 2027</div>', '2026-12-19');
  assert.equal(fip.length, 1); assert.equal(fip[0].esporte, 'Padel');
  const t = extrairTournifyBrasil('<a href="/e/1">January 10 - January 12, 2027 Padel Open Curitiba, BR</a><a href="/e/2">January 10 - January 12, 2027 Futsal Cup Curitiba, BR</a><a href="/e/3">January 10 - January 12, 2027 Padel Open Turnhout, BE</a>', '2026-12-19');
  assert.equal(t.length, 1); assert.equal(t[0].plataforma_origem, 'Tournify');
}); });
