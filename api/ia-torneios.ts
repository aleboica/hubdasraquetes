import { GoogleGenAI, Type } from '@google/genai';
import { registrarSyncLog, upsertTorneios } from './_sync/db.js';
import {
  classificarEsporte,
  detectarPlataforma,
  normalizarDataISO,
  normalizarUrlSegura,
  prepararTorneioManual,
} from './_sync/normalizer.js';
import type { EsporteSync } from './_sync/types.js';

const GEMINI_MODEL = process.env.GEMINI_MODEL?.trim() || 'gemini-3.5-flash-lite';

const ESPORTES_VALIDOS = new Set<EsporteSync>([
  'Beach Tennis',
  'Tênis',
  'Padel',
  'Pickleball',
]);

const UFS_VALIDAS = new Set([
  'AC', 'AL', 'AP', 'AM', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MT', 'MS',
  'MG', 'PA', 'PB', 'PR', 'PE', 'PI', 'RJ', 'RN', 'RS', 'RO', 'RR', 'SC',
  'SP', 'SE', 'TO',
]);

export interface TorneioSugeridoIA {
  titulo: string;
  esporte: EsporteSync;
  data_inicio: string;
  data_fim: string;
  cidade: string;
  estado: string;
  local_nome: string;
  categorias: string[];
  plataforma_origem: string;
  link_inscricao: string;
  valor_inscricao: string;
  premiacao: string;
  descricao: string;
  confianca: 'alta' | 'media' | 'verificar';
}

export interface FonteWebIA {
  titulo: string;
  url: string;
}

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error(
      'A variável GEMINI_API_KEY não está configurada no servidor. Adicione-a no .env local e nas variáveis de ambiente da Vercel.'
    );
  }
  return new GoogleGenAI({ apiKey });
}

function hojeISO(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function extrairJsonSeguro(raw: string): unknown {
  const limpo = raw.trim();
  if (!limpo) return null;

  try {
    return JSON.parse(limpo);
  } catch {
    // Tenta extrair de bloco ```json ... ``` ou primeiro objeto JSON delimitado por chaves
    const fence = limpo.match(/```(?:json)?\s*([\s\S]*?)```/i);
    if (fence?.[1]) {
      try {
        return JSON.parse(fence[1].trim());
      } catch {
        // segue para busca por chaves
      }
    }

    const start = limpo.indexOf('{');
    const end = limpo.lastIndexOf('}');
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(limpo.slice(start, end + 1));
      } catch {
        return null;
      }
    }
    return null;
  }
}

function normalizarEsporteIA(raw: unknown, titulo: string, descricao: string): EsporteSync {
  const txt = String(raw ?? '').trim();
  if (ESPORTES_VALIDOS.has(txt as EsporteSync)) {
    return txt as EsporteSync;
  }
  return classificarEsporte(`${txt} ${titulo}`, descricao) ?? 'Beach Tennis';
}

function normalizarCategoriasIA(raw: unknown): string[] {
  if (Array.isArray(raw)) {
    return Array.from(
      new Set(
        raw
          .map((item) => String(item ?? '').trim())
          .filter((item) => item.length > 0 && item.length <= 40)
      )
    ).slice(0, 10);
  }
  if (typeof raw === 'string' && raw.trim()) {
    return Array.from(
      new Set(
        raw
          .split(/[,;|]/)
          .map((s) => s.trim())
          .filter((s) => s.length > 0 && s.length <= 40)
      )
    ).slice(0, 10);
  }
  return [];
}

