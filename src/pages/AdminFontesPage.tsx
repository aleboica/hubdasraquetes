import { useCallback, useEffect, useMemo, useState, type ChangeEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Database,
  ExternalLink,
  FileSpreadsheet,
  KeyRound,
  Layers,
  Loader2,
  Plus,
  RefreshCw,
  Upload,
  Webhook,
} from 'lucide-react';
import { ESPORTES, type Esporte } from '@/lib/constants';
import { formatDateTimeSaoPauloBR, formatTimestampBR, getMinActiveDateSaoPauloISO } from '@/lib/torneios';
import { cn } from '@/lib/utils';
import { Navbar } from '@/components/Navbar';
import { EnvioRapidoTorneioModal } from '@/components/EnvioRapidoTorneioModal';
import {
  PENDING_PLATFORMS_CATALOG,
  checkExistingDedupeKeysInDb,
  importBatchTournamentsAdmin,
  loadSourcesStatusDashboard,
  parsePdfOrCsvCalendar,
  submitQuickTournament,
  type AdminSourcesDashboardData,
  type BatchPreviewItem,
  type SourceStatusRow,
} from '@/services/ingestion';

const ADMIN_TOKEN_SESSION_KEY = 'hub_raquetes_admin_sync_token';

const EXEMPLO_CALENDARIO_PDF_CSV = `14 a 16/03/2027 - 1ª Etapa Circuito Paulista SPBT Tour - Santos/SP - https://cbbtennis.com.br/torneios-2/
28 a 30/03/2027 - Etapa Campinas CBBT Beach Tennis - Campinas/SP - https://cbbtennis.com.br/torneios-2/
11 a 13/04/2027 - Open Brasil CBBT BT200 - São Paulo/SP - https://cbbtennis.com.br/torneios-2/`;

function renderIntegrationBadge(type: SourceStatusRow['integration_type']) {
  if (type === 'automatica') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/35 bg-emerald-500/12 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-emerald-300">
        Automática
      </span>
    );
  }
  if (type === 'url_pdf') {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-sky-400/35 bg-sky-500/12 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-sky-300">
        URL / PDF
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/35 bg-amber-500/12 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-amber-200">
      Formulário / Parceria
    </span>
  );
}

