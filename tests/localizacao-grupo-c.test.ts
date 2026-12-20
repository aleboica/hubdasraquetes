import assert from 'node:assert/strict';
import { extrairLocalizacaoGripo, normalizarStageGripo } from '../api/_sync/sources/gripo.js';
import {
  extrairFipBrasil,
  extrairItfWttBrasil,
  extrairTournifyBrasil,
  parseDatasEn,
  resolverCidadeUfInternacional,
} from '../api/_sync/sources/internacionais.js';
import { extrairTorneiosPlaytomicHtml } from '../api/_sync/sources/monitores.js';
import { parsePlacarShareHtml } from '../api/_sync/sources/placar.js';

const HOJE = '2026-12-20';
const MIN = '2026-12-21';

// ---------- Placar.app (estrutura real dos ids 855/858/860/862) ----------
function placarHtml(opts: {
  titulo: string;
  status: string;
  dataTopo: string;
  esporte: string;
  organizador: string;
  sedeRows: string;
  categorias?: string[];
  rodape?: string;
}): string {
  const cats = (opts.categorias ?? [])
    .map((c) => `<span class="rounded-lg border border-gray-200 px-3 py-1.5 text-sm text-black">${c}</span>`)
    .join(' ');
  return `<html><head><meta property="og:title" content="${opts.titulo}">
<meta property="og:image" content="https://example.com/img.jpg"></head><body>
<div>${opts.status}</div><h1>${opts.titulo}</h1><div>${opts.dataTopo}</div><div>${opts.esporte}</div>
<div>Organizador ${opts.organizador} Deixe uma mensagem para o organizador</div>
<div>Sobre o evento</div>
<details><summary><span class="flex-1 text-sm font-bold">Clubes sede</span></summary>
<div class="mt-2 flex flex-col gap-1 pl-8">${opts.sedeRows}</div></details>
<details><summary><span>Categorias</span></summary><div><div class="flex flex-wrap gap-1">${cats}</div></div></details>
<footer>${opts.status} ${opts.rodape ?? ''} Fazer inscrição</footer></body></html>`;
}
const sedeRow = (arena: string, cidadeUf: string) =>
  `<div class="flex items-center gap-4 text-sm text-gray-500"><span class="grow">${arena}</span><span>${cidadeUf}</span></div>`;

// Id 855 real: "Últimas vagas" (antes descartado) e sede cujo clube não é o
// organizador (antes cidade virava "do Sul").
const p855 = parsePlacarShareHtml(
  placarHtml({
    titulo: '1ª Etapa Padel Leste 2027',
    status: 'Últimas vagas',
    dataTopo: 'Quinta 28 de jan a 31 de jan',
    esporte: 'PÁDEL',
    organizador: 'Rodrigo Borba Pix Pagamento',
    sedeRows: sedeRow('Padel Leste', 'São Lourenço do Sul, RS'),
    categorias: ['3ª Livre', '3ª Feminina'],
  }),
  855, HOJE, MIN
);
assert.ok(p855);
assert.equal(p855.cidade, 'São Lourenço do Sul');
assert.equal(p855.estado, 'RS');
assert.equal(p855.local_nome, 'Padel Leste');
assert.equal(p855.data_inicio, '2027-01-28');
assert.equal(p855.data_fim, '2027-01-31');
assert.equal(p855.prazo_inscricao, null);
assert.deepEqual(p855.categorias, ['3ª Livre', '3ª Feminina']);

// Id 862 real: antes cidade "Clube Pelotas"; agora Pelotas/RS, arena Lagoa Clube.
const p862 = parsePlacarShareHtml(
  placarHtml({
    titulo: 'LIGA ZONA SUL DE PADEL - 1ª Etapa de Verão',
    status: 'Inscrições abertas',
    dataTopo: 'Quinta 21 de jan a 24 de jan',
    esporte: 'PÁDEL',
    organizador: 'Liga Zona Sul',
    sedeRows: sedeRow('Lagoa Clube', 'Pelotas, RS'),
    categorias: ['1ª Livre', '1ª Feminina'],
  }),
  862, HOJE, MIN
);
assert.ok(p862);
assert.equal(p862.cidade, 'Pelotas');
assert.equal(p862.local_nome, 'Lagoa Clube');