function normalizarTorneioIA(raw: Record<string, unknown>): TorneioSugeridoIA | null {
  const titulo = String(raw.titulo ?? '').trim().slice(0, 160);
  if (titulo.length < 3) return null;

  const descricao = String(raw.descricao ?? '').trim().slice(0, 500);
  const linkSeguro = normalizarUrlSegura(String(raw.link_inscricao ?? '')) ?? '';
  const dataInicio = normalizarDataISO(String(raw.data_inicio ?? '')) ?? '';
  const dataFim = normalizarDataISO(String(raw.data_fim ?? '')) ?? '';
  const ufRaw = String(raw.estado ?? '').trim().toUpperCase();
  const estado = UFS_VALIDAS.has(ufRaw) ? ufRaw : '';
  const cidade = String(raw.cidade ?? '').trim().slice(0, 80);
  const localNome = String(raw.local_nome ?? '').trim().slice(0, 120);
  const plataformaRaw = String(raw.plataforma_origem ?? '').trim();
  const plataforma = linkSeguro
    ? detectarPlataforma(linkSeguro)
    : plataformaRaw || 'Site oficial';

  const confiancaRaw = String(raw.confianca ?? '').toLowerCase();
  const confianca: 'alta' | 'media' | 'verificar' =
    confiancaRaw === 'alta'
      ? 'alta'
      : confiancaRaw === 'media' || confiancaRaw === 'média'
        ? 'media'
        : linkSeguro && dataInicio
          ? 'media'
          : 'verificar';

  return {
    titulo,
    esporte: normalizarEsporteIA(raw.esporte, titulo, descricao),
    data_inicio: dataInicio,
    data_fim: dataFim,
    cidade,
    estado,
    local_nome: localNome,
    categorias: normalizarCategoriasIA(raw.categorias),
    plataforma_origem: plataforma,
    link_inscricao: linkSeguro,
    valor_inscricao: String(raw.valor_inscricao ?? '').trim().slice(0, 80),
    premiacao: String(raw.premiacao ?? '').trim().slice(0, 120),
    descricao,
    confianca,
  };
}

function extrairFontesGrounding(response: unknown): FonteWebIA[] {
  const resp = response as {
    candidates?: Array<{
      groundingMetadata?: {
        groundingChunks?: Array<{
          web?: { uri?: string; title?: string };
        }>;
      };
    }>;
  };

  const chunks = resp?.candidates?.[0]?.groundingMetadata?.groundingChunks ?? [];
  const vistas = new Set<string>();
  const fontes: FonteWebIA[] = [];

  for (const chunk of chunks) {
    const uri = normalizarUrlSegura(chunk.web?.uri);
    if (!uri || vistas.has(uri)) continue;
    vistas.add(uri);
    fontes.push({
      titulo: (chunk.web?.title || uri).trim().slice(0, 120),
      url: uri,
    });
    if (fontes.length >= 10) break;
  }

  return fontes;
}

function montarAtalhosBuscaOficiais(params: {
  consulta: string;
  esporte: string;
  cidade: string;
  estado: string;
}): FonteWebIA[] {
  const termo = [params.consulta, params.esporte !== 'Todos' ? params.esporte : 'torneio raquete', params.cidade, params.estado]
    .filter(Boolean)
    .join(' ')
    .trim();
  const q = encodeURIComponent(termo || 'torneio beach tennis tenis padel');
  const qLetz = encodeURIComponent(`site:letzplay.me ${termo}`);
  const links: FonteWebIA[] = [
    {
      titulo: `Buscar no LetzPlay (${params.cidade || params.consulta || 'Brasil'})`,
      url: `https://www.google.com/search?q=${qLetz}`,
    },
    {
      titulo: `Sympla · ${params.consulta || params.cidade || 'Esportes de raquete'}`,
      url: `https://www.sympla.com.br/eventos?s=${q}`,
    },
    {
      titulo: 'OTicket Play · Eventos abertos',
      url: 'https://oticketplay.com.br/events',
    },
    {
      titulo: 'TorneioJá · Calendário aberto',
      url: 'https://torneioja.com.br/torneios',
    },
  ];

  if (params.esporte === 'Tênis' || params.esporte === 'Beach Tennis' || params.esporte === 'Todos') {
    links.push({
      titulo: 'Tênis Integrado (CBT / Federações)',
      url: 'https://tenisintegrado.com.br/new_torneio/index3',
    });
  }
  if (params.esporte === 'Padel' || params.esporte === 'Todos') {
    links.push({
      titulo: 'COBRAPA · Agenda Nacional de Padel',
      url: 'https://www.cobrapa.com.br/agenda-torneios',
    });
  }
  if (params.esporte === 'Pickleball') {
    links.push({
      titulo: 'Pickleball Integrado (CBP)',
      url: 'https://pickleballintegrado.com.br/new_torneio/index3',
    });
  }

  return links.slice(0, 6);
}

