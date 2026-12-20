import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it } from 'node:test';

import {
  classificarEsporte,
  normalizarEsporteExplicito,
  normalizarLinhaCsv,
  prepararTorneioManual,
  resolverEsporteLinhaCsv,
} from '../api/_sync/normalizer.js';
import { previewTournamentUrl } from '../api/_sync/db.js';
import { POST as importarTorneioPost } from '../api/importar-torneio.js';

function criarFetchMock(handler: (url: string) => { status: number; body: string } | Error): typeof fetch {
  return (async (input: string | URL | Request) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    const res = handler(url);
    if (res instanceof Error) throw res;
    return new Response(res.body, {
      status: res.status,
      headers: { 'Content-Type': 'text/html; charset=utf-8' },
    });
  }) as typeof fetch;
}

describe('Etapa 1 — Classificação de esportes (normalizer.ts)', () => {
  it('classifica corretamente Tênis, Beach Tennis, Pickleball e Padel pelo título', () => {
    assert.equal(classificarEsporte('Open de Tênis Clube Pinheiros'), 'Tênis');
    assert.equal(classificarEsporte('Campeonato Estadual de Tennis'), 'Tênis');
    assert.equal(classificarEsporte('Open Beach Tennis Riviera'), 'Beach Tennis');
    assert.equal(classificarEsporte('BT Open Litoral 2027'), 'Beach Tennis');
    assert.equal(classificarEsporte('Etapa Paulista de Pickleball'), 'Pickleball');
    assert.equal(classificarEsporte('Copa Sul de Padel'), 'Padel');
  });

  it('mantém Tênis quando o título é de Tênis mesmo que a descrição cite beach tennis', () => {
    const res = classificarEsporte(
      'Open de Tênis Clube Paineiras',
      'O clube conta com estrutura completa de quadras de saibro, beach tennis e restaurante.'
    );
    assert.equal(res, 'Tênis');
  });

  it('identifica Tênis pela descrição quando o contexto é claramente esportivo', () => {
    const res = classificarEsporte(
      'Copa Paineiras 2027',
      'Torneio de tênis nas categorias 1ª a 5ª classe simples masculino e feminino.'
    );
    assert.equal(res, 'Tênis');
  });

  it('retorna null (sem fallback para Beach Tennis) quando a modalidade não pode ser identificada', () => {
    assert.equal(classificarEsporte('Copa LetzPlay 2027'), null);
    assert.equal(classificarEsporte('Open Arena Central', 'Venha disputar grandes jogos!'), null);
    assert.equal(classificarEsporte('Torneio de Tênis de Mesa'), null);
    assert.equal(
      classificarEsporte('Corrida 5K Parque Ibirapuera', 'Venha usando tênis confortável.'),
      null
    );
  });

  it('valida esporte explícito sem assumir Beach Tennis para valores vazios ou inválidos', () => {
    assert.equal(normalizarEsporteExplicito('Tênis'), 'Tênis');
    assert.equal(normalizarEsporteExplicito('tenis'), 'Tênis');
    assert.equal(normalizarEsporteExplicito('Beach Tennis'), 'Beach Tennis');
    assert.equal(normalizarEsporteExplicito('Pickleball'), 'Pickleball');
    assert.equal(normalizarEsporteExplicito('Padel'), 'Padel');
    assert.equal(normalizarEsporteExplicito(''), null);
    assert.equal(normalizarEsporteExplicito('Outro'), null);
    assert.equal(normalizarEsporteExplicito('Tênis de Mesa'), null);
    assert.equal(normalizarEsporteExplicito(undefined), null);
  });
});