// Id 860 real: valor explícito do rodapé e modalidades só das categorias.
const p860 = parsePlacarShareHtml(
  placarHtml({
    titulo: '1 torneio 2027 Anita Arena Beach',
    status: 'Inscrições abertas',
    dataTopo: 'Quinta 14 de jan a 17 de jan',
    esporte: 'BEACH TÊNIS',
    organizador: 'Anita Arena Beach Quadra de Beach tennis',
    sedeRows: sedeRow('Anita Arena Beach', 'Arroio Grande, RS'),
    categorias: ['Masculina A', 'Feminina C', 'Mista B'],
    rodape: 'A partir de R$ 110,00 Qui 14/01 a Dom 17/01',
  }),
  860, HOJE, MIN
);
assert.ok(p860);
assert.equal(p860.cidade, 'Arroio Grande');
assert.equal(p860.valor_inscricao, 'A partir de R$ 110,00');
assert.deepEqual(p860.modalidades, ['Dupla Masculina', 'Dupla Feminina', 'Mista']);

// Sem sede nem cidade/UF em lugar nenhum: descarta (não inventa).
assert.equal(
  parsePlacarShareHtml(
    placarHtml({
      titulo: 'Torneio Beach Tennis Verão',
      status: 'Inscrições abertas',
      dataTopo: 'Quinta 14 de jan a 17 de jan',
      esporte: 'BEACH TÊNIS',
      organizador: 'Alguém',
      sedeRows: '',
    }),
    999, HOJE, MIN
  ),
  null
);
// Encerrado explícito não entra mesmo com sede e data.
assert.equal(
  parsePlacarShareHtml(
    placarHtml({
      titulo: 'Torneio Padel Encerrado',
      status: 'Inscrições encerradas',
      dataTopo: 'Quinta 14 de jan a 17 de jan',
      esporte: 'PÁDEL',
      organizador: 'Alguém',
      sedeRows: sedeRow('Arena X', 'Santos, SP'),
    }),
    998, HOJE, MIN
  ),
  null
);
// Duas sedes: primeira é a principal, a outra vai na descrição.
const pDuas = parsePlacarShareHtml(
  placarHtml({
    titulo: 'Open Beach Tennis',
    status: 'Inscrições abertas',
    dataTopo: 'Sábado 16 de jan',
    esporte: 'BEACH TÊNIS',
    organizador: 'Org',
    sedeRows: sedeRow('Arena A', 'Santos, SP') + sedeRow('Arena B', 'Praia Grande, SP'),
  }),
  997, HOJE, MIN
);
assert.ok(pDuas);
assert.equal(pDuas.cidade, 'Santos');
assert.equal(pDuas.data_inicio, '2027-01-16');
assert.equal(pDuas.data_fim, '2027-01-16');
assert.match(pDuas.descricao ?? '', /Arena B \(Praia Grande\/SP\)/);
assert.deepEqual(pDuas.categorias, []); // sem categoria entra do mesmo jeito