async function handleBuscarTorneiosAssistido(
  ai: GoogleGenAI,
  params: {
    consulta: string;
    esporte: string;
    cidade: string;
    estado: string;
    categoria: string;
    periodo: string;
    partesBusca: string;
  }
): Promise<Response> {
  const promptAssistido = `Você é o radar especializado em torneios de esportes de raquete do Hub das Raquetes (Brasil).
O usuário procurou um torneio na lupa e não encontrou no calendário local:
${params.partesBusca}

Sem acesso à busca web ao vivo neste momento, ajude o atleta com orientações práticas, precisas e sem inventar datas ou URLs fictícias:
1. Explique em 2 a 3 frases objetivas onde normalmente são publicados torneios desse perfil no Brasil (ex.: federação estadual correspondente, LetzPlay por arena, Tênis Integrado, OTicket Play, TorneioJá, COBRAPA, CBBT, Sympla).
2. Liste de 3 a 4 dicas práticas (ex.: cidades vizinhas/polo regional próximos para ampliar o filtro no Hub, nome da federação estadual e termos ideais para buscar no LetzPlay ou Instagram de arenas).
3. Sugira de 2 a 4 nomes de cidades vizinhas ou polos regionais relevantes para o usuário tentar no filtro de cidade do Hub das Raquetes.

# Regras:
- NUNCA invente datas, valores ou URLs de torneios fictícios.
- Português do Brasil editorial, direto e sem emojis.
- Retorne estritamente o JSON solicitado.`;

  const resp = await ai.models.generateContent({
    model: GEMINI_MODEL,
    contents: promptAssistido,
    config: {
      temperature: 0.3,
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          resumo: { type: Type.STRING },
          dicas_busca: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
          cidades_proximas: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
        },
        required: ['resumo', 'dicas_busca', 'cidades_proximas'],
      },
    },
  });

  const parsed = extrairJsonSeguro(resp.text ?? '') as {
    resumo?: string;
    dicas_busca?: string[];
    cidades_proximas?: string[];
  } | null;

  const dicas = Array.isArray(parsed?.dicas_busca)
    ? parsed.dicas_busca.map((d) => String(d).trim()).filter(Boolean)
    : [];

  if (Array.isArray(parsed?.cidades_proximas) && parsed.cidades_proximas.length > 0) {
    dicas.push(
      `Experimente também filtrar no calendário por polos próximos: ${parsed.cidades_proximas.slice(0, 4).join(', ')}.`
    );
  }

  return Response.json(
    {
      ok: true,
      modo: 'assistido',
      resumo:
        parsed?.resumo?.trim() ||
        'A pesquisa web em tempo real do Google atingiu o limite do plano atual da chave Gemini. Montamos os atalhos diretos das plataformas oficiais para esta busca e você também pode colar a divulgação na aba "Extrair de WhatsApp / Instagram".',
      torneios: [],
      dicas_busca: dicas.slice(0, 5),
      fontes_web: montarAtalhosBuscaOficiais(params),
      modelo: GEMINI_MODEL,
    },
    { status: 200 }
  );
}