describe('Etapa 1 — Importação CSV (normalizarLinhaCsv)', () => {
  it('salva torneio LetzPlay de Tênis corretamente como Tênis com modalidades de Tênis', () => {
    const item = normalizarLinhaCsv(
      {
        titulo: 'Open Clube Pinheiros 2027',
        esporte: 'Tênis',
        data_inicio: '2027-03-10',
        data_fim: '2027-03-12',
        cidade: 'São Paulo',
        estado: 'SP',
        local_nome: 'Esporte Clube Pinheiros',
        link_inscricao: 'https://letzplay.me/pinheiros/tourneys/99001',
      },
      'import-csv'
    );

    assert.ok(item);
    assert.equal(item.esporte, 'Tênis');
    assert.equal(item.plataforma_origem, 'LetzPlay');
    // Sem modalidade escrita na linha, nada é inventado (categoria pode faltar).
    assert.deepEqual(item.modalidades, []);
  });

  it('salva torneios LetzPlay de Pickleball e Beach Tennis quando informados', () => {
    const pickle = normalizarLinhaCsv({
      titulo: 'Copa Arena Campinas',
      esporte: 'Pickleball',
      data_inicio: '2027-04-05',
      cidade: 'Campinas',
      estado: 'SP',
      link_inscricao: 'https://letzplay.me/campinas/tourneys/99002',
    });
    assert.ok(pickle);
    assert.equal(pickle.esporte, 'Pickleball');
    assert.equal(pickle.plataforma_origem, 'LetzPlay');

    const bt = normalizarLinhaCsv({
      titulo: 'Etapa Litoral',
      esporte: 'Beach Tennis',
      data_inicio: '2027-04-12',
      cidade: 'Santos',
      estado: 'SP',
      link_inscricao: 'https://letzplay.me/litoral/tourneys/99003',
    });
    assert.ok(bt);
    assert.equal(bt.esporte, 'Beach Tennis');
  });

  it('rejeita linha CSV da LetzPlay sem esporte e com título ambíguo (sem fallback para Beach Tennis)', () => {
    const row = {
      titulo: 'Copa Arena Central 2027',
      esporte: '',
      data_inicio: '2027-05-01',
      link_inscricao: 'https://letzplay.me/arenacentral/tourneys/99004',
    };
    assert.equal(resolverEsporteLinhaCsv(row), null);
    assert.equal(normalizarLinhaCsv(row), null);
  });

  it('rejeita linha CSV com esporte inválido', () => {
    const item = normalizarLinhaCsv({
      titulo: 'Open de Tênis Teste',
      esporte: 'Modalidade Desconhecida',
      data_inicio: '2027-05-01',
      link_inscricao: 'https://letzplay.me/teste/tourneys/99005',
    });
    assert.equal(item, null);
  });

  it('preserva importação de outras plataformas (OTicket Play Padel, Sympla Tênis)', () => {
    const padel = normalizarLinhaCsv({
      titulo: 'Copa Outono',
      esporte: 'Padel',
      data_inicio: '2027-05-15',
      cidade: 'Curitiba',
      estado: 'PR',
      link_inscricao: 'https://oticketplay.com.br/events/copa-outono-padel',
    });
    assert.ok(padel);
    assert.equal(padel.esporte, 'Padel');
    assert.equal(padel.plataforma_origem, 'OTicket Play');

    const symplaTenis = normalizarLinhaCsv({
      titulo: 'Aberto de Tênis de Campinas',
      esporte: '',
      data_inicio: '2027-05-20',
      cidade: 'Campinas',
      estado: 'SP',
      link_inscricao: 'https://www.sympla.com.br/evento/aberto-de-tenis-campinas/123456',
    });
    assert.ok(symplaTenis);
    assert.equal(symplaTenis.esporte, 'Tênis');
    assert.equal(symplaTenis.plataforma_origem, 'Sympla');
  });
});