// ---------- Gripo ----------
const stageBase = {
  id: 10,
  tenant_id: 3,
  name_with_circuit: 'Circuito Verão - Etapa 1',
  name_slug: 'circuito-verao',
  type: 'beach_tennis',
  first_date: '2027-02-10',
  last_date: '2027-02-12',
  registration_opened: true,
  registration_closed: false,
  country: 'Brasil',
};
// Cidade só no detalhe (endereço corrido + clube): antes descartava sem olhar.
const g1 = normalizarStageGripo(
  { ...stageBase },
  { club: 'Arena Praia', address: 'Av. Beira Mar, 100 - Santos/SP', players_class: [{ name_with_sex: 'Masculina B', format: 'doubles', registration_opened: true }] },
  HOJE, MIN
);
assert.ok(g1);
assert.equal(g1.cidade, 'Santos');
assert.equal(g1.estado, 'SP');
assert.equal(g1.local_nome, 'Arena Praia');
assert.deepEqual(g1.categorias, ['Masculina B']);
// Objetos aninhados de cidade/estado/clube no detalhe.
const g2 = normalizarStageGripo(
  { ...stageBase, city: undefined, state: undefined },
  { venue: { name: 'Clube Central', city: { name: 'Curitiba' }, state: { abbreviation: 'PR' } } },
  HOJE, MIN
);
assert.ok(g2);
assert.equal(g2.cidade, 'Curitiba');
assert.equal(g2.estado, 'PR');
assert.equal(g2.local_nome, 'Clube Central');
// Cidade na listagem, UF só no detalhe (nome do estado por extenso).
assert.deepEqual(
  extrairLocalizacaoGripo({ city: 'Fortaleza' }, { state: 'Ceará' })?.estado,
  'CE'
);
// Sem cidade/UF em nenhum campo: descarta.
assert.equal(normalizarStageGripo({ ...stageBase }, { club: 'Arena Sem Cidade' }, HOJE, MIN), null);
// Sem data em nenhum campo: descarta; data só no detalhe resgata.
assert.equal(
  normalizarStageGripo({ ...stageBase, first_date: undefined, last_date: undefined, city: 'Santos/SP' }, null, HOJE, MIN),
  null
);
const g3 = normalizarStageGripo(
  { ...stageBase, first_date: undefined, last_date: undefined, city: 'Santos/SP' },
  { start_date: '2027-03-05', end_date: '2027-03-07' },
  HOJE, MIN
);
assert.ok(g3);
assert.equal(g3.data_inicio, '2027-03-05');
assert.equal(g3.prazo_inscricao, null); // sem prazo exposto, sem inventar

// ---------- Internacionais ----------
assert.deepEqual(parseDatasEn('18 Dec to 20 Dec 2026'), { inicio: '2026-12-18', fim: '2026-12-20' });
assert.deepEqual(parseDatasEn('December 27 - December 28, 2026'), { inicio: '2026-12-27', fim: '2026-12-28' });
assert.deepEqual(parseDatasEn('20 Dec 2026'), { inicio: '2026-12-20', fim: '2026-12-20' });
assert.equal(parseDatasEn('31 Feb 2027'), null);

assert.equal(resolverCidadeUfInternacional('Curitiba, PR')?.estado, 'PR');
assert.equal(resolverCidadeUfInternacional('Curitiba, Paraná')?.estado, 'PR');
assert.equal(resolverCidadeUfInternacional('Sao Paulo, Brazil')?.estado, 'SP');
assert.equal(resolverCidadeUfInternacional('Arena Beach, Santos')?.arena, 'Arena Beach');
assert.equal(resolverCidadeUfInternacional('Brasil'), null); // nunca cidade genérica
assert.equal(resolverCidadeUfInternacional('Cidade Desconhecida'), null); // sem chute de UF