async function handleBuscarTorneios(body: Record<string, unknown>): Promise<Response> {
  const consulta = String(body.consulta ?? '').trim().slice(0, 200);
  const esporte = String(body.esporte ?? 'Todos').trim();
  const cidade = String(body.cidade ?? '').trim().slice(0, 80);
  const estado = String(body.estado ?? '').trim().toUpperCase().slice(0, 2);
  const categoria = String(body.categoria ?? '').trim().slice(0, 40);
  const periodo = String(body.periodo ?? 'todos').trim();

  if (!consulta && !cidade && !estado && esporte === 'Todos') {
    return Response.json(
      {
        ok: false,
        error: 'Informe ao menos um termo de busca, cidade, estado ou modalidade para pesquisar com IA.',
      },
      { status: 400 }
    );
  }

  const ai = getGeminiClient();
  const hoje = hojeISO();

  const partesBusca = [
    consulta ? `Termo buscado: "${consulta}"` : null,
    esporte && esporte !== 'Todos' ? `Modalidade: ${esporte}` : 'Modalidades aceitas: Beach Tennis, Tênis, Padel ou Pickleball',
    cidade ? `Cidade: ${cidade}` : null,
    estado ? `Estado (UF): ${estado}` : null,
    categoria ? `Categoria desejada: ${categoria}` : null,
    periodo && periodo !== 'todos' ? `Janela de data desejada: ${periodo}` : null,
  ]
    .filter(Boolean)
    .join('\n');

  const prompt = `Você é o radar de pesquisa de torneios do Hub das Raquetes (Brasil).
Data de referência hoje: ${hoje}.

Pesquise na web em tempo real torneios REAIS e futuros (ou em andamento a partir de ${hoje}) de esportes de raquete no Brasil que correspondam ao pedido do atleta abaixo. Priorize plataformas reais como LetzPlay (letzplay.me), Tênis Integrado (tenisintegrado.com.br), TorneioJá (torneioja.com.br), OTicket Play (oticketplay.com.br), COBRAPA (cobrapa.com.br), Pickleball Integrado, Ranking BT, Sympla, Ticket Sports, RankedIn, ITF, CBT, CBBT, FIP e sites de federações ou arenas brasileiras.

Pedido do usuário:
${partesBusca}

# Regras Críticas:
- NUNCA invente torneios, datas, arenas ou links fictícios.
- Só inclua um torneio no array "torneios" se houver evidência real na pesquisa web. Se não encontrar etapas confirmadas com data futura, retorne "torneios": [] e explique claramente no "resumo" e em "dicas_busca" onde conferir.
- Só preencha "link_inscricao" com URL real encontrada na pesquisa; se não tiver link direto confirmado, deixe "".
- Datas devem estar no formato YYYY-MM-DD (ou "" se a página não confirmar a data exata).
- "esporte" deve ser exatamente um de: "Beach Tennis", "Tênis", "Padel", "Pickleball".
- Responda em português do Brasil, tom direto e editorial, sem emojis.
- Retorne ESTRITAMENTE um único objeto JSON válido, sem markdown e sem texto fora do JSON, seguindo exatamente o formato abaixo:

{
  "resumo": "Resumo objetivo do que foi encontrado na web para esta busca.",
  "torneios": [
    {
      "titulo": "Nome oficial do torneio",
      "esporte": "Beach Tennis",
      "data_inicio": "2026-12-18",
      "data_fim": "2026-12-20",
      "cidade": "São Paulo",
      "estado": "SP",
      "local_nome": "Nome da Arena ou Clube",
      "categorias": ["Open", "A", "B", "C", "D"],
      "plataforma_origem": "LetzPlay",
      "link_inscricao": "https://...",
      "valor_inscricao": "R$ 150,00",
      "premiacao": "",
      "descricao": "Resumo curto de 1 a 2 frases com dados reais encontrados.",
      "confianca": "alta"
    }
  ],
  "dicas_busca": [
    "Dica prática 1 para localizar etapas nesta cidade ou plataforma",
    "Dica prática 2"
  ]
}`;

  let response: Awaited<ReturnType<typeof ai.models.generateContent>>;
  try {
    response = await ai.models.generateContent({
      model: GEMINI_MODEL,
      contents: prompt,
      config: {
        tools: [{ googleSearch: {} }],
        temperature: 0.2,
      },
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    const isGroundingLimit =
      msg.includes('quota') ||
      msg.includes('429') ||
      msg.includes('RESOURCE_EXHAUSTED') ||
      msg.includes('Search Grounding') ||
      msg.includes('googleSearch');

    if (isGroundingLimit) {
      return await handleBuscarTorneiosAssistido(ai, {
        consulta,
        esporte,
        cidade,
        estado,
        categoria,
        periodo,
        partesBusca,
      });
    }
    throw err;
  }

  const textoBruto = response.text ?? '';
  const fontesWeb = extrairFontesGrounding(response);
  const parsed = extrairJsonSeguro(textoBruto) as Record<string, unknown> | null;

  if (!parsed || typeof parsed !== 'object') {
    return Response.json(
      {
        ok: true,
        resumo:
          textoBruto.trim().slice(0, 500) ||
          'A pesquisa na web foi concluída, mas não retornou torneios estruturados com confirmação de data.',
        torneios: [],
        dicas_busca: [
          'Tente buscar apenas pelo nome da cidade ou pela sigla do estado.',
          'Se você já tem a mensagem do torneio no WhatsApp ou Instagram, use a aba "Extrair de Texto".',
        ],
        fontes_web: fontesWeb,
        modelo: GEMINI_MODEL,
      },
      { status: 200 }
    );
  }

  const listaBruta = Array.isArray(parsed.torneios) ? parsed.torneios : [];
  const torneios: TorneioSugeridoIA[] = [];
  for (const item of listaBruta) {
    if (!item || typeof item !== 'object') continue;
    const norm = normalizarTorneioIA(item as Record<string, unknown>);
    if (norm) torneios.push(norm);
    if (torneios.length >= 6) break;
  }

  const dicasBusca = Array.isArray(parsed.dicas_busca)
    ? parsed.dicas_busca
        .map((d) => String(d ?? '').trim())
        .filter((d) => d.length > 0)
        .slice(0, 4)
    : [];

  return Response.json(
    {
      ok: true,
      resumo:
        String(parsed.resumo ?? '').trim() ||
        (torneios.length > 0
          ? `Encontramos ${torneios.length} torneio(s) na web. Revise os campos abaixo antes de salvar ou acessar.`
          : 'Nenhum torneio futuro confirmado foi localizado na web com esses termos exatos.'),
      torneios,
      dicas_busca: dicasBusca,
      fontes_web: fontesWeb,
      modelo: GEMINI_MODEL,
    },
    { status: 200 }
  );
}

async function handleExtrairTexto(body: Record<string, unknown>): Promise<Response> {
  const texto = String(body.texto ?? '').trim();
  if (texto.length < 15) {
    return Response.json(
      {
        ok: false,
        error: 'Cole uma divulgação com pelo menos 15 caracteres (ex.: mensagem de WhatsApp, post do Instagram ou regulamento).',
      },
      { status: 400 }
    );
  }

  const ai = getGeminiClient();
  const hoje = hojeISO();

  const prompt = `Você é o extrator estruturado de torneios do Hub das Raquetes (Brasil).
Data de referência hoje: ${hoje}.

Leia o texto livre abaixo (mensagem de WhatsApp, legenda de Instagram, banner ou regulamento de campeonato) e extraia todos os dados do torneio em JSON estrito.

Texto fornecido:
"""
${texto.slice(0, 6000)}
"""

# Regras Críticas:
- Responda APENAS o JSON solicitado, sem blocos markdown ou textos extras.
- Extraia somente o que estiver explícito ou inequivocamente inferível do texto; quando um campo não constar no texto, retorne string vazia "" ou array vazio [].
- Datas devem ser convertidas para YYYY-MM-DD (se apenas dia/mês aparecerem sem ano, assuma o próximo ano/data futura a partir de ${hoje}).
- "esporte" deve ser um de: "Beach Tennis", "Tênis", "Padel", "Pickleball".
- "estado" deve ser a sigla UF de 2 letras maiúsculas (ex.: "SP", "RJ", "SC") ou "" se não houver indicação.
- Sem emojis na resposta.`;

  const response = await ai.models.generateContent({
    model: GEMINI_MODEL,
    contents: prompt,
    config: {
      temperature: 0.1,
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          titulo: { type: Type.STRING },
          esporte: {
            type: Type.STRING,
            enum: ['Beach Tennis', 'Tênis', 'Padel', 'Pickleball'],
          },
          data_inicio: { type: Type.STRING },
          data_fim: { type: Type.STRING },
          cidade: { type: Type.STRING },
          estado: { type: Type.STRING },
          local_nome: { type: Type.STRING },
          categorias: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
          plataforma_origem: { type: Type.STRING },
          link_inscricao: { type: Type.STRING },
          valor_inscricao: { type: Type.STRING },
          premiacao: { type: Type.STRING },
          descricao: { type: Type.STRING },
          campos_faltando: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
        },
        required: [
          'titulo',
          'esporte',
          'data_inicio',
          'data_fim',
          'cidade',
          'estado',
          'local_nome',
          'categorias',
          'plataforma_origem',
          'link_inscricao',
          'valor_inscricao',
          'premiacao',
          'descricao',
          'campos_faltando',
        ],
      },
    },
  });

  const parsed = extrairJsonSeguro(response.text ?? '') as Record<string, unknown> | null;
  if (!parsed) {
    return Response.json(
      { ok: false, error: 'A IA não conseguiu estruturar o texto enviado. Tente novamente ou preencha manualmente.' },
      { status: 502 }
    );
  }

  const torneio = normalizarTorneioIA({
    ...parsed,
    titulo: String(parsed.titulo ?? '').trim() || 'Torneio sem título identificado',
    confianca: 'alta',
  });

  const camposFaltando = Array.isArray(parsed.campos_faltando)
    ? parsed.campos_faltando.map((c) => String(c ?? '').trim()).filter(Boolean)
    : [];

  return Response.json(
    {
      ok: true,
      torneio,
      campos_faltando: camposFaltando,
      modelo: GEMINI_MODEL,
    },
    { status: 200 }
  );
}

