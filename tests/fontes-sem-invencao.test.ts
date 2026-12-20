import assert from 'node:assert/strict';
import { extrairCategorias, extrairModalidades } from '../api/_sync/normalizer.js';
import { parseEventoTicketSportsHtml } from '../api/_sync/sources/ticketSports.js';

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
