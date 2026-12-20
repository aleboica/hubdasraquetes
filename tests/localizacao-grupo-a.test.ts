import assert from 'node:assert/strict';
import {
  completarCardCobrapaComDetalhe,
  extrairCidadeUfCobrapa,
  parseCardsCobrapa,
} from '../api/_sync/sources/cobrapa.js';
import {
  extrairLocalizacaoItf,
  parseItensItfBeachTennis,
} from '../api/_sync/sources/itfBeachTennis.js';
import {
  completarLinhaTIComDetalhe,
  extrairLocalTenisIntegrado,
  parseLinhasTenisIntegrado,
} from '../api/_sync/sources/tenisIntegrado.js';
import {
  extrairLocalTorneioJa,
  parseCardsTorneioJa,
  parseDetalheTorneioJa,
} from '../api/_sync/sources/torneioJa.js';

const MIN = '2026-12-21';

// ---------- COBRAPA ----------
// Card real (fev/2027): cidade/UF explícitos no título.
assert.deepEqual(
  extrairCidadeUfCobrapa({
    titulo:
      'Campeonato Sul-Mato-Grossense de Padel - 1ª Etapa 2027 * Saka Sports - Ponta Porã - MS',
    descricao: 'Etapa SPIN 800 · válida para os Rankings Estadual e Nacional · inscrições em breve',
    local: 'Saka Sports',
    link: 'https://www.cobrapa.com.br/agenda-torneios/,348/campeonato-sul-mato-grossense-de-padel-1-etapa-2027-saka-sports-ponta-pora-ms.html',
  }),
  { cidade: 'Ponta Porã', estado: 'MS' }
);
// Drimo: descrição cita Dourados (antes caía em Brasil/PR; a 3ª etapa do
// estadual, com "Dourados - MS" no título, entrava certa — inconsistente).
assert.deepEqual(
  extrairCidadeUfCobrapa({
    titulo: 'Drimo Sport Club 2027 - 1º Open Drimo',
    descricao: 'Torneio da Drimo Sport Club · Dourados · inscrições em breve',
    local: 'Drimo Sport Club',
  }),
  { cidade: 'Dourados', estado: 'MS' }
);
assert.deepEqual(
  extrairCidadeUfCobrapa({
    titulo: 'Campeonato Sul-Mato-Grossense de Padel - 3ª Etapa 2027 * Drimo Sport Club - Dourados - MS',
    local: 'Drimo Sport Club',
  }),
  { cidade: 'Dourados', estado: 'MS' }
);
// Federação não é cidade: sem cidade escrita, null (nada de Brasil/PR,
// nada de Campo Grande só por ser campeonato sul-mato-grossense).
assert.equal(
  extrairCidadeUfCobrapa({
    titulo: 'Circuito Smart Padel 2027 - 1ª Etapa',
    descricao: 'Torneio federado · válido para os Rankings Estadual e Nacional · inscrições em breve',
    local: 'Smart Padel',
  }),
  null
);
assert.equal(
  extrairCidadeUfCobrapa({
    titulo: 'Campeonato Sul-Mato-Grossense de Padel - 9ª Etapa 2027',
    local: 'Federação Sul-Mato-Grossense de Padel',
  }),
  null
);

