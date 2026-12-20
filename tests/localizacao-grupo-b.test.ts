import assert from 'node:assert/strict';
import { parseSymplaEventHtml } from '../api/_sync/sources/sympla.js';
import {
  extrairLocalizacaoDetalheOTicket,
  parseOTicketEvent,
} from '../api/_sync/sources/oticketPlay.js';
import { parseRankingBtHtml } from '../api/_sync/sources/rankingBt.js';
import {
  extrairDetalhePickleball,
  montarTorneioPickleball,
  parseLinhaPickleball,
} from '../api/_sync/sources/pickleballIntegrado.js';

const MIN = '2026-12-21';

// ---------- Sympla ----------
function symplaHtml(event: Record<string, unknown>, metaDesc = ''): string {
  const next = JSON.stringify({
    props: { pageProps: { hydrationData: { eventHydration: { event } } } },
  });
  return `<html><head><meta name="description" content="${metaDesc}">` +
    `<script id="__NEXT_DATA__" type="application/json">${next}</script></head><body></body></html>`;
}
const symplaBase = {
  id: 123,
  name: 'Copa Beach Tennis Verao',
  startDate: '2027-02-10 08:00:00',
  endDate: '2027-02-11 18:00:00',
  detail: '<p>Torneio de beach tennis</p>',
  newUrl: 'https://www.sympla.com.br/evento/copa-beach-tennis-verao/123',
  published: true,
  visible: true,
};

// Endereço estruturado completo: cidade/UF/arena/endereço reais.
const symplaOk = parseSymplaEventHtml(
  symplaHtml({
    ...symplaBase,
    eventsAddress: {
      name: 'Arena Sunset',
      address: 'R. Xixova, 590 - Canto do Forte, Praia Grande - SP, ',
      addressNum: '590',
      neighborhood: 'Canto do Forte',
      city: 'Praia Grande',
      state: 'SP',
      zipCode: '11700-430',
      country: 'BRASIL',
    },
  }),
  symplaBase.newUrl,
  MIN
);
assert.ok(symplaOk);
assert.equal(symplaOk.cidade, 'Praia Grande');
assert.equal(symplaOk.estado, 'SP');
assert.equal(symplaOk.local_nome, 'Arena Sunset');
assert.ok(symplaOk.endereco?.includes('CEP 11700-430'));
// Prazo/categorias/modalidades sem evidência: null/[] (nada inventado).
assert.equal(symplaOk.prazo_inscricao, null);
assert.deepEqual(symplaOk.categorias, []);
assert.deepEqual(symplaOk.modalidades, []);

// Sem eventsAddress: par cidade/UF escondido no título resgata.
const symplaTitulo = parseSymplaEventHtml(
  symplaHtml({ ...symplaBase, name: 'Copa Beach Tennis Verao - Santos/SP', eventsAddress: null }),
  symplaBase.newUrl,
  MIN
);
assert.ok(symplaTitulo);
assert.equal(symplaTitulo.cidade, 'Santos');
assert.equal(symplaTitulo.estado, 'SP');

// Cidade no campo, UF só no endereço completo confirmando a mesma cidade.
const symplaEndereco = parseSymplaEventHtml(
  symplaHtml({
    ...symplaBase,
    eventsAddress: {
      name: 'Arena Praia',
      address: 'Av. Beira Mar, 100, Guarapari - ES',
      city: 'Guarapari',
      country: 'BRASIL',
    },
  }),
  symplaBase.newUrl,
  MIN
);
assert.ok(symplaEndereco);
assert.equal(symplaEndereco.estado, 'ES');

// Sem localização em lugar nenhum: descartado (antes entrava São Paulo/SP).
assert.equal(
  parseSymplaEventHtml(symplaHtml({ ...symplaBase, eventsAddress: null }), symplaBase.newUrl, MIN),
  null
);
// Nome de arena não vira cidade.
assert.equal(
  parseSymplaEventHtml(
    symplaHtml({
      ...symplaBase,
      eventsAddress: { name: 'Arena Sunset - SP', address: 'Arena Sunset - SP', country: 'BRASIL' },
    }),
    symplaBase.newUrl,
    MIN
  ),
  null
);

