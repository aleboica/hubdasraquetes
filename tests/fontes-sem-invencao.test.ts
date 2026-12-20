import assert from 'node:assert/strict';
import { extrairCategorias, extrairModalidades } from '../api/_sync/normalizer.js';
import {
  extrairCidadeUFTicketSports,
  parseEventoTicketSportsHtml,
} from '../api/_sync/sources/ticketSports.js';

// Sem evidência no texto: nada de categoria/modalidade padrão inventada.
assert.deepEqual(extrairCategorias('Torneio de Beach Tennis', { semPadrao: true }), []);
assert.deepEqual(extrairModalidades('Torneio de Beach Tennis', 'Beach Tennis', { semPadrao: true }), []);
// Com evidência: extrai o que está escrito.
assert.deepEqual(extrairCategorias('Categoria C e Categoria B', { semPadrao: true }), ['C', 'B']);
assert.deepEqual(
  extrairModalidades('Dupla Feminina e Mista', 'Beach Tennis', { semPadrao: true }),
  ['Dupla Feminina', 'Mista']
);
// Comportamento antigo preservado para os demais chamadores.
assert.ok(extrairCategorias('Torneio').length > 0);
assert.ok(extrairModalidades('Torneio', 'Padel').length > 0);

const url = 'https://www.ticketsports.com.br/e/torneio-beach-tennis-123';
const semLocal = `<html><head>
<meta property="og:title" content="Torneio Beach Tennis Verao">
<meta property="og:description" content="Torneio de beach tennis">
<script type="application/ld+json">{"@type":"SportsEvent","name":"Torneio Beach Tennis Verao","startDate":"2027-02-10"}</script>
</head><body>10/02/2027</body></html>`;
// Sem cidade/UF na página: não entra (antes entrava como São Paulo/SP).
assert.equal(parseEventoTicketSportsHtml(semLocal, url, '2026-12-21'), null);

const comLocal = `<html><head>
<meta property="og:title" content="Torneio Beach Tennis Verao">
<meta property="og:description" content="Torneio de beach tennis">
<script type="application/ld+json">{"@type":"SportsEvent","name":"Torneio Beach Tennis Verao","startDate":"2027-02-10","location":{"name":"Arena Praia","address":{"addressLocality":"Santos","addressRegion":"SP"}}}</script>
</head><body>10/02/2027</body></html>`;
const item = parseEventoTicketSportsHtml(comLocal, url, '2026-12-21');
assert.ok(item);
assert.equal(item.cidade, 'Santos');
assert.equal(item.estado, 'SP');
assert.equal(item.local_nome, 'Arena Praia');
// Prazo não é a data de início disfarçada; sem evidência, fica null.
assert.equal(item.prazo_inscricao, null);
assert.deepEqual(item.categorias, []);
assert.deepEqual(item.modalidades, []);

console.log('fontes-sem-invencao: ok');

// Ticket Sports real: o JSON-LD nao traz addressLocality/addressRegion;
// a cidade/UF vem no texto do local "Local: rua, Cidade, UF, Brasil".
assert.deepEqual(
  extrairCidadeUFTicketSports(
    'Competition (Unidade Paulista): R. Cincinato Braga, 520, São Paulo, SP, Brasil'
  ),
  { cidade: 'São Paulo', estado: 'SP' }
);
assert.deepEqual(
  extrairCidadeUFTicketSports('Pajuçara: Avenida Doutor Antônio Gouveia, S/N, Maceió, AL, Brasil'),
  { cidade: 'Maceió', estado: 'AL' }
);
assert.deepEqual(
  extrairCidadeUFTicketSports('Centro de Águas da Prata, Águas da Prata, SP, 13890-001'),
  { cidade: 'Águas da Prata', estado: 'SP' }
);
assert.deepEqual(extrairCidadeUFTicketSports('Parque do Capivari, Louveira, SP'), {
  cidade: 'Louveira',
  estado: 'SP',
});
assert.equal(extrairCidadeUFTicketSports('Arena Praia'), null);
assert.equal(extrairCidadeUFTicketSports('Local a definir'), null);

// Pagina no formato real do Ticket Sports entra com cidade/local/endereco.
const formatoReal = `<html><head>
<meta property="og:title" content="7 TORNEIO DE BEACH TENNIS">
<meta property="og:description" content="7 TORNEIO DE BEACH TENNIS · 10/02/2027 · Competition (Unidade Paulista): R. Cincinato Braga, 520, São Paulo, SP, Brasil">
<script type="application/ld+json">{"@type":"SportsEvent","name":"7 TORNEIO DE BEACH TENNIS","startDate":"2027-02-10T08:00","location":{"@type":"Place","name":"Competition (Unidade Paulista): R. Cincinato Braga, 520, São Paulo, SP, Brasil","address":{"@type":"PostalAddress","name":"Competition (Unidade Paulista): R. Cincinato Braga, 520, São Paulo, SP, Brasil"}}}</script>
</head><body>10/02/2027</body></html>`;
const real = parseEventoTicketSportsHtml(formatoReal, url, '2026-12-21');
assert.ok(real);
assert.equal(real.cidade, 'São Paulo');
assert.equal(real.estado, 'SP');
assert.equal(real.local_nome, 'Competition (Unidade Paulista)');
assert.equal(real.endereco, 'R. Cincinato Braga, 520, São Paulo, SP, Brasil');

// Localização/data vitais: helpers centrais.
import { extrairCidadeUfTexto, temDataInicioReal, temLocalizacaoReal } from '../api/_sync/normalizer.js';
assert.equal(temLocalizacaoReal('Brasil', 'PR'), false);
assert.equal(temLocalizacaoReal('Santa Catarina', 'SC'), false);
assert.equal(temLocalizacaoReal('A confirmar', 'SP'), false);
assert.equal(temLocalizacaoReal('Santos', 'SP'), true);
assert.equal(temLocalizacaoReal('São Paulo', 'SP'), true);
assert.equal(temLocalizacaoReal('Santos', 'BR'), false);
assert.equal(temDataInicioReal('2027-02-10'), true);
assert.equal(temDataInicioReal('2027-02-30'), false);
assert.deepEqual(extrairCidadeUfTexto('Arena Praia, Santos - SP'), { cidade: 'Santos', estado: 'SP' });
assert.equal(extrairCidadeUfTexto('Arena Praia'), null);
console.log('localizacao-data: ok');
