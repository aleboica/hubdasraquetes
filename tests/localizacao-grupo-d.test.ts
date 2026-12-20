import assert from 'node:assert/strict';
import { parseEventoProTorneiosHtml } from '../api/_sync/sources/proTorneios.js';
import { parseCalendarioCbbtHtml } from '../api/_sync/sources/cbbtSpbt.js';
import { parseRankedInTorneios } from '../api/_sync/sources/rankedIn.js';
import { parseCsvFeedTexto, parseDataCsv } from '../api/_sync/sources/csvFeed.js';

const MIN = '2026-12-21';

// ---------- Pró Torneios ----------
// Formato real da página (Next.js): JSON embutido com location/startDateISO,
// data por extenso e bloco visível "Local <Arena> · Cidade - UF".
const proReal = `<html><head>
<meta property="og:title" content="21 SQUAD">
<meta property="og:description" content="22 de janeiro de 2027 – 23 de janeiro de 2027 · Trianon Clube — OPEN 21 SQUAD DE BEACH TENNIS">
</head><body>
<span>Beach Tennis · Jacareí, SP</span><h1>21 SQUAD</h1>
<div><span>Local</span><b>Trianon Clube · Jacareí - SP</b></div>
<span>Avenida Japão, 250 – Jardim Marister<br/>Jacareí - SP<br/>CEP 12321-820</span>
<p>Inscrições abertas</p>
<script>self.__next_f.push([1,"{\\"title\\":\\"21 SQUAD\\",\\"startDateISO\\":\\"2027-01-22\\",\\"endDateISO\\":\\"2027-01-23\\",\\"location\\":\\"Trianon Clube, Avenida Japão, 250 – Jardim Marister, Jacareí - SP\\",\\"statusLabel\\":\\"Inscrições abertas\\" }"])</script>
</body></html>`;
const pro = parseEventoProTorneiosHtml(proReal, 'https://protorneios.com.br/torneio/abc', MIN);
assert.ok(pro, 'pro: torneio real deveria entrar');
assert.equal(pro.cidade, 'Jacareí');
assert.equal(pro.estado, 'SP');
assert.equal(pro.local_nome, 'Trianon Clube');
assert.equal(pro.data_inicio, '2027-01-22');
assert.equal(pro.data_fim, '2027-01-23');
assert.equal(pro.prazo_inscricao, null);

// Sem JSON embutido: data por extenso + bloco Local visível bastam.
const proSemJson = `<html><head>
<meta property="og:title" content="Copa Voga de Beach Tennis">
<meta property="og:description" content="12 de fevereiro de 2027 – 14 de fevereiro de 2027 · Deu Praia">
</head><body><p>Inscrições abertas</p>
<div>Local Deu Praia Esportes de Areia e Bar · Morro Agudo - SP</div>
</body></html>`;
const pro2 = parseEventoProTorneiosHtml(proSemJson, 'https://protorneios.com.br/torneio/def', MIN);
assert.ok(pro2);
assert.equal(pro2.cidade, 'Morro Agudo');
assert.equal(pro2.data_inicio, '2027-02-12');
assert.equal(pro2.data_fim, '2027-02-14');

// Sem localização em lugar nenhum: não entra (nada de cidade padrão).
const proSemLocal = `<html><head>
<meta property="og:title" content="Open de Beach Tennis">
<meta property="og:description" content="10 de fevereiro de 2027 · Arena Surpresa">
</head><body><p>Inscrições abertas</p><p>Local a confirmar</p></body></html>`;
assert.equal(
  parseEventoProTorneiosHtml(proSemLocal, 'https://protorneios.com.br/torneio/ghi', MIN),
  null
);

// Inscrição encerrada não entra, mesmo com localização e data.
const proEncerrado = proReal.replaceAll('Inscrições abertas', 'Inscrições encerradas');
assert.equal(
  parseEventoProTorneiosHtml(proEncerrado, 'https://protorneios.com.br/torneio/abc', MIN),
  null
);

// ---------- CBBT ----------
// Etapa em linhas separadas (título/data/cidade/arena) + rodapé com a sede
// da confederação, que não pode virar localização de torneio.
const cbbtHtml = `<html><body>
<main>
<div class="etapa">
  <h3>Etapa Verão SPBT Tour</h3>
  <p>12 a 14/02/2027</p>
  <p>Arena Praia Grande · Praia Grande - SP</p>
  <p>Local: Arena Praia Grande</p>
</div>
<div class="etapa">
  <h3>Etapa Sem Cidade Definida</h3>
  <p>20/03/2027</p>
  <p>Local a confirmar</p>
</div>
</main>
<footer><p>Endereço R. Amador Bueno, 333 - Centro, Santos - SP, 11013-151</p></footer>
</body></html>`;
const cbbt = parseCalendarioCbbtHtml(cbbtHtml, 'https://cbbtennis.com.br/torneios-2/', MIN);
assert.equal(cbbt.length, 1, 'cbbt: só a etapa com localização entra');
assert.equal(cbbt[0].cidade, 'Praia Grande');
assert.equal(cbbt[0].estado, 'SP');
assert.equal(cbbt[0].data_inicio, '2027-02-12');
assert.equal(cbbt[0].data_fim, '2027-02-14');
assert.deepEqual(cbbt[0].categorias, []);