// Card sem cidade vira pendente e o detalhe resolve ("em Campo Grande/MS").
const cobrapaHtml = `
<a href="https://www.cobrapa.com.br/agenda-torneios/,352/circuito-smart-padel-2027-1-etapa.html">
  <div class="badge"><h5>11</h5><span>MAR</span> a <h5>14</h5><span>MAR</span></div>
  <h2>Circuito Smart Padel 2027 - 1ª Etapa</h2>
  <p>Torneio federado · válido para os Rankings Estadual e Nacional · inscrições em breve</p>
  <div><i class="fa fa-map-marker-alt"></i>Smart Padel</div>
</a>
<a href="https://www.cobrapa.com.br/agenda-torneios/,348/campeonato-sul-mato-grossense-de-padel-1-etapa-2027-saka-sports-ponta-pora-ms.html">
  <div class="badge"><h5>26</h5><span>FEV</span> a <h5>28</h5><span>FEV</span></div>
  <h2>Campeonato Sul-Mato-Grossense de Padel - 1ª Etapa 2027 * Saka Sports - Ponta Porã - MS</h2>
  <p>Etapa SPIN 800 · inscrições em breve</p>
  <div><i class="fa fa-map-marker-alt"></i>Saka Sports</div>
</a>`;
const cobrapa = parseCardsCobrapa(cobrapaHtml, 2027, 3, MIN);
assert.equal(cobrapa.itens.length, 1);
assert.equal(cobrapa.itens[0].cidade, 'Ponta Porã');
assert.equal(cobrapa.itens[0].estado, 'MS');
assert.equal(cobrapa.itens[0].prazo_inscricao, null);
assert.deepEqual(cobrapa.itens[0].categorias, []);
assert.equal(cobrapa.pendentes.length, 1);

const detalheSmart =
  '<html><body><h1>Circuito Smart Padel 2027 - 1ª Etapa</h1>Compartilhe: ' +
  'A 1ª etapa do Circuito Smart Padel 2027 será disputada de 11 a 14 de março, ' +
  'na Smart Padel, em Campo Grande/MS. É um torneio federado.</body></html>';
const smart = completarCardCobrapaComDetalhe(cobrapa.pendentes[0], detalheSmart, MIN);
assert.ok(smart);
assert.equal(smart.cidade, 'Campo Grande');
assert.equal(smart.estado, 'MS');
assert.equal(smart.data_inicio, '2027-03-11');
assert.equal(smart.local_nome, 'Smart Padel');
// Detalhe sem cidade: descarta, não inventa.
assert.equal(
  completarCardCobrapaComDetalhe(cobrapa.pendentes[0], '<html><body>Compartilhe: em breve</body></html>', MIN),
  null
);

// ---------- TorneioJá ----------
// Locais reais da listagem.
assert.deepEqual(extrairLocalTorneioJa('Barra Velha - SC'), {
  cidade: 'Barra Velha',
  estado: 'SC',
  arena: null,
  endereco: null,
});
assert.deepEqual(
  extrairLocalTorneioJa(
    'Indaial/SC - Arena Winner - Rua Dr. Blumenau, n° 1707, bairro do Sol - Indaial - SC'
  ),
  {
    cidade: 'Indaial',
    estado: 'SC',
    arena: 'Arena Winner',
    endereco: 'Rua Dr. Blumenau, n° 1707, bairro do Sol',
  }
);
// Antes: cidade Laguna + UF inventada SP (segundo segmento não é UF).
assert.deepEqual(extrairLocalTorneioJa('Laguna - Itapiruba Praia Sul - SC'), {
  cidade: 'Laguna',
  estado: 'SC',
  arena: 'Itapiruba Praia Sul',
  endereco: null,
});
assert.deepEqual(extrairLocalTorneioJa('Arena Winner - Indaial - SC'), {
  cidade: 'Indaial',
  estado: 'SC',
  arena: 'Arena Winner',
  endereco: null,
});
// Sem UF escrita: null (nada de SC de reserva).
assert.equal(extrairLocalTorneioJa('Indaial'), null);
assert.equal(extrairLocalTorneioJa(''), null);
assert.equal(extrairLocalTorneioJa(null), null);