export default function AdminFontesPage() {
  const [dashboard, setDashboard] = useState<AdminSourcesDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [filtroTipo, setFiltroTipo] = useState<
    'todas' | 'prioridade_alta' | 'automatica' | 'url_pdf' | 'formulario_parceria'
  >('todas');

  // Modal de Envio Rápido 30s
  const [modalRapidoAberto, setModalRapidoAberto] = useState(false);
  const [plataformaModal, setPlataformaModal] = useState('BoraProPlay');

  // Importador em Lote PDF / CSV com Deduplicação (dedupe_key)
  const [painelLoteAberto, setPainelLoteAberto] = useState(false);
  const [lotePlataforma, setLotePlataforma] = useState('CBBT / SPBT Tour');
  const [loteSlug, setLoteSlug] = useState('cbbt_spbt');
  const [loteEsporte, setLoteEsporte] = useState<Esporte>('Beach Tennis');
  const [loteUrlPadrao, setLoteUrlPadrao] = useState('https://cbbtennis.com.br/torneios-2/');
  const [loteTexto, setLoteTexto] = useState('');
  const [previewItens, setPreviewItens] = useState<BatchPreviewItem[]>([]);
  const [analisandoLote, setAnalisandoLote] = useState(false);
  const [importandoLote, setImportandoLote] = useState(false);
  const [adminToken, setAdminToken] = useState(
    () => sessionStorage.getItem(ADMIN_TOKEN_SESSION_KEY) ?? ''
  );
  const [feedbackLote, setFeedbackLote] = useState<{
    tipo: 'ok' | 'erro';
    texto: string;
  } | null>(null);
  const [rodandoCron, setRodandoCron] = useState(false);
  const [cronMsg, setCronMsg] = useState<string | null>(null);

  const carregar = useCallback(async () => {
    setLoading(true);
    try {
      const data = await loadSourcesStatusDashboard();
      setDashboard(data);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  const ultimaAtualizacaoGlobal = useMemo(() => {
    const latestLog = dashboard?.logs[0]?.created_at;
    const latestSource = (dashboard?.sources ?? []).reduce<string>(
      (max, s) => (s.effectiveLastUpdate && s.effectiveLastUpdate > max ? s.effectiveLastUpdate : max),
      ''
    );
    const best =
      latestLog && latestSource
        ? latestLog > latestSource
          ? latestLog
          : latestSource
        : latestLog || latestSource;
    return best ? formatDateTimeSaoPauloBR(best) : null;
  }, [dashboard]);

  async function handleDispararDailySync() {
    const token =
      adminToken.trim() ||
      window.prompt('Informe o ADMIN_SYNC_TOKEN (ou CRON_SECRET) para executar /api/cron/daily-sync:')?.trim() ||
      '';
    if (!token) return;
    setAdminToken(token);
    sessionStorage.setItem(ADMIN_TOKEN_SESSION_KEY, token);
    setRodandoCron(true);
    setCronMsg(null);
    try {
      const res = await fetch('/api/cron/daily-sync', {
        method: 'POST',
        headers: { 'x-admin-token': token },
      });
      const json = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        total_inseridos?: number;
        total_atualizados?: number;
        total_duplicados_ignorados?: number;
        encerrados_automaticamente?: number;
        data_minima_vigente_d1?: string;
      };
      if (!res.ok || !json.ok) {
        setCronMsg(`Erro: ${json.error || 'Falha ao executar /api/cron/daily-sync.'}`);
        return;
      }
      setCronMsg(
        `Sync matinal concluído (D+1 >= ${json.data_minima_vigente_d1}): +${json.total_inseridos ?? 0} novos, ~${json.total_atualizados ?? 0} atualizados, =${json.total_duplicados_ignorados ?? 0} duplicatas ignoradas, -${json.encerrados_automaticamente ?? 0} expirados removidos.`
      );
      await carregar();
    } catch {
      setCronMsg('Endpoint /api/cron/daily-sync disponível no ambiente publicado na Vercel.');
    } finally {
      setRodandoCron(false);
    }
  }

  const fontesFiltradas = useMemo(() => {
    const all = dashboard?.sources ?? [];
    if (filtroTipo === 'todas') return all;
    if (filtroTipo === 'prioridade_alta') return all.filter((s) => s.priority === 'high');
    return all.filter((s) => s.integration_type === filtroTipo);
  }, [dashboard, filtroTipo]);

  function abrirAdicionarManual(src: SourceStatusRow) {
    setPlataformaModal(src.display_label);
    setModalRapidoAberto(true);
  }

  function abrirImportadorLote(src?: SourceStatusRow) {
    if (src) {
      setLotePlataforma(src.display_label);
      setLoteSlug(src.slug);
      if (src.sports[0] && ESPORTES.includes(src.sports[0] as Esporte)) {
        setLoteEsporte(src.sports[0] as Esporte);
      }
      if (src.official_url) {
        setLoteUrlPadrao(src.official_url);
      }
    }
    setPainelLoteAberto(true);
    setFeedbackLote(null);
    window.setTimeout(() => {
      document.getElementById('importador-pdf-csv')?.scrollIntoView({ behavior: 'smooth' });
    }, 60);
  }

  async function handleArquivoUpload(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    setLoteTexto(text);
  }

  async function handleGerarPreviaDedupe() {
    if (!loteTexto.trim()) {
      setFeedbackLote({
        tipo: 'erro',
        texto: 'Cole o texto copiado do PDF ou planilha CSV antes de analisar.',
      });
      return;
    }

    setAnalisandoLote(true);
    setFeedbackLote(null);
    try {
      const parsed = parsePdfOrCsvCalendar(loteTexto, {
        defaultPlatform: lotePlataforma,
        defaultSport: loteEsporte,
        defaultUrl: loteUrlPadrao,
      });

      if (parsed.length === 0) {
        setPreviewItens([]);
        setFeedbackLote({
          tipo: 'erro',
          texto:
            'Nenhuma etapa com data reconhecida foi encontrada. Inclua datas como DD/MM/AAAA ou DD a DD/MM/AAAA em cada linha.',
        });
        return;
      }

      const existingKeys = await checkExistingDedupeKeysInDb(
        parsed.map((item) => item.dedupeKey)
      );

      const enriched = parsed.map((item) => {
        const isDbDuplicate = existingKeys.has(item.dedupeKey);
        return {
          ...item,
          isDbDuplicate,
          selected: !item.isIntraDuplicate && !isDbDuplicate && !item.validationError,
        };
      });

      setPreviewItens(enriched);
    } finally {
      setAnalisandoLote(false);
    }
  }

  function toggleSelectPreview(id: string) {
    setPreviewItens((prev) =>
      prev.map((item) => (item.id === id ? { ...item, selected: !item.selected } : item))
    );
  }

  async function handleConfirmarImportacaoLote() {
    const selecionados = previewItens.filter((i) => i.selected && !i.validationError);
    if (selecionados.length === 0) {
      setFeedbackLote({
        tipo: 'erro',
        texto: 'Selecione ao menos 1 etapa nova (não duplicada) para importar.',
      });
      return;
    }

    setImportandoLote(true);
    setFeedbackLote(null);

    try {
      if (adminToken.trim()) {
        sessionStorage.setItem(ADMIN_TOKEN_SESSION_KEY, adminToken.trim());
        const res = await importBatchTournamentsAdmin({
          adminToken: adminToken.trim(),
          sourcePlatform: loteSlug,
          ingestionMethod: 'pdf_import',
          items: selecionados.map((s) => s.draft),
        });

        if (!res.ok) {
          setFeedbackLote({ tipo: 'erro', texto: res.error || 'Erro ao importar lote.' });
          return;
        }

        setFeedbackLote({
          tipo: 'ok',
          texto: `Importação concluída: ${res.inseridos} novas etapas publicadas, ${res.duplicados_pulados} duplicatas puladas via dedupe_key.`,
        });
      } else {
        // Fallback via endpoint de envio rápido item a item caso o token admin não seja informado
        let inseridos = 0;
        let duplicados = 0;
        for (const item of selecionados) {
          const r = await submitQuickTournament(item.draft);
          if (r.ok) {
            inseridos += r.inseridos ?? 0;
            duplicados += r.duplicados ?? 0;
          }
        }
        setFeedbackLote({
          tipo: 'ok',
          texto: `Lote enviado: ${inseridos} etapas publicadas (${duplicados} duplicatas ignoradas via dedupe_key).`,
        });
      }

      setPreviewItens([]);
      setLoteTexto('');
      await carregar();
    } finally {
      setImportandoLote(false);
    }
  }

  return (
    <div className="min-h-[100dvh] bg-[#F8F9FA] text-[#111111]">
      <Navbar
        totalTorneios={dashboard?.totalActiveTournaments ?? null}
        ultimaAtualizacao={ultimaAtualizacaoGlobal}
      />

      <main className="mx-auto max-w-7xl space-y-8 px-4 pt-28 pb-20 sm:px-6 lg:px-8">
        {/* Topo e navegação */}
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <Link
              to="/"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-600 hover:text-[#111111]"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Voltar ao calendário público
            </Link>
            <h1 className="mt-2 font-display text-3xl font-bold tracking-tight sm:text-4xl">
              Painel das 21 Fontes & Ingestão Híbrida
            </h1>
            <p className="mt-1 text-sm text-zinc-600">
              Regra global ativa: somente torneios a partir de <strong>amanhã ({getMinActiveDateSaoPauloISO()} · America/Sao_Paulo)</strong>. Cron automático diário às <strong>06:00 BRT</strong>.
              {ultimaAtualizacaoGlobal ? ` Última atualização: ${ultimaAtualizacaoGlobal}.` : ''}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => void handleDispararDailySync()}
              disabled={rodandoCron}
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-zinc-300 bg-white px-4 text-xs font-semibold text-[#111111] hover:bg-zinc-100 disabled:opacity-60 cursor-pointer"
            >
              {rodandoCron ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <RefreshCw className="h-3.5 w-3.5 text-[#65A30D]" />
              )}
              Rodar Cron D+1 Agora
            </button>
            <Link
              to="/sincronizar"
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-zinc-300 bg-white px-4 text-xs font-semibold text-[#111111] hover:bg-zinc-100"
            >
              <KeyRound className="h-3.5 w-3.5" />
              Painel Sync / Cron
            </Link>
            <button
              type="button"
              onClick={() => abrirImportadorLote()}
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-zinc-300 bg-white px-4 text-xs font-semibold text-[#111111] hover:bg-zinc-100 cursor-pointer"
            >
              <FileSpreadsheet className="h-3.5 w-3.5" />
              Importar PDF / CSV
            </button>
            <button
              type="button"
              onClick={() => {
                setPlataformaModal('BoraProPlay');
                setModalRapidoAberto(true);
              }}
              className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-[#111111] px-4 text-xs font-bold text-[#A3E635] hover:bg-zinc-800 cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              Envio Rápido (30s)
            </button>
          </div>
        </div>

        {cronMsg && (
          <div className="rounded-2xl border border-zinc-200 bg-white px-4 py-3 text-xs font-semibold text-[#111111] shadow-sm">
            {cronMsg}
          </div>
        )}

        {/* Métricas gerais */}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 sm:gap-4">
          <div className="rounded-2xl border border-white/10 bg-[#141417] p-4 text-[#F8F7F4]">
            <span className="font-mono text-[11px] uppercase text-[#A1A1AA]">Fontes Mapeadas</span>
            <p className="mt-1 font-display text-2xl font-bold text-[#A3E635]">
              {dashboard?.sources.length ?? 21}
            </p>
            <span className="text-xs text-[#A1A1AA]">8 auto + 13 híbridas</span>
          </div>
          <div className="rounded-2xl border border-white/10 bg-[#141417] p-4 text-[#F8F7F4]">
            <span className="font-mono text-[11px] uppercase text-[#A1A1AA]">Torneios Ativos</span>
            <p className="mt-1 font-display text-2xl font-bold">
              {loading ? '--' : dashboard?.totalActiveTournaments ?? 0}
            </p>
            <span className="text-xs text-[#A1A1AA]">Deduplicados no Neon</span>
          </div>
          <div className="rounded-2xl border border-white/10 bg-[#141417] p-4 text-[#F8F7F4]">
            <span className="font-mono text-[11px] uppercase text-[#A1A1AA]">Prioridade Alta</span>
            <p className="mt-1 font-display text-2xl font-bold text-amber-300">
              {PENDING_PLATFORMS_CATALOG.filter((p) => p.priority === 'high').length}
            </p>
            <span className="text-xs text-[#A1A1AA]">Apps & calendários PDF</span>
          </div>
          <div className="rounded-2xl border border-white/10 bg-[#141417] p-4 text-[#F8F7F4]">
            <span className="font-mono text-[11px] uppercase text-[#A1A1AA]">Em Revisão</span>
            <p className="mt-1 font-display text-2xl font-bold">
              {loading ? '--' : dashboard?.totalPendingReview ?? 0}
            </p>
            <span className="text-xs text-[#A1A1AA]">Envios colaborativos</span>
          </div>
        </div>

        {/* Importador em Lote PDF / CSV com Deduplicação (CBBT, SPBT Tour, parceiros) */}
        {painelLoteAberto && (
          <section
            id="importador-pdf-csv"
            className="rounded-3xl border border-white/12 bg-[#141417] p-5 text-[#F8F7F4] shadow-xl sm:p-6"
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[#A3E635]">
                  Importador de Calendário PDF / CSV · Deduplicação Automática
                </span>
                <h2 className="mt-1 text-xl font-bold">
                  Importar etapas em lote ({lotePlataforma})
                </h2>
                <p className="mt-1 text-xs text-[#A1A1AA]">
                  Cole o texto copiado de um PDF oficial (ex.: CBBT / SPBT Tour) ou carregue uma planilha CSV. O sistema calcula a{' '}
                  <code>dedupe_key</code> e pula etapas que já entraram por outra fonte.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPainelLoteAberto(false)}
                className="rounded-xl border border-white/15 px-3 py-1.5 text-xs text-[#D4D4D8] hover:bg-white/10 cursor-pointer"
              >
                Fechar
              </button>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-4">
              <div>
                <label className="block text-xs font-semibold text-[#D4D4D8]">
                  Fonte / Circuito
                </label>
                <select
                  value={loteSlug}
                  onChange={(e) => {
                    const slug = e.target.value;
                    setLoteSlug(slug);
                    const found = dashboard?.sources.find((s) => s.slug === slug);
                    if (found) {
                      setLotePlataforma(found.display_label);
                      if (found.official_url) setLoteUrlPadrao(found.official_url);
                    }
                  }}
                  className="mt-1 h-10 w-full rounded-xl border border-white/15 bg-[#0A0A0A] px-3 text-xs text-[#F8F7F4] [&>option]:bg-[#141417]"
                >
                  {(dashboard?.sources ?? []).map((s) => (
                    <option key={s.slug} value={s.slug}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#D4D4D8]">
                  Esporte padrão
                </label>
                <select
                  value={loteEsporte}
                  onChange={(e) => setLoteEsporte(e.target.value as Esporte)}
                  className="mt-1 h-10 w-full rounded-xl border border-white/15 bg-[#0A0A0A] px-3 text-xs text-[#F8F7F4] [&>option]:bg-[#141417]"
                >
                  {ESPORTES.map((esp) => (
                    <option key={esp} value={esp}>
                      {esp}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#D4D4D8]">
                  Link padrão (se a linha não tiver URL)
                </label>
                <input
                  type="url"
                  value={loteUrlPadrao}
                  onChange={(e) => setLoteUrlPadrao(e.target.value)}
                  className="mt-1 h-10 w-full rounded-xl border border-white/15 bg-[#0A0A0A] px-3 text-xs text-[#F8F7F4]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#D4D4D8]">
                  Token Admin (opcional p/ status verified)
                </label>
                <input
                  type="password"
                  value={adminToken}
                  onChange={(e) => setAdminToken(e.target.value)}
                  placeholder="ADMIN_SYNC_TOKEN"
                  className="mt-1 h-10 w-full rounded-xl border border-white/15 bg-[#0A0A0A] px-3 text-xs text-[#F8F7F4]"
                />
              </div>
            </div>

            <div className="mt-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="text-xs font-semibold text-[#D4D4D8]">
                  Texto do PDF ou conteúdo CSV
                </label>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setLoteTexto(EXEMPLO_CALENDARIO_PDF_CSV)}
                    className="text-xs font-semibold text-[#A3E635] hover:underline cursor-pointer"
                  >
                    Carregar exemplo CBBT/SPBT
                  </button>
                  <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-2.5 py-1 text-xs font-semibold text-[#F8F7F4] hover:bg-white/10">
                    <Upload className="h-3.5 w-3.5 text-[#A3E635]" />
                    Arquivo .csv / .txt
                    <input
                      type="file"
                      accept=".csv,.txt,.tsv"
                      onChange={(e) => void handleArquivoUpload(e)}
                      className="hidden"
                    />
                  </label>
                </div>
              </div>
              <textarea
                rows={5}
                value={loteTexto}
                onChange={(e) => setLoteTexto(e.target.value)}
                placeholder="Cole aqui as linhas copiadas do PDF de calendário (ex.: 14 a 16/03/2027 - Etapa Santos - Santos/SP) ou CSV com colunas titulo;esporte;data_inicio;cidade;estado;link_inscricao"
                className="mt-1.5 w-full rounded-2xl border border-white/15 bg-[#0A0A0A] p-3.5 font-mono text-xs text-[#F8F7F4] placeholder:text-white/35 focus:border-[#A3E635] focus:outline-none"
              />
            </div>

            {feedbackLote && (
              <div
                className={cn(
                  'mt-3 flex items-center gap-2 rounded-xl border px-3.5 py-2.5 text-xs font-medium',
                  feedbackLote.tipo === 'ok'
                    ? 'border-emerald-400/40 bg-emerald-500/15 text-emerald-200'
                    : 'border-red-400/40 bg-red-500/15 text-red-200'
                )}
              >
                {feedbackLote.tipo === 'ok' ? (
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-[#A3E635]" />
                ) : (
                  <AlertCircle className="h-4 w-4 shrink-0" />
                )}
                <span>{feedbackLote.texto}</span>
              </div>
            )}

            <div className="mt-3 flex flex-wrap justify-end gap-2">
              <button
                type="button"
                onClick={() => void handleGerarPreviaDedupe()}
                disabled={analisandoLote}
                className="inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-[#A3E635] px-5 text-xs font-bold text-[#0A0A0A] hover:bg-[#84CC16] cursor-pointer"
              >
                {analisandoLote ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Layers className="h-4 w-4" />
                )}
                Analisar e checar duplicatas
              </button>
            </div>

            {previewItens.length > 0 && (
              <div className="mt-5 space-y-3 border-t border-white/10 pt-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-[#E4E4E7]">
                    Prévia: {previewItens.length} etapas identificadas (
                    {previewItens.filter((i) => i.selected).length} selecionadas para importar,{' '}
                    {previewItens.filter((i) => i.isDbDuplicate || i.isIntraDuplicate).length}{' '}
                    duplicatas detectadas)
                  </p>
                  <button
                    type="button"
                    onClick={() => void handleConfirmarImportacaoLote()}
                    disabled={importandoLote}
                    className="inline-flex min-h-[40px] items-center gap-2 rounded-xl bg-[#A3E635] px-4 text-xs font-bold text-[#0A0A0A] hover:bg-[#84CC16] cursor-pointer"
                  >
                    {importandoLote && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                    Importar selecionadas
                  </button>
                </div>

                <div className="max-h-72 overflow-auto rounded-2xl border border-white/10 bg-[#0A0A0A]">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-white/10 bg-white/5 font-mono text-[11px] uppercase text-[#A1A1AA]">
                      <tr>
                        <th className="p-2.5">Importar</th>
                        <th className="p-2.5">Data</th>
                        <th className="p-2.5">Torneio</th>
                        <th className="p-2.5">Cidade/UF</th>
                        <th className="p-2.5">Status Dedupe</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/10">
                      {previewItens.map((item) => {
                        const isDup = item.isDbDuplicate || item.isIntraDuplicate;
                        return (
                          <tr key={item.id} className={cn(isDup && 'opacity-60')}>
                            <td className="p-2.5">
                              <input
                                type="checkbox"
                                checked={item.selected}
                                disabled={Boolean(item.validationError)}
                                onChange={() => toggleSelectPreview(item.id)}
                                className="h-4 w-4 accent-[#A3E635]"
                              />
                            </td>
                            <td className="p-2.5 font-mono whitespace-nowrap">
                              {item.draft.data_inicio}
                            </td>
                            <td className="p-2.5 font-semibold">{item.draft.titulo}</td>
                            <td className="p-2.5 whitespace-nowrap">
                              {item.draft.cidade}/{item.draft.estado}
                            </td>
                            <td className="p-2.5">
                              {item.isDbDuplicate ? (
                                <span className="rounded-full bg-amber-500/20 px-2 py-0.5 text-[11px] font-semibold text-amber-200">
                                  Já existe no banco
                                </span>
                              ) : item.isIntraDuplicate ? (
                                <span className="rounded-full bg-amber-500/20 px-2 py-0.5 text-[11px] font-semibold text-amber-200">
                                  Duplicado no arquivo
                                </span>
                              ) : (
                                <span className="rounded-full bg-emerald-500/20 px-2 py-0.5 text-[11px] font-semibold text-emerald-300">
                                  Novo
                                </span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </section>
        )}

        {/* Filtros da lista das 21 fontes */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-1.5 rounded-xl border border-zinc-200 bg-white p-1">
            {[
              { id: 'todas', label: `Todas (${dashboard?.sources.length ?? 21})` },
              { id: 'prioridade_alta', label: 'Prioridade Alta' },
              { id: 'automatica', label: 'Automáticas' },
              { id: 'url_pdf', label: 'URL / PDF' },
              { id: 'formulario_parceria', label: 'Formulário / Parceria' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFiltroTipo(tab.id as typeof filtroTipo)}
                className={cn(
                  'rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer',
                  filtroTipo === tab.id
                    ? 'bg-[#111111] text-[#A3E635]'
                    : 'text-zinc-600 hover:text-[#111111]'
                )}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => void carregar()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-300 bg-white px-3.5 py-2 text-xs font-semibold text-[#111111] hover:bg-zinc-100 cursor-pointer"
          >
            <RefreshCw className={cn('h-3.5 w-3.5', loading && 'animate-spin')} />
            Atualizar contagens
          </button>
        </div>

        {/* Grade das 21 Fontes */}
        {loading ? (
          <div className="flex items-center justify-center py-16">
            <Loader2 className="h-7 w-7 animate-spin text-[#111111]" />
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {fontesFiltradas.map((src) => (
              <article
                key={src.slug}
                className="flex flex-col justify-between rounded-2xl border border-white/10 bg-[#141417] p-5 text-[#F8F7F4] shadow-md"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="font-display text-base font-bold">{src.name}</h3>
                        {src.priority === 'high' && (
                          <span className="rounded-md bg-[#A3E635]/15 px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-[#A3E635]">
                            Prioridade Alta
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 font-mono text-[11px] text-[#71717A]">
                        slug: {src.slug}
                      </p>
                    </div>
                    {renderIntegrationBadge(src.integration_type)}
                  </div>

                  {src.notes && (
                    <p className="mt-2.5 text-xs leading-relaxed text-[#A1A1AA]">{src.notes}</p>
                  )}

                  <div className="mt-3 flex flex-wrap gap-1.5">
                    {src.sports.map((esp) => (
                      <span
                        key={esp}
                        className="rounded-md border border-white/10 bg-[#0A0A0A] px-2 py-0.5 text-[11px] text-[#D4D4D8]"
                      >
                        {esp}
                      </span>
                    ))}
                  </div>

                  <div className="mt-4 grid grid-cols-2 gap-2 rounded-xl border border-white/10 bg-[#0A0A0A]/80 p-3 text-xs">
                    <div>
                      <span className="block font-mono text-[10px] uppercase text-[#71717A]">
                        Torneios ativos
                      </span>
                      <strong className="mt-0.5 block font-display text-lg font-bold text-[#A3E635]">
                        {src.activeCount}
                      </strong>
                    </div>
                    <div>
                      <span className="block font-mono text-[10px] uppercase text-[#71717A]">
                        Última atualização
                      </span>
                      <strong className="mt-0.5 block text-xs font-semibold text-[#E4E4E7]">
                        {src.effectiveLastUpdate
                          ? formatTimestampBR(src.effectiveLastUpdate)
                          : 'Aguardando lote'}
                      </strong>
                    </div>
                  </div>
                </div>

                <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-white/10 pt-3.5">
                  <button
                    type="button"
                    onClick={() =>
                      src.default_method === 'pdf_import'
                        ? abrirImportadorLote(src)
                        : abrirAdicionarManual(src)
                    }
                    className="inline-flex min-h-[38px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#A3E635] px-3 text-xs font-bold text-[#0A0A0A] hover:bg-[#84CC16] cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Importar lote / Adicionar
                  </button>

                  {src.default_method !== 'pdf_import' && (
                    <button
                      type="button"
                      onClick={() => abrirImportadorLote(src)}
                      title="Importar lote CSV/PDF para esta fonte"
                      className="inline-flex min-h-[38px] items-center justify-center rounded-xl border border-white/15 bg-white/5 px-2.5 text-xs font-semibold text-[#D4D4D8] hover:bg-white/12 cursor-pointer"
                    >
                      <FileSpreadsheet className="h-3.5 w-3.5" />
                    </button>
                  )}

                  {src.official_url && (
                    <a
                      href={src.official_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      title={`Abrir ${src.name}`}
                      className="inline-flex min-h-[38px] items-center justify-center rounded-xl border border-white/15 bg-white/5 px-2.5 text-xs text-[#D4D4D8] hover:text-[#A3E635]"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  )}
                </div>
              </article>
            ))}
          </div>
        )}

        {/* Documentação rápida dos Conectores / Webhooks de Parceiros + Logs */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <section className="rounded-2xl border border-zinc-200 bg-white p-5 lg:col-span-5">
            <div className="flex items-center gap-2 text-[#111111]">
              <Webhook className="h-5 w-5 text-[#65A30D]" />
              <h2 className="font-display text-lg font-bold">
                Webhooks / Feeds de Parceiros
              </h2>
            </div>
            <p className="mt-1.5 text-xs leading-relaxed text-zinc-600">
              Endpoints prontos com autenticação por token (<code>INGEST_PARTNER_TOKEN</code> ou{' '}
              <code>INGEST_TOKEN_[PLATFORM]</code>) para receber feeds oficiais sem alterar o backend:
            </p>
            <ul className="mt-3 space-y-1.5 font-mono text-xs text-zinc-800">
              <li className="rounded-lg bg-zinc-100 px-3 py-1.5">POST /api/ingest/ticket_sports</li>
              <li className="rounded-lg bg-zinc-100 px-3 py-1.5">POST /api/ingest/sportscore</li>
              <li className="rounded-lg bg-zinc-100 px-3 py-1.5">POST /api/ingest/boraproplay</li>
              <li className="rounded-lg bg-zinc-100 px-3 py-1.5">POST /api/ingest/gripo</li>
              <li className="rounded-lg bg-zinc-100 px-3 py-1.5">POST /api/ingest/cbbt_spbt</li>
            </ul>
          </section>

          <section className="rounded-2xl border border-zinc-200 bg-white p-5 lg:col-span-7">
            <div className="flex items-center gap-2 text-[#111111]">
              <Database className="h-5 w-5 text-[#65A30D]" />
              <h2 className="font-display text-lg font-bold">
                Últimos Registros de Ingestão (ingestion_logs)
              </h2>
            </div>
            {(dashboard?.logs.length ?? 0) === 0 ? (
              <p className="mt-3 text-xs text-zinc-500">
                Nenhum log registrado em <code>ingestion_logs</code> ainda. Os próximos envios rápidos, importações PDF/CSV e sincronizações aparecerão aqui.
              </p>
            ) : (
              <div className="mt-3 max-h-56 overflow-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-zinc-200 font-mono text-[11px] uppercase text-zinc-500">
                    <tr>
                      <th className="py-2 pr-3">Fonte</th>
                      <th className="py-2 pr-3">Método</th>
                      <th className="py-2 pr-3">Novos / Atualiz. / Dedupe</th>
                      <th className="py-2">Data</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-100">
                    {dashboard?.logs.map((log) => (
                      <tr key={log.id}>
                        <td className="py-2 pr-3 font-semibold">{log.source_platform}</td>
                        <td className="py-2 pr-3 font-mono text-[11px] text-zinc-600">
                          {log.ingestion_method}
                        </td>
                        <td className="py-2 pr-3 font-mono">
                          +{log.inserted_count} / ~{log.updated_count} / ={log.skipped_duplicates}
                        </td>
                        <td className="py-2 text-zinc-500">
                          {formatTimestampBR(log.created_at)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      </main>

      <EnvioRapidoTorneioModal
        aberto={modalRapidoAberto}
        onFechar={() => setModalRapidoAberto(false)}
        plataformaInicial={plataformaModal}
        onSucesso={() => void carregar()}
      />
    </div>
  );
}