// ---------- OTicket Play ----------
const oticketBase = {
  id: 42,
  name: 'Open Beach Tennis Verao',
  date: '2027-02-10T03:00:00.000Z',
  end_date: '2027-02-11T03:00:00.000Z',
  modality: 2,
  custom_url: 'open-beach-tennis-verao',
  registration_end_max: '2027-02-01T02:59:00.000Z',
};
const oticketOk = parseOTicketEvent(
  { ...oticketBase, city: 'Itanhaém', state: 'SP', place: 'Arena Se7', address_number: 100 },
  MIN
);
assert.ok(oticketOk);
assert.equal(oticketOk.cidade, 'Itanhaém');
assert.equal(oticketOk.estado, 'SP');
assert.equal(oticketOk.local_nome, 'Arena Se7');
assert.equal(oticketOk.endereco, 'Arena Se7, 100');
assert.equal(oticketOk.prazo_inscricao, '2027-02-01');
// Categoria só com evidência ("Open" no nome); modalidade sem evidência: [].
assert.deepEqual(oticketOk.categorias, ['Open']);
assert.deepEqual(oticketOk.modalidades, []);

// Sem city/state na API: par escondido em place resgata.
const oticketPlace = parseOTicketEvent(
  { ...oticketBase, place: 'Praia do Forte, Cabo Frio - RJ' },
  MIN
);
assert.ok(oticketPlace);
assert.equal(oticketPlace.cidade, 'Cabo Frio');
assert.equal(oticketPlace.estado, 'RJ');

// Sem localização na API: resgate pela og:description da página do evento.
const detalheOTicket = extrairLocalizacaoDetalheOTicket(
  '<meta property="og:description" content="Sábado, 10 de fevereiro em Santos/SP">'
);
assert.deepEqual(detalheOTicket, { cidade: 'Santos', estado: 'SP' });
const oticketResgatado = parseOTicketEvent({ ...oticketBase, place: '.' }, MIN, detalheOTicket);
assert.ok(oticketResgatado);
assert.equal(oticketResgatado.cidade, 'Santos');
assert.equal(oticketResgatado.local_nome, 'Santos - SP');

// Sem localização em lugar nenhum: descartado (antes entrava Brasil/SP).
assert.equal(parseOTicketEvent({ ...oticketBase, place: '.' }, MIN), null);

// ---------- Ranking BT ----------
// Página real (estrutura de 20/12/2026): objeto embutido com arena+cidade,
// meta "realizado em Itanhaém" sem UF, rodapé com "Santos, SP" do próprio
// Ranking BT — que NÃO pode virar a localização do torneio.
const rankingHtml = `<html><head>
<title>7º OPEN ARENA SE7 - 22/01/2027 | Ranking BT</title>
<meta name="description" content="Resultados e classificação do torneio 7º OPEN ARENA SE7 realizado em Itanhaém">
</head><body>
<h1>7º OPEN ARENA SE7</h1>
<div>22 de janeiro de 2027 – 24 de janeiro de 2027</div>
<div><span>Arena Se7 LTDA<!-- --> · <!-- -->Itanhaém</span></div>
<a href="https://letzplay.me/arenase7/tourneys/66304">LetzPlay</a>
<footer>Sistema oficial de ranking de Beach Tennis da Baixada Santista. Santos, SP</footer>
<script>self.__next_f.push([1,"{\\"torneio\\":{\\"nome\\":\\"7º OPEN ARENA SE7\\",\\"data\\":\\"2027-01-22\\",\\"local\\":\\"Arena Se7 LTDA\\",\\"cidade\\":\\"Itanhaém\\",\\"status\\":\\"confirmado\\",\\"data_fim\\":\\"2027-01-24\\",\\"link_letzplay\\":\\"https://letzplay.me/arenase7/tourneys/66304\\",\\"logo_url\\":\\"\\",\\"informacoes_adicionais\\":\\"\\",\\"slug\\":\\"7-open-arena-se7-2027-01-22\\"}}"])</script>
</body></html>`;
const rankingOk = parseRankingBtHtml(
  rankingHtml,
  '/torneios/7-open-arena-se7-2027-01-22',
  '2027-01-22',
  MIN
);
assert.ok(rankingOk);
assert.equal(rankingOk.cidade, 'Itanhaém'); // não Santos, do rodapé
assert.equal(rankingOk.estado, 'SP');
assert.equal(rankingOk.local_nome, 'Arena Se7 LTDA');
assert.equal(rankingOk.data_inicio, '2027-01-22');
assert.equal(rankingOk.data_fim, '2027-01-24');
assert.equal(rankingOk.prazo_inscricao, null);
// "OPEN" no nome é a única categoria com evidência.
assert.deepEqual(rankingOk.categorias, ['Open']);

