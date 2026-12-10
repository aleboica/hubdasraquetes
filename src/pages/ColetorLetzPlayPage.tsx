import { useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowLeft,
  Calendar,
  CalendarCheck2,
  CalendarPlus,
  CheckCircle2,
  ChevronDown,
  Download,
  ExternalLink,
  FileUp,
  KeyRound,
  Loader2,
  MapPin,
  Save,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { ESTADOS_BRASIL, type Esporte } from '@/lib/constants';
import {
  formatarDataBR,
  parseLetzPlayHtmlNoNavegador,
  type LetzPlayTorneioRascunho,
} from '@/lib/letzplayHtmlParser';
import { Navbar } from '@/components/Navbar';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

const ADMIN_TOKEN_KEY = 'hub_raquetes_admin_sync_token';
const DRAFT_STORAGE_KEY = 'hub_raquetes_coletor_letzplay_v1';

const ESPORTES_OPCOES: readonly Esporte[] = ['Tênis', 'Beach Tennis', 'Pickleball', 'Padel'];

type FiltroStatus = 'todos' | 'pendentes' | 'prontos' | 'salvos';

function carregarRascunhoLocal(): LetzPlayTorneioRascunho[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(DRAFT_STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as LetzPlayTorneioRascunho[]) : [];
  } catch {
    return [];
  }
}

function isProntoParaSalvar(item: LetzPlayTorneioRascunho): boolean {
  return Boolean(item.data_inicio && item.esporte && item.titulo && item.link_inscricao);
}

