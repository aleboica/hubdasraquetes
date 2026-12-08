import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Bookmark,
  Calendar,
  Clock,
  ExternalLink,
  Loader2,
  LogIn,
  MapPin,
  MessageCircle,
  Save,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { neon } from '@/lib/neon';
import { ESPORTE_ESTILOS } from '@/lib/constants';
import {
  buildWhatsAppShareUrl,
  formatDateRange,
  getDaysUntil,
  trackInscricaoClick,
  trackWhatsAppShare,
} from '@/lib/torneios';
import { cn, sanitizeExternalUrl } from '@/lib/utils';
import type { StatusAtleta, Torneio, TorneioFavorito } from '@/types/database';
import { Navbar } from '@/components/Navbar';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';

interface AgendaItem {
  favorito: TorneioFavorito;
  torneio: Torneio;
}

const STATUS_TABS: { value: StatusAtleta | 'todos'; label: string }[] = [
  { value: 'todos', label: 'Todos' },
  { value: 'inscrito', label: 'Inscrito' },
  { value: 'buscando_dupla', label: 'Buscando dupla' },
  { value: 'interessado', label: 'Interessado' },
];

export default function MinhaAgendaPage() {
  const { user, loading: authLoading } = useAuth();
  const { showToast } = useToast();

  const [items, setItems] = useState<AgendaItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [abaStatus, setAbaStatus] = useState<StatusAtleta | 'todos'>('todos');
  const [drafts, setDrafts] = useState<
    Record<string, { nome_dupla: string; observacoes: string }>
  >({});
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadAgenda = useCallback(async () => {
    if (!user?.id) {
      setItems([]);
      setLoading(false);
      return;
    }

    setLoading(true);
    try {
      const { data: favData, error: favError } = await neon
        .from('torneios_favoritos')
        .select('*')
        .eq('usuario_id', user.id)
        .order('created_at', { ascending: false });

      if (favError) {
        console.error('[HubRaquets] Erro ao buscar favoritos:', favError);
        showToast('Não foi possível carregar sua agenda.', 'error');
        return;
      }

      const favoritos = (favData as TorneioFavorito[]) ?? [];
      if (favoritos.length === 0) {
        setItems([]);
        setDrafts({});
        return;
      }

      const torneioIds = favoritos.map((f) => f.torneio_id);
      const { data: torneiosData, error: torneiosError } = await neon
        .from('torneios')
        .select('*')
        .in('id', torneioIds);

      if (torneiosError) {
        console.error('[HubRaquets] Erro ao buscar torneios da agenda:', torneiosError);
        showToast('Erro ao carregar detalhes dos torneios salvos.', 'error');
        return;
      }

      const torneiosMap = new Map<string, Torneio>();
      for (const t of (torneiosData as Torneio[]) ?? []) {
        torneiosMap.set(t.id, t);
      }

      const combined: AgendaItem[] = [];
      const nextDrafts: Record<string, { nome_dupla: string; observacoes: string }> = {};

      for (const fav of favoritos) {
        const torneio = torneiosMap.get(fav.torneio_id);
        if (torneio) {
          combined.push({ favorito: fav, torneio });
          nextDrafts[fav.id] = {
            nome_dupla: fav.nome_dupla ?? '',
            observacoes: fav.observacoes ?? '',
          };
        }
      }

      combined.sort((a, b) => a.torneio.data_inicio.localeCompare(b.torneio.data_inicio));
      setItems(combined);
      setDrafts(nextDrafts);
    } finally {
      setLoading(false);
    }
  }, [user?.id, showToast]);

  useEffect(() => {
    if (!authLoading) {
      void loadAgenda();
    }
  }, [authLoading, loadAgenda]);

  const counts = useMemo(() => {
    return {
      todos: items.length,
      inscrito: items.filter((i) => i.favorito.status_atleta === 'inscrito').length,
      buscando_dupla: items.filter((i) => i.favorito.status_atleta === 'buscando_dupla').length,
      interessado: items.filter((i) => i.favorito.status_atleta === 'interessado').length,
    };
  }, [items]);

  const filteredItems = useMemo(() => {
    if (abaStatus === 'todos') return items;
    return items.filter((item) => item.favorito.status_atleta === abaStatus);
  }, [items, abaStatus]);

  async function handleUpdateStatus(favId: string, novoStatus: StatusAtleta) {
    if (!user?.id) return;
    setBusyId(favId);
    try {
      const { error } = await neon
        .from('torneios_favoritos')
        .update({ status_atleta: novoStatus })
        .eq('id', favId)
        .eq('usuario_id', user.id);

      if (error) {
        showToast('Erro ao atualizar status.', 'error');
      } else {
        setItems((prev) =>
          prev.map((item) =>
            item.favorito.id === favId
              ? { ...item, favorito: { ...item.favorito, status_atleta: novoStatus } }
              : item
          )
        );
        showToast('Status atualizado!', 'success');
      }
    } finally {
      setBusyId(null);
    }
  }

  async function handleSaveNotes(favId: string) {
    if (!user?.id) return;
    const draft = drafts[favId];
    if (!draft) return;

    setBusyId(favId);
    try {
      const { error } = await neon
        .from('torneios_favoritos')
        .update({
          nome_dupla: draft.nome_dupla.trim() || null,
          observacoes: draft.observacoes.trim() || null,
        })
        .eq('id', favId)
        .eq('usuario_id', user.id);

      if (error) {
        showToast('Não foi possível salvar suas anotações.', 'error');
      } else {
        setItems((prev) =>
          prev.map((item) =>
            item.favorito.id === favId
              ? {
                  ...item,
                  favorito: {
                    ...item.favorito,
                    nome_dupla: draft.nome_dupla.trim() || null,
                    observacoes: draft.observacoes.trim() || null,
                  },
                }
              : item
          )
        );
        showToast('Anotações e dupla salvas na sua agenda!', 'success');
      }
    } finally {
      setBusyId(null);
    }
  }

  async function handleRemove(favId: string) {
    if (!user?.id) return;
    setBusyId(favId);
    try {
      const { error } = await neon
        .from('torneios_favoritos')
        .delete()
        .eq('id', favId)
        .eq('usuario_id', user.id);

      if (error) {
        showToast('Não foi possível remover o torneio.', 'error');
      } else {
        setItems((prev) => prev.filter((item) => item.favorito.id !== favId));
        showToast('Torneio removido da sua agenda.', 'info');
      }
    } finally {
      setBusyId(null);
    }
  }

  function formatCountdown(dataInicio: string): { text: string; tone: string } {
    const days = getDaysUntil(dataInicio);
    if (days < 0) return { text: 'Já iniciado / encerrado', tone: 'bg-slate-100 text-slate-600' };
    if (days === 0) return { text: 'Acontece hoje!', tone: 'bg-orange-100 text-orange-800' };
    if (days === 1) return { text: 'É amanhã!', tone: 'bg-orange-100 text-orange-800' };
    if (days <= 7)
      return { text: `Faltam ${days} dias`, tone: 'bg-amber-100 text-amber-800' };
    return { text: `Faltam ${days} dias`, tone: 'bg-emerald-50 text-emerald-800' };
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <Navbar />

      {authLoading ? (
        <main className="mx-auto flex max-w-5xl items-center justify-center px-4 py-20">
          <Loader2 className="h-7 w-7 animate-spin text-emerald-600" />
        </main>
      ) : !user ? (
        <main className="mx-auto max-w-4xl px-4 py-12 sm:px-6 lg:px-8">
          <div className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-md">
            <div className="bg-slate-900 px-6 py-12 text-white sm:px-10">
              <Badge
                variant="accent"
                className="mb-4 border-orange-400/30 bg-orange-500/15 text-orange-200"
              >
                Exclusivo para Atletas
              </Badge>
              <h1 className="text-3xl font-extrabold tracking-tight">
                Organize sua temporada de torneios e combine com sua dupla
              </h1>
              <p className="mt-3 max-w-2xl text-sm leading-relaxed text-slate-300">
                Com sua conta gratuita no HubRaquets, você salva campeonatos de interesse, marca em
                quais está buscando dupla ou já inscrito, anota lembretes e dispara convites no
                WhatsApp com um clique.
              </p>
              <div className="mt-7 flex flex-wrap gap-3">
                <Link to="/cadastro" state={{ from: '/meus-torneios' }}>
                  <Button size="lg">
                    <UserPlus className="h-4 w-4" />
                    Criar conta gratuita
                  </Button>
                </Link>
                <Link to="/login" state={{ from: '/meus-torneios' }}>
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
          </div>
        </main>
      ) : (
        <main className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
            <div>
              <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-emerald-700">
                <Bookmark className="h-4 w-4" />
                Agenda Pessoal do Atleta
              </div>
              <h1 className="mt-1 text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
                Minha Agenda de Torneios
              </h1>
              <p className="mt-1 text-sm text-slate-500">
                Acompanhe seus próximos campeonatos, confirme sua dupla e guarde lembretes.
              </p>
            </div>

            <Link to="/">
              <Button variant="outline">
                <Calendar className="h-4 w-4" />
                Explorar calendário
              </Button>
            </Link>
          </div>

          {/* Abas por status */}
          <div className="flex flex-wrap gap-2">
            {STATUS_TABS.map((tab) => {
              const active = abaStatus === tab.value;
              const count = counts[tab.value];
              return (
                <button
                  key={tab.value}
                  type="button"
                  onClick={() => setAbaStatus(tab.value)}
                  className={cn(
                    'inline-flex items-center gap-2 rounded-full border px-4 py-2 text-xs font-bold transition-all cursor-pointer',
                    active
                      ? 'border-slate-900 bg-slate-900 text-white shadow-xs'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  )}
                >
                  <span>{tab.label}</span>
                  <span
                    className={cn(
                      'rounded-full px-2 py-0.5 text-[11px]',
                      active ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-600'
                    )}
                  >
                    {count}
                  </span>
                </button>
              );
            })}
          </div>

          {loading ? (
            <div className="space-y-4">
              {Array.from({ length: 3 }).map((_, idx) => (
                <div key={idx} className="h-44 animate-pulse rounded-2xl bg-white" />
              ))}
            </div>
          ) : items.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-16 text-center">
              <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600">
                <Bookmark className="h-7 w-7" />
              </div>
              <h2 className="text-lg font-extrabold text-slate-900">
                Sua agenda ainda está vazia
              </h2>
              <p className="mt-1.5 max-w-md text-sm text-slate-500">
                Favorite torneios no calendário nacional para acompanhar datas, definir sua dupla e
                não perder o prazo de inscrição.
              </p>
              <Link to="/" className="mt-6">
                <Button size="lg">Explorar calendário</Button>
              </Link>
            </div>
          ) : filteredItems.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center">
              <p className="text-sm font-semibold text-slate-700">
                Nenhum torneio salvo com este status no momento.
              </p>
              <Button
                variant="ghost"
                size="sm"
                className="mt-2"
                onClick={() => setAbaStatus('todos')}
              >
                Ver todos os salvos
              </Button>
            </div>
          ) : (
            <div className="space-y-4">
              {filteredItems.map(({ favorito, torneio }) => {
                const estilo =
                  ESPORTE_ESTILOS[torneio.esporte] ?? ESPORTE_ESTILOS['Beach Tennis'];
                const countdown = formatCountdown(torneio.data_inicio);
                const draft = drafts[favorito.id] ?? { nome_dupla: '', observacoes: '' };
                const safeInscricao = sanitizeExternalUrl(torneio.link_inscricao);
                const whatsAppUrl = buildWhatsAppShareUrl(torneio);
                const isBusy = busyId === favorito.id;

                return (
                  <article
                    key={favorito.id}
                    className={cn(
                      'rounded-2xl border border-slate-200 border-l-4 bg-white p-5 shadow-xs sm:p-6',
                      estilo.accentBorder
                    )}
                  >
                    <div className="flex flex-col justify-between gap-4 border-b border-slate-100 pb-4 lg:flex-row lg:items-start">
                      <div className="space-y-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={cn(
                              'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-bold',
                              estilo.badge
                            )}
                          >
                            <span className={cn('h-1.5 w-1.5 rounded-full', estilo.dot)} />
                            {torneio.esporte}
                          </span>
                          <span
                            className={cn(
                              'inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-bold',
                              countdown.tone
                            )}
                          >
                            <Clock className="h-3 w-3" />
                            {countdown.text}
                          </span>
                          <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-600">
                            Via {torneio.plataforma_origem}
                          </span>
                        </div>

                        <Link
                          to={`/torneio/${torneio.id}`}
                          className="block text-lg font-extrabold text-slate-900 hover:text-emerald-700"
                        >
                          {torneio.titulo}
                        </Link>

                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
                          <span className="inline-flex items-center gap-1.5 font-semibold text-slate-800">
                            <Calendar className="h-3.5 w-3.5 text-emerald-600" />
                            {formatDateRange(torneio.data_inicio, torneio.data_fim)}
                          </span>
                          <span className="inline-flex items-center gap-1.5">
                            <MapPin className="h-3.5 w-3.5 text-orange-500" />
                            {torneio.local_nome} · {torneio.cidade}/{torneio.estado}
                          </span>
                        </div>
                      </div>

                      {/* Ações rápidas */}
                      <div className="flex flex-wrap items-center gap-2">
                        {safeInscricao && (
                          <a
                            href={safeInscricao}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={() => void trackInscricaoClick(torneio.id)}
                          >
                            <Button size="sm">
                              Inscrever-se
                              <ExternalLink className="h-3.5 w-3.5" />
                            </Button>
                          </a>
                        )}
                        <a
                          href={whatsAppUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={() => void trackWhatsAppShare(torneio.id)}
                        >
                          <Button
                            variant="outline"
                            size="sm"
                            className="border-emerald-200 bg-emerald-50/70 text-emerald-900 hover:bg-emerald-100"
                          >
                            <MessageCircle className="h-3.5 w-3.5 text-emerald-600" />
                            Chamar dupla
                          </Button>
                        </a>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8 text-slate-400 hover:bg-red-50 hover:text-red-600"
                          disabled={isBusy}
                          onClick={() => void handleRemove(favorito.id)}
                          aria-label="Remover da agenda"
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    </div>

                    {/* Status + Dupla + Observações */}
                    <div className="mt-4 grid gap-4 lg:grid-cols-12">
                      <div className="space-y-1.5 lg:col-span-4">
                        <label className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                          Seu status
                        </label>
                        <div className="grid grid-cols-3 gap-1.5">
                          {(
                            [
                              { value: 'interessado', label: 'Interessado' },
                              { value: 'buscando_dupla', label: 'Busc. dupla' },
                              { value: 'inscrito', label: 'Inscrito' },
                            ] as { value: StatusAtleta; label: string }[]
                          ).map((opt) => (
                            <button
                              key={opt.value}
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleUpdateStatus(favorito.id, opt.value)}
                              className={cn(
                                'rounded-lg border px-2 py-2 text-[11px] font-bold transition-colors cursor-pointer',
                                favorito.status_atleta === opt.value
                                  ? 'border-slate-900 bg-slate-900 text-white'
                                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                              )}
                            >
                              {opt.label}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="space-y-1.5 lg:col-span-3">
                        <label
                          htmlFor={`dupla-${favorito.id}`}
                          className="text-[11px] font-bold uppercase tracking-wide text-slate-500"
                        >
                          Nome da dupla
                        </label>
                        <div className="relative">
                          <Users className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                          <Input
                            id={`dupla-${favorito.id}`}
                            placeholder="Ex: Lucas / A definir"
                            value={draft.nome_dupla}
                            onChange={(e) =>
                              setDrafts((prev) => ({
                                ...prev,
                                [favorito.id]: { ...draft, nome_dupla: e.target.value },
                              }))
                            }
                            className="h-9 pl-8 text-xs"
                          />
                        </div>
                      </div>

                      <div className="space-y-1.5 lg:col-span-5">
                        <label
                          htmlFor={`obs-${favorito.id}`}
                          className="text-[11px] font-bold uppercase tracking-wide text-slate-500"
                        >
                          Observações pessoais
                        </label>
                        <div className="flex gap-2">
                          <Input
                            id={`obs-${favorito.id}`}
                            placeholder="Ex: Confirmar categoria C e levar 2 raquetes"
                            value={draft.observacoes}
                            onChange={(e) =>
                              setDrafts((prev) => ({
                                ...prev,
                                [favorito.id]: { ...draft, observacoes: e.target.value },
                              }))
                            }
                            className="h-9 text-xs"
                          />
                          <Button
                            type="button"
                            variant="navy"
                            size="sm"
                            className="h-9 shrink-0"
                            disabled={isBusy}
                            onClick={() => void handleSaveNotes(favorito.id)}
                          >
                            <Save className="h-3.5 w-3.5" />
                            Salvar
                          </Button>
                        </div>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </main>
      )}
    </div>
  );
}