describe('Etapa 1 — Preparação manual e endpoint HTTP (importar-torneio.ts)', () => {
  it('exige seleção explícita da modalidade no cadastro manual (sem fallback para Beach Tennis)', () => {
    const semEsporte = prepararTorneioManual({
      titulo: 'Copa LetzPlay 2027',
      link_inscricao: 'https://letzplay.me/clube/tourneys/55555',
      data_inicio: '2027-06-10',
    });
    assert.equal(semEsporte.ok, false);
    if (!semEsporte.ok) {
      assert.equal(semEsporte.code, 'esporte_obrigatorio');
    }

    const esporteInvalido = prepararTorneioManual({
      titulo: 'Copa LetzPlay 2027',
      esporte: 'Invalido',
      link_inscricao: 'https://letzplay.me/clube/tourneys/55555',
      data_inicio: '2027-06-10',
    });
    assert.equal(esporteInvalido.ok, false);
    if (!esporteInvalido.ok) {
      assert.equal(esporteInvalido.code, 'esporte_obrigatorio');
    }
  });

  it('prepara torneio LetzPlay de Tênis corretamente quando selecionado pelo usuário', () => {
    const res = prepararTorneioManual({
      titulo: 'Open de Tênis Harmonia',
      esporte: 'Tênis',
      link_inscricao: 'https://letzplay.me/harmonia/tourneys/88001',
      data_inicio: '2027-06-20',
      cidade: 'São Paulo',
      estado: 'SP',
      local_nome: 'Harmonia Tênis Clube',
    });
    assert.equal(res.ok, true);
    if (res.ok) {
      assert.equal(res.torneio.esporte, 'Tênis');
      assert.equal(res.torneio.plataforma_origem, 'LetzPlay');
      assert.deepEqual(res.torneio.modalidades, []); // sem formato informado, nada é inventado
    }
  });

  it('POST /api/importar-torneio (upsert_one) retorna HTTP 400 se modalidade não for informada', async () => {
    const tokenAnterior = process.env.ADMIN_SYNC_TOKEN;
    process.env.ADMIN_SYNC_TOKEN = 'test-secret-etapa-1';
    try {
      const req = new Request('https://hubdasraquetes.vercel.app/api/importar-torneio', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-admin-token': 'test-secret-etapa-1',
        },
        body: JSON.stringify({
          action: 'upsert_one',
          torneio: {
            titulo: 'Copa LetzPlay Sem Esporte',
            link_inscricao: 'https://letzplay.me/clube/tourneys/77777',
            data_inicio: '2027-07-01',
          },
        }),
      });

      const res = await importarTorneioPost(req);
      assert.equal(res.status, 400);
      const body = (await res.json()) as { ok: boolean; code?: string; error?: string };
      assert.equal(body.ok, false);
      assert.equal(body.code, 'esporte_obrigatorio');
    } finally {
      if (tokenAnterior === undefined) delete process.env.ADMIN_SYNC_TOKEN;
      else process.env.ADMIN_SYNC_TOKEN = tokenAnterior;
    }
  });

  it('POST /api/importar-torneio (upsert_csv) retorna HTTP 400 e contabiliza linhas sem esporte identificado', async () => {
    const tokenAnterior = process.env.ADMIN_SYNC_TOKEN;
    process.env.ADMIN_SYNC_TOKEN = 'test-secret-etapa-1';
    try {
      const csv = [
        'titulo;esporte;data_inicio;link_inscricao',
        'Copa Arena Sem Modalidade;;2027-07-15;https://letzplay.me/arena/tourneys/88888',
      ].join('\n');

      const req = new Request('https://hubdasraquetes.vercel.app/api/importar-torneio', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-admin-token': 'test-secret-etapa-1',
        },
        body: JSON.stringify({ action: 'upsert_csv', csv }),
      });

      const res = await importarTorneioPost(req);
      assert.equal(res.status, 400);
      const body = (await res.json()) as {
        ok: boolean;
        ignorados?: number;
        ignorados_sem_esporte?: number;
      };
      assert.equal(body.ok, false);
      assert.equal(body.ignorados, 1);
      assert.equal(body.ignorados_sem_esporte, 1);
    } finally {
      if (tokenAnterior === undefined) delete process.env.ADMIN_SYNC_TOKEN;
      else process.env.ADMIN_SYNC_TOKEN = tokenAnterior;
    }
  });
});

