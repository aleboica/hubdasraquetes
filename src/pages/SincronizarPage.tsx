import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowLeft,
  CheckCircle2,
  ChevronDown,
  Download,
  FileSpreadsheet,
  KeyRound,
  Inbox,
  Link2,
  Loader2,
  LogOut,
  RefreshCw,
  Upload,
} from 'lucide-react';
import { ESPORTES, ESTADOS_BRASIL, type Esporte } from '@/lib/constants';
import { detectarPlataformaPorUrl } from '@/lib/torneios';
import { Navbar } from '@/components/Navbar';
import { Button } from '@/components/ui/button';
import { FilaAprovacao } from '@/components/FilaAprovacao';

const SESSION_KEY = 'hub_raquetes_admin_sync_token';

const ESPORTES_SELECAO_MANUAL: readonly Esporte[] = [
  'Tênis',
  'Beach Tennis',
  'Pickleball',
];

const ESPORTES_OPCOES_SELECT: readonly Esporte[] = [
  'Tênis',
  'Beach Tennis',
  'Pickleball',
  'Padel',
];

const CSV_MODELO = `titulo;esporte;data_inicio;data_fim;cidade;estado;local_nome;categorias;valor_inscricao;link_inscricao
Open de Tênis Clube Pinheiros;Tênis;2027-02-14;2027-02-16;São Paulo;SP;Clube Pinheiros;1ª Classe,2ª Classe,3ª Classe,Open;R$ 180,00;https://letzplay.me/exemplo/open-tenis-pinheiros
Open Arena Vila Leopoldina;Beach Tennis;2027-02-21;2027-02-22;São Paulo;SP;Arena Beach Vila Leopoldina;Iniciante,D,C,B,Open;R$ 160,00;https://letzplay.me/exemplo/open-vila-leopoldina
Etapa Paulista de Pickleball;Pickleball;2027-03-07;2027-03-08;Campinas;SP;Arena Campinas;Iniciante,Intermediário,Open;R$ 140,00;https://letzplay.me/exemplo/etapa-pickleball
Copa Outono de Padel;Padel;2027-03-14;2027-03-15;Curitiba;PR;Padel Club Batel;4ª,3ª,2ª,Open;R$ 180,00;https://oticketplay.com.br/exemplo/copa-padel`;

interface SyncLogRow {
  id: string;
  fonte: string;
  executado_em: string;
  encontrados: number;
  inseridos: number;
  atualizados: number;
  encerrados: number;
  status: string;
  detalhes: string | null;
}

interface SyncStatusData {
  logs: SyncLogRow[];
  porPlataforma: { plataforma_origem: string; total: number }[];
  porEsporte: { esporte: string; total: number }[];
  totais: { publicados: number; encerrados: number };
  pendentes: number;
}