const torneioJaHtml = `
<div class="box box-default">
  <div class="box-header">Circuito Insisa De Beach Tennis - 2ª Etapa</div>
  <a href="https://torneioja.com.br/torneio/1699">ver</a>
  Local: Indaial/SC - Arena Winner - Rua Dr. Blumenau, n° 1707, bairro do Sol - Indaial - SC<br>
  Data: 19/02/2027 até 21/02/2027<br>
  Data Final Inscrições: 17/02/2027<br>
  Situação: <i>Aberto</i>
</div>
<div class="box box-default">
  <div class="box-header">Torneio Sem Local Definido</div>
  <a href="https://torneioja.com.br/torneio/9999">ver</a>
  Data: 19/02/2027 até 21/02/2027<br>
  Situação: <i>Aberto</i>
</div>`;
const tj = parseCardsTorneioJa(torneioJaHtml, MIN);
assert.equal(tj.itens.length, 1);
assert.equal(tj.itens[0].cidade, 'Indaial');
assert.equal(tj.itens[0].estado, 'SC');
assert.equal(tj.itens[0].local_nome, 'Arena Winner');
assert.equal(tj.itens[0].prazo_inscricao, '2027-02-17');
assert.deepEqual(tj.itens[0].categorias, []);
// Sem Local no card: vai para o detalhe, não entra como Brasil/SC.
assert.deepEqual(tj.semLocalOuData, [{ id: '9999', link: 'https://torneioja.com.br/torneio/9999' }]);

// Detalhe real (estrutura conferida): título no box-header, Local e
// Observações com categorias/modalidades escritas.
const detalheTj = `
<h1>Torneio</h1>
<div class="box-header">Circuito Insisa De Beach Tennis - 2ª Etapa</div>
<h3>Informações do Torneio</h3>
Local: Indaial/SC - Arena Winner - Rua Dr. Blumenau, n° 1707, bairro do Sol - Indaial - SC<br>
Contato: (47) 99683-4190<br>
Data: 19/02/2027 até 21/02/2027<br>
Data Final Inscrições: 17/02/2027<br>
Situação: <i>Aberto</i><br><br>
Observações: <p>ARENA WINNER ESPORTES EM INDAIAL-SC.</p>
<p>CATEGORIAS - A - B - C - D - E<br>DUPLAS - MASCULINAS, FEMININAS E MISTAS.</p>
</div>`;
const tjDetalhe = parseDetalheTorneioJa(detalheTj, 'https://torneioja.com.br/torneio/1699', MIN);
assert.ok(tjDetalhe);
assert.equal(tjDetalhe.titulo, 'Circuito Insisa De Beach Tennis - 2ª Etapa');
assert.equal(tjDetalhe.cidade, 'Indaial');
assert.equal(tjDetalhe.estado, 'SC');
assert.ok(tjDetalhe.modalidades.includes('Mista'));

// ---------- Tênis Integrado ----------
assert.deepEqual(extrairLocalTenisIntegrado('Maringa - PR'), { cidade: 'Maringa', estado: 'PR' });
assert.deepEqual(extrairLocalTenisIntegrado('Sao Jose Dos Campos - SP'), {
  cidade: 'Sao Jose Dos Campos',
  estado: 'SP',
});
// Cidade com hífen: UF é o último segmento (antes virava Xangri/SP).
assert.deepEqual(extrairLocalTenisIntegrado('Xangri-lá - RS'), { cidade: 'Xangri-lá', estado: 'RS' });
// Sem UF: null (nada de Brasil/SP, nada de UF da federação).
assert.equal(extrairLocalTenisIntegrado(''), null);
assert.equal(extrairLocalTenisIntegrado('A confirmar'), null);

const tiHtml = `
<table>
<tr>
  <td><div class="name-info">CBT150 - Challenger Cup de Beach Tennis 2027</div>
      Criado por <a href="#">CBT</a>
      <span class="text-light-gray">Ranking Nacional Masters Beach Tennis 2027</span></td>
  <td>Atlântida - RS</td><td>23</td><td>25/11 a 05/01/2027</td><td>14/01 a 17/01/2027</td>
  <td><a href="/torneio_painel_info/index/24138">ver</a></td>
</tr>
<tr>
  <td><div class="name-info">4ª ETAPA ESTADUAL DE BEACH TENNIS - ARENA 22 GAMES (FET-200)</div>
      Criado por <a href="#">FET (ES)</a>
      <span class="text-light-gray">Ranking Beach Tennis</span></td>
  <td></td><td>10</td><td>14/12 a 11/01/2027</td><td>14/01 a 17/01/2027</td>
  <td><a href="/torneio_painel_info/index/24209">ver</a></td>
</tr>
</table>`;
const ti = parseLinhasTenisIntegrado(tiHtml, 24, 2027, MIN);
assert.equal(ti.itens.length, 1);
assert.equal(ti.itens[0].cidade, 'Atlântida');
assert.equal(ti.itens[0].estado, 'RS');
assert.equal(ti.itens[0].prazo_inscricao, '2027-01-05');
assert.deepEqual(ti.itens[0].categorias, []);
assert.equal(ti.pendentes.length, 1);