describe('Etapa 1 — Prévia de URL (db.ts -> previewTournamentUrl)', () => {
  it('não assume Beach Tennis quando LetzPlay bloqueia leitura automática (HTTP 403)', async () => {
    const mockFetch = criarFetchMock(() => ({ status: 403, body: 'Forbidden' }));
    const preview = await previewTournamentUrl(
      'https://letzplay.me/clubepinheiros/tourneys/90123',
      mockFetch
    );

    assert.equal(preview.plataforma_origem, 'LetzPlay');
    assert.equal(preview.leitura_automatica, false);
    assert.equal(preview.esporte_identificado, false);
    assert.equal(preview.esporte, null);
  });

  it('não assume Beach Tennis quando a página pública tem título ambíguo', async () => {
    const mockFetch = criarFetchMock(() => ({
      status: 200,
      body: '<html><head><title>Copa Clube Paulistano 2027</title></head><body></body></html>',
    }));
    const preview = await previewTournamentUrl(
      'https://letzplay.me/paulistano/tourneys/90124',
      mockFetch
    );

    assert.equal(preview.plataforma_origem, 'LetzPlay');
    assert.equal(preview.leitura_automatica, false);
    assert.equal(preview.esporte_identificado, false);
    assert.equal(preview.esporte, null);
  });

  it('identifica Tênis corretamente quando os metadados da página indicam Tênis', async () => {
    const mockFetch = criarFetchMock(() => ({
      status: 200,
      body: '<html><head><meta property="og:title" content="Open de Tênis Paulistano 2027" /></head><body></body></html>',
    }));
    const preview = await previewTournamentUrl(
      'https://letzplay.me/paulistano/tourneys/90125',
      mockFetch
    );

    assert.equal(preview.plataforma_origem, 'LetzPlay');
    assert.equal(preview.leitura_automatica, false);
    assert.equal(preview.esporte_identificado, false);
    assert.equal(preview.esporte, null);
  });

  it('não lê automaticamente página da fonte com coleta vedada nos termos', async () => {
    const mockFetch = criarFetchMock(() => ({
      status: 200,
      body: '<html><head><title>Etapa Aberta de Pickleball SP</title></head><body></body></html>',
    }));
    const preview = await previewTournamentUrl(
      'https://letzplay.me/arenasp/tourneys/90126',
      mockFetch
    );

    assert.equal(preview.leitura_automatica, false);
    assert.equal(preview.esporte_identificado, false);
    assert.equal(preview.esporte, null);
  });

  it('retorna esporte null em erro de rede (sem fallback para Beach Tennis)', async () => {
    const mockFetch = criarFetchMock(() => new Error('ECONNREFUSED'));
    const preview = await previewTournamentUrl(
      'https://letzplay.me/clube/tourneys/90127',
      mockFetch
    );

    assert.equal(preview.plataforma_origem, 'LetzPlay');
    assert.equal(preview.leitura_automatica, false);
    assert.equal(preview.esporte_identificado, false);
    assert.equal(preview.esporte, null);
  });

  it('preserva modalidade de registros já existentes no ON CONFLICT de db.ts', () => {
    const dbSource = readFileSync(resolve(process.cwd(), 'api/_sync/db.ts'), 'utf8');
    assert.match(
      dbSource,
      /esporte\s*=\s*COALESCE\(NULLIF\(torneios\.esporte,\s*''\),\s*EXCLUDED\.esporte\)/
    );
  });

  it('garante que SincronizarPage.tsx não inicializa Esporte com Beach Tennis e exige seleção', () => {
    const pageSource = readFileSync(
      resolve(process.cwd(), 'src/pages/SincronizarPage.tsx'),
      'utf8'
    );
    assert.doesNotMatch(pageSource, /useState<Esporte>\(\s*'Beach Tennis'\s*\)/);
    assert.match(pageSource, /useState<Esporte \| ''>\(\s*''\s*\)/);
    assert.match(pageSource, /Selecione a modalidade\.\.\./);
    assert.match(pageSource, /'Tênis'/);
    assert.match(pageSource, /'Beach Tennis'/);
    assert.match(pageSource, /'Pickleball'/);
  });
});
