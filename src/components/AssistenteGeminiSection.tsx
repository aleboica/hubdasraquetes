import { useEffect, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  ClipboardPaste,
  Copy,
  ExternalLink,
  Globe,
  Loader2,
  MessageCircle,
  PencilLine,
  RotateCcw,
  Save,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import { ESPORTES, ESTADOS_BRASIL, type Esporte } from '@/lib/constants';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { cn, sanitizeExternalUrl } from '@/lib/utils';
import type { Torneio } from '@/types/database';
import { formatDateRange } from '@/lib/torneios';

export interface TorneioEditavelIA {
  titulo: string;
  esporte: Esporte;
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

interface FonteWebIA {
  titulo: string;
  url: string;
}

export interface ContextoBuscaIA {
  consulta: string;
  esporte: Esporte | 'Todos';
  cidade: string;
  estado: string;
  categoria: string;
  periodo: string;
}

interface AssistenteGeminiSectionProps {
  aberto: boolean;
  abaInicial?: 'buscar' | 'extrair';
  contextoBusca: ContextoBuscaIA;
  dispararBuscaSeq: number;
  onFechar: () => void;
  onTorneioSalvo: () => Promise<void> | void;
}

const MENSAGENS_LOADING_BUSCA = [
  'Consultando plataformas brasileiras com Gemini IA...',
  'Verificando datas, cidades e links oficiais na web...',
  'Estruturando etapas encontradas para revisão...',
];

const MENSAGENS_LOADING_EXTRAIR = [
  'Lendo a divulgação do torneio com Gemini IA...',
  'Identificando datas, local, modalidade e categorias...',
  'Montando formulário estruturado para edição...',
];

const WHATSAPP_CURADORIA_BASE = 'https://wa.me/5511930911488?text=';

function criarTorneioEmBranco(ctx: ContextoBuscaIA): TorneioEditavelIA {
  return {
    titulo: ctx.consulta || '',
    esporte: ctx.esporte !== 'Todos' ? ctx.esporte : 'Beach Tennis',
    data_inicio: '',
    data_fim: '',
    cidade: ctx.cidade || '',
    estado: ctx.estado || '',
    local_nome: '',
    categorias: ctx.categoria ? [ctx.categoria] : [],
    plataforma_origem: '',
    link_inscricao: '',
    valor_inscricao: '',
    premiacao: '',
    descricao: '',
    confianca: 'verificar',
  };
}

function montarWhatsAppCuradoria(t: TorneioEditavelIA): string {
  const linhas = [
    'Olá! Quero enviar este torneio revisado para publicação no Hub das Raquetes:',
    `Torneio: ${t.titulo || 'Não informado'}`,
    `Esporte: ${t.esporte}`,
    `Data: ${t.data_inicio || 'A confirmar'}${t.data_fim ? ` até ${t.data_fim}` : ''}`,
    `Local: ${t.local_nome || 'A confirmar'} (${t.cidade || 'Cidade a confirmar'}${t.estado ? ` - ${t.estado}` : ''})`,
    t.categorias.length > 0 ? `Categorias: ${t.categorias.join(', ')}` : null,
    t.valor_inscricao ? `Inscrição: ${t.valor_inscricao}` : null,
    t.link_inscricao ? `Link oficial: ${t.link_inscricao}` : null,
  ].filter(Boolean);
  return `${WHATSAPP_CURADORIA_BASE}${encodeURIComponent(linhas.join('\n'))}`;
}

function montarWhatsAppDuplaRascunho(t: TorneioEditavelIA): string {
  const linhas = [
    `Bora jogar o ${t.titulo}?`,
    `Modalidade: ${t.esporte}`,
    t.data_inicio ? `Data: ${t.data_inicio}${t.data_fim ? ` a ${t.data_fim}` : ''}` : null,
    t.local_nome || t.cidade
      ? `Local: ${[t.local_nome, t.cidade && t.estado ? `${t.cidade}-${t.estado}` : t.cidade].filter(Boolean).join(' · ')}`
      : null,
    t.link_inscricao ? `Link: ${t.link_inscricao}` : null,
  ].filter(Boolean);
  return `https://wa.me/?text=${encodeURIComponent(linhas.join('\n'))}`;
}

export function AssistenteGeminiSection({
  aberto,
  abaInicial = 'buscar',
  contextoBusca,
  dispararBuscaSeq,
  onFechar,
  onTorneioSalvo,
}: AssistenteGeminiSectionProps) {
  const [abaAtiva, setAbaAtiva] = useState<'buscar' | 'extrair'>(abaInicial);
  const [consultaLocal, setConsultaLocal] = useState(contextoBusca.consulta);
  const [textoLivre, setTextoLivre] = useState('');

  const [carregando, setCarregando] = useState(false);
  const [idxMensagemLoading, setIdxMensagemLoading] = useState(0);
  const [erroApi, setErroApi] = useState<string | null>(null);

  const [resumoIA, setResumoIA] = useState<string | null>(null);
  const [dicasIA, setDicasIA] = useState<string[]>([]);
  const [fontesWeb, setFontesWeb] = useState<FonteWebIA[]>([]);
  const [camposFaltando, setCamposFaltando] = useState<string[]>([]);

  const [rascunhos, setRascunhos] = useState<TorneioEditavelIA[]>([]);
  const [indiceAtivo, setIndiceAtivo] = useState(0);

  const [salvando, setSalvando] = useState(false);
  const [feedbackSalvar, setFeedbackSalvar] = useState<{
    tipo: 'success' | 'warning' | 'destructive';
    titulo: string;
    mensagem: string;
    torneioCuradoria?: TorneioEditavelIA;
  } | null>(null);

  // Sincroniza aba inicial e termo de busca quando acionado pela lupa
  useEffect(() => {
    setAbaAtiva(abaInicial);
  }, [abaInicial]);

  useEffect(() => {
    setConsultaLocal(contextoBusca.consulta);
  }, [contextoBusca.consulta]);

  // Mensagens dinâmicas durante o loading (padrão Prompt 8)
  useEffect(() => {
    if (!carregando) {
      setIdxMensagemLoading(0);
      return;
    }
    const timer = window.setInterval(() => {
      setIdxMensagemLoading((prev) => prev + 1);
    }, 2400);
    return () => window.clearInterval(timer);
  }, [carregando]);

  async function executarBuscaWeb(overrideConsulta?: string) {
    if (carregando) return;
    const consultaFinal = (overrideConsulta ?? consultaLocal).trim();

    setAbaAtiva('buscar');
    setCarregando(true);
    setErroApi(null);
    setFeedbackSalvar(null);
    setCamposFaltando([]);

    try {
      const resp = await fetch('/api/ia-torneios', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          acao: 'buscar_torneios',
          consulta: consultaFinal,
          esporte: contextoBusca.esporte,
          cidade: contextoBusca.cidade,
          estado: contextoBusca.estado,
          categoria: contextoBusca.categoria,
          periodo: contextoBusca.periodo,
        }),
      });

      const data = (await resp.json().catch(() => null)) as {
        ok?: boolean;
        error?: string;
        resumo?: string;
        torneios?: TorneioEditavelIA[];
        dicas_busca?: string[];
        fontes_web?: FonteWebIA[];
      } | null;

      if (!resp.ok || !data?.ok) {
        throw new Error(
          data?.error ||
            'Não foi possível consultar o Gemini IA no momento. Deseja tentar novamente ou preencher manualmente?'
        );
      }

      setResumoIA(data.resumo ?? null);
      setDicasIA(Array.isArray(data.dicas_busca) ? data.dicas_busca : []);
      setFontesWeb(Array.isArray(data.fontes_web) ? data.fontes_web : []);
      const lista = Array.isArray(data.torneios) ? data.torneios : [];
      setRascunhos(lista);
      setIndiceAtivo(0);
    } catch (err) {
      setErroApi(
        err instanceof Error
          ? err.message
          : 'Não foi possível consultar o Gemini IA no momento. Deseja tentar novamente ou preencher manualmente?'
      );
    } finally {
      setCarregando(false);
    }
  }

  // Disparo automático quando o usuário clica no botão "Buscar com IA" na lupa ou estado vazio
  useEffect(() => {
    if (!aberto || dispararBuscaSeq === 0) return;
    void executarBuscaWeb(contextoBusca.consulta);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dispararBuscaSeq]);

  async function executarExtracaoTexto() {
    if (carregando) return;
    if (textoLivre.trim().length < 15) {
      setErroApi(
        'Cole uma mensagem de WhatsApp, legenda do Instagram ou regulamento com pelo menos 15 caracteres.'
      );
      return;
    }

    setCarregando(true);
    setErroApi(null);
    setFeedbackSalvar(null);
    setResumoIA(null);
    setDicasIA([]);
    setFontesWeb([]);

    try {
      const resp = await fetch('/api/ia-torneios', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          acao: 'extrair_texto',
          texto: textoLivre,
        }),
      });

      const data = (await resp.json().catch(() => null)) as {
        ok?: boolean;
        error?: string;
        torneio?: TorneioEditavelIA;
        campos_faltando?: string[];
      } | null;

      if (!resp.ok || !data?.ok || !data.torneio) {
        throw new Error(
          data?.error ||
            'Não foi possível extrair os dados do texto com IA. Deseja tentar novamente ou preencher manualmente?'
        );
      }

      setRascunhos([data.torneio]);
      setIndiceAtivo(0);
      setCamposFaltando(Array.isArray(data.campos_faltando) ? data.campos_faltando : []);
    } catch (err) {
      setErroApi(
        err instanceof Error
          ? err.message
          : 'Não foi possível extrair os dados com IA no momento.'
      );
    } finally {
      setCarregando(false);
    }
  }

  function abrirEditorManual() {
    setErroApi(null);
    setFeedbackSalvar(null);
    setRascunhos([criarTorneioEmBranco(contextoBusca)]);
    setIndiceAtivo(0);
  }

  function atualizarCampoRascunho<K extends keyof TorneioEditavelIA>(
    campo: K,
    valor: TorneioEditavelIA[K]
  ) {
    setRascunhos((prev) =>
      prev.map((item, idx) => (idx === indiceAtivo ? { ...item, [campo]: valor } : item))
    );
  }

  async function salvarRascunhoAtivo() {
    const atual = rascunhos[indiceAtivo];
    if (!atual || salvando) return;

    setSalvando(true);
    setFeedbackSalvar(null);

    try {
      const resp = await fetch('/api/ia-torneios', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          acao: 'salvar_sugestao',
          torneio: atual,
        }),
      });

      const data = (await resp.json().catch(() => null)) as {
        ok?: boolean;
        salvoNoBanco?: boolean;
        error?: string;
        mensagem?: string;
      } | null;

      if (!resp.ok || !data?.ok) {
        setFeedbackSalvar({
          tipo: 'destructive',
          titulo: 'Revise os campos obrigatórios antes de salvar',
          mensagem:
            data?.error ||
            'Verifique se o título, modalidade, data de início (YYYY-MM-DD) e link oficial estão preenchidos corretamente.',
        });
        return;
      }

      if (data.salvoNoBanco) {
        await onTorneioSalvo();
        setFeedbackSalvar({
          tipo: 'success',
          titulo: 'Torneio salvo no calendário do Hub das Raquetes',
          mensagem: `"${atual.titulo}" já foi gravado no banco e atualizado na vitrine principal.`,
        });
      } else {
        setFeedbackSalvar({
          tipo: 'warning',
          titulo: 'Dados validados — envie para publicação na curadoria',
          mensagem:
            data.mensagem ||
            'Este ambiente local não possui gravação direta no banco; use o botão abaixo para enviar o torneio já formatado à curadoria.',
          torneioCuradoria: atual,
        });
      }
    } catch {
      setFeedbackSalvar({
        tipo: 'destructive',
        titulo: 'Falha de comunicação ao salvar',
        mensagem: 'Não foi possível concluir o envio. Tente novamente ou envie diretamente pelo WhatsApp.',
        torneioCuradoria: atual,
      });
    } finally {
      setSalvando(false);
    }
  }

  if (!aberto) return null;

  const rascunhoAtivo = rascunhos[indiceAtivo] ?? null;
  const listaMensagens =
    abaAtiva === 'buscar' ? MENSAGENS_LOADING_BUSCA : MENSAGENS_LOADING_EXTRAIR;
  const mensagemLoadingAtual = listaMensagens[idxMensagemLoading % listaMensagens.length];

  const resumoFiltros = [
    contextoBusca.esporte !== 'Todos' ? contextoBusca.esporte : null,
    contextoBusca.cidade || null,
    contextoBusca.estado || null,
    contextoBusca.categoria ? `Cat. ${contextoBusca.categoria}` : null,
  ].filter(Boolean);

  return (
    <section
      id="radar-gemini-ia"
      aria-label="Assistente Gemini IA do Hub das Raquetes"
      className="rounded-3xl border border-[#A3E635]/35 bg-[#111114] p-5 shadow-2xl shadow-black/50 sm:p-7"
    >
      {/* Cabeçalho do Painel IA */}
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-white/10 pb-5">
        <div>
          <span className="inline-flex items-center gap-2 font-mono text-[11px] font-semibold tracking-[0.22em] text-[#A3E635] uppercase">
            <Sparkles className="h-3.5 w-3.5" />
            Radar Gemini IA · Pesquisa & Extração em Tempo Real
          </span>
          <h3 className="mt-2 text-xl font-bold tracking-tight text-[#F8F7F4] sm:text-2xl">
            Não achou no calendário? Busque na web ou extraia de um texto
          </h3>
          <p className="mt-1 max-w-2xl text-xs leading-relaxed text-[#A1A1AA] sm:text-sm">
            O Gemini IA pesquisa etapas nas plataformas brasileiras, estrutura os dados em
            formulário editável e permite salvar no Hub após sua revisão.
          </p>
        </div>

        <button
          type="button"
          onClick={onFechar}
          className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-white/12 bg-white/5 text-[#A1A1AA] transition-colors hover:border-white/30 hover:text-[#F8F7F4] cursor-pointer"
          aria-label="Fechar painel Gemini IA"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Abas das Ações IA */}
      <div className="mt-5 flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => {
            setAbaAtiva('buscar');
            setErroApi(null);
          }}
          className={cn(
            'inline-flex h-10 items-center gap-2 rounded-xl border px-4 text-xs font-semibold transition-all sm:text-sm cursor-pointer',
            abaAtiva === 'buscar'
              ? 'border-[#A3E635] bg-[#A3E635] text-[#0A0A0A]'
              : 'border-white/12 bg-[#18181B] text-[#D4D4D8] hover:border-white/25 hover:text-[#F8F7F4]'
          )}
        >
          <Globe className="h-4 w-4" />
          Buscar na Web com IA
        </button>

        <button
          type="button"
          onClick={() => {
            setAbaAtiva('extrair');
            setErroApi(null);
          }}
          className={cn(
            'inline-flex h-10 items-center gap-2 rounded-xl border px-4 text-xs font-semibold transition-all sm:text-sm cursor-pointer',
            abaAtiva === 'extrair'
              ? 'border-[#A3E635] bg-[#A3E635] text-[#0A0A0A]'
              : 'border-white/12 bg-[#18181B] text-[#D4D4D8] hover:border-white/25 hover:text-[#F8F7F4]'
          )}
        >
          <ClipboardPaste className="h-4 w-4" />
          Extrair de WhatsApp / Instagram
        </button>

        <button
          type="button"
          onClick={abrirEditorManual}
          className="ml-auto inline-flex h-10 items-center gap-2 rounded-xl border border-white/12 bg-[#18181B] px-3.5 text-xs font-semibold text-[#D4D4D8] transition-colors hover:border-white/30 hover:text-[#F8F7F4] cursor-pointer"
        >
          <PencilLine className="h-3.5 w-3.5 text-[#A3E635]" />
          Preencher manualmente
        </button>
      </div>

      {/* Conteúdo da Aba 1: Busca Web */}
      {abaAtiva === 'buscar' && (
        <div className="mt-5 space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row">
            <div className="flex flex-1 items-center gap-2.5 rounded-xl border border-white/12 bg-[#0A0A0A] px-3.5 py-2.5 focus-within:border-[#A3E635]">
              <Search className="h-4 w-4 shrink-0 text-[#A3E635]" />
              <input
                type="text"
                value={consultaLocal}
                onChange={(e) => setConsultaLocal(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    void executarBuscaWeb();
                  }
                }}
                placeholder="Ex.: Open de Beach Tennis em Campinas, torneio de Padel em Curitiba..."
                className="w-full min-w-0 bg-transparent text-sm text-[#F8F7F4] placeholder:text-white/40 focus:outline-none"
              />
            </div>

            <Button
              type="button"
              variant="lime"
              disabled={carregando}
              onClick={() => void executarBuscaWeb()}
              className="h-11 shrink-0 rounded-xl bg-[#A3E635] px-5 text-sm font-bold text-[#0A0A0A] hover:bg-[#84CC16] disabled:opacity-60"
            >
              {carregando ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Pesquisando...
                </>
              ) : (
                <>
                  <Sparkles className="h-4 w-4" />
                  Pesquisar com Gemini IA
                </>
              )}
            </Button>
          </div>

          {resumoFiltros.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 text-xs text-[#A1A1AA]">
              <span>Contexto herdado da lupa:</span>
              {resumoFiltros.map((tag) => (
                <span
                  key={tag}
                  className="rounded-full border border-white/12 bg-white/5 px-2.5 py-0.5 font-medium text-[#E4E4E7]"
                >
                  {tag}
                </span>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Conteúdo da Aba 2: Extrair de Texto */}
      {abaAtiva === 'extrair' && (
        <div className="mt-5 space-y-3">
          <label htmlFor="texto-divulgacao-ia" className="block text-xs font-medium text-[#D4D4D8]">
            Cole a mensagem de divulgação recebida no WhatsApp, Instagram ou regulamento do torneio:
          </label>
          <textarea
            id="texto-divulgacao-ia"
            rows={5}
            value={textoLivre}
            onChange={(e) => setTextoLivre(e.target.value)}
            placeholder="Ex.: 3º Open Arena Morumbi de Beach Tennis! Dias 19 e 20 de dezembro em São Paulo/SP. Categorias A, B, C, D e Iniciante. Inscrição R$ 140 pelo link https://letzplay.me/..."
            className="w-full rounded-2xl border border-white/12 bg-[#0A0A0A] p-3.5 text-sm text-[#F8F7F4] placeholder:text-white/35 focus:border-[#A3E635] focus:outline-none"
          />
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs text-[#71717A]">
              A IA extrai título, datas, cidade, arena, categorias, valor e link para você revisar.
            </span>
            <Button
              type="button"
              variant="lime"
              disabled={carregando}
              onClick={() => void executarExtracaoTexto()}
              className="h-11 rounded-xl bg-[#A3E635] px-5 text-sm font-bold text-[#0A0A0A] hover:bg-[#84CC16] disabled:opacity-60"
            >
              {carregando ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Extraindo...
                </>
              ) : (
                <>
                  <Sparkles className="h-4 w-4" />
                  Extrair dados com IA
                </>
              )}
            </Button>
          </div>
        </div>
      )}

      {/* Loading visual com mensagens dinâmicas */}
      {carregando && (
        <div className="mt-5 flex items-center gap-3 rounded-2xl border border-[#A3E635]/25 bg-[#A3E635]/8 px-4 py-4">
          <Loader2 className="h-5 w-5 shrink-0 animate-spin text-[#A3E635]" />
          <div>
            <p className="text-sm font-semibold text-[#F8F7F4]">{mensagemLoadingAtual}</p>
            <p className="text-xs text-[#A1A1AA]">
              Aguarde alguns segundos enquanto o Gemini IA processa sua solicitação.
            </p>
          </div>
        </div>
      )}

      {/* Alerta de erro resiliente com fallback manual (Prompt 8) */}
      {erroApi && !carregando && (
        <Alert variant="destructive" className="mt-5">
          <AlertCircle className="h-4 w-4" />
          <AlertTitle>Não foi possível concluir com Gemini IA</AlertTitle>
          <AlertDescription className="space-y-3">
            <p>{erroApi}</p>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                size="sm"
                variant="lime"
                onClick={() =>
                  abaAtiva === 'buscar' ? void executarBuscaWeb() : void executarExtracaoTexto()
                }
                className="bg-[#A3E635] text-[#0A0A0A] hover:bg-[#84CC16]"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Tentar novamente
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={abrirEditorManual}
                className="border-white/20 bg-white/5 text-[#F8F7F4] hover:bg-white/12 hover:text-[#F8F7F4]"
              >
                <PencilLine className="h-3.5 w-3.5 text-[#A3E635]" />
                Preencher torneio manualmente
              </Button>
            </div>
          </AlertDescription>
        </Alert>
      )}

      {/* Síntese da Pesquisa Web + Fontes Verificadas */}
      {resumoIA && !carregando && (
        <div className="mt-5 space-y-3 rounded-2xl border border-white/10 bg-[#0A0A0A]/80 p-4">
          <p className="text-sm leading-relaxed text-[#E4E4E7]">{resumoIA}</p>

          {dicasIA.length > 0 && (
            <ul className="space-y-1 text-xs text-[#A1A1AA]">
              {dicasIA.map((dica, i) => (
                <li key={i} className="flex items-start gap-2">
                  <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#A3E635]" />
                  <span>{dica}</span>
                </li>
              ))}
            </ul>
          )}

          {fontesWeb.length > 0 && (
            <div className="border-t border-white/10 pt-3">
              <p className="font-mono text-[10px] font-semibold tracking-[0.18em] text-[#71717A] uppercase">
                Fontes consultadas na web
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                {fontesWeb.map((fonte) => (
                  <a
                    key={fonte.url}
                    href={fonte.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-lg border border-white/12 bg-[#18181B] px-2.5 py-1 text-xs text-[#D4D4D8] transition-colors hover:border-[#A3E635]/50 hover:text-[#A3E635]"
                  >
                    <span className="max-w-[220px] truncate">{fonte.titulo}</span>
                    <ExternalLink className="h-3 w-3 shrink-0" />
                  </a>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Aviso de campos faltando após extração */}
      {camposFaltando.length > 0 && !carregando && (
        <Alert variant="warning" className="mt-4">
          <AlertCircle className="h-4 w-4" />
          <AlertTitle>Alguns dados não estavam no texto</AlertTitle>
          <AlertDescription>
            Revise e complete antes de salvar: {camposFaltando.join(', ')}.
          </AlertDescription>
        </Alert>
      )}

      {/* Editor Interativo por Abas (cada torneio encontrado ou manual pode ser editado inline) */}
      {rascunhoAtivo && !carregando && (
        <div className="mt-6 space-y-4 rounded-2xl border border-white/12 bg-[#18181B] p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {rascunhos.map((item, idx) => (
                <button
                  key={`${item.titulo}-${idx}`}
                  type="button"
                  onClick={() => {
                    setIndiceAtivo(idx);
                    setFeedbackSalvar(null);
                  }}
                  className={cn(
                    'rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer',
                    idx === indiceAtivo
                      ? 'border-[#A3E635] bg-[#A3E635] text-[#0A0A0A]'
                      : 'border-white/12 bg-[#0A0A0A]/70 text-[#D4D4D8] hover:border-white/30'
                  )}
                >
                  {rascunhos.length > 1 ? `Torneio ${idx + 1}` : 'Revisão & Edição'}
                </button>
              ))}
            </div>

            <span className="font-mono text-[11px] text-[#A1A1AA]">
              Edite qualquer campo antes de salvar no Hub
            </span>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <div className="sm:col-span-2">
              <label className="mb-1 block font-mono text-[11px] uppercase tracking-wider text-[#A1A1AA]">
                Título do torneio *
              </label>
              <input
                type="text"
                value={rascunhoAtivo.titulo}
                onChange={(e) => atualizarCampoRascunho('titulo', e.target.value)}
                placeholder="Ex.: Open Arena Pinheiros de Beach Tennis"
                className="h-10 w-full rounded-xl border border-white/12 bg-[#0A0A0A] px-3 text-sm text-[#F8F7F4] focus:border-[#A3E635] focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block font-mono text-[11px] uppercase tracking-wider text-[#A1A1AA]">
                Modalidade *
              </label>
              <select
                value={rascunhoAtivo.esporte}
                onChange={(e) => atualizarCampoRascunho('esporte', e.target.value as Esporte)}
                className="h-10 w-full rounded-xl border border-white/12 bg-[#0A0A0A] px-3 text-sm text-[#F8F7F4] focus:border-[#A3E635] focus:outline-none [&>option]:bg-[#18181B]"
              >
                {ESPORTES.map((esp) => (
                  <option key={esp} value={esp}>
                    {esp}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block font-mono text-[11px] uppercase tracking-wider text-[#A1A1AA]">
                Data de início *
              </label>
              <input
                type="date"
                value={rascunhoAtivo.data_inicio}
                onChange={(e) => atualizarCampoRascunho('data_inicio', e.target.value)}
                className="h-10 w-full rounded-xl border border-white/12 bg-[#0A0A0A] px-3 text-sm text-[#F8F7F4] focus:border-[#A3E635] focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block font-mono text-[11px] uppercase tracking-wider text-[#A1A1AA]">
                Data de término
              </label>
              <input
                type="date"
                value={rascunhoAtivo.data_fim}
                onChange={(e) => atualizarCampoRascunho('data_fim', e.target.value)}
                className="h-10 w-full rounded-xl border border-white/12 bg-[#0A0A0A] px-3 text-sm text-[#F8F7F4] focus:border-[#A3E635] focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block font-mono text-[11px] uppercase tracking-wider text-[#A1A1AA]">
                Valor da inscrição
              </label>
              <input
                type="text"
                value={rascunhoAtivo.valor_inscricao}
                onChange={(e) => atualizarCampoRascunho('valor_inscricao', e.target.value)}
                placeholder="Ex.: R$ 150,00"
                className="h-10 w-full rounded-xl border border-white/12 bg-[#0A0A0A] px-3 text-sm text-[#F8F7F4] focus:border-[#A3E635] focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block font-mono text-[11px] uppercase tracking-wider text-[#A1A1AA]">
                Cidade
              </label>
              <input
                type="text"
                value={rascunhoAtivo.cidade}
                onChange={(e) => atualizarCampoRascunho('cidade', e.target.value)}
                placeholder="Ex.: São Paulo"
                className="h-10 w-full rounded-xl border border-white/12 bg-[#0A0A0A] px-3 text-sm text-[#F8F7F4] focus:border-[#A3E635] focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block font-mono text-[11px] uppercase tracking-wider text-[#A1A1AA]">
                Estado (UF)
              </label>
              <select
                value={rascunhoAtivo.estado}
                onChange={(e) => atualizarCampoRascunho('estado', e.target.value)}
                className="h-10 w-full rounded-xl border border-white/12 bg-[#0A0A0A] px-3 text-sm text-[#F8F7F4] focus:border-[#A3E635] focus:outline-none [&>option]:bg-[#18181B]"
              >
                <option value="">Selecionar UF</option>
                {ESTADOS_BRASIL.map((e) => (
                  <option key={e.uf} value={e.uf}>
                    {e.uf} — {e.nome}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block font-mono text-[11px] uppercase tracking-wider text-[#A1A1AA]">
                Arena ou Clube
              </label>
              <input
                type="text"
                value={rascunhoAtivo.local_nome}
                onChange={(e) => atualizarCampoRascunho('local_nome', e.target.value)}
                placeholder="Ex.: Arena Pinheiros"
                className="h-10 w-full rounded-xl border border-white/12 bg-[#0A0A0A] px-3 text-sm text-[#F8F7F4] focus:border-[#A3E635] focus:outline-none"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="mb-1 block font-mono text-[11px] uppercase tracking-wider text-[#A1A1AA]">
                Link oficial de inscrição *
              </label>
              <input
                type="url"
                value={rascunhoAtivo.link_inscricao}
                onChange={(e) => atualizarCampoRascunho('link_inscricao', e.target.value)}
                placeholder="https://letzplay.me/... ou link oficial da etapa"
                className="h-10 w-full rounded-xl border border-white/12 bg-[#0A0A0A] px-3 text-sm text-[#F8F7F4] focus:border-[#A3E635] focus:outline-none"
              />
            </div>

            <div>
              <label className="mb-1 block font-mono text-[11px] uppercase tracking-wider text-[#A1A1AA]">
                Categorias (separadas por vírgula)
              </label>
              <input
                type="text"
                value={rascunhoAtivo.categorias.join(', ')}
                onChange={(e) =>
                  atualizarCampoRascunho(
                    'categorias',
                    e.target.value
                      .split(',')
                      .map((c) => c.trim())
                      .filter(Boolean)
                  )
                }
                placeholder="Ex.: Open, A, B, C, D, Iniciante"
                className="h-10 w-full rounded-xl border border-white/12 bg-[#0A0A0A] px-3 text-sm text-[#F8F7F4] focus:border-[#A3E635] focus:outline-none"
              />
            </div>

            <div className="sm:col-span-2 lg:col-span-3">
              <label className="mb-1 block font-mono text-[11px] uppercase tracking-wider text-[#A1A1AA]">
                Observações / Resumo
              </label>
              <textarea
                rows={2}
                value={rascunhoAtivo.descricao}
                onChange={(e) => atualizarCampoRascunho('descricao', e.target.value)}
                placeholder="Detalhes extras de premiação, kit ou formato das chaves..."
                className="w-full rounded-xl border border-white/12 bg-[#0A0A0A] p-3 text-sm text-[#F8F7F4] focus:border-[#A3E635] focus:outline-none"
              />
            </div>
          </div>

          {feedbackSalvar && (
            <Alert variant={feedbackSalvar.tipo}>
              {feedbackSalvar.tipo === 'success' ? (
                <CheckCircle2 className="h-4 w-4" />
              ) : (
                <AlertCircle className="h-4 w-4" />
              )}
              <AlertTitle>{feedbackSalvar.titulo}</AlertTitle>
              <AlertDescription className="space-y-2.5">
                <p>{feedbackSalvar.mensagem}</p>
                {feedbackSalvar.torneioCuradoria && (
                  <a
                    href={montarWhatsAppCuradoria(feedbackSalvar.torneioCuradoria)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex h-9 items-center gap-2 rounded-xl bg-[#A3E635] px-4 text-xs font-bold text-[#0A0A0A] transition-colors hover:bg-[#84CC16]"
                  >
                    <MessageCircle className="h-3.5 w-3.5" />
                    Enviar para Curadoria no WhatsApp
                  </a>
                )}
              </AlertDescription>
            </Alert>
          )}

          {/* Barra de ações do torneio revisado */}
          <div className="flex flex-wrap items-center gap-2.5 border-t border-white/10 pt-4">
            <Button
              type="button"
              variant="lime"
              disabled={salvando}
              onClick={() => void salvarRascunhoAtivo()}
              className="h-11 rounded-xl bg-[#A3E635] px-5 text-sm font-bold text-[#0A0A0A] hover:bg-[#84CC16] disabled:opacity-60"
            >
              {salvando ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Salvando...
                </>
              ) : (
                <>
                  <Save className="h-4 w-4" />
                  Salvar Torneio no Hub
                </>
              )}
            </Button>

            {sanitizeExternalUrl(rascunhoAtivo.link_inscricao) && (
              <a
                href={sanitizeExternalUrl(rascunhoAtivo.link_inscricao)!}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex h-11 items-center gap-2 rounded-xl border border-white/15 bg-white/6 px-4 text-xs font-semibold text-[#F8F7F4] transition-colors hover:bg-white/12"
              >
                Abrir página oficial
                <ExternalLink className="h-3.5 w-3.5 text-[#A3E635]" />
              </a>
            )}

            <a
              href={montarWhatsAppDuplaRascunho(rascunhoAtivo)}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-11 items-center gap-2 rounded-xl border border-white/15 bg-white/6 px-4 text-xs font-semibold text-[#F8F7F4] transition-colors hover:bg-white/12"
            >
              <MessageCircle className="h-3.5 w-3.5 text-[#A3E635]" />
              Chamar Dupla
            </a>
          </div>
        </div>
      )}
    </section>
  );
}

interface ConviteIaTorneioPanelProps {
  torneio: Torneio;
}

export function ConviteIaTorneioPanel({ torneio }: ConviteIaTorneioPanelProps) {
  const [aberto, setAberto] = useState(false);
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [convites, setConvites] = useState<Array<{ estilo: string; mensagem: string }>>([]);
  const [checklist, setChecklist] = useState<string[]>([]);
  const [copiadoIdx, setCopiadoIdx] = useState<number | null>(null);

  // Reseta quando troca o torneio do modal
  useEffect(() => {
    setAberto(false);
    setConvites([]);
    setChecklist([]);
    setErro(null);
    setCopiadoIdx(null);
  }, [torneio.id]);

  async function gerarConvites() {
    if (carregando) return;
    setAberto(true);
    setCarregando(true);
    setErro(null);

    try {
      const resp = await fetch('/api/ia-torneios', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          acao: 'gerar_convite',
          torneio: {
            titulo: torneio.titulo,
            esporte: torneio.esporte,
            data_texto: formatDateRange(torneio.data_inicio, torneio.data_fim),
            cidade: torneio.cidade,
            estado: torneio.estado,
            local_nome: torneio.local_nome,
            categorias: torneio.categorias,
            link_inscricao: torneio.link_inscricao,
          },
        }),
      });

      const data = (await resp.json().catch(() => null)) as {
        ok?: boolean;
        error?: string;
        convites?: Array<{ estilo: string; mensagem: string }>;
        checklist?: string[];
      } | null;

      if (!resp.ok || !data?.ok || !Array.isArray(data.convites)) {
        throw new Error(data?.error || 'Não foi possível gerar os convites com Gemini IA.');
      }

      setConvites(data.convites);
      setChecklist(Array.isArray(data.checklist) ? data.checklist : []);
    } catch (err) {
      setErro(err instanceof Error ? err.message : 'Erro ao gerar convites com IA.');
    } finally {
      setCarregando(false);
    }
  }

  async function copiarConvite(texto: string, idx: number) {
    try {
      await navigator.clipboard.writeText(texto);
      setCopiadoIdx(idx);
      window.setTimeout(() => setCopiadoIdx(null), 2000);
    } catch {
      // ignora erro de permissão de clipboard
    }
  }

  return (
    <div className="mt-4 rounded-2xl border border-white/10 bg-[#0A0A0A]/75 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="inline-flex items-center gap-1.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-[#A3E635]">
            <Sparkles className="h-3.5 w-3.5" />
            Assistente Gemini IA
          </p>
          <p className="mt-0.5 text-xs text-[#A1A1AA]">
            Gere 3 opções prontas de convite para chamar sua dupla + checklist pré-jogo.
          </p>
        </div>

        <Button
          type="button"
          size="sm"
          disabled={carregando}
          onClick={() => void gerarConvites()}
          className="h-9 rounded-xl border border-[#A3E635]/40 bg-[#A3E635]/12 px-3.5 text-xs font-semibold text-[#A3E635] hover:bg-[#A3E635]/20"
        >
          {carregando ? (
            <>
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              Gerando...
            </>
          ) : (
            <>
              <Sparkles className="h-3.5 w-3.5" />
              {convites.length > 0 ? 'Gerar novas opções' : 'Criar convite com IA'}
            </>
          )}
        </Button>
      </div>

      {aberto && erro && (
        <Alert variant="destructive" className="mt-3">
          <AlertCircle className="h-4 w-4" />
          <AlertDescription>{erro}</AlertDescription>
        </Alert>
      )}

      {aberto && convites.length > 0 && (
        <div className="mt-4 space-y-3">
          <div className="grid gap-2.5">
            {convites.map((item, idx) => (
              <div
                key={`${item.estilo}-${idx}`}
                className="rounded-xl border border-white/10 bg-[#18181B] p-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#A3E635]">
                    {item.estilo}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => void copiarConvite(item.mensagem, idx)}
                      className="inline-flex items-center gap-1 rounded-lg border border-white/12 bg-white/5 px-2.5 py-1 text-[11px] font-medium text-[#E4E4E7] hover:bg-white/12 cursor-pointer"
                    >
                      {copiadoIdx === idx ? (
                        <>
                          <Check className="h-3 w-3 text-[#A3E635]" />
                          Copiado
                        </>
                      ) : (
                        <>
                          <Copy className="h-3 w-3" />
                          Copiar
                        </>
                      )}
                    </button>
                    <a
                      href={`https://wa.me/?text=${encodeURIComponent(item.mensagem)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 rounded-lg bg-[#A3E635] px-2.5 py-1 text-[11px] font-bold text-[#0A0A0A] hover:bg-[#84CC16]"
                    >
                      <MessageCircle className="h-3 w-3" />
                      Enviar
                    </a>
                  </div>
                </div>
                <p className="mt-2 text-xs leading-relaxed text-[#E4E4E7]">{item.mensagem}</p>
              </div>
            ))}
          </div>

          {checklist.length > 0 && (
            <div className="rounded-xl border border-white/10 bg-[#18181B]/70 p-3">
              <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#71717A]">
                Checklist rápido pré-etapa
              </p>
              <ul className="mt-2 space-y-1 text-xs text-[#D4D4D8]">
                {checklist.map((item, i) => (
                  <li key={i} className="flex items-start gap-2">
                    <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#A3E635]" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