export default function SincronizarPage() {
  const [token, setToken] = useState<string>(() => sessionStorage.getItem(SESSION_KEY) ?? '');
  const [tokenInput, setTokenInput] = useState('');
  const [autenticado, setAutenticado] = useState(false);
  const [authErro, setAuthErro] = useState<string | null>(null);
  const [authCarregando, setAuthCarregando] = useState(false);

  const [aba, setAba] = useState<'aprovacao' | 'link' | 'csv' | 'logs'>('aprovacao');
  const [pendentesCount, setPendentesCount] = useState(0);
  const [statusData, setStatusData] = useState<SyncStatusData | null>(null);

  // Estado: Importar por Link
  const [urlInput, setUrlInput] = useState('');
  const [lendoUrl, setLendoUrl] = useState(false);
  const [avisoPreview, setAvisoPreview] = useState<string | null>(null);
  const [titulo, setTitulo] = useState('');
  const [esporte, setEsporte] = useState<Esporte | ''>('');
  const [esportePendenteSelecao, setEsportePendenteSelecao] = useState(false);
  const [dataInicio, setDataInicio] = useState('');
  const [dataFim, setDataFim] = useState('');
  const [cidade, setCidade] = useState('São Paulo');
  const [estado, setEstado] = useState('SP');
  const [localNome, setLocalNome] = useState('');
  const [categoriasTexto, setCategoriasTexto] = useState('Iniciante, D, C, B, Open');
  const [valorInscricao, setValorInscricao] = useState('');
  const [premiacao, setPremiacao] = useState('');
  const [descricao, setDescricao] = useState('');
  const [imagemUrl, setImagemUrl] = useState('');
  const [salvandoUm, setSalvandoUm] = useState(false);

  // Estado: CSV em lote
  const [csvTexto, setCsvTexto] = useState('');
  const [importandoCsv, setImportandoCsv] = useState(false);

  // Estado: Sync sob demanda
  const [sincronizando, setSincronizando] = useState(false);

  // Feedback global
  const [feedback, setFeedback] = useState<{ tipo: 'ok' | 'erro'; texto: string } | null>(null);

  const carregarStatus = useCallback(async (activeToken: string) => {
    setAuthCarregando(true);
    setAuthErro(null);
    try {
      const res = await fetch('/api/importar-torneio', {
        headers: { 'x-admin-token': activeToken },
      });
      const json = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
      } & Partial<SyncStatusData>;

      if (!res.ok || !json.ok) {
        setAutenticado(false);
        sessionStorage.removeItem(SESSION_KEY);
        setAuthErro(
          json.error ||
            'Não foi possível validar o token. Confira se ADMIN_SYNC_TOKEN e DATABASE_URL estão configurados na Vercel.'
        );
        return;
      }

      sessionStorage.setItem(SESSION_KEY, activeToken);
      setToken(activeToken);
      setAutenticado(true);
      setStatusData({
        logs: json.logs ?? [],
        porPlataforma: json.porPlataforma ?? [],
        porEsporte: json.porEsporte ?? [],
        totais: json.totais ?? { publicados: 0, encerrados: 0 },
        pendentes: json.pendentes ?? 0,
      });
      setPendentesCount(json.pendentes ?? 0);
    } catch {
      setAutenticado(false);
      setAuthErro(
        'API /api/importar-torneio indisponível neste ambiente. Use este painel no domínio publicado na Vercel.'
      );
    } finally {
      setAuthCarregando(false);
    }
  }, []);

  useEffect(() => {
    if (token) {
      void carregarStatus(token);
    }
  }, [token, carregarStatus]);

  function handleLoginSubmit(e: FormEvent) {
    e.preventDefault();
    const cleaned = tokenInput.trim();
    if (!cleaned) return;
    void carregarStatus(cleaned);
  }

  function handleLogout() {
    sessionStorage.removeItem(SESSION_KEY);
    setToken('');
    setTokenInput('');
    setAutenticado(false);
    setStatusData(null);
    setPendentesCount(0);
  }

  async function handleLerLink() {
    if (!urlInput.trim()) return;
    setLendoUrl(true);
    setFeedback(null);
    setAvisoPreview(null);
    try {
      const res = await fetch('/api/importar-torneio', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-admin-token': token,
        },
        body: JSON.stringify({ action: 'preview_url', url: urlInput.trim() }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        preview?: {
          aviso?: string;
          esporte_identificado?: boolean;
          titulo?: string;
          esporte?: Esporte | null;
          data_inicio?: string;
          data_fim?: string;
          cidade?: string;
          estado?: string;
          local_nome?: string;
          categorias?: string[];
          valor_inscricao?: string | null;
          premiacao?: string | null;
          descricao?: string | null;
          imagem_url?: string | null;
        };
      };

      if (!res.ok || !json.ok || !json.preview) {
        setFeedback({ tipo: 'erro', texto: json.error || 'Não foi possível ler este link.' });
        return;
      }

      const p = json.preview;
      if (p.aviso) setAvisoPreview(p.aviso);
      if (p.titulo) setTitulo(p.titulo);
      if (p.esporte && ESPORTES.includes(p.esporte)) {
        setEsporte(p.esporte);
        setEsportePendenteSelecao(false);
      } else {
        setEsporte('');
        setEsportePendenteSelecao(true);
      }
      if (p.data_inicio) setDataInicio(p.data_inicio);
      if (p.data_fim) setDataFim(p.data_fim);
      if (p.cidade) setCidade(p.cidade);
      if (p.estado) setEstado(p.estado);
      if (p.local_nome) setLocalNome(p.local_nome);
      if (p.categorias && p.categorias.length > 0) setCategoriasTexto(p.categorias.join(', '));
      if (p.valor_inscricao) setValorInscricao(p.valor_inscricao);
      if (p.premiacao) setPremiacao(p.premiacao);
      if (p.descricao) setDescricao(p.descricao);
      if (p.imagem_url) setImagemUrl(p.imagem_url);
    } catch {
      setFeedback({ tipo: 'erro', texto: 'Erro de conexão ao consultar prévia do link.' });
    } finally {
      setLendoUrl(false);
    }
  }

  async function handleSalvarUm(e: FormEvent) {
    e.preventDefault();
    if (!esporte) {
      setEsportePendenteSelecao(true);
      setFeedback({
        tipo: 'erro',
        texto:
          'Selecione a modalidade do torneio (Tênis, Beach Tennis ou Pickleball) antes de publicar.',
      });
      return;
    }
    setSalvandoUm(true);
    setFeedback(null);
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
            titulo,
            esporte,
            data_inicio: dataInicio,
            data_fim: dataFim || dataInicio,
            cidade,
            estado,
            local_nome: localNome,
            categorias: categoriasTexto,
            valor_inscricao: valorInscricao,
            premiacao,
            descricao,
            imagem_url: imagemUrl,
            link_inscricao: urlInput.trim(),
          },
        }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        inseridos?: number;
        atualizados?: number;
      };
      if (!res.ok || !json.ok) {
        setFeedback({ tipo: 'erro', texto: json.error || 'Erro ao publicar torneio.' });
        return;
      }

      setFeedback({
        tipo: 'ok',
        texto:
          (json.inseridos ?? 0) > 0
            ? 'Torneio publicado no calendário nacional com sucesso.'
            : 'Torneio existente atualizado com sucesso (sem duplicidade).',
      });
      setUrlInput('');
      setTitulo('');
      setEsporte('');
      setEsportePendenteSelecao(false);
      setLocalNome('');
      setValorInscricao('');
      setPremiacao('');
      setDescricao('');
      setImagemUrl('');
      setAvisoPreview(null);
      void carregarStatus(token);
    } catch {
      setFeedback({ tipo: 'erro', texto: 'Falha de rede ao salvar torneio.' });
    } finally {
      setSalvandoUm(false);
    }
  }

  async function handleImportarCsv(e: FormEvent) {
    e.preventDefault();
    if (!csvTexto.trim()) return;
    setImportandoCsv(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/importar-torneio', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-admin-token': token,
        },
        body: JSON.stringify({ action: 'upsert_csv', csv: csvTexto }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        inseridos?: number;
        atualizados?: number;
        ignorados?: number;
        ignorados_sem_esporte?: number;
      };
      if (!res.ok || !json.ok) {
        setFeedback({ tipo: 'erro', texto: json.error || 'Erro ao importar planilha CSV.' });
        return;
      }

      const detalheIgnorados =
        (json.ignorados ?? 0) > 0
          ? `, ${json.ignorados} linhas ignoradas${
              (json.ignorados_sem_esporte ?? 0) > 0
                ? ` (${json.ignorados_sem_esporte} sem modalidade identificada — preencha a coluna esporte)`
                : ''
            }`
          : '';
      setFeedback({
        tipo: 'ok',
        texto: `Importação concluída: ${json.inseridos ?? 0} novos, ${json.atualizados ?? 0} atualizados${detalheIgnorados}.`,
      });
      setCsvTexto('');
      void carregarStatus(token);
    } catch {
      setFeedback({ tipo: 'erro', texto: 'Falha de rede ao importar CSV.' });
    } finally {
      setImportandoCsv(false);
    }
  }

  async function handleRodarSyncAgora() {
    setSincronizando(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/importar-torneio', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-admin-token': token,
        },
        body: JSON.stringify({ action: 'run_sync' }),
      });
      const json = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        total_encontrados?: number;
        total_inseridos?: number;
        total_atualizados?: number;
        encerrados_automaticamente?: number;
      };
      if (!res.ok || !json.ok) {
        setFeedback({ tipo: 'erro', texto: json.error || 'Erro ao executar sincronização.' });
        return;
      }

      setFeedback({
        tipo: 'ok',
        texto: `Sincronização finalizada: ${json.total_encontrados ?? 0} encontrados, ${json.total_inseridos ?? 0} novos, ${json.total_atualizados ?? 0} atualizados, ${json.encerrados_automaticamente ?? 0} encerrados automaticamente.`,
      });
      void carregarStatus(token);
    } catch {
      setFeedback({ tipo: 'erro', texto: 'Erro de rede ao disparar sincronização.' });
    } finally {
      setSincronizando(false);
    }
  }

  function baixarModeloCsv() {
    const blob = new Blob(['\uFEFF' + CSV_MODELO], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'modelo-torneios-hub-das-raquetes.csv';
    a.click();
    URL.revokeObjectURL(url);
  }

  const plataformaDetectada = urlInput.trim() ? detectarPlataformaPorUrl(urlInput.trim()) : null;

  return (
    <div className="min-h-[100dvh] bg-[#0A0A0A] pt-16 pb-16 text-[#F8F7F4]">
      <Navbar totalTorneios={statusData?.totais.publicados ?? null} />

      <main className="mx-auto max-w-5xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <Link
              to="/"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#A1A1AA] transition-colors hover:text-[#A3E635]"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Voltar ao calendário público
            </Link>
            <h1 className="mt-2 text-2xl font-bold tracking-tight text-[#F8F7F4] sm:text-3xl">
              Central de Sincronização de Torneios
            </h1>
            <p className="mt-1 text-sm text-[#A1A1AA]">
              Sincronize fontes públicas automaticamente, importe qualquer etapa por link ou suba
              planilhas em lote direto no Neon.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Link
              to="/admin/fontes"
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-[#A3E635]/40 bg-[#A3E635]/12 px-3 text-xs font-semibold text-[#A3E635] hover:bg-[#A3E635]/20"
            >
              Painel das 21 Fontes
            </Link>
            {autenticado && (
              <button
                type="button"
                onClick={handleLogout}
                className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-white/12 bg-[#18181B] px-3 text-xs font-semibold text-[#A1A1AA] hover:text-[#F8F7F4] cursor-pointer"
              >
                <LogOut className="h-3.5 w-3.5" />
                Sair
              </button>
            )}
          </div>
        </div>

        {!autenticado ? (
          <form
            onSubmit={handleLoginSubmit}
            className="mx-auto max-w-md space-y-4 rounded-3xl border border-white/12 bg-[#18181B] p-6 sm:p-8"
          >
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl border border-[#A3E635]/30 bg-[#A3E635]/10 text-[#A3E635]">
              <KeyRound className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-[#F8F7F4]">Acesso administrativo</h2>
              <p className="mt-1 text-xs leading-relaxed text-[#A1A1AA]">
                Informe o valor configurado em <code className="text-[#F8F7F4]">ADMIN_SYNC_TOKEN</code>{' '}
                nas variáveis de ambiente da Vercel.
              </p>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="admin-token" className="block text-xs font-medium text-[#A1A1AA]">
                Token de acesso
              </label>
              <input
                id="admin-token"
                type="password"
                required
                value={tokenInput}
                onChange={(e) => setTokenInput(e.target.value)}
                placeholder="Cole seu ADMIN_SYNC_TOKEN"
                className="h-12 w-full rounded-xl border border-white/12 bg-[#0A0A0A] px-4 text-base text-[#F8F7F4] focus:border-[#A3E635] focus:outline-none sm:text-sm"
              />
            </div>

            {authErro && (
              <p className="rounded-xl border border-red-400/35 bg-red-500/15 px-3.5 py-2.5 text-xs text-red-200">
                {authErro}
              </p>
            )}

            <Button
              type="submit"
              variant="lime"
              disabled={authCarregando}
              className="h-11 w-full rounded-xl bg-[#A3E635] font-bold text-[#0A0A0A] hover:bg-[#84CC16]"
            >
              {authCarregando ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Validando...
                </>
              ) : (
                'Entrar na Central'
              )}
            </Button>
          </form>
        ) : (
          <>
            {/* Resumo rápido */}
            {statusData && (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
                <div className="rounded-2xl border border-white/10 bg-[#18181B] p-4">
                  <p className="font-mono text-[10px] uppercase tracking-wider text-[#71717A]">
                    Publicados
                  </p>
                  <p className="mt-1 font-display text-2xl font-bold text-[#A3E635]">
                    {statusData.totais.publicados}
                  </p>
                </div>
                <div className="rounded-2xl border border-white/10 bg-[#18181B] p-4">
                  <p className="font-mono text-[10px] uppercase tracking-wider text-[#71717A]">
                    Encerrados
                  </p>
                  <p className="mt-1 font-display text-2xl font-bold text-[#F8F7F4]">
                    {statusData.totais.encerrados}
                  </p>
                </div>
                <div className="rounded-2xl border border-white/10 bg-[#18181B] p-4">
                  <p className="font-mono text-[10px] uppercase tracking-wider text-[#71717A]">
                    Plataformas ativas
                  </p>
                  <p className="mt-1 font-display text-2xl font-bold text-[#F8F7F4]">
                    {statusData.porPlataforma.length}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setAba('aprovacao')}
                  className="rounded-2xl border border-[#A3E635]/35 bg-[#A3E635]/10 p-4 text-left cursor-pointer"
                >
                  <p className="font-mono text-[10px] uppercase tracking-wider text-[#A3E635]">
                    Suspeitos p/ conferência
                  </p>
                  <p className="mt-1 font-display text-2xl font-bold text-[#F8F7F4]">
                    {pendentesCount}
                  </p>
                </button>
                <div className="rounded-2xl border border-white/10 bg-[#18181B] p-4">
                  <p className="font-mono text-[10px] uppercase tracking-wider text-[#71717A]">
                    Cron diário
                  </p>
                  <p className="mt-1 font-display text-lg font-bold text-[#F8F7F4]">
                    06h00 BRT
                  </p>
                </div>
              </div>
            )}

            {/* Abas */}
            <div className="flex flex-wrap gap-2 border-b border-white/10 pb-3">
              <button
                type="button"
                onClick={() => {
                  setAba('aprovacao');
                  setFeedback(null);
                }}
                className={`inline-flex h-10 items-center gap-2 rounded-xl px-4 text-xs font-semibold transition-colors cursor-pointer ${
                  aba === 'aprovacao'
                    ? 'bg-[#A3E635] text-[#0A0A0A]'
                    : 'border border-white/12 bg-[#18181B] text-[#A1A1AA] hover:text-[#F8F7F4]'
                }`}
              >
                <Inbox className="h-4 w-4" />
                Conferir suspeitos
                <span className="rounded-full bg-[#0A0A0A]/15 px-2 py-0.5 font-mono text-[11px] font-bold">
                  {pendentesCount}
                </span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setAba('link');
                  setFeedback(null);
                }}
                className={`inline-flex h-10 items-center gap-2 rounded-xl px-4 text-xs font-semibold transition-colors cursor-pointer ${
                  aba === 'link'
                    ? 'bg-[#A3E635] text-[#0A0A0A]'
                    : 'border border-white/12 bg-[#18181B] text-[#A1A1AA] hover:text-[#F8F7F4]'
                }`}
              >
                <Link2 className="h-4 w-4" />
                Importar por Link
              </button>
              <button
                type="button"
                onClick={() => {
                  setAba('csv');
                  setFeedback(null);
                }}
                className={`inline-flex h-10 items-center gap-2 rounded-xl px-4 text-xs font-semibold transition-colors cursor-pointer ${
                  aba === 'csv'
                    ? 'bg-[#A3E635] text-[#0A0A0A]'
                    : 'border border-white/12 bg-[#18181B] text-[#A1A1AA] hover:text-[#F8F7F4]'
                }`}
              >
                <FileSpreadsheet className="h-4 w-4" />
                Planilha / CSV em Lote
              </button>
              <button
                type="button"
                onClick={() => {
                  setAba('logs');
                  setFeedback(null);
                }}
                className={`inline-flex h-10 items-center gap-2 rounded-xl px-4 text-xs font-semibold transition-colors cursor-pointer ${
                  aba === 'logs'
                    ? 'bg-[#A3E635] text-[#0A0A0A]'
                    : 'border border-white/12 bg-[#18181B] text-[#A1A1AA] hover:text-[#F8F7F4]'
                }`}
              >
                <RefreshCw className="h-4 w-4" />
                Sync Automático & Logs
              </button>
            </div>

            {feedback && (
              <div
                role="status"
                className={`flex items-start gap-2 rounded-xl border px-4 py-3 text-sm font-medium ${
                  feedback.tipo === 'ok'
                    ? 'border-[#A3E635]/40 bg-[#A3E635]/12 text-[#d9f99d]'
                    : 'border-red-400/35 bg-red-500/15 text-red-200'
                }`}
              >
                {feedback.tipo === 'ok' && <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />}
                <span>{feedback.texto}</span>
              </div>
            )}

            {aba === 'aprovacao' && (
              <FilaAprovacao
                token={token}
                onCount={setPendentesCount}
                onChanged={() => void carregarStatus(token)}
              />
            )}

            {/* ABA 1: IMPORTAR POR LINK */}
            {aba === 'link' && (
              <form
                onSubmit={handleSalvarUm}
                className="space-y-5 rounded-3xl border border-white/12 bg-[#18181B] p-6"
              >
                <div className="space-y-2">
                  <label htmlFor="sync-url" className="block text-xs font-medium text-[#A1A1AA]">
                    Link oficial de inscrição (qualquer plataforma) *
                  </label>
                  <div className="flex flex-col gap-2 sm:flex-row">
                    <input
                      id="sync-url"
                      type="url"
                      required
                      value={urlInput}
                      onChange={(e) => setUrlInput(e.target.value)}
                      placeholder="https://..."
                      className="h-12 flex-1 rounded-xl border border-white/12 bg-[#0A0A0A] px-4 text-base text-[#F8F7F4] placeholder:text-white/35 focus:border-[#A3E635] focus:outline-none sm:text-sm"
                    />
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => void handleLerLink()}
                      disabled={lendoUrl || !urlInput.trim()}
                      className="h-12 rounded-xl border-white/18 bg-white/6 px-5 text-xs font-semibold text-[#F8F7F4] hover:bg-white/12"
                    >
                      {lendoUrl ? (
                        <>
                          <Loader2 className="h-4 w-4 animate-spin" />
                          Lendo...
                        </>
                      ) : (
                        'Ler dados do link'
                      )}
                    </Button>
                  </div>
                  {plataformaDetectada && (
                    <p className="font-mono text-[11px] text-[#A3E635]">
                      Origem detectada automaticamente pela URL: {plataformaDetectada}
                    </p>
                  )}
                  {avisoPreview && (
                    <p className="rounded-xl border border-white/10 bg-[#0A0A0A]/75 px-3.5 py-2.5 text-xs text-[#D4D4D8]">
                      {avisoPreview}
                    </p>
                  )}
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5 sm:col-span-2">
                    <label htmlFor="imp-titulo" className="block text-xs font-medium text-[#A1A1AA]">
                      Título do torneio *
                    </label>
                    <input
                      id="imp-titulo"
                      type="text"
                      required
                      value={titulo}
                      onChange={(e) => setTitulo(e.target.value)}
                      placeholder="Ex: Open de Tênis / Beach Tennis Vila Leopoldina"
                      className="h-11 w-full rounded-xl border border-white/12 bg-[#0A0A0A] px-3.5 text-base text-[#F8F7F4] focus:border-[#A3E635] focus:outline-none sm:text-sm"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label htmlFor="imp-esporte" className="block text-xs font-medium text-[#A1A1AA]">
                      Esporte *
                    </label>
                    <div className="relative">
                      <select
                        id="imp-esporte"
                        required
                        value={esporte}
                        onChange={(e) => {
                          const val = e.target.value as Esporte | '';
                          setEsporte(val);
                          if (val) setEsportePendenteSelecao(false);
                        }}
                        className={`h-11 w-full appearance-none rounded-xl border bg-[#0A0A0A] pr-8 pl-3.5 text-base text-[#F8F7F4] focus:border-[#A3E635] focus:outline-none sm:text-sm [&>option]:bg-[#18181B] ${
                          esportePendenteSelecao && !esporte
                            ? 'border-amber-400/70'
                            : 'border-white/12'
                        }`}
                      >
                        <option value="">Selecione a modalidade...</option>
                        {ESPORTES_OPCOES_SELECT.map((esp) => (
                          <option key={esp} value={esp}>
                            {esp}
                          </option>
                        ))}
                      </select>
                      <ChevronDown className="pointer-events-none absolute top-1/2 right-3 h-4 w-4 -translate-y-1/2 text-[#A3E635]" />
                    </div>
                    {esportePendenteSelecao && !esporte && (
                      <div className="space-y-2 rounded-xl border border-amber-400/35 bg-amber-500/10 p-2.5">
                        <p className="text-[11px] leading-snug text-amber-200">
                          Modalidade não identificada automaticamente. Selecione o esporte antes de
                          publicar:
                        </p>
                        <div className="flex flex-wrap gap-1.5">
                          {ESPORTES_SELECAO_MANUAL.map((esp) => (
                            <button
                              key={esp}
                              type="button"
                              onClick={() => {
                                setEsporte(esp);
                                setEsportePendenteSelecao(false);
                              }}
                              className="rounded-lg border border-amber-300/35 bg-[#0A0A0A]/80 px-2.5 py-1 text-[11px] font-semibold text-[#F8F7F4] transition-colors hover:border-[#A3E635] hover:text-[#A3E635] cursor-pointer"
                            >
                              {esp}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <label htmlFor="imp-local" className="block text-xs font-medium text-[#A1A1AA]">
                      Arena / Clube *
                    </label>
                    <input
                      id="imp-local"
                      type="text"
                      required
                      value={localNome}
                      onChange={(e) => setLocalNome(e.target.value)}
                      placeholder="Ex: Arena Sunset"
                      className="h-11 w-full rounded-xl border border-white/12 bg-[#0A0A0A] px-3.5 text-base text-[#F8F7F4] focus:border-[#A3E635] focus:outline-none sm:text-sm"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label htmlFor="imp-inicio" className="block text-xs font-medium text-[#A1A1AA]">
                      Data de início *
                    </label>
                    <input
                      id="imp-inicio"
                      type="date"
                      required
                      value={dataInicio}
                      onChange={(e) => setDataInicio(e.target.value)}
                      className="h-11 w-full rounded-xl border border-white/12 bg-[#0A0A0A] px-3.5 text-base text-[#F8F7F4] focus:border-[#A3E635] focus:outline-none sm:text-sm"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label htmlFor="imp-fim" className="block text-xs font-medium text-[#A1A1AA]">
                      Data de término
                    </label>
                    <input
                      id="imp-fim"
                      type="date"
                      value={dataFim}
                      onChange={(e) => setDataFim(e.target.value)}
                      className="h-11 w-full rounded-xl border border-white/12 bg-[#0A0A0A] px-3.5 text-base text-[#F8F7F4] focus:border-[#A3E635] focus:outline-none sm:text-sm"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label htmlFor="imp-cidade" className="block text-xs font-medium text-[#A1A1AA]">
                      Cidade *
                    </label>
                    <input
                      id="imp-cidade"
                      type="text"
                      required
                      value={cidade}
                      onChange={(e) => setCidade(e.target.value)}
                      className="h-11 w-full rounded-xl border border-white/12 bg-[#0A0A0A] px-3.5 text-base text-[#F8F7F4] focus:border-[#A3E635] focus:outline-none sm:text-sm"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label htmlFor="imp-uf" className="block text-xs font-medium text-[#A1A1AA]">
                      Estado (UF) *
                    </label>
                    <div className="relative">
                      <select
                        id="imp-uf"
                        value={estado}
                        onChange={(e) => setEstado(e.target.value)}
                        className="h-11 w-full appearance-none rounded-xl border border-white/12 bg-[#0A0A0A] pr-8 pl-3.5 text-base text-[#F8F7F4] focus:border-[#A3E635] focus:outline-none sm:text-sm [&>option]:bg-[#18181B]"
                      >
                        {ESTADOS_BRASIL.map((est) => (
                          <option key={est.uf} value={est.uf}>
                            {est.uf} — {est.nome}
                          </option>
                        ))}
                      </select>
                      <ChevronDown className="pointer-events-none absolute top-1/2 right-3 h-4 w-4 -translate-y-1/2 text-[#A3E635]" />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label htmlFor="imp-cats" className="block text-xs font-medium text-[#A1A1AA]">
                      Categorias (separadas por vírgula)
                    </label>
                    <input
                      id="imp-cats"
                      type="text"
                      value={categoriasTexto}
                      onChange={(e) => setCategoriasTexto(e.target.value)}
                      className="h-11 w-full rounded-xl border border-white/12 bg-[#0A0A0A] px-3.5 text-base text-[#F8F7F4] focus:border-[#A3E635] focus:outline-none sm:text-sm"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label htmlFor="imp-valor" className="block text-xs font-medium text-[#A1A1AA]">
                      Valor da inscrição
                    </label>
                    <input
                      id="imp-valor"
                      type="text"
                      value={valorInscricao}
                      onChange={(e) => setValorInscricao(e.target.value)}
                      placeholder="Ex: R$ 150,00"
                      className="h-11 w-full rounded-xl border border-white/12 bg-[#0A0A0A] px-3.5 text-base text-[#F8F7F4] focus:border-[#A3E635] focus:outline-none sm:text-sm"
                    />
                  </div>
                </div>

                <Button
                  type="submit"
                  variant="lime"
                  disabled={salvandoUm}
                  className="h-12 rounded-full bg-[#A3E635] px-8 font-bold text-[#0A0A0A] hover:bg-[#84CC16]"
                >
                  {salvandoUm ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Publicando...
                    </>
                  ) : (
                    <>
                      <Upload className="h-4 w-4" />
                      Publicar torneio no calendário
                    </>
                  )}
                </Button>
              </form>
            )}

            {/* ABA 2: CSV EM LOTE */}
            {aba === 'csv' && (
              <form
                onSubmit={handleImportarCsv}
                className="space-y-4 rounded-3xl border border-white/12 bg-[#18181B] p-6"
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-base font-bold text-[#F8F7F4]">
                      Importação em lote via Excel ou Google Sheets
                    </h2>
                    <p className="mt-1 text-xs text-[#A1A1AA]">
                      Ideal para importar vários torneios de LetzPlay, OTicket Play, SPBT Tour,
                      CAASP ou circuitos locais de uma só vez (sem duplicar).
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={baixarModeloCsv}
                    className="h-10 rounded-xl border-white/18 bg-white/5 text-xs font-semibold text-[#F8F7F4] hover:bg-white/12"
                  >
                    <Download className="h-3.5 w-3.5 text-[#A3E635]" />
                    Baixar modelo .CSV
                  </Button>
                </div>

                <div className="rounded-xl border border-white/10 bg-[#0A0A0A]/80 p-3.5 text-xs text-[#A1A1AA]">
                  <strong className="text-[#F8F7F4]">Sincronização diária por Google Sheets:</strong>{' '}
                  publique sua planilha como CSV no Google Sheets e adicione o link na variável{' '}
                  <code className="text-[#A3E635]">SYNC_CSV_URLS</code> da Vercel para o Cron
                  diário das 06h atualizar tudo automaticamente.
                </div>

                <textarea
                  rows={8}
                  value={csvTexto}
                  onChange={(e) => setCsvTexto(e.target.value)}
                  placeholder={CSV_MODELO}
                  className="w-full rounded-xl border border-white/12 bg-[#0A0A0A] p-4 font-mono text-xs text-[#F8F7F4] placeholder:text-white/30 focus:border-[#A3E635] focus:outline-none"
                />

                <Button
                  type="submit"
                  variant="lime"
                  disabled={importandoCsv || !csvTexto.trim()}
                  className="h-12 rounded-full bg-[#A3E635] px-8 font-bold text-[#0A0A0A] hover:bg-[#84CC16]"
                >
                  {importandoCsv ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Importando lote...
                    </>
                  ) : (
                    <>
                      <Upload className="h-4 w-4" />
                      Importar torneios do CSV
                    </>
                  )}
                </Button>
              </form>
            )}

            {/* ABA 3: SYNC AUTOMÁTICO & LOGS */}
            {aba === 'logs' && statusData && (
              <div className="space-y-6">
                <div className="flex flex-wrap items-center justify-between gap-4 rounded-3xl border border-white/12 bg-[#18181B] p-6">
                  <div>
                    <h2 className="text-base font-bold text-[#F8F7F4]">
                      Motor de Sincronização Diária
                    </h2>
                    <p className="mt-1 text-xs text-[#A1A1AA]">
                      Roda automaticamente todo dia às 06h00 (BRT) via Vercel Cron: busca fontes
                      públicas abertas (Sympla + feeds CSV configurados), atualiza sem duplicar e
                      encerra etapas passadas.
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="lime"
                    onClick={() => void handleRodarSyncAgora()}
                    disabled={sincronizando}
                    className="h-11 rounded-full bg-[#A3E635] px-6 font-bold text-[#0A0A0A] hover:bg-[#84CC16]"
                  >
                    {sincronizando ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        Sincronizando...
                      </>
                    ) : (
                      <>
                        <RefreshCw className="h-4 w-4" />
                        Sincronizar agora
                      </>
                    )}
                  </Button>
                </div>

                {/* Distribuição por plataforma */}
                <div className="rounded-3xl border border-white/12 bg-[#18181B] p-6">
                  <h3 className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[#71717A]">
                    Torneios publicados por plataforma
                  </h3>
                  <div className="mt-3 flex flex-wrap gap-2">
                    {statusData.porPlataforma.map((row) => (
                      <span
                        key={row.plataforma_origem}
                        className="inline-flex items-center gap-2 rounded-full border border-white/12 bg-[#0A0A0A] px-3 py-1 text-xs text-[#F8F7F4]"
                      >
                        <span>{row.plataforma_origem}</span>
                        <strong className="font-mono text-[#A3E635]">{row.total}</strong>
                      </span>
                    ))}
                  </div>
                </div>

                {/* Tabela de logs */}
                <div className="overflow-hidden rounded-3xl border border-white/12 bg-[#18181B]">
                  <div className="border-b border-white/10 px-6 py-4">
                    <h3 className="font-mono text-[11px] font-semibold uppercase tracking-wider text-[#71717A]">
                      Últimas execuções registradas
                    </h3>
                  </div>
                  {statusData.logs.length === 0 ? (
                    <p className="p-6 text-xs text-[#A1A1AA]">
                      Nenhuma sincronização registrada ainda. Clique em &ldquo;Sincronizar agora&rdquo;.
                    </p>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead className="border-b border-white/10 bg-[#0A0A0A]/60 font-mono text-[10px] uppercase text-[#71717A]">
                          <tr>
                            <th className="px-4 py-3">Fonte</th>
                            <th className="px-4 py-3">Status</th>
                            <th className="px-4 py-3">Encontrados</th>
                            <th className="px-4 py-3">Novos</th>
                            <th className="px-4 py-3">Atualizados</th>
                            <th className="px-4 py-3">Encerrados</th>
                            <th className="px-4 py-3">Detalhes</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-white/8 text-[#D4D4D8]">
                          {statusData.logs.map((log) => (
                            <tr key={log.id}>
                              <td className="px-4 py-3 font-semibold text-[#F8F7F4]">
                                {log.fonte}
                              </td>
                              <td className="px-4 py-3">
                                <span
                                  className={`rounded-full px-2 py-0.5 font-mono text-[10px] font-semibold ${
                                    log.status === 'ok'
                                      ? 'bg-[#A3E635]/15 text-[#A3E635]'
                                      : log.status === 'erro'
                                        ? 'bg-red-500/20 text-red-200'
                                        : 'bg-amber-500/20 text-amber-200'
                                  }`}
                                >
                                  {log.status}
                                </span>
                              </td>
                              <td className="px-4 py-3 font-mono">{log.encontrados}</td>
                              <td className="px-4 py-3 font-mono text-[#A3E635]">{log.inseridos}</td>
                              <td className="px-4 py-3 font-mono">{log.atualizados}</td>
                              <td className="px-4 py-3 font-mono">{log.encerrados}</td>
                              <td className="max-w-xs truncate px-4 py-3 text-[#A1A1AA]">
                                {log.detalhes || '—'}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>
            )}
          </>
        )}
      </main>
    </div>
  );
}