const itf = extrairItfWttBrasil(
  [
    { tournamentName: 'M25 Curitiba', dates: '10 Feb to 14 Feb 2027', location: 'Curitiba, Brazil', hostNationCode: 'BRA', category: 'M25', tournamentKey: 'k1' },
    { tournamentName: 'M15 Lugar Nenhum', dates: '10 Feb to 14 Feb 2027', location: 'Brasil', hostNationCode: 'BRA', tournamentKey: 'k2' },
    { tournamentName: 'M15 Santos', dates: '10 Feb to 14 Feb 2027', hostNationCode: 'BRA', tournamentKey: 'k3' },
    { tournamentName: 'M25 Madrid', dates: '10 Feb to 14 Feb 2027', location: 'Madrid', hostNationCode: 'ESP', tournamentKey: 'k4' },
  ],
  HOJE
);
assert.equal(itf.itens.length, 2);
assert.equal(itf.descartadosSemLocal, 1);
assert.equal(itf.itens[0].cidade, 'Curitiba');
assert.equal(itf.itens[0].estado, 'PR');
assert.equal(itf.itens[0].prazo_inscricao, null); // antes era a data de início inventada
assert.deepEqual(itf.itens[0].modalidades, []); // antes inventadas
assert.equal(itf.itens[1].cidade, 'Santos'); // cidade conhecida no nome do torneio

const fip = extrairFipBrasil(
  '<html><body>FIP Bronze São Paulo - Brazil 10 Feb to 14 Feb 2027 FIP Silver Cidade Desconhecida - Brazil 17 Feb to 21 Feb 2027</body></html>',
  HOJE
);
assert.equal(fip.length, 1);
assert.equal(fip[0].cidade, 'São Paulo');
assert.equal(fip[0].estado, 'SP');
assert.equal(fip[0].prazo_inscricao, null);
assert.deepEqual(fip[0].categorias, ['FIP Bronze']);
assert.deepEqual(fip[0].modalidades, []);

const tournify = extrairTournifyBrasil(
  `<html><body>
   <a href="/live/padelopen">January 10 - January 12, 2027 Padel Open Santos, SP, BR</a>
   <a href="/live/bt">January 10 - January 12, 2027 Beach Tennis Cup - Praia Grande, SP, BR</a>
   <a href="/live/x">January 10 - January 12, 2027 Padel Cup Lugar Desconhecido, BR</a>
   <a href="/live/gb">December 27 - December 28, 2026 Eldon Celtic Winter Tournament 2026 (Reading) Reading, GB</a>
  </body></html>`,
  HOJE
);
assert.equal(tournify.length, 2);
assert.equal(tournify[0].cidade, 'Santos'); // antes capturava o título grudado
assert.equal(tournify[0].estado, 'SP');
assert.equal(tournify[0].prazo_inscricao, null);
assert.equal(tournify[1].cidade, 'Praia Grande');

// ---------- Monitores (Playtomic) ----------
const clube = {
  slug: 'academia-santo-padel-nacional',
  nome: 'Academia Santo Padel Nacional',
  cidade: 'São Paulo',
  uf: 'SP',
  esporte: 'Padel' as const,
};
// Lista real de 20/12/2026: nenhum torneio.
const vazio = extrairTorneiosPlaytomicHtml('<html><body>Nenhum resultado</body></html>', clube, HOJE, MIN);
assert.equal(vazio.listados, 0);
assert.equal(vazio.itens.length, 0);
// Card com título, data e sinal de abertura entra com cidade/UF do clube.
const comCard = extrairTorneiosPlaytomicHtml(
  `<html><body><a href="/pt/activities/tournaments/123e4567-e89b-12d3-a456-426614174000">
     Torneio de Padel Verão 14/02/2027 Inscrições abertas</a>
   <a href="/pt/activities/tournaments/123e4567-e89b-12d3-a456-426614174001">
     Torneio Sem Data Inscrições abertas</a></body></html>`,
  clube, HOJE, MIN
);
assert.equal(comCard.listados, 2);
assert.equal(comCard.itens.length, 1);
assert.equal(comCard.itens[0].cidade, 'São Paulo');
assert.equal(comCard.itens[0].estado, 'SP');
assert.equal(comCard.itens[0].local_nome, 'Academia Santo Padel Nacional');
assert.equal(comCard.itens[0].data_inicio, '2027-02-14');
assert.equal(comCard.itens[0].prazo_inscricao, null);

console.log('localizacao-grupo-c: ok');
