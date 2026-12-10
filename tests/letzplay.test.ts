import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  extrairCidadeUfLetzPlay,
  extrairDatasJogosDe,
  extrairSlugHub,
  inferirEsporteLetzPlay,
  parseLetzPlayDatas,
  parseLetzPlayHubHtml,
} from '../api/_sync/sources/letzPlay.js';
import {
  extrairCidadeUfDeEndereco,
  extrairTorneiosDeHtmlLetzPlay,
} from '../api/_sync/parse_letzplay_html.js';
import {
  DEFAULT_RAW_JSON_PATH,
  parseSaveArgs,
  prepararTorneiosParaSalvar,
  temDataInscricaoNegativa,
} from '../api/_sync/save_letzplay.js';

describe('Parser Puro LetzPlay — Datas, Cidade/UF e Modalidade', () => {
  it('converte datas PT-BR para ISO 8601, incluindo virada de ano com e sem ano explícito', () => {
    assert.deepEqual(
      parseLetzPlayDatas('Inscrições até 12/jun • Jogos de 17/jun até 21/jun/2027', '2026-12-09'),
      { dataInicio: '2027-06-17', dataFim: '2027-06-21' }
    );
    assert.deepEqual(parseLetzPlayDatas('Jogos de 28/dez até 03/jan/2027', '2026-12-09'), {
      dataInicio: '2026-12-28',
      dataFim: '2027-01-03',
    });
    assert.deepEqual(parseLetzPlayDatas('Jogos de 28/dez até 03/jan', '2026-12-09'), {
      dataInicio: '2026-12-28',
      dataFim: '2027-01-03',
    });
    assert.deepEqual(parseLetzPlayDatas('Jogos de 10/mar até 14/mar', '2026-12-09'), {
      dataInicio: '2027-03-10',
      dataFim: '2027-03-14',
    });
    assert.deepEqual(parseLetzPlayDatas('10/03/2027 a 14/03/2027', '2026-12-09'), {
      dataInicio: '2027-03-10',
      dataFim: '2027-03-14',
    });
    assert.deepEqual(parseLetzPlayDatas('15/abr/2027', '2026-12-09'), {
      dataInicio: '2027-04-15',
      dataFim: null,
    });
    assert.deepEqual(parseLetzPlayDatas('03-13 DEZ', '2026-12-09'), {
      dataInicio: '2026-12-03',
      dataFim: '2026-12-13',
    });
    assert.deepEqual(
      parseLetzPlayDatas('Início em 13/12/2026 · Jogos de 13/dez até 13/dez', '2026-12-09'),
      { dataInicio: '2026-12-13', dataFim: '2026-12-13' }
    );
    // Regra exata: extrai somente após "Jogos de ", separa por " até " e ignora completamente "Inscrições até..."
    assert.deepEqual(
      parseLetzPlayDatas(
        'Feminino • Inscrições até 17/dez e Jogos de 18/dez até 18/dez',
        '2026-12-09'
      ),
      { dataInicio: '2026-12-18', dataFim: '2026-12-18' }
    );
    assert.equal(parseLetzPlayDatas('Feminino • Inscrições até 17/dez/2026', '2026-12-09'), null);
    assert.deepEqual(
      extrairDatasJogosDe(
        [
          'Feminino • Inscrições até 10/dez e Jogos de 18/dez até 18/dez',
          'Masculino • Inscrições até 12/dez e Jogos de 15/dez até 20/dez',
          'Mista • Inscrições até 01/dez e Jogos de 19/dez até 22/dez',
        ].join('\n'),
        '2026-12-09'
      ).map((x) => [x.dataInicio, x.dataFim]),
      [
        ['2026-12-18', '2026-12-18'],
        ['2026-12-15', '2026-12-20'],
        ['2026-12-19', '2026-12-22'],
      ]
    );
  });

  it('extrai cidade e UF apenas quando confiáveis, sem inventar cidade', () => {
    assert.deepEqual(
      extrairCidadeUfLetzPlay('Circuito Drop Shot Beach Tennis 2027 - Rio de Janeiro / RJ', '', 'CBBT'),
      { cidade: 'Rio de Janeiro', estado: 'RJ' }
    );
    assert.deepEqual(
      extrairCidadeUfLetzPlay('Open Total Tennis', 'Campinas / SP', 'totaltennis'),
      { cidade: 'Campinas', estado: 'SP' }
    );
    assert.deepEqual(
      extrairCidadeUfLetzPlay('Etapa Estadual FMT', '', 'FMT-BT'),
      { cidade: 'A confirmar', estado: 'MG' }
    );
    assert.deepEqual(
      extrairCidadeUfLetzPlay('Etapa Nacional CBBT', '', 'CBBT'),
      { cidade: 'A confirmar', estado: 'BR' }
    );
  });

  it('infere modalidade pelo título/hub e retorna null quando ambíguo (sem fallback para Beach Tennis)', () => {
    assert.equal(extrairSlugHub('https://letzplay.me/totaltennis/tourneys'), 'totaltennis');
    assert.equal(inferirEsporteLetzPlay('Open de Verão', 'totaltennis'), 'Tênis');
    assert.equal(inferirEsporteLetzPlay('FPEBT300 - AZURE OPEN', 'CBBT-FPEBT'), 'Beach Tennis');
    assert.equal(inferirEsporteLetzPlay('Etapa Estadual', 'circuitopaulista-bt'), 'Beach Tennis');
    assert.equal(inferirEsporteLetzPlay('Copa Anual 2027', 'clube-generico'), null);
  });
});