// ---------- RankedIn ----------
const ranked = parseRankedInTorneios(
  [
    // Campos clássicos
    { Id: 1, Name: 'BT Open Santos', SportName: 'Beach Tennis', StartDate: '2027-02-10', City: 'Santos', State: 'SP', Country: 'Brazil' },
    // Local só no texto livre + estado por extenso em outro item
    { Id: 2, Name: 'Padel Cup', SportName: 'Padel', StartDate: '2027-02-11', Location: 'Arena Central, Campinas - SP', CountryShort: 'BRA' },
    { Id: 3, Name: 'Tennis Rio', SportName: 'Tennis', StartDate: '2027-02-12', Venue: { Name: 'Clube Naval', City: 'Rio de Janeiro', State: 'Rio de Janeiro' } },
    // Sem localização em nenhum campo: fora
    { Id: 4, Name: 'BT Misterioso', SportName: 'Beach Tennis', StartDate: '2027-02-13', Country: 'Brazil' },
    // Estrangeiro explícito: fora, mesmo com texto parecido com UF
    { Id: 5, Name: 'BT Lisboa', SportName: 'Beach Tennis', StartDate: '2027-02-14', City: 'Lisboa', State: 'SP', Country: 'Portugal' },
    // Sem data: fora
    { Id: 6, Name: 'BT Sem Data', SportName: 'Beach Tennis', City: 'Santos', State: 'SP' },
  ],
  MIN
);
assert.equal(ranked.length, 3);
assert.equal(ranked[1].cidade, 'Campinas');
assert.equal(ranked[2].estado, 'RJ');
assert.equal(ranked[2].local_nome, 'Clube Naval');
assert.equal(ranked[0].prazo_inscricao, null);
assert.deepEqual(ranked[0].categorias, []);

// ---------- CSV feed ----------
assert.deepEqual(parseDataCsv('12 de fevereiro de 2027'), { inicio: '2027-02-12', fim: null });
assert.deepEqual(parseDataCsv('12 a 14/02/2027'), { inicio: '2027-02-12', fim: '2027-02-14' });
assert.equal(parseDataCsv('12/02'), null, 'sem ano não se inventa');

const csv = [
  'Nome do Torneio;Link;Esporte;Município;Sigla UF;Arena;Data do Torneio',
  'Open BT Santos;https://exemplo.com/1;Beach Tennis;Santos;SP;Arena Praia;10/02/2027',
  // Coluna combinada de localização + data por extenso, sem categoria: entra
  'Copa Padel Interior;https://exemplo.com/2;Padel;;;;12 de fevereiro de 2027',
  // Sem localização: fora (antes ganhava São Paulo/SP padrão)
  'Torneio Sem Local;https://exemplo.com/3;Beach Tennis;;;;15/02/2027',
  // Sem data: fora
  'Torneio Sem Data;https://exemplo.com/4;Beach Tennis;Santos;SP;;',
].join('\n');
// A linha 2 usa localização combinada via coluna extra abaixo:
const csvComLocalizacao = [
  'titulo,link,esporte,localizacao,data',
  'Copa Padel Interior,https://exemplo.com/2,Padel,"Campinas - SP",12 de fevereiro de 2027',
  'Torneio Sem Local,https://exemplo.com/3,Beach Tennis,,15/02/2027',
  'Torneio Sem Data,https://exemplo.com/4,Beach Tennis,"Santos - SP",',
].join('\n');

const doCsv = parseCsvFeedTexto(csv, MIN);
assert.equal(doCsv.length, 1);
assert.equal(doCsv[0].cidade, 'Santos');
assert.equal(doCsv[0].local_nome, 'Arena Praia');
assert.deepEqual(doCsv[0].categorias, [], 'categoria não se inventa');

const doCsv2 = parseCsvFeedTexto(csvComLocalizacao, MIN);
assert.equal(doCsv2.length, 1);
assert.equal(doCsv2[0].cidade, 'Campinas');
assert.equal(doCsv2[0].estado, 'SP');
assert.equal(doCsv2[0].data_inicio, '2027-02-12');
assert.equal(doCsv2[0].local_nome, '', 'local não se inventa');

console.log('localizacao-grupo-d: ok');