// Cidade fora da Baixada e sem UF explícita: descartado, sem chute.
const rankingFora = rankingHtml
  .replaceAll('Itanhaém', 'Curitiba')
  .replace('Arena Se7 LTDA', 'Arena Curitiba');
assert.equal(
  parseRankingBtHtml(rankingFora, '/torneios/7-open-arena-se7-2027-01-22', '2027-01-22', MIN),
  null
);

// ---------- Pickleball Integrado ----------
function linhaPk(local: string, periodo = '10/02/2027 a 12/02/2027', insc = '01/01 a 01/02/2027'): string {
  return `<td><div class="name-info">Copa Pickleball Verao</div>` +
    `Criado por <a href="#">FPP (SP)</a> Ranking Seniors - 2027 ` +
    `<a href="/torneio_painel_info/index/999">info</a></td>` +
    `<td>${local}</td><td>120</td><td>${insc}</td><td>${periodo}</td>`;
}
const linhaOk = parseLinhaPickleball(linhaPk('Sao Paulo - SP'), 2027);
assert.ok(linhaOk);
const pkOk = montarTorneioPickleball(linhaOk, MIN);
assert.ok(pkOk);
assert.equal(pkOk.cidade, 'Sao Paulo');
assert.equal(pkOk.estado, 'SP');
assert.equal(pkOk.data_inicio, '2027-02-10');
assert.equal(pkOk.prazo_inscricao, '2027-02-01');
// Categoria só com evidência no texto; modalidade sem evidência fica [].
assert.deepEqual(pkOk.categorias, ['Seniors']);
assert.deepEqual(pkOk.modalidades, []);
// Organizador não vira arena.
assert.equal(pkOk.local_nome, 'Sao Paulo - SP');

// Local vazio na tabela: UF do organizador (FPP (SP)) NÃO resgata sozinha;
// a página de detalhe afirma cidade/UF/período/prazo e resgata.
const linhaSemLocal = parseLinhaPickleball(linhaPk(''), 2027);
assert.ok(linhaSemLocal);
assert.equal(montarTorneioPickleball(linhaSemLocal, MIN), null);
const detalhePk = extrairDetalhePickleball(
  `<body>ENDERECO Av. Mostardeiro, 777 Rio Branco - Porto Alegre - RS - Brasil ` +
    `Copa Pickleball Verao Rio de Janeiro-RJ Criado por CBP ` +
    `Período Previsto 10/02/2027 a 12/02/2027 Inscrições abertas até 01/02/2027</body>`,
  'Copa Pickleball Verao'
);
// Não é Porto Alegre/RS, do endereço da empresa do sistema.
assert.deepEqual(detalhePk, {
  cidade: 'Rio de Janeiro',
  estado: 'RJ',
  dataInicio: '2027-02-10',
  dataFim: '2027-02-12',
  prazoInscricao: '2027-02-01',
});
const pkResgatado = montarTorneioPickleball(linhaSemLocal, MIN, detalhePk);
assert.ok(pkResgatado);
assert.equal(pkResgatado.cidade, 'Rio de Janeiro');
assert.equal(pkResgatado.estado, 'RJ');

// Sem cidade/UF em lugar nenhum: descartado (antes entrava Brasil/SP).
const linhaBrasil = parseLinhaPickleball(linhaPk('Brasil'), 2027);
assert.ok(linhaBrasil);
assert.equal(montarTorneioPickleball(linhaBrasil, MIN), null);

console.log('localizacao-grupo-b: ok');