async function handleGerarConvite(body: Record<string, unknown>): Promise<Response> {
  const torneio = (body.torneio ?? {}) as Record<string, unknown>;
  const titulo = String(torneio.titulo ?? '').trim();
  if (!titulo) {
    return Response.json(
      { ok: false, error: 'Dados do torneio incompletos para gerar o convite.' },
      { status: 400 }
    );
  }

  const esporte = String(torneio.esporte ?? 'Beach Tennis').trim();
  const dataTexto = String(torneio.data_texto ?? torneio.data_inicio ?? '').trim();
  const cidade = String(torneio.cidade ?? '').trim();
  const estado = String(torneio.estado ?? '').trim();
  const local = String(torneio.local_nome ?? '').trim();
  const categorias = Array.isArray(torneio.categorias)
    ? torneio.categorias.map((c) => String(c)).join(', ')
    : '';
  const link = normalizarUrlSegura(String(torneio.link_inscricao ?? '')) ?? '';
  const categoriaAtleta = String(body.categoria_atleta ?? '').trim();

  const ai = getGeminiClient();

  const prompt = `Você é o assistente de atletas do Hub das Raquetes (Brasil).
Crie 3 opções curtas e naturais de mensagem de WhatsApp para um jogador chamar sua dupla para disputar o torneio abaixo, além de um checklist objetivo de 3 itens práticos pré-torneio específico para a modalidade.

Dados do Torneio:
- Nome: ${titulo}
- Modalidade: ${esporte}
- Data: ${dataTexto || 'A confirmar'}
- Local: ${local || 'Arena local'} (${cidade}${estado ? ` - ${estado}` : ''})
- Categorias disponíveis: ${categorias || 'Categorias oficiais'}
- Categoria do atleta: ${categoriaAtleta || 'Não informada'}
- Link oficial: ${link || 'Disponível no Hub das Raquetes'}

# Regras Críticas:
- Português do Brasil natural, direto e autêntico (como atletas realmente conversam no WhatsApp).
- ZERO emojis, ZERO clichês motivacionais.
- Cada convite deve ter no máximo 320 caracteres e já incluir nome do torneio, data, local e link (se houver).
- Retorne estritamente o JSON solicitado.`;

  const response = await ai.models.generateContent({
    model: GEMINI_MODEL,
    contents: prompt,
    config: {
      temperature: 0.5,
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          convites: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                estilo: {
                  type: Type.STRING,
                  enum: ['Direto', 'Competitivo', 'Descontraído'],
                },
                mensagem: { type: Type.STRING },
              },
              required: ['estilo', 'mensagem'],
            },
          },
          checklist: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
        },
        required: ['convites', 'checklist'],
      },
    },
  });

  const parsed = extrairJsonSeguro(response.text ?? '') as {
    convites?: Array<{ estilo: string; mensagem: string }>;
    checklist?: string[];
  } | null;

  if (!parsed || !Array.isArray(parsed.convites) || parsed.convites.length === 0) {
    return Response.json(
      { ok: false, error: 'Não foi possível gerar os convites no momento. Tente novamente.' },
      { status: 502 }
    );
  }

  return Response.json(
    {
      ok: true,
      convites: parsed.convites.slice(0, 3),
      checklist: Array.isArray(parsed.checklist) ? parsed.checklist.slice(0, 4) : [],
      modelo: GEMINI_MODEL,
    },
    { status: 200 }
  );
}