describe('Parser Puro LetzPlay — HTML Local (zero HTTP)', () => {
  it('extrai metadados de torneios, deduplica por letzplay:<id> e ignora dados de jogadores/placares', () => {
    const htmlLocal = `
      <section>
        <article>
          <a href="/totaltennis/tourneys/52874">
            <h3>Open de Tênis Total Tennis - Campinas / SP</h3>
            <p>Jogos de 28/dez até 03/jan</p>
          </a>
          <div class="players">Inscritos: João Silva / Maria Souza · Placar 6/4 6/2</div>
        </article>
        <article>
          <a href="/totaltennis/tourneys/52874">
            <h3>Open de Tênis Total Tennis - Campinas / SP</h3>
            <p>Jogos de 28/dez até 03/jan</p>
          </a>
        </article>
        <article>
          <a href="/CBBT/tourneys/70001">
            <h3>Circuito Drop Shot Beach Tennis 2027 - Rio de Janeiro / RJ</h3>
            <p>Jogos de 17/jun até 21/jun/2027</p>
          </a>
        </article>
      </section>
    `;

    const itens = parseLetzPlayHubHtml(
      htmlLocal,
      'https://letzplay.me/totaltennis/tourneys',
      '2026-12-09'
    );

    assert.equal(itens.length, 2);
    assert.equal(itens[0].external_key, 'letzplay:52874');
    assert.equal(itens[0].esporte, 'Tênis');
    assert.equal(itens[0].data_inicio, '2026-12-28');
    assert.equal(itens[0].data_fim, '2027-01-03');
    assert.equal(itens[0].cidade, 'Campinas');
    assert.equal(itens[0].estado, 'SP');
    assert.equal(itens[0].link_inscricao, 'https://letzplay.me/totaltennis/tourneys/52874');

    assert.equal(itens[1].external_key, 'letzplay:70001');
    assert.equal(itens[1].esporte, 'Beach Tennis');
    assert.equal(itens[1].cidade, 'Rio de Janeiro');
    assert.equal(itens[1].estado, 'RJ');

    const serializado = JSON.stringify(itens);
    assert.doesNotMatch(serializado, /João Silva|Maria Souza|6\/4|6\/2/);
  });

  it('extrai exclusivamente trechos "Jogos de X até Y" (ignorando "Inscrições até...") e converte para DD/MM/AAAA e ISO', () => {
    const htmlListagem = `
      <div class="list">
        <article class="tourney-card">
          <a href="/totaltennis/tourneys/52874">
            <h3>Open de Tênis Total Tennis - Campinas / SP</h3>
            <span>Inscrições até 10/dez e Jogos de 28/dez até 03/jan</span>
          </a>
        </article>
        <article class="tourney-card">
          <h2>III ETAPA - ARENA BREAK POINT</h2>
          <p class="date">Inscrições até 10/dez/2026</p>
          <a href="https://letzplay.me/arenabreakpoint/tourneys/61234">Ver informações</a>
        </article>
      </div>
    `;

    const lista = extrairTorneiosDeHtmlLetzPlay(htmlListagem, '2026-12-09');
    // O segundo cartão só tinha "Inscrições até..." sem "Jogos de " — deve ser ignorado!
    assert.equal(lista.length, 1);
    assert.equal(lista[0].external_key, 'letzplay:52874');
    assert.equal(lista[0].titulo, 'Open de Tênis Total Tennis - Campinas / SP');
    assert.equal(lista[0].data_raw, 'Jogos de 28/dez até 03/jan');
    assert.equal(lista[0].data_inicio, '2026-12-28');
    assert.equal(lista[0].data_fim, '2027-01-03');
    assert.equal(lista[0].data_inicio_br, '28/12/2026');
    assert.equal(lista[0].data_fim_br, '03/01/2027');
    assert.equal(lista[0].cidade, 'Campinas');
    assert.equal(lista[0].estado, 'SP');
    assert.equal(lista[0].link_inscricao, 'https://letzplay.me/totaltennis/tourneys/52874');

    const htmlDetalhe = `
      <h2 class="title with-avatar">ROLAND CANECA - 2. ETAPA ADAMANT LEAL TÊNIS</h2>
      <div class="row">
        <div class="row"><h3 class="subtitle-label">Endereço</h3></div>
        <div class="striped-content">
          <span><i class="fa fa-map-marker"></i> Rua Araporã, N. 50, Travessa Rua Octacilio Tomanik, Alt. N. 520 - São Paulo - SP - 05365-050 <a href="https://maps.google.com/?q=x">Abrir no Google maps</a></span>
        </div>
      </div>
      <h3 class="section-tournament-title">Início dos jogos: 13/12/2026</h3>
      <div class="media">
        <div class="media-body">
          <small class="text-muted">Inscrições até 09/dez e Jogos de 13/dez até 14/dez</small>
        </div>
        <a class="btn btn-success" href="/Leal-Competicoes/tourneys/73185/subscribe/new?selected=495646">Inscreva-se</a>
      </div>
      <h3 class="section-tournament-title">Início dos jogos: 15/12/2026</h3>
      <div class="media">
        <div class="media-body">
          <small class="text-muted">Inscrições até 12/dez e Jogos de 15/dez até 18/dez</small>
        </div>
      </div>
    `;
    const detalhe = extrairTorneiosDeHtmlLetzPlay(htmlDetalhe, '2026-12-09');
    assert.equal(detalhe.length, 1);
    assert.equal(detalhe[0].external_key, 'letzplay:73185');
    assert.equal(detalhe[0].titulo, 'ROLAND CANECA - 2. ETAPA ADAMANT LEAL TÊNIS');
    assert.equal(detalhe[0].data_inicio, '2026-12-13');
    assert.equal(detalhe[0].data_fim, '2026-12-18');
    assert.equal(detalhe[0].data_inicio_br, '13/12/2026');
    assert.equal(detalhe[0].data_fim_br, '18/12/2026');
    assert.equal(detalhe[0].cidade, 'São Paulo');
    assert.equal(detalhe[0].estado, 'SP');
    assert.equal(detalhe[0].link_inscricao, 'https://letzplay.me/Leal-Competicoes/tourneys/73185');

    // Caso exato citado pelo usuário: "Inscrições até 10/dez e Jogos de 13/dez até 13/dez" -> 13/12/2026
    const htmlCasoExato = `
      <h2 class="title with-avatar">TORNEIO TESTE</h2>
      <a href="/clube/tourneys/77777">Inscreva-se</a>
      <p>Inscrições até 10/dez e Jogos de 13/dez até 13/dez</p>
    `;
    const casoExato = extrairTorneiosDeHtmlLetzPlay(htmlCasoExato, '2026-12-09');
    assert.equal(casoExato.length, 1);
    assert.equal(casoExato[0].data_inicio, '2026-12-13');
    assert.equal(casoExato[0].data_fim, '2026-12-13');
    assert.equal(casoExato[0].data_inicio_br, '13/12/2026');
    assert.equal(casoExato[0].data_fim_br, '13/12/2026');

    // Página de detalhe com múltiplas categorias ("Inscrições até ... e Jogos de X até Y"):
    // deve ignorar "Inscrições até ..." e retornar menor data_inicio e maior data_fim entre todas as categorias.
    const htmlMultiCategorias = `
      <h2 class="title with-avatar">TORNEIO FEMININO E MASCULINO</h2>
      <a href="/clube/tourneys/88222">Inscreva-se</a>
      <p>Feminino • Inscrições até 10/dez e Jogos de 18/dez até 18/dez</p>
      <p>Masculino • Inscrições até 12/dez e Jogos de 15/dez até 20/dez</p>
      <p>Mista • Inscrições até 01/dez e Jogos de 19/dez até 22/dez</p>
    `;
    const multi = extrairTorneiosDeHtmlLetzPlay(htmlMultiCategorias, '2026-12-09');
    assert.equal(multi.length, 1);
    assert.equal(multi[0].data_inicio, '2026-12-15');
    assert.equal(multi[0].data_fim, '2026-12-22');

    // Página de detalhe com APENAS "Inscrições até ..." (sem "Jogos de ") deve ignorar e descartar
    const htmlSoInscricao = `
      <h2 class="title with-avatar">TORNEIO SÓ COM PRAZO DE INSCRIÇÃO</h2>
      <a href="/clube/tourneys/99112">Inscreva-se</a>
      <p>Feminino • Inscrições até 17/dez/2026</p>
    `;
    assert.equal(extrairTorneiosDeHtmlLetzPlay(htmlSoInscricao, '2026-12-09').length, 0);

    // Página de detalhe sem nenhuma data deve ser descartada
    const htmlDetalheSemData = `
      <h2 class="title with-avatar">TORNEIO SEM DATA</h2>
      <a href="/clube/tourneys/99111">Inscreva-se</a>
    `;
    assert.equal(extrairTorneiosDeHtmlLetzPlay(htmlDetalheSemData, '2026-12-09').length, 0);

    assert.deepEqual(
      extrairCidadeUfDeEndereco(
        'Rua Araporã, N. 50, Travessa Rua Octacilio Tomanik - São Paulo - SP - 05365-050'
      ),
      { cidade: 'São Paulo', estado: 'SP' }
    );
  });

  it('save_letzplay descarta torneios com inscrição negativa (-34 dias, -6 dias) ou sem data de início', () => {
    const args = parseSaveArgs(['--dry-run']);
    assert.equal(args.dryRun, true);
    assert.equal(args.filePath, DEFAULT_RAW_JSON_PATH);

    assert.equal(temDataInscricaoNegativa('-34 dias'), true);
    assert.equal(temDataInscricaoNegativa('Inscrições -6 dias'), true);
    assert.equal(temDataInscricaoNegativa('Jogos de 13/dez até 15/dez'), false);

    const { itens, ignorados } = prepararTorneiosParaSalvar(
      [
        {
          external_key: 'letzplay:73185',
          titulo: 'ROLAND CANECA - 2. ETAPA ADAMANT LEAL TÊNIS',
          data_raw: 'Início em 13/12/2026 · Jogos de 13/dez até 13/dez',
          data_inicio: '2026-12-13',
          data_fim: '2026-12-13',
          cidade: 'São Paulo',
          estado: 'SP',
          plataforma_origem: 'LetzPlay',
          link_inscricao: 'https://letzplay.me/Leal-Competicoes/tourneys/73185',
        },
        {
          external_key: 'letzplay:73185',
          titulo: 'Duplicado ignorado pelo external_key',
          data_raw: 'Início em 13/12/2026',
          plataforma_origem: 'LetzPlay',
          link_inscricao: 'https://letzplay.me/Leal-Competicoes/tourneys/73185',
        },
        {
          external_key: 'letzplay:80001',
          titulo: 'Open de Tênis Encerrado - Campinas / SP',
          data_raw: '-34 dias',
          plataforma_origem: 'LetzPlay',
          link_inscricao: 'https://letzplay.me/totaltennis/tourneys/80001',
        },
        {
          external_key: 'letzplay:80002',
          titulo: 'Copa de Tênis Encerrada - Curitiba / PR',
          data_raw: 'Inscrições -6 dias',
          data_inicio: '2026-12-20',
          plataforma_origem: 'LetzPlay',
          link_inscricao: 'https://letzplay.me/totaltennis/tourneys/80002',
        },
        {
          external_key: 'letzplay:80003',
          titulo: 'Torneio de Tênis Sem Data - Santos / SP',
          data_raw: '',
          plataforma_origem: 'LetzPlay',
          link_inscricao: 'https://letzplay.me/totaltennis/tourneys/80003',
        },
      ],
      '2026-12-09'
    );

    assert.equal(itens.length, 1);
    assert.equal(itens[0].external_key, 'letzplay:73185');
    assert.equal(itens[0].esporte, 'Tênis');
    assert.equal(itens[0].cidade, 'São Paulo');
    assert.equal(itens[0].estado, 'SP');
    assert.equal(itens[0].data_inicio, '2026-12-13');
    assert.equal(itens[0].data_fim, '2026-12-13');
    assert.equal(ignorados.length, 3);
    assert.match(ignorados[0].motivo, /negativa/i);
    assert.match(ignorados[1].motivo, /negativa/i);
    assert.match(ignorados[2].motivo, /sem data de início/i);
  });
});