// Detalhe real: "Guarapari-ES Criado por FET (ES)"; rodapé com
// "Porto Alegre - RS" NÃO pode ser capturado como cidade do torneio.
const detalheTi =
  '<html><body>ENDERECO Av. Mostardeiro, 777 Rio Branco - Porto Alegre - RS - Brasil ' +
  '4ª ETAPA ESTADUAL DE BEACH TENNIS - ARENA 22 GAMES (FET-200) Guarapari-ES Criado por FET (ES) ' +
  'Período Previsto 14/01/2027 a 17/01/2027 Inscrições Abertas (14/12/2026 a 11/01/2027)</body></html>';
const tiCompletado = completarLinhaTIComDetalhe(ti.pendentes[0], detalheTi, MIN);
assert.ok(tiCompletado);
assert.equal(tiCompletado.cidade, 'Guarapari');
assert.equal(tiCompletado.estado, 'ES');
assert.equal(tiCompletado.local_nome, 'Arena 22 Games');
assert.equal(completarLinhaTIComDetalhe(ti.pendentes[0], null, MIN), null);

// ---------- ITF Beach Tennis ----------
const itfItens = parseItensItfBeachTennis(
  [
    {
      tournamentKey: 'a',
      tournamentName: 'BT50 Campinas',
      dates: '18 Dec to 20 Dec 2027',
      location: 'Campinas, Brazil',
      hostNationCode: 'BRA',
      category: 'BT50',
      prizeMoney: '$15,000',
    },
    {
      tournamentKey: 'b',
      tournamentName: 'ITF Beach Tennis Tour',
      dates: '28 Dec 2027 to 02 Jan 2028',
      location: 'Santos - SP',
      hostNation: 'Brazil',
      category: 'BT10',
    },
    {
      // Sem cidade real: antes entrava como Brasil/SP.
      tournamentKey: 'c',
      tournamentName: 'ITF Beach Tennis Tour',
      dates: '18 Dec to 20 Dec 2027',
      location: 'Brazil',
      hostNationCode: 'BRA',
    },
    {
      // Cidade desconhecida sem UF escrita: não inventa SP.
      tournamentKey: 'd',
      tournamentName: 'BT10 Cidade Inventada',
      dates: '18 Dec to 20 Dec 2027',
      location: 'Cidade Inventada, Brazil',
      hostNationCode: 'BRA',
    },
    {
      tournamentKey: 'e',
      tournamentName: 'BT50 Aruba',
      dates: '18 Dec to 20 Dec 2027',
      location: 'Oranjestad, Aruba',
      hostNationCode: 'ARU',
    },
  ],
  MIN
);
assert.equal(itfItens.length, 2);
assert.equal(itfItens[0].cidade, 'Campinas');
assert.equal(itfItens[0].estado, 'SP');
assert.deepEqual(itfItens[0].categorias, ['BT50']);
assert.equal(itfItens[0].prazo_inscricao, null);
assert.equal(itfItens[1].cidade, 'Santos');
assert.equal(itfItens[1].data_inicio, '2027-12-28');
assert.equal(itfItens[1].data_fim, '2028-01-02');
assert.equal(extrairLocalizacaoItf({ location: 'Brazil', tournamentName: 'BT10' }), null);

console.log('localizacao-grupo-a: ok');