async function handleSalvarSugestao(body: Record<string, unknown>): Promise<Response> {
  const bruto = (body.torneio ?? {}) as Record<string, unknown>;
  const preparado = prepararTorneioManual(bruto);

  if (!preparado.ok) {
    return Response.json(
      { ok: false, code: preparado.code, error: preparado.error },
      { status: 400 }
    );
  }

  if (!process.env.DATABASE_URL?.trim()) {
    return Response.json(
      {
        ok: true,
        salvoNoBanco: false,
        torneio: preparado.torneio,
        mensagem:
          'DATABASE_URL não está configurada neste ambiente. Você pode enviar os dados revisados diretamente para a curadoria do Hub das Raquetes.',
      },
      { status: 200 }
    );
  }

  const { inseridos, atualizados } = await upsertTorneios([preparado.torneio]);
  await registrarSyncLog({
    fonte: `Descoberta Gemini IA (${preparado.torneio.plataforma_origem})`,
    encontrados: 1,
    inseridos,
    atualizados,
    encerrados: 0,
    status: 'ok',
    detalhes: `${preparado.torneio.titulo} (${preparado.torneio.esporte}) salvo após revisão do usuário.`,
  });

  return Response.json(
    {
      ok: true,
      salvoNoBanco: true,
      inseridos,
      atualizados,
      torneio: preparado.torneio,
    },
    { status: 200 }
  );
}

export async function POST(request: Request): Promise<Response> {
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return Response.json(
      { ok: false, error: 'Corpo JSON inválido na requisição.' },
      { status: 400 }
    );
  }

  const acao = String(body.acao ?? '').trim();

  try {
    if (acao === 'buscar_torneios') {
      return await handleBuscarTorneios(body);
    }
    if (acao === 'extrair_texto') {
      return await handleExtrairTexto(body);
    }
    if (acao === 'gerar_convite') {
      return await handleGerarConvite(body);
    }
    if (acao === 'salvar_sugestao') {
      return await handleSalvarSugestao(body);
    }

    return Response.json(
      { ok: false, error: `Ação de IA desconhecida: "${acao}".` },
      { status: 400 }
    );
  } catch (err) {
    let mensagem =
      err instanceof Error ? err.message : 'Erro inesperado ao consultar o Gemini IA.';
    try {
      const parsedErr = JSON.parse(mensagem) as { error?: { message?: string } };
      if (parsedErr?.error?.message) {
        mensagem = parsedErr.error.message;
      }
    } catch {
      // mantém mensagem original
    }
    const status = mensagem.includes('GEMINI_API_KEY') ? 503 : 500;
    return Response.json({ ok: false, error: mensagem }, { status });
  }
}
