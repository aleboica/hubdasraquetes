import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Building2,
  Calendar,
  Edit3,
  ExternalLink,
  Eye,
  LogIn,
  MapPin,
  MessageCircle,
  MousePointerClick,
  PlusCircle,
  Search,
  Trash2,
  Trophy,
  UserPlus,
  X,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { neon } from '@/lib/neon';
import { ESPORTE_ESTILOS, ESPORTES } from '@/lib/constants';
import { formatDateRange } from '@/lib/torneios';
import type { StatusTorneio, Torneio } from '@/types/database';
import { Navbar } from '@/components/Navbar';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';

const STATUS_BADGE: Record<StatusTorneio, { label: string; className: string }> = {
  publicado: {
    label: 'Publicado',
    className: 'border-emerald-200 bg-emerald-50 text-emerald-800',
  },
  rascunho: {
    label: 'Rascunho',
    className: 'border-slate-200 bg-slate-100 text-slate-700',
  },
  encerrado: {
    label: 'Encerrado',
    className: 'border-amber-200 bg-amber-50 text-amber-800',
  },
  cancelado: {
    label: 'Cancelado',
    className: 'border-red-200 bg-red-50 text-red-700',
  },
};

export default function DivulgarPage() {
  const { user, loading: authLoading } = useAuth();
  const { showToast } = useToast();

  const [torneios, setTorneios] = useState<Torneio[]>([]);
  const [loading, setLoading] = useState(true);
  const [busca, setBusca] = useState('');
  const [esporteFiltro, setEsporteFiltro] = useState('');
  const [statusFiltro, setStatusFiltro] = useState('');
  const [torneioParaExcluir, setTorneioParaExcluir] = useState<Torneio | null>(null);
  const [actionLoadingId, setActionLoadingId] = useState<string | null>(null);

  const fetchMeusTorneios = useCallback(async () => {
    if (!user?.id) {
      setTorneios([]);
      setLoading(false);
      return;
    }

    setLoading(true);
    try {
      const { data, error } = await neon
        .from('torneios')
        .select('*')
        .eq('organizador_id', user.id)
        .order('created_at', { ascending: false });

      if (error) {
        console.error('[HubRaquets] Erro ao buscar torneios do organizador:', error);
        showToast('Não foi possível carregar seus torneios.', 'error');
      } else {
        setTorneios((data as Torneio[]) ?? []);
      }
    } finally {
      setLoading(false);
    }
  }, [user?.id, showToast]);

  useEffect(() => {
    if (!authLoading) {
      void fetchMeusTorneios();
    }
  }, [authLoading, fetchMeusTorneios]);

  const metricas = useMemo(() => {
    const publicados = torneios.filter((t) => t.status === 'publicado').length;
    const cliques = torneios.reduce((acc, t) => acc + (t.cliques_inscricao || 0), 0);
    const whats = torneios.reduce((acc, t) => acc + (t.compartilhamentos_whatsapp || 0), 0);
    return { publicados, total: torneios.length, cliques, whats };
  }, [torneios]);

  const torneiosFiltrados = useMemo(() => {
    const termo = busca.trim().toLowerCase();
    return torneios.filter((t) => {
      if (esporteFiltro && t.esporte !== esporteFiltro) return false;
      if (statusFiltro && t.status !== statusFiltro) return false;
      if (termo) {
        const hay = `${t.titulo} ${t.cidade} ${t.local_nome} ${t.plataforma_origem}`.toLowerCase();
        if (!hay.includes(termo)) return false;
      }
      return true;
    });
  }, [torneios, busca, esporteFiltro, statusFiltro]);

  async function handleAlternarStatus(torneio: Torneio) {
    const novoStatus: StatusTorneio =
      torneio.status === 'publicado' ? 'encerrado' : 'publicado';
    setActionLoadingId(torneio.id);

    try {
      const { error } = await neon
        .from('torneios')
        .update({
          status: novoStatus,
          ultima_sincronizacao: new Date().toISOString(),
        })
        .eq('id', torneio.id)
        .eq('organizador_id', user?.id ?? '');

      if (error) {
        showToast('Não foi possível atualizar o status do torneio.', 'error');
      } else {
        setTorneios((prev) =>
          prev.map((item) => (item.id === torneio.id ? { ...item, status: novoStatus } : item))
        );
        showToast(
          novoStatus === 'publicado'
            ? 'Torneio publicado novamente no calendário!'
            : 'Torneio marcado como encerrado.',
          'success'
        );
      }
    } finally {
      setActionLoadingId(null);
    }
  }

  async function handleConfirmarExclusao() {
    if (!torneioParaExcluir || !user?.id) return;
    setActionLoadingId(torneioParaExcluir.id);

    try {
      const { error } = await neon
        .from('torneios')
        .delete()
        .eq('id', torneioParaExcluir.id)
        .eq('organizador_id', user.id);

      if (error) {
        showToast('Não foi possível excluir o torneio.', 'error');
      } else {
        setTorneios((prev) => prev.filter((item) => item.id !== torneioParaExcluir.id));
        showToast('Torneio excluído com sucesso.', 'info');
      }
    } finally {
      setActionLoadingId(null);
      setTorneioParaExcluir(null);
    }
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <Navbar />

      {authLoading ? (
        <main className="mx-auto max-w-6xl px-4 py-12 sm:px-6 lg:px-8">
          <div className="h-48 animate-pulse rounded-2xl bg-white" />
        </main>
      ) : !user ? (
        /* Tela convidativa para visitantes */
        <main className="mx-auto max-w-5xl px-4 py-12 sm:px-6 lg:px-8">
          <div className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-md">
            <div className="bg-slate-900 px-6 py-12 text-white sm:px-12">
              <Badge
                variant="accent"
                className="mb-4 border-orange-400/30 bg-orange-500/15 text-orange-200"
              >
                Para Arenas, Clubes e Organizadores
              </Badge>
              <h1 className="max-w-2xl text-3xl font-extrabold tracking-tight sm:text-4xl">
                Divulgue seu torneio gratuitamente para atletas de todo o Brasil
              </h1>
              <p className="mt-3 max-w-2xl text-sm leading-relaxed text-slate-300 sm:text-base">
                Coloque seus campeonatos de Beach Tennis, Tênis, Padel e Pickleball no calendário
                central dos esportes de raquete, direcione atletas para o seu link oficial de
                inscrição e acompanhe cliques e compartilhamentos no WhatsApp em tempo real.
              </p>
              <div className="mt-7 flex flex-wrap gap-3">
                <Link to="/cadastro" state={{ from: '/divulgar' }}>
                  <Button size="lg" variant="accent">
                    <UserPlus className="h-4 w-4" />
                    Criar conta gratuita
                  </Button>
                </Link>
                <Link to="/login" state={{ from: '/divulgar' }}>
                  <Button
                    size="lg"
                    variant="outline"
                    className="border-white/20 bg-white/10 text-white hover:bg-white/20 hover:text-white"
                  >
                    <LogIn className="h-4 w-4" />
                    Já tenho conta
                  </Button>
                </Link>
              </div>
            </div>

            <div className="grid gap-5 p-6 sm:grid-cols-3 sm:p-10">
              <div className="rounded-2xl border border-slate-200 bg-slate-50 p-5">
                <Trophy className="mb-3 h-6 w-6 text-emerald-600" />
                <h2 className="text-sm font-extrabold text-slate-900">Vitrine nacional gratuita</h2>
                <p className="mt-1 text-xs leading-relaxed text-slate-600">
                  Seu torneio aparece nos filtros por esporte, cidade, data e categoria ao lado dos
                  principais campeonatos do país.
                </p>
              </div>
              <div className="rounded-2xl border border-slate-200 bg-slate-50 p-5">
                <ExternalLink className="mb-3 h-6 w-6 text-orange-500" />
                <h2 className="text-sm font-extrabold text-slate-900">
                  Link oficial da sua plataforma
                </h2>
                <p className="mt-1 text-xs leading-relaxed text-slate-600">
                  Integre inscrições via LetzPlay, OTicket Play, Sympla, Grippo, RankedIn, CBT ou
                  site próprio sem taxas extras.
                </p>
              </div>
              <div className="rounded-2xl border border-slate-200 bg-slate-50 p-5">
                <MessageCircle className="mb-3 h-6 w-6 text-emerald-600" />
                <h2 className="text-sm font-extrabold text-slate-900">
                  Viralização entre duplas
                </h2>
                <p className="mt-1 text-xs leading-relaxed text-slate-600">
                  Cada evento gera um card pronto para os jogadores convidarem suas duplas direto
                  pelo WhatsApp.
                </p>
              </div>
            </div>
          </div>
        </main>
      ) : (
        /* Painel do Organizador / Arena */
        <main className="mx-auto max-w-7xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
          {/* Cabeçalho */}
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
            <div>
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-emerald-700">
                <Building2 className="h-4 w-4" />
                Painel de Divulgação
              </div>
              <h1 className="mt-1 text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
                Meus Torneios Publicados
              </h1>
              <p className="mt-1 text-sm text-slate-500">
                Gerencie seus campeonatos e acompanhe o interesse dos atletas em tempo real.
              </p>
            </div>

            <Link to="/divulgar/novo">
              <Button size="lg" className="w-full sm:w-auto">
                <PlusCircle className="h-4 w-4" />
                Novo Torneio
              </Button>
            </Link>
          </div>

          {/* 3 Cards de resumo */}
          <section className="grid gap-4 sm:grid-cols-3">
            <div className="flex items-center gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
                <Trophy className="h-6 w-6" />
              </div>
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Torneios publicados
                </p>
                <p className="mt-0.5 text-2xl font-extrabold text-slate-900">
                  {metricas.publicados}{' '}
                  <span className="text-xs font-medium text-slate-400">
                    / {metricas.total} cadastrados
                  </span>
                </p>
              </div>
            </div>

            <div className="flex items-center gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-orange-50 text-orange-600">
                <MousePointerClick className="h-6 w-6" />
              </div>
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Cliques em inscrição
                </p>
                <p className="mt-0.5 text-2xl font-extrabold text-slate-900">{metricas.cliques}</p>
              </div>
            </div>

            <div className="flex items-center gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-slate-900 text-lime-400">
                <MessageCircle className="h-6 w-6" />
              </div>
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Compartilhamentos WhatsApp
                </p>
                <p className="mt-0.5 text-2xl font-extrabold text-slate-900">{metricas.whats}</p>
              </div>
            </div>
          </section>

          {/* Filtros do painel */}
          {torneios.length > 0 && (
            <section className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs sm:flex-row sm:items-center">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <Input
                  type="search"
                  placeholder="Buscar por título, cidade ou plataforma..."
                  value={busca}
                  onChange={(e) => setBusca(e.target.value)}
                  className="pl-9"
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5 sm:flex">
                <select
                  value={esporteFiltro}
                  onChange={(e) => setEsporteFiltro(e.target.value)}
                  aria-label="Filtrar por esporte"
                  className="h-10 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-800 focus:border-emerald-600 focus:outline-none"
                >
                  <option value="">Todos os esportes</option>
                  {ESPORTES.map((esp) => (
                    <option key={esp} value={esp}>
                      {esp}
                    </option>
                  ))}
                </select>

                <select
                  value={statusFiltro}
                  onChange={(e) => setStatusFiltro(e.target.value)}
                  aria-label="Filtrar por status"
                  className="h-10 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-800 focus:border-emerald-600 focus:outline-none"
                >
                  <option value="">Todos os status</option>
                  <option value="publicado">Publicado</option>
                  <option value="rascunho">Rascunho</option>
                  <option value="encerrado">Encerrado</option>
                  <option value="cancelado">Cancelado</option>
                </select>
              </div>
            </section>
          )}

          {/* Listagem */}
          {loading ? (
            <div className="space-y-3">
              {Array.from({ length: 3 }).map((_, idx) => (
                <div key={idx} className="h-28 animate-pulse rounded-2xl bg-white" />
              ))}
            </div>
          ) : torneios.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-16 text-center">
              <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600">
                <Trophy className="h-7 w-7" />
              </div>
              <h2 className="text-lg font-extrabold text-slate-900">
                Você ainda não divulgou nenhum torneio
              </h2>
              <p className="mt-1.5 max-w-md text-sm text-slate-500">
                Cadastre seu próximo campeonato gratuitamente e alcance atletas de todo o Brasil!
              </p>
              <Link to="/divulgar/novo" className="mt-6">
                <Button size="lg">
                  <PlusCircle className="h-4 w-4" />
                  Cadastrar meu primeiro torneio
                </Button>
              </Link>
            </div>
          ) : torneiosFiltrados.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center">
              <p className="text-sm font-semibold text-slate-700">
                Nenhum torneio corresponde aos filtros aplicados.
              </p>
              <Button
                variant="ghost"
                size="sm"
                className="mt-3"
                onClick={() => {
                  setBusca('');
                  setEsporteFiltro('');
                  setStatusFiltro('');
                }}
              >
                Limpar filtros
              </Button>
            </div>
          ) : (
            <div className="space-y-3">
              {torneiosFiltrados.map((torneio) => {
                const estiloEsporte =
                  ESPORTE_ESTILOS[torneio.esporte] ?? ESPORTE_ESTILOS['Beach Tennis'];
                const badgeStatus = STATUS_BADGE[torneio.status] ?? STATUS_BADGE.publicado;
                const busy = actionLoadingId === torneio.id;

                return (
                  <article
                    key={torneio.id}
                    className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs transition-shadow hover:shadow-sm lg:flex-row lg:items-center"
                  >
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={cn(
                            'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-bold',
                            estiloEsporte.badge
                          )}
                        >
                          <span className={cn('h-1.5 w-1.5 rounded-full', estiloEsporte.dot)} />
                          {torneio.esporte}
                        </span>
                        <span
                          className={cn(
                            'inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-bold',
                            badgeStatus.className
                          )}
                        >
                          {badgeStatus.label}
                        </span>
                        <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-600">
                          Via {torneio.plataforma_origem}
                        </span>
                      </div>

                      <h3 className="text-lg font-extrabold text-slate-900">{torneio.titulo}</h3>

                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
                        <span className="inline-flex items-center gap-1.5 font-semibold text-slate-700">
                          <Calendar className="h-3.5 w-3.5 text-emerald-600" />
                          {formatDateRange(torneio.data_inicio, torneio.data_fim)}
                        </span>
                        <span className="inline-flex items-center gap-1.5">
                          <MapPin className="h-3.5 w-3.5 text-orange-500" />
                          {torneio.local_nome} · {torneio.cidade}/{torneio.estado}
                        </span>
                      </div>
                    </div>

                    {/* Métricas + Ações */}
                    <div className="flex flex-col gap-3 border-t border-slate-100 pt-3 sm:flex-row sm:items-center sm:justify-between lg:border-t-0 lg:pt-0">
                      <div className="flex items-center gap-4 text-xs">
                        <div className="rounded-xl bg-slate-50 px-3 py-2 text-center">
                          <p className="font-extrabold text-slate-900">
                            {torneio.cliques_inscricao}
                          </p>
                          <p className="text-[11px] text-slate-500">Cliques</p>
                        </div>
                        <div className="rounded-xl bg-slate-50 px-3 py-2 text-center">
                          <p className="font-extrabold text-slate-900">
                            {torneio.compartilhamentos_whatsapp}
                          </p>
                          <p className="text-[11px] text-slate-500">WhatsApp</p>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <Link to={`/torneio/${torneio.id}`}>
                          <Button variant="outline" size="sm">
                            <Eye className="h-3.5 w-3.5" />
                            Ver
                          </Button>
                        </Link>
                        <Link to={`/divulgar/editar/${torneio.id}`}>
                          <Button variant="outline" size="sm">
                            <Edit3 className="h-3.5 w-3.5" />
                            Editar
                          </Button>
                        </Link>
                        <Button
                          variant="secondary"
                          size="sm"
                          disabled={busy}
                          onClick={() => void handleAlternarStatus(torneio)}
                        >
                          {torneio.status === 'publicado' ? 'Encerrar' : 'Publicar'}
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8 text-slate-400 hover:bg-red-50 hover:text-red-600"
                          disabled={busy}
                          onClick={() => setTorneioParaExcluir(torneio)}
                          aria-label="Excluir torneio"
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </main>
      )}

      {/* Modal de confirmação de exclusão */}
      {torneioParaExcluir && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-dialog-title"
        >
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 id="delete-dialog-title" className="text-lg font-extrabold text-slate-900">
                  Excluir torneio?
                </h3>
                <p className="mt-1 text-sm text-slate-600">
                  Tem certeza que deseja excluir{' '}
                  <strong className="text-slate-900">{torneioParaExcluir.titulo}</strong>? Esta
                  ação não pode ser desfeita.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setTorneioParaExcluir(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 cursor-pointer"
                aria-label="Fechar"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="mt-6 flex justify-end gap-2">
              <Button variant="outline" onClick={() => setTorneioParaExcluir(null)}>
                Cancelar
              </Button>
              <Button
                variant="destructive"
                disabled={actionLoadingId === torneioParaExcluir.id}
                onClick={() => void handleConfirmarExclusao()}
              >
                Excluir definitivamente
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