export default function ColetorLetzPlayPage() {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const detalhesInputRef = useRef<HTMLInputElement | null>(null);

  const [torneios, setTorneios] = useState<LetzPlayTorneioRascunho[]>(() =>
    carregarRascunhoLocal()
  );
  const [arquivoNome, setArquivoNome] = useState<string | null>(null);
  const [descartadosVencidos, setDescartadosVencidos] = useState(0);

  const [busca, setBusca] = useState('');
  const [ufFiltro, setUfFiltro] = useState('');
  const [statusFiltro, setStatusFiltro] = useState<FiltroStatus>('todos');
  const [limiteVisivel, setLimiteVisivel] = useState(30);

  // Token admin para gravar no Neon via /api/importar-torneio
  const [adminToken, setAdminToken] = useState<string>(
    () => sessionStorage.getItem(ADMIN_TOKEN_KEY) ?? ''
  );
  const [salvandoTodos, setSalvandoTodos] = useState(false);
  const [salvandoModal, setSalvandoModal] = useState(false);
  const [feedback, setFeedback] = useState<{ tipo: 'ok' | 'erro'; texto: string } | null>(null);

  // Modal "Adicionar Datas"
  const [editandoKey, setEditandoKey] = useState<string | null>(null);
  const [modalInicio, setModalInicio] = useState('');
  const [modalFim, setModalFim] = useState('');
  const [modalEsporte, setModalEsporte] = useState<Esporte | ''>('');
  const [modalCidade, setModalCidade] = useState('');
  const [modalEstado, setModalEstado] = useState('');

  useEffect(() => {
    try {
      window.localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(torneios));
    } catch {
      // ignora erro de quota
    }
  }, [torneios]);

  useEffect(() => {
    if (!editandoKey) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setEditandoKey(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [editandoKey]);

  const torneioModal = useMemo(
    () => torneios.find((t) => t.external_key === editandoKey) ?? null,
    [torneios, editandoKey]
  );

  const metricas = useMemo(() => {
    const prontos = torneios.filter((t) => !t.salvo && isProntoParaSalvar(t)).length;
    const salvos = torneios.filter((t) => t.salvo).length;
    const pendentes = torneios.filter((t) => !t.salvo && !isProntoParaSalvar(t)).length;
    const ufs = Array.from(new Set(torneios.map((t) => t.estado).filter(Boolean))).sort();
    return { total: torneios.length, prontos, salvos, pendentes, ufs };
  }, [torneios]);

  const listaFiltrada = useMemo(() => {
    const termo = busca
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .trim();

    return torneios.filter((t) => {
      if (ufFiltro && t.estado !== ufFiltro) return false;
      if (statusFiltro === 'pendentes' && (t.salvo || isProntoParaSalvar(t))) return false;
      if (statusFiltro === 'prontos' && (t.salvo || !isProntoParaSalvar(t))) return false;
      if (statusFiltro === 'salvos' && !t.salvo) return false;

      if (termo) {
        const hay = `${t.titulo} ${t.cidade} ${t.estado} ${t.external_key}`
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .toLowerCase();
        if (!hay.includes(termo)) return false;
      }

      return true;
    });
  }, [torneios, busca, ufFiltro, statusFiltro]);

  async function handleFileChange(e: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []);
    if (files.length === 0) return;
    setFeedback(null);

    try {
      const resultados = await Promise.all(
        files.map(async (file) => ({
          nome: file.name,
          parsed: parseLetzPlayHtmlNoNavegador(await file.text()),
        }))
      );

      const todosNovos = new Map<string, LetzPlayTorneioRascunho>();
      let temListagemGrande = false;
      let totalDescartadosVencidos = 0;
      let totalDetalhesComDataExata = 0;

      for (const { parsed } of resultados) {
        totalDescartadosVencidos += parsed.descartadosEncerrados;
        if (parsed.modoDetectado === 'listagem' && parsed.itens.length > 1) {
          temListagemGrande = true;
        }
        for (const item of parsed.itens) {
          if (item.data_inicio && !item.data_estimada) {
            totalDetalhesComDataExata += 1;
          }
          const prev = todosNovos.get(item.external_key);
          if (!prev) {
            todosNovos.set(item.external_key, item);
          } else {
            const preferirNovoPorDataExata = Boolean(
              item.data_inicio && !item.data_estimada
            );
            todosNovos.set(item.external_key, {
              ...prev,
              titulo: prev.titulo.startsWith('Torneio LetzPlay #') ? item.titulo : prev.titulo,
              esporte: item.esporte || prev.esporte,
              data_inicio: preferirNovoPorDataExata
                ? item.data_inicio
                : prev.data_inicio || item.data_inicio,
              data_fim: preferirNovoPorDataExata
                ? item.data_fim || item.data_inicio
                : prev.data_fim || item.data_fim,
              data_estimada: preferirNovoPorDataExata ? false : prev.data_estimada,
              cidade: item.cidade || prev.cidade,
              estado: item.estado || prev.estado,
              data_raw: preferirNovoPorDataExata ? item.data_raw : prev.data_raw || item.data_raw,
              prazo_inscricao: prev.prazo_inscricao || item.prazo_inscricao,
              prazo_inscricao_label: prev.prazo_inscricao_label || item.prazo_inscricao_label,
            });
          }
        }
      }

      const listaImportada = Array.from(todosNovos.values());

      // Mapa auxiliar por título normalizado para casar páginas de detalhe mesmo se o slug variar
      const normTitulo = (s: string) =>
        s
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .toLowerCase()
          .replace(/\s+/g, ' ')
          .trim();

      let atualizadosPorDetalhes = 0;

      setTorneios((anteriores) => {
        const mapaAnterior = new Map(anteriores.map((t) => [t.external_key, t]));

        // LEITURA DE DETALHES: quando o upload traz página(s) de detalhes com "Jogos de X até Y"
        // e já existe uma lista carregada, prioriza a data exata e remove o selo "estimada".
        if (!temListagemGrande && anteriores.length > 0) {
          const porTituloDet = new Map<string, LetzPlayTorneioRascunho>();
          for (const item of listaImportada) {
            porTituloDet.set(normTitulo(item.titulo), item);
          }

          const chavesCasadas = new Set<string>();
          const resultadoMerge = anteriores.map((ant) => {
            const det =
              todosNovos.get(ant.external_key) ?? porTituloDet.get(normTitulo(ant.titulo));
            if (!det) return ant;
            chavesCasadas.add(det.external_key);

            const temDataExata = Boolean(det.data_inicio && !det.data_estimada);
            if (temDataExata) atualizadosPorDetalhes += 1;

            return {
              ...ant,
              esporte: det.esporte || ant.esporte,
              data_inicio: temDataExata ? det.data_inicio : det.data_inicio || ant.data_inicio,
              data_fim: temDataExata
                ? det.data_fim || det.data_inicio
                : det.data_fim || ant.data_fim,
              cidade: det.cidade || ant.cidade,
              estado: det.estado || ant.estado,
              data_raw: temDataExata ? det.data_raw : det.data_raw || ant.data_raw,
              data_estimada: temDataExata ? false : ant.data_estimada,
              salvo:
                temDataExata &&
                (det.data_inicio !== ant.data_inicio || det.data_fim !== ant.data_fim)
                  ? false
                  : ant.salvo,
            };
          });

          for (const novo of listaImportada) {
            if (!chavesCasadas.has(novo.external_key)) {
              resultadoMerge.unshift(novo);
              if (novo.data_inicio && !novo.data_estimada) atualizadosPorDetalhes += 1;
            }
          }
          return resultadoMerge;
        }

        return listaImportada.map((novo) => {
          const prev = mapaAnterior.get(novo.external_key);
          if (!prev) return novo;
          // Nunca sobrescreve uma data exata (de detalhes ou manual) por uma data estimada
          const manterDataExataAnterior = Boolean(prev.data_inicio && !prev.data_estimada);
          const novoTemDataExata = Boolean(novo.data_inicio && !novo.data_estimada);
          return {
            ...novo,
            esporte: prev.esporte || novo.esporte,
            data_inicio:
              novoTemDataExata
                ? novo.data_inicio
                : manterDataExataAnterior
                  ? prev.data_inicio
                  : novo.data_inicio || prev.data_inicio,
            data_fim:
              novoTemDataExata
                ? novo.data_fim || novo.data_inicio
                : manterDataExataAnterior
                  ? prev.data_fim
                  : novo.data_fim || prev.data_fim,
            data_estimada: novoTemDataExata
              ? false
              : manterDataExataAnterior
                ? false
                : novo.data_estimada,
            cidade: prev.cidade || novo.cidade,
            estado: prev.estado || novo.estado,
            salvo: prev.salvo,
          };
        });
      });

      setArquivoNome(files.length === 1 ? files[0].name : `${files.length} arquivos HTML`);
      if (temListagemGrande) {
        setDescartadosVencidos(totalDescartadosVencidos);
        setLimiteVisivel(50);
      }

      if (!temListagemGrande && totalDetalhesComDataExata > 0) {
        const exemplo = listaImportada.find((i) => i.data_inicio && !i.data_estimada);
        const dataResumo = exemplo
          ? formatarDataBR(exemplo.data_fim || exemplo.data_inicio)
          : '';
        setFeedback({
          tipo: 'ok',
          texto:
            listaImportada.length === 1 && exemplo
              ? `Leitura de Detalhes: data exata (${dataResumo}) extraída de "Jogos de..." para "${exemplo.titulo}" — selo "estimada" removido.`
              : `Leitura de Detalhes: ${Math.max(atualizadosPorDetalhes, totalDetalhesComDataExata)} torneio(s) atualizado(s) com data exata ("Jogos de...") e selo "estimada" removido.`,
        });
      } else {
        setFeedback({
          tipo: 'ok',
          texto: `${listaImportada.length} torneio(s) ativo(s) carregado(s) de ${
            files.length === 1 ? `"${files[0].name}"` : `${files.length} arquivos HTML`
          }${
            totalDescartadosVencidos > 0
              ? ` (${totalDescartadosVencidos} com inscrições vencidas excluídos automaticamente)`
              : ''
          }.`,
        });
      }
    } catch {
      setFeedback({
        tipo: 'erro',
        texto: 'Não foi possível ler o arquivo HTML selecionado.',
      });
    } finally {
      e.target.value = '';
    }
  }

  function abrirModalDatas(item: LetzPlayTorneioRascunho) {
    setEditandoKey(item.external_key);
    setModalInicio(item.data_inicio);
    setModalFim(item.data_fim);
    setModalEsporte(item.esporte);
    setModalCidade(item.cidade);
    setModalEstado(item.estado);
    setFeedback(null);
  }

  function atualizarItemLocal(
    key: string,
    patch: Partial<LetzPlayTorneioRascunho>
  ) {
    setTorneios((prev) =>
      prev.map((item) =>
        item.external_key === key
          ? { ...item, ...patch, salvo: patch.salvo ?? false, erro: patch.erro ?? null }
          : item
      )
    );
  }

  function handleAplicarModalNaLista(e: FormEvent) {
    e.preventDefault();
    if (!torneioModal) return;
    if (!modalInicio) {
      setFeedback({ tipo: 'erro', texto: 'Informe a data de início do torneio.' });
      return;
    }
    if (!modalEsporte) {
      setFeedback({
        tipo: 'erro',
        texto: 'Selecione a modalidade (Tênis, Beach Tennis, Pickleball ou Padel).',
      });
      return;
    }

      atualizarItemLocal(torneioModal.external_key, {
      data_inicio: modalInicio,
      data_fim: modalFim || modalInicio,
      esporte: modalEsporte,
      cidade: modalCidade.trim(),
      estado: modalEstado.trim().toUpperCase(),
      data_estimada: false,
      salvo: false,
      erro: null,
    });
    setEditandoKey(null);
    setFeedback({
      tipo: 'ok',
      texto: `Datas de "${torneioModal.titulo}" aplicadas na lista. Clique em "Salvar Todos" ou salve individualmente.`,
    });
  }

  async function salvarItemNoNeon(item: LetzPlayTorneioRascunho): Promise<boolean> {
    const token = adminToken.trim();
    if (!token) {
      setFeedback({
        tipo: 'erro',
        texto:
          'Informe o ADMIN_SYNC_TOKEN no topo da página para enviar ao Neon (ou use "Exportar JSON" para rodar npm run save_letzplay localmente).',
      });
      return false;
    }
    sessionStorage.setItem(ADMIN_TOKEN_KEY, token);

    try {
      const res = await fetch('/api/importar-torneio', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-admin-token': token,
        },
        body: JSON.stringify({
          action: 'upsert_one',
          torneio: {
            external_key: item.external_key,
            titulo: item.titulo,
            esporte: item.esporte,
            data_inicio: item.data_inicio,
            data_fim: item.data_fim || item.data_inicio,
            ...(item.prazo_inscricao ? { prazo_inscricao: item.prazo_inscricao } : {}),
            cidade: item.cidade || 'A definir',
            estado: item.estado || 'SP',
            local_nome:
              item.cidade && item.estado
                ? `${item.cidade} - ${item.estado}`
                : 'LetzPlay',
            link_inscricao: item.link_inscricao,
            plataforma_origem: 'LetzPlay',
          },
        }),
      });

      const json = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
      };

      if (!res.ok || !json.ok) {
        const msg =
          json.error ||
          'API /api/importar-torneio indisponível neste servidor local. Use "Exportar JSON" para rodar npm run save_letzplay ou acesse pelo domínio da Vercel.';
        atualizarItemLocal(item.external_key, { salvo: false, erro: msg });
        setFeedback({ tipo: 'erro', texto: msg });
        return false;
      }

      atualizarItemLocal(item.external_key, { salvo: true, erro: null });
      return true;
    } catch {
      const msg =
        'API /api/importar-torneio indisponível no Vite local. Clique em "Exportar JSON" e rode "npm run save_letzplay" no terminal, ou use a versão publicada na Vercel.';
      atualizarItemLocal(item.external_key, { salvo: false, erro: msg });
      setFeedback({ tipo: 'erro', texto: msg });
      return false;
    }
  }

  async function handleSalvarModalAgora() {
    if (!torneioModal) return;
    if (!modalInicio || !modalEsporte) {
      setFeedback({
        tipo: 'erro',
        texto: 'Preencha data de início e modalidade antes de salvar no Neon.',
      });
      return;
    }

    const atualizado: LetzPlayTorneioRascunho = {
      ...torneioModal,
      data_inicio: modalInicio,
      data_fim: modalFim || modalInicio,
      esporte: modalEsporte,
      cidade: modalCidade.trim(),
      estado: modalEstado.trim().toUpperCase(),
    };
    atualizarItemLocal(torneioModal.external_key, atualizado);

    setSalvandoModal(true);
    setFeedback(null);
    try {
      const ok = await salvarItemNoNeon(atualizado);
      if (ok) {
        setEditandoKey(null);
        setFeedback({
          tipo: 'ok',
          texto: `Torneio "${atualizado.titulo}" salvo com sucesso no Neon.`,
        });
      }
    } finally {
      setSalvandoModal(false);
    }
  }

  async function handleSalvarTodos() {
    const prontos = torneios.filter((t) => !t.salvo && isProntoParaSalvar(t));
    if (prontos.length === 0) {
      setFeedback({
        tipo: 'erro',
        texto:
          'Nenhum torneio pronto para salvar. Clique em "Adicionar Datas" nos torneios desejados primeiro.',
      });
      return;
    }

    const token = adminToken.trim();
    if (!token) {
      setFeedback({
        tipo: 'erro',
        texto:
          'Informe o ADMIN_SYNC_TOKEN para salvar no Neon (ou clique em "Exportar JSON" para rodar npm run save_letzplay localmente).',
      });
      return;
    }
    sessionStorage.setItem(ADMIN_TOKEN_KEY, token);

    setSalvandoTodos(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/importar-torneio', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-admin-token': token,
        },
        body: JSON.stringify({
          action: 'upsert_batch',
          torneios: prontos.map((item) => ({
            external_key: item.external_key,
            titulo: item.titulo,
            esporte: item.esporte,
            data_inicio: item.data_inicio,
            data_fim: item.data_fim || item.data_inicio,
            ...(item.prazo_inscricao ? { prazo_inscricao: item.prazo_inscricao } : {}),
            cidade: item.cidade || 'A definir',
            estado: item.estado || 'SP',
            local_nome:
              item.cidade && item.estado
                ? `${item.cidade} - ${item.estado}`
                : 'LetzPlay',
            link_inscricao: item.link_inscricao,
            plataforma_origem: 'LetzPlay',
          })),
        }),
      });

      const json = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        inseridos?: number;
        atualizados?: number;
        ignorados?: number;
      };

      if (!res.ok || !json.ok) {
        setFeedback({
          tipo: 'erro',
          texto:
            json.error ||
            'Não foi possível gravar o lote via /api/importar-torneio. Se estiver no Vite local, use "Exportar JSON" + "npm run save_letzplay".',
        });
        return;
      }

      const chavesSalvas = new Set(prontos.map((p) => p.external_key));
      setTorneios((prev) =>
        prev.map((item) =>
          chavesSalvas.has(item.external_key)
            ? { ...item, salvo: true, erro: null }
            : item
        )
      );
      setFeedback({
        tipo: 'ok',
        texto: `Lote salvo no Neon: ${json.inseridos ?? 0} novos, ${json.atualizados ?? 0} atualizados${
          (json.ignorados ?? 0) > 0 ? `, ${json.ignorados} ignorados` : ''
        }.`,
      });
    } catch {
      setFeedback({
        tipo: 'erro',
        texto:
          'API /api/importar-torneio indisponível no Vite local. Use "Exportar JSON" e rode "npm run save_letzplay" no terminal, ou acesse /coletor-letzplay na Vercel.',
      });
    } finally {
      setSalvandoTodos(false);
    }
  }

  function handleExportarJsonPronto() {
    const prontos = torneios.filter((t) => isProntoParaSalvar(t));
    if (prontos.length === 0) {
      setFeedback({
        tipo: 'erro',
        texto: 'Preencha datas e modalidade em pelo menos um torneio antes de exportar o JSON.',
      });
      return;
    }

    const payload = prontos.map((t) => ({
      external_key: t.external_key,
      titulo: t.titulo,
      esporte: t.esporte,
      data_inicio: t.data_inicio,
      data_fim: t.data_fim || t.data_inicio,
      ...(t.prazo_inscricao ? { prazo_inscricao: t.prazo_inscricao } : {}),
      data_raw: `${t.data_inicio} a ${t.data_fim || t.data_inicio}`,
      cidade: t.cidade || undefined,
      estado: t.estado || undefined,
      plataforma_origem: 'LetzPlay',
      link_inscricao: t.link_inscricao,
    }));

    const blob = new Blob([`${JSON.stringify(payload, null, 2)}\n`], {
      type: 'application/json;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'torneios_letzplay_raw.json';
    a.click();
    URL.revokeObjectURL(url);

    setFeedback({
      tipo: 'ok',
      texto: `${prontos.length} torneio(s) exportado(s) para torneios_letzplay_raw.json. Salve em api/_sync/config/ e rode "npm run save_letzplay".`,
    });
  }

  function limparListaLocal() {
    setTorneios([]);
    setArquivoNome(null);
    setDescartadosVencidos(0);
    setFeedback(null);
    try {
      window.localStorage.removeItem(DRAFT_STORAGE_KEY);
    } catch {
      // ignora
    }
  }

  return (
    <div className="min-h-[100dvh] bg-[#0A0A0A] pt-20 pb-20 text-[#F8F7F4]">
      <Navbar />

      <main className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6 lg:px-8">
        {/* Cabeçalho */}
        <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-end">
          <div>
            <Link
              to="/"
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#A1A1AA] transition-colors hover:text-[#A3E635]"
            >
              <ArrowLeft className="h-4 w-4" />
              Voltar ao calendário público
            </Link>
            <p className="mt-3 font-mono text-xs font-semibold tracking-[0.2em] text-[#A3E635] uppercase">
              Curadoria Local · Zero Scraping
            </p>
            <h1 className="mt-1 text-3xl font-bold tracking-tight text-[#F8F7F4] sm:text-4xl">
              Coletor LetzPlay (HTML Local)
            </h1>
            <p className="mt-2 max-w-2xl text-base text-[#A1A1AA]">
              Importe o arquivo <code className="text-[#F8F7F4]">letzplay_pagina.html</code> salvo
              no seu computador, adicione as datas de início e fim nos torneios desejados e envie
              direto para o Neon.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept=".html,.htm,text/html"
              onChange={(e) => void handleFileChange(e)}
              className="hidden"
            />
            <input
              ref={detalhesInputRef}
              type="file"
              multiple
              accept=".html,.htm,text/html"
              onChange={(e) => void handleFileChange(e)}
              className="hidden"
            />
            <Button
              type="button"
              variant="lime"
              size="lg"
              onClick={() => fileInputRef.current?.click()}
              className="h-12 rounded-full bg-[#A3E635] px-6 text-base font-bold text-[#0A0A0A] hover:bg-[#84CC16]"
            >
              <FileUp className="h-5 w-5" />
              Importar HTML da LetzPlay
            </Button>

            <Button
              type="button"
              variant="outline"
              size="lg"
              onClick={() => detalhesInputRef.current?.click()}
              className="h-12 rounded-full border-[#A3E635]/40 bg-[#A3E635]/10 px-5 text-sm font-semibold text-[#A3E635] hover:bg-[#A3E635]/20"
            >
              <CalendarCheck2 className="h-5 w-5" />
              Ler HTML de Detalhes
            </Button>

            {torneios.length > 0 && (
              <Button
                type="button"
                variant="outline"
                onClick={limparListaLocal}
                className="h-12 rounded-full border-white/15 bg-white/5 px-5 text-sm font-semibold text-[#D4D4D8] hover:bg-white/10"
              >
                <Trash2 className="h-4 w-4" />
                Limpar lista
              </Button>
            )}
          </div>
        </div>

        {/* Barra de estatísticas */}
        {torneios.length > 0 && (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-2xl border border-white/10 bg-[#18181B] p-4">
              <p className="font-mono text-xs uppercase tracking-wider text-[#A1A1AA]">
                Torneios lidos
              </p>
              <p className="mt-1 font-display text-2xl font-bold text-[#F8F7F4]">
                {metricas.total}
              </p>
              {arquivoNome && (
                <p className="mt-0.5 truncate text-xs text-[#71717A]">{arquivoNome}</p>
              )}
            </div>
            <div className="rounded-2xl border border-white/10 bg-[#18181B] p-4">
              <p className="font-mono text-xs uppercase tracking-wider text-[#A1A1AA]">
                Pendentes de data
              </p>
              <p className="mt-1 font-display text-2xl font-bold text-amber-300">
                {metricas.pendentes}
              </p>
            </div>
            <div className="rounded-2xl border border-[#A3E635]/30 bg-[#A3E635]/8 p-4">
              <p className="font-mono text-xs uppercase tracking-wider text-[#A3E635]">
                Prontos para salvar
              </p>
              <p className="mt-1 font-display text-2xl font-bold text-[#A3E635]">
                {metricas.prontos}
              </p>
            </div>
            <div className="rounded-2xl border border-white/10 bg-[#18181B] p-4">
              <p className="font-mono text-xs uppercase tracking-wider text-[#A1A1AA]">
                Salvos no Neon
              </p>
              <p className="mt-1 font-display text-2xl font-bold text-emerald-400">
                {metricas.salvos}
              </p>
              {descartadosVencidos > 0 && (
                <p className="mt-0.5 text-xs text-[#71717A]">
                  {descartadosVencidos} vencidos excluídos
                </p>
              )}
            </div>
          </div>
        )}

        {/* Painel de gravação (Token + Salvar Todos + Exportar JSON) */}
        {torneios.length > 0 && (
          <div className="flex flex-col gap-3 rounded-2xl border border-white/12 bg-[#18181B] p-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex flex-1 items-center gap-2.5 rounded-xl border border-white/12 bg-[#0A0A0A] px-3.5 py-2.5">
              <KeyRound className="h-4 w-4 shrink-0 text-[#A3E635]" />
              <input
                type="password"
                value={adminToken}
                onChange={(e) => {
                  setAdminToken(e.target.value);
                  sessionStorage.setItem(ADMIN_TOKEN_KEY, e.target.value);
                }}
                placeholder="ADMIN_SYNC_TOKEN (para salvar direto no Neon)"
                aria-label="Token administrativo para salvar no Neon"
                className="w-full min-w-0 bg-transparent text-sm text-[#F8F7F4] placeholder:text-white/40 focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <Button
                type="button"
                variant="outline"
                onClick={handleExportarJsonPronto}
                disabled={metricas.prontos + metricas.salvos === 0}
                className="h-11 rounded-xl border-white/15 bg-white/5 px-4 text-sm font-semibold text-[#F8F7F4] hover:bg-white/10"
              >
                <Download className="h-4 w-4 text-[#A3E635]" />
                Exportar JSON ({metricas.prontos + metricas.salvos})
              </Button>

              <Button
                type="button"
                variant="lime"
                onClick={() => void handleSalvarTodos()}
                disabled={salvandoTodos || metricas.prontos === 0}
                className="h-11 rounded-xl bg-[#A3E635] px-6 text-sm font-bold text-[#0A0A0A] hover:bg-[#84CC16]"
              >
                {salvandoTodos ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Salvando lote...
                  </>
                ) : (
                  <>
                    <Save className="h-4 w-4" />
                    Salvar Todos ({metricas.prontos})
                  </>
                )}
              </Button>
            </div>
          </div>
        )}

        {/* Feedback */}
        {feedback && (
          <div
            role="status"
            className={cn(
              'flex items-start gap-2.5 rounded-2xl border px-4 py-3.5 text-sm font-medium',
              feedback.tipo === 'ok'
                ? 'border-[#A3E635]/40 bg-[#A3E635]/12 text-[#d9f99d]'
                : 'border-red-400/35 bg-red-500/15 text-red-200'
            )}
          >
            {feedback.tipo === 'ok' && <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />}
            <span>{feedback.texto}</span>
          </div>
        )}

        {/* Estado vazio inicial */}
        {torneios.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-3xl border border-dashed border-white/15 bg-[#18181B]/60 px-6 py-16 text-center">
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-[#A3E635]/30 bg-[#A3E635]/10 text-[#A3E635]">
              <FileUp className="h-7 w-7" />
            </div>
            <h2 className="mt-4 text-xl font-bold text-[#F8F7F4]">
              Nenhum arquivo HTML importado ainda
            </h2>
            <p className="mt-2 max-w-lg text-base text-[#A1A1AA]">
              Salve a página da LetzPlay no seu navegador (Ctrl+S → Página da Web, somente HTML ou
              completa) e clique em <strong>Importar HTML da LetzPlay</strong> acima.
            </p>
            <Button
              type="button"
              variant="lime"
              size="lg"
              onClick={() => fileInputRef.current?.click()}
              className="mt-6 h-12 rounded-full bg-[#A3E635] px-8 text-base font-bold text-[#0A0A0A] hover:bg-[#84CC16]"
            >
              <FileUp className="h-5 w-5" />
              Importar HTML da LetzPlay
            </Button>
          </div>
        ) : (
          <>
            {/* Filtros da lista carregada */}
            <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
              <div className="flex items-center gap-2 rounded-xl border border-white/12 bg-[#18181B] px-3.5 py-2.5 md:col-span-5">
                <Search className="h-4 w-4 shrink-0 text-[#A3E635]" />
                <input
                  type="text"
                  value={busca}
                  onChange={(e) => {
                    setBusca(e.target.value);
                    setLimiteVisivel(30);
                  }}
                  placeholder="Filtrar por nome, cidade ou ID..."
                  className="w-full min-w-0 bg-transparent text-base text-[#F8F7F4] placeholder:text-white/40 focus:outline-none"
                />
                {busca && (
                  <button
                    type="button"
                    onClick={() => setBusca('')}
                    className="rounded p-1 text-white/50 hover:text-white cursor-pointer"
                    aria-label="Limpar busca"
                  >
                    <X className="h-4 w-4" />
                  </button>
                )}
              </div>

              <div className="relative md:col-span-3">
                <select
                  value={ufFiltro}
                  onChange={(e) => {
                    setUfFiltro(e.target.value);
                    setLimiteVisivel(30);
                  }}
                  aria-label="Filtrar lista por UF"
                  className="h-12 w-full appearance-none rounded-xl border border-white/12 bg-[#18181B] pr-9 pl-3.5 text-base text-[#F8F7F4] focus:border-[#A3E635] focus:outline-none cursor-pointer [&>option]:bg-[#18181B]"
                >
                  <option value="">Todos os estados</option>
                  {metricas.ufs.map((uf) => (
                    <option key={uf} value={uf}>
                      {uf}
                    </option>
                  ))}
                </select>
                <ChevronDown className="pointer-events-none absolute top-1/2 right-3 h-4 w-4 -translate-y-1/2 text-[#A3E635]" />
              </div>

              <div className="flex flex-wrap gap-1.5 rounded-xl border border-white/12 bg-[#18181B] p-1 md:col-span-4">
                {(
                  [
                    ['todos', 'Todos'],
                    ['pendentes', 'Sem data'],
                    ['prontos', 'Prontos'],
                    ['salvos', 'Salvos'],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => {
                      setStatusFiltro(key);
                      setLimiteVisivel(30);
                    }}
                    className={cn(
                      'flex-1 rounded-lg px-2.5 py-2 text-xs font-semibold transition-colors sm:text-sm cursor-pointer',
                      statusFiltro === key
                        ? 'bg-[#A3E635] text-[#0A0A0A]'
                        : 'text-[#A1A1AA] hover:text-[#F8F7F4]'
                    )}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {/* Lista de torneios */}
            <div className="space-y-3">
              <p className="text-sm text-[#A1A1AA]">
                Exibindo <strong className="text-[#F8F7F4]">{Math.min(limiteVisivel, listaFiltrada.length)}</strong> de{' '}
                <strong className="text-[#F8F7F4]">{listaFiltrada.length}</strong> torneios filtrados.
              </p>

              <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
                {listaFiltrada.slice(0, limiteVisivel).map((item) => {
                  const pronto = isProntoParaSalvar(item);
                  return (
                    <article
                      key={item.external_key}
                      className={cn(
                        'flex flex-col justify-between gap-4 rounded-2xl border bg-[#18181B] p-5 transition-colors',
                        item.salvo
                          ? 'border-emerald-500/40'
                          : pronto
                            ? 'border-[#A3E635]/45'
                            : 'border-white/10'
                      )}
                    >
                      <div className="space-y-2.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="rounded-full border border-white/12 bg-white/5 px-2.5 py-0.5 font-mono text-xs text-[#A1A1AA]">
                              {item.external_key}
                            </span>
                            {item.esporte ? (
                              <span className="rounded-full border border-white/15 bg-white/8 px-2.5 py-0.5 text-xs font-semibold text-[#F8F7F4]">
                                {item.esporte}
                              </span>
                            ) : (
                              <span className="rounded-full border border-amber-400/40 bg-amber-500/15 px-2.5 py-0.5 text-xs font-semibold text-amber-200">
                                Definir esporte
                              </span>
                            )}
                            {item.prazo_inscricao_label && (
                              <span className="rounded-full border border-sky-400/30 bg-sky-500/12 px-2.5 py-0.5 text-xs font-medium text-sky-200">
                                Inscrições: {item.prazo_inscricao_label}
                              </span>
                            )}
                          </div>

                          {item.salvo ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-xs font-semibold text-emerald-300">
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              Salvo no Neon
                            </span>
                          ) : pronto ? (
                            <span className="rounded-full bg-[#A3E635]/15 px-2.5 py-0.5 text-xs font-semibold text-[#A3E635]">
                              Pronto para salvar
                            </span>
                          ) : (
                            <span className="rounded-full bg-white/8 px-2.5 py-0.5 text-xs font-medium text-[#A1A1AA]">
                              Sem datas
                            </span>
                          )}
                        </div>

                        <h2 className="text-lg font-bold leading-snug text-[#F8F7F4]">
                          {item.titulo}
                        </h2>

                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-sm text-[#A1A1AA]">
                          <span className="inline-flex items-center gap-1.5">
                            <MapPin className="h-4 w-4 text-[#A3E635]" />
                            {item.cidade || item.estado
                              ? `${item.cidade || 'A definir'}${item.estado ? ` - ${item.estado}` : ''}`
                              : 'A definir'}
                          </span>
                          <span className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold text-[#A3E635]">
                            <Calendar className="h-3.5 w-3.5 shrink-0 text-[#A3E635]" />
                            {item.data_fim || item.data_inicio ? (
                              <>
                                <span>Fim: {formatarDataBR(item.data_fim || item.data_inicio)}</span>
                                {item.data_estimada && (
                                  <span className="font-sans text-[10px] font-normal text-white/40">
                                    estimada
                                  </span>
                                )}
                              </>
                            ) : (
                              <span className="font-normal text-white/45">Fim: —</span>
                            )}
                          </span>
                        </div>

                        {item.erro && (
                          <p className="rounded-lg border border-red-400/30 bg-red-500/10 px-3 py-1.5 text-xs text-red-200">
                            {item.erro}
                          </p>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-3.5">
                        <a
                          href={item.link_inscricao}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 text-sm font-medium text-[#D4D4D8] transition-colors hover:text-[#A3E635]"
                        >
                          Ver na LetzPlay
                          <ExternalLink className="h-4 w-4" />
                        </a>

                        <Button
                          type="button"
                          variant={item.data_inicio ? 'outline' : 'lime'}
                          onClick={() => abrirModalDatas(item)}
                          className={cn(
                            'h-10 rounded-xl px-4 text-sm font-bold',
                            item.data_inicio
                              ? 'border-white/18 bg-white/6 text-[#F8F7F4] hover:bg-white/12'
                              : 'bg-[#A3E635] text-[#0A0A0A] hover:bg-[#84CC16]'
                          )}
                        >
                          <CalendarPlus className="h-4 w-4" />
                          {item.data_inicio ? 'Editar Datas' : 'Adicionar Datas'}
                        </Button>
                      </div>
                    </article>
                  );
                })}
              </div>

              {listaFiltrada.length > limiteVisivel && (
                <div className="flex flex-wrap justify-center gap-3 pt-4">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setLimiteVisivel((prev) => prev + 50)}
                    className="h-11 rounded-full border-white/15 bg-[#18181B] px-6 text-sm font-semibold text-[#F8F7F4] hover:bg-white/10"
                  >
                    Carregar mais 50 ({listaFiltrada.length - limiteVisivel} restantes)
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setLimiteVisivel(listaFiltrada.length)}
                    className="h-11 rounded-full border-white/15 bg-white/5 px-6 text-sm font-semibold text-[#A3E635] hover:bg-white/10"
                  >
                    Mostrar todos ({listaFiltrada.length})
                  </Button>
                </div>
              )}
            </div>
          </>
        )}
      </main>

      {/* Modal: Adicionar Datas */}
      {torneioModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="modal-datas-titulo"
        >
          <form
            onSubmit={handleAplicarModalNaLista}
            className="w-full max-w-lg space-y-5 rounded-3xl border border-white/15 bg-[#18181B] p-6 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="font-mono text-xs font-semibold uppercase tracking-wider text-[#A3E635]">
                  {torneioModal.external_key}
                </p>
                <h2
                  id="modal-datas-titulo"
                  className="mt-1 text-xl font-bold leading-snug text-[#F8F7F4]"
                >
                  {torneioModal.titulo}
                </h2>
                <a
                  href={torneioModal.link_inscricao}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-1.5 inline-flex items-center gap-1 text-sm font-medium text-[#A3E635] hover:underline"
                >
                  Abrir torneio na LetzPlay para conferir datas
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              </div>
              <button
                type="button"
                onClick={() => setEditandoKey(null)}
                aria-label="Fechar modal"
                className="rounded-lg p-1.5 text-[#A1A1AA] hover:bg-white/10 hover:text-[#F8F7F4] cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label htmlFor="modal-inicio" className="block text-sm font-medium text-[#D4D4D8]">
                  Data de Início *
                </label>
                <input
                  id="modal-inicio"
                  type="date"
                  required
                  value={modalInicio}
                  onChange={(e) => setModalInicio(e.target.value)}
                  className="h-12 w-full rounded-xl border border-white/15 bg-[#0A0A0A] px-3.5 text-base text-[#F8F7F4] focus:border-[#A3E635] focus:outline-none"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="modal-fim" className="block text-sm font-medium text-[#D4D4D8]">
                  Data de Fim
                </label>
                <input
                  id="modal-fim"
                  type="date"
                  value={modalFim}
                  onChange={(e) => setModalFim(e.target.value)}
                  className="h-12 w-full rounded-xl border border-white/15 bg-[#0A0A0A] px-3.5 text-base text-[#F8F7F4] focus:border-[#A3E635] focus:outline-none"
                />
              </div>

              <div className="space-y-1.5 sm:col-span-2">
                <label htmlFor="modal-esporte" className="block text-sm font-medium text-[#D4D4D8]">
                  Modalidade *
                </label>
                <div className="relative">
                  <select
                    id="modal-esporte"
                    required
                    value={modalEsporte}
                    onChange={(e) => setModalEsporte(e.target.value as Esporte | '')}
                    className="h-12 w-full appearance-none rounded-xl border border-white/15 bg-[#0A0A0A] pr-9 pl-3.5 text-base text-[#F8F7F4] focus:border-[#A3E635] focus:outline-none [&>option]:bg-[#18181B]"
                  >
                    <option value="">Selecione a modalidade...</option>
                    {ESPORTES_OPCOES.map((esp) => (
                      <option key={esp} value={esp}>
                        {esp}
                      </option>
                    ))}
                  </select>
                  <ChevronDown className="pointer-events-none absolute top-1/2 right-3 h-4 w-4 -translate-y-1/2 text-[#A3E635]" />
                </div>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="modal-cidade" className="block text-sm font-medium text-[#D4D4D8]">
                  Cidade
                </label>
                <input
                  id="modal-cidade"
                  type="text"
                  value={modalCidade}
                  onChange={(e) => setModalCidade(e.target.value)}
                  placeholder="Ex: São Paulo"
                  className="h-12 w-full rounded-xl border border-white/15 bg-[#0A0A0A] px-3.5 text-base text-[#F8F7F4] focus:border-[#A3E635] focus:outline-none"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="modal-uf" className="block text-sm font-medium text-[#D4D4D8]">
                  Estado (UF)
                </label>
                <div className="relative">
                  <select
                    id="modal-uf"
                    value={modalEstado}
                    onChange={(e) => setModalEstado(e.target.value)}
                    className="h-12 w-full appearance-none rounded-xl border border-white/15 bg-[#0A0A0A] pr-9 pl-3.5 text-base text-[#F8F7F4] focus:border-[#A3E635] focus:outline-none [&>option]:bg-[#18181B]"
                  >
                    <option value="">Selecionar UF...</option>
                    {ESTADOS_BRASIL.map((est) => (
                      <option key={est.uf} value={est.uf}>
                        {est.uf} — {est.nome}
                      </option>
                    ))}
                  </select>
                  <ChevronDown className="pointer-events-none absolute top-1/2 right-3 h-4 w-4 -translate-y-1/2 text-[#A3E635]" />
                </div>
              </div>
            </div>

            <div className="flex flex-col-reverse gap-2.5 border-t border-white/10 pt-4 sm:flex-row sm:justify-end">
              <Button
                type="submit"
                variant="outline"
                className="h-11 rounded-xl border-white/18 bg-white/5 px-5 text-sm font-semibold text-[#F8F7F4] hover:bg-white/12"
              >
                Aplicar à lista
              </Button>
              <Button
                type="button"
                variant="lime"
                disabled={salvandoModal}
                onClick={() => void handleSalvarModalAgora()}
                className="h-11 rounded-xl bg-[#A3E635] px-6 text-sm font-bold text-[#0A0A0A] hover:bg-[#84CC16]"
              >
                {salvandoModal ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Salvando...
                  </>
                ) : (
                  <>
                    <Save className="h-4 w-4" />
                    Salvar no Neon
                  </>
                )}
              </Button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
