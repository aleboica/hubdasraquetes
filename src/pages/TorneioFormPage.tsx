import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link, Navigate, useLocation, useNavigate, useParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Calendar,
  Check,
  ExternalLink,
  Image as ImageIcon,
  Loader2,
  MapPin,
  MessageCircle,
  Plus,
  Save,
  X,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/contexts/ToastContext';
import { neon } from '@/lib/neon';
import {
  CATEGORIAS_PADRAO,
  ESPORTES,
  ESTADOS_BRASIL,
  MODALIDADES_PADRAO,
  type Esporte,
} from '@/lib/constants';
import { buildWhatsAppMessage, detectarPlataformaPorUrl } from '@/lib/torneios';
import { cn, isSafeHttpUrl, sanitizeExternalUrl } from '@/lib/utils';
import type { StatusTorneio, Torneio } from '@/types/database';
import { Navbar } from '@/components/Navbar';
import { TorneioCard } from '@/components/TorneioCard';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent } from '@/components/ui/card';

type AbaForm = 'evento' | 'local' | 'inscricao';

const ABAS: { id: AbaForm; numero: string; titulo: string; icon: typeof Calendar }[] = [
  { id: 'evento', numero: '1', titulo: 'Evento', icon: Calendar },
  { id: 'local', numero: '2', titulo: 'Local e Categorias', icon: MapPin },
  { id: 'inscricao', numero: '3', titulo: 'Inscrição e Prévia', icon: ExternalLink },
];

export default function TorneioFormPage() {
  const { id } = useParams<{ id: string }>();
  const isEditing = Boolean(id);
  const { user, loading: authLoading } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const location = useLocation();

  const [abaAtiva, setAbaAtiva] = useState<AbaForm>('evento');
  const [loadingInitial, setLoadingInitial] = useState(isEditing);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Aba 1 — Evento
  const [titulo, setTitulo] = useState('');
  const [esporte, setEsporte] = useState<Esporte>('Beach Tennis');
  const [dataInicio, setDataInicio] = useState('');
  const [dataFim, setDataFim] = useState('');
  const [prazoInscricao, setPrazoInscricao] = useState('');
  const [status, setStatus] = useState<StatusTorneio>('publicado');
  const [descricao, setDescricao] = useState('');
  const [imagemUrl, setImagemUrl] = useState('');

  // Aba 2 — Local e Categorias
  const [localNome, setLocalNome] = useState('');
  const [cidade, setCidade] = useState('');
  const [estado, setEstado] = useState('');
  const [endereco, setEndereco] = useState('');
  const [categorias, setCategorias] = useState<string[]>(['Iniciante / Fun', 'D', 'C', 'B']);
  const [novaCategoria, setNovaCategoria] = useState('');
  const [modalidades, setModalidades] = useState<string[]>([
    'Duplas Masculinas',
    'Duplas Femininas',
    'Duplas Mistas',
  ]);

  // Aba 3 — Inscrição
  const [linkInscricao, setLinkInscricao] = useState('');
  const [valorInscricao, setValorInscricao] = useState('');
  const [premiacao, setPremiacao] = useState('');

  // Carrega torneio para edição
  useEffect(() => {
    if (!isEditing || !id || !user?.id) return;
    let active = true;

    async function loadTorneio() {
      setLoadingInitial(true);
      const { data, error } = await neon
        .from('torneios')
        .select('*')
        .eq('id', id)
        .eq('organizador_id', user!.id)
        .maybeSingle();

      if (!active) return;

      if (error || !data) {
        showToast('Torneio não encontrado ou sem permissão para edição.', 'error');
        navigate('/divulgar', { replace: true });
        return;
      }

      const t = data as Torneio;
      setTitulo(t.titulo);
      setEsporte(t.esporte);
      setDataInicio(t.data_inicio);
      setDataFim(t.data_fim ?? '');
      setPrazoInscricao(t.prazo_inscricao ?? '');
      setStatus(t.status);
      setDescricao(t.descricao ?? '');
      setImagemUrl(t.imagem_url ?? '');
      setLocalNome(t.local_nome);
      setCidade(t.cidade);
      setEstado(t.estado);
      setEndereco(t.endereco ?? '');
      setCategorias(t.categorias ?? []);
      setModalidades(t.modalidades ?? []);
      setLinkInscricao(t.link_inscricao);
      setValorInscricao(t.valor_inscricao ?? '');
      setPremiacao(t.premiacao ?? '');
      setLoadingInitial(false);
    }

    void loadTorneio();
    return () => {
      active = false;
    };
  }, [isEditing, id, user, navigate, showToast]);

  const previewTorneio: Torneio = useMemo(
    () => ({
      id: id || 'preview',
      organizador_id: user?.id ?? null,
      arena_id: null,
      titulo: titulo.trim() || 'Open de Verão Beach Tennis — Etapa Floripa',
      esporte,
      data_inicio: dataInicio || new Date().toISOString().slice(0, 10),
      data_fim: dataFim || null,
      prazo_inscricao: prazoInscricao || null,
      cidade: cidade.trim() || 'Florianópolis',
      estado: estado || 'SC',
      local_nome: localNome.trim() || 'Arena Exemplo Raquetes',
      endereco: endereco.trim() || null,
      categorias,
      modalidades,
      plataforma_origem: detectarPlataformaPorUrl(linkInscricao),
      link_inscricao: linkInscricao.trim() || 'https://hubraquets.com.br',
      valor_inscricao: valorInscricao.trim() || null,
      premiacao: premiacao.trim() || null,
      descricao: descricao.trim() || null,
      imagem_url: sanitizeExternalUrl(imagemUrl),
      destaque: false,
      status,
      cliques_inscricao: 0,
      compartilhamentos_whatsapp: 0,
      ultima_sincronizacao: new Date().toISOString(),
      created_at: new Date().toISOString(),
    }),
    [
      id,
      user?.id,
      titulo,
      esporte,
      dataInicio,
      dataFim,
      prazoInscricao,
      cidade,
      estado,
      localNome,
      endereco,
      categorias,
      modalidades,
      linkInscricao,
      valorInscricao,
      premiacao,
      descricao,
      imagemUrl,
      status,
    ]
  );

  const previewWhatsApp = useMemo(
    () => buildWhatsAppMessage(previewTorneio),
    [previewTorneio]
  );

  if (!authLoading && !user) {
    return <Navigate to="/login" state={{ from: location.pathname }} replace />;
  }

  function toggleItem(list: string[], value: string, setter: (v: string[]) => void) {
    if (list.includes(value)) {
      setter(list.filter((item) => item !== value));
    } else {
      setter([...list, value]);
    }
  }

  function handleAdicionarCategoria() {
    const clean = novaCategoria.trim();
    if (!clean) return;
    if (!categorias.some((c) => c.toLowerCase() === clean.toLowerCase())) {
      setCategorias((prev) => [...prev, clean]);
    }
    setNovaCategoria('');
  }

  function validateForm(): { error: string; tab: AbaForm } | null {
    if (!titulo.trim()) {
      return { error: 'Informe o título do torneio na aba Evento.', tab: 'evento' };
    }
    if (!dataInicio) {
      return { error: 'Informe a data de início do torneio na aba Evento.', tab: 'evento' };
    }
    if (dataFim && dataFim < dataInicio) {
      return {
        error: 'A data de término não pode ser anterior à data de início.',
        tab: 'evento',
      };
    }
    if (imagemUrl.trim() && !isSafeHttpUrl(imagemUrl)) {
      return {
        error: 'A URL da imagem de capa deve começar com https:// ou http://.',
        tab: 'evento',
      };
    }
    if (!localNome.trim()) {
      return {
        error: 'Informe o nome da arena, clube ou local na aba Local e Categorias.',
        tab: 'local',
      };
    }
    if (!cidade.trim()) {
      return { error: 'Informe a cidade do torneio na aba Local e Categorias.', tab: 'local' };
    }
    if (!estado) {
      return {
        error: 'Selecione o estado (UF) do torneio na aba Local e Categorias.',
        tab: 'local',
      };
    }
    if (!linkInscricao.trim() || !isSafeHttpUrl(linkInscricao)) {
      return {
        error:
          'Informe um link oficial de inscrição válido começando com https:// ou http://.',
        tab: 'inscricao',
      };
    }
    return null;
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setFormError(null);

    const validation = validateForm();
    if (validation) {
      setFormError(validation.error);
      setAbaAtiva(validation.tab);
      return;
    }

    if (!user?.id) return;

    setSaving(true);
    try {
      const payload = {
        organizador_id: user.id,
        arena_id: null,
        titulo: titulo.trim(),
        esporte,
        data_inicio: dataInicio,
        data_fim: dataFim || null,
        prazo_inscricao: prazoInscricao || null,
        cidade: cidade.trim(),
        estado,
        local_nome: localNome.trim(),
        endereco: endereco.trim() || null,
        categorias,
        modalidades,
        plataforma_origem: detectarPlataformaPorUrl(linkInscricao),
        link_inscricao: linkInscricao.trim(),
        valor_inscricao: valorInscricao.trim() || null,
        premiacao: premiacao.trim() || null,
        descricao: descricao.trim() || null,
        imagem_url: sanitizeExternalUrl(imagemUrl),
        status,
        ultima_sincronizacao: new Date().toISOString(),
      };

      if (isEditing && id) {
        const { error } = await neon
          .from('torneios')
          .update(payload)
          .eq('id', id)
          .eq('organizador_id', user.id);

        if (error) {
          console.error('[HubRaquets] Erro ao atualizar torneio:', error);
          setFormError('Não foi possível salvar as alterações. Tente novamente.');
          return;
        }

        showToast('Torneio atualizado com sucesso!', 'success');
        navigate('/divulgar');
      } else {
        const { data: inserted, error } = await neon
          .from('torneios')
          .insert(payload)
          .select('id')
          .single();

        if (error) {
          console.error('[HubRaquets] Erro ao cadastrar torneio:', error);
          setFormError('Não foi possível publicar o torneio. Verifique os dados e tente novamente.');
          return;
        }

        showToast('Torneio publicado no HubRaquets com sucesso!', 'success');
        const createdId = (inserted as { id?: string } | null)?.id;
        navigate(createdId ? `/torneio/${createdId}` : '/divulgar');
      }
    } finally {
      setSaving(false);
    }
  }

  const safeBannerPreview = sanitizeExternalUrl(imagemUrl);

  return (
    <div className="min-h-screen bg-slate-50">
      <Navbar />

      <main className="mx-auto max-w-5xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
        {/* Topo */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <Link
              to="/divulgar"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-slate-900"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Voltar para Meus Torneios
            </Link>
            <h1 className="mt-1 text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
              {isEditing ? 'Editar Torneio' : 'Divulgar Novo Torneio'}
            </h1>
            <p className="mt-0.5 text-sm text-slate-500">
              Preencha os dados em 3 etapas rápidas para publicar no calendário nacional.
            </p>
          </div>
        </div>

        {/* Navegação de Abas */}
        <div
          role="tablist"
          aria-label="Etapas do cadastro de torneio"
          className="grid grid-cols-3 gap-2 rounded-2xl border border-slate-200 bg-white p-1.5 shadow-xs"
        >
          {ABAS.map((aba) => {
            const Icon = aba.icon;
            const active = abaAtiva === aba.id;
            return (
              <button
                key={aba.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setAbaAtiva(aba.id)}
                className={cn(
                  'flex items-center justify-center gap-2 rounded-xl px-3 py-2.5 text-xs font-bold transition-all sm:text-sm cursor-pointer',
                  active
                    ? 'bg-slate-900 text-white shadow-xs'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                )}
              >
                <span
                  className={cn(
                    'flex h-5 w-5 items-center justify-center rounded-full text-[11px] font-extrabold',
                    active ? 'bg-lime-400 text-slate-900' : 'bg-slate-200 text-slate-600'
                  )}
                >
                  {aba.numero}
                </span>
                <Icon className="hidden h-4 w-4 sm:inline" />
                <span className="truncate">{aba.titulo}</span>
              </button>
            );
          })}
        </div>

        {loadingInitial ? (
          <Card>
            <CardContent className="flex items-center justify-center py-16">
              <Loader2 className="h-6 w-6 animate-spin text-emerald-600" />
            </CardContent>
          </Card>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-6" noValidate>
            {formError && (
              <div
                role="alert"
                className="flex items-start gap-2.5 rounded-2xl border border-red-200 bg-red-50 px-4 py-3.5 text-sm font-medium text-red-700"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{formError}</span>
              </div>
            )}

            {/* ABA 1 — EVENTO */}
            {abaAtiva === 'evento' && (
              <Card>
                <CardContent className="space-y-5 p-6">
                  <div>
                    <h2 className="text-lg font-extrabold text-slate-900">Dados do Evento</h2>
                    <p className="text-xs text-slate-500">
                      Informações principais exibidas no calendário e na página do campeonato.
                    </p>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="titulo">Título do torneio *</Label>
                    <Input
                      id="titulo"
                      placeholder="Ex: Open de Verão Beach Tennis — Etapa Floripa"
                      value={titulo}
                      onChange={(e) => setTitulo(e.target.value)}
                      required
                    />
                  </div>

                  <div className="space-y-2">
                    <Label>Esporte *</Label>
                    <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                      {ESPORTES.map((esp) => {
                        const selected = esporte === esp;
                        return (
                          <button
                            key={esp}
                            type="button"
                            onClick={() => setEsporte(esp)}
                            className={cn(
                              'flex items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-xs font-bold transition-all cursor-pointer',
                              selected
                                ? 'border-emerald-600 bg-emerald-50 text-emerald-900 ring-2 ring-emerald-600/20'
                                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                            )}
                          >
                            {selected && <Check className="h-3.5 w-3.5 text-emerald-600" />}
                            {esp}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="grid gap-4 sm:grid-cols-3">
                    <div className="space-y-2">
                      <Label htmlFor="dataInicio">Data de início *</Label>
                      <Input
                        id="dataInicio"
                        type="date"
                        value={dataInicio}
                        onChange={(e) => setDataInicio(e.target.value)}
                        required
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="dataFim">Data de término</Label>
                      <Input
                        id="dataFim"
                        type="date"
                        min={dataInicio || undefined}
                        value={dataFim}
                        onChange={(e) => setDataFim(e.target.value)}
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="prazoInscricao">Prazo de inscrição</Label>
                      <Input
                        id="prazoInscricao"
                        type="date"
                        value={prazoInscricao}
                        onChange={(e) => setPrazoInscricao(e.target.value)}
                      />
                    </div>
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="space-y-2">
                      <Label htmlFor="status">Status da publicação</Label>
                      <select
                        id="status"
                        value={status}
                        onChange={(e) => setStatus(e.target.value as StatusTorneio)}
                        className="flex h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
                      >
                        <option value="publicado">Publicado (visível no calendário)</option>
                        <option value="rascunho">Rascunho (apenas você vê)</option>
                        <option value="encerrado">Encerrado</option>
                      </select>
                    </div>

                    <div className="space-y-2">
                      <Label htmlFor="imagemUrl">URL do banner / imagem de capa (opcional)</Label>
                      <Input
                        id="imagemUrl"
                        type="url"
                        placeholder="https://exemplo.com.br/banner-torneio.jpg"
                        value={imagemUrl}
                        onChange={(e) => setImagemUrl(e.target.value)}
                      />
                    </div>
                  </div>

                  {safeBannerPreview && (
                    <div className="overflow-hidden rounded-xl border border-slate-200 bg-slate-50 p-2">
                      <div className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold text-slate-500">
                        <ImageIcon className="h-3.5 w-3.5" />
                        Pré-visualização do banner
                      </div>
                      <img
                        src={safeBannerPreview}
                        alt="Prévia do banner do torneio"
                        className="h-40 w-full rounded-lg object-cover"
                      />
                    </div>
                  )}

                  <div className="space-y-2">
                    <Label htmlFor="descricao">Descrição e informações extras</Label>
                    <textarea
                      id="descricao"
                      rows={4}
                      placeholder="Formato de disputa, número de quadras, estrutura da arena, kit atleta, estacionamento, alimentação..."
                      value={descricao}
                      onChange={(e) => setDescricao(e.target.value)}
                      className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
                    />
                  </div>
                </CardContent>
              </Card>
            )}

            {/* ABA 2 — LOCAL E CATEGORIAS */}
            {abaAtiva === 'local' && (
              <Card>
                <CardContent className="space-y-5 p-6">
                  <div>
                    <h2 className="text-lg font-extrabold text-slate-900">Local e Categorias</h2>
                    <p className="text-xs text-slate-500">
                      Onde o torneio será realizado e quais categorias/modalidades estarão abertas.
                    </p>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="localNome">Nome da Arena / Clube / Local *</Label>
                    <Input
                      id="localNome"
                      placeholder="Ex: Arena Barra Beach Tennis"
                      value={localNome}
                      onChange={(e) => setLocalNome(e.target.value)}
                      required
                    />
                  </div>

                  <div className="grid gap-4 sm:grid-cols-3">
                    <div className="space-y-2 sm:col-span-2">
                      <Label htmlFor="cidade">Cidade *</Label>
                      <Input
                        id="cidade"
                        placeholder="Ex: Florianópolis"
                        value={cidade}
                        onChange={(e) => setCidade(e.target.value)}
                        required
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="estado">Estado (UF) *</Label>
                      <select
                        id="estado"
                        value={estado}
                        onChange={(e) => setEstado(e.target.value)}
                        required
                        className="flex h-10 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-900 focus:border-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-600/20"
                      >
                        <option value="">Selecione</option>
                        {ESTADOS_BRASIL.map((uf) => (
                          <option key={uf.uf} value={uf.uf}>
                            {uf.uf} — {uf.nome}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="endereco">Endereço completo</Label>
                    <Input
                      id="endereco"
                      placeholder="Rua, número, bairro"
                      value={endereco}
                      onChange={(e) => setEndereco(e.target.value)}
                    />
                  </div>

                  {/* Categorias */}
                  <div className="space-y-2.5">
                    <Label>Categorias disponíveis</Label>
                    <div className="flex flex-wrap gap-2">
                      {Array.from(new Set([...CATEGORIAS_PADRAO, ...categorias])).map((cat) => {
                        const active = categorias.includes(cat);
                        return (
                          <button
                            key={cat}
                            type="button"
                            onClick={() => toggleItem(categorias, cat, setCategorias)}
                            className={cn(
                              'inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-bold transition-all cursor-pointer',
                              active
                                ? 'border-slate-900 bg-slate-900 text-white'
                                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                            )}
                          >
                            {active && <Check className="h-3 w-3 text-lime-400" />}
                            {cat}
                          </button>
                        );
                      })}
                    </div>

                    <div className="flex max-w-sm gap-2 pt-1">
                      <Input
                        placeholder="Adicionar categoria personalizada..."
                        value={novaCategoria}
                        onChange={(e) => setNovaCategoria(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleAdicionarCategoria();
                          }
                        }}
                      />
                      <Button type="button" variant="outline" onClick={handleAdicionarCategoria}>
                        <Plus className="h-4 w-4" />
                        Adicionar
                      </Button>
                    </div>
                  </div>

                  {/* Modalidades */}
                  <div className="space-y-2.5">
                    <Label>Modalidades</Label>
                    <div className="flex flex-wrap gap-2">
                      {MODALIDADES_PADRAO.map((mod) => {
                        const active = modalidades.includes(mod);
                        return (
                          <button
                            key={mod}
                            type="button"
                            onClick={() => toggleItem(modalidades, mod, setModalidades)}
                            className={cn(
                              'inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-bold transition-all cursor-pointer',
                              active
                                ? 'border-emerald-600 bg-emerald-50 text-emerald-900'
                                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                            )}
                          >
                            {active ? (
                              <Check className="h-3 w-3 text-emerald-600" />
                            ) : (
                              <X className="h-3 w-3 text-slate-300" />
                            )}
                            {mod}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </CardContent>
              </Card>
            )}

            {/* ABA 3 — INSCRIÇÃO E PRÉVIA */}
            {abaAtiva === 'inscricao' && (
              <div className="grid gap-6 lg:grid-cols-12">
                <Card className="lg:col-span-7">
                  <CardContent className="space-y-5 p-6">
                    <div>
                      <h2 className="text-lg font-extrabold text-slate-900">
                        Link de Inscrição e Valores
                      </h2>
                      <p className="text-xs text-slate-500">
                        Cole o link oficial onde os atletas farão a inscrição do seu torneio.
                      </p>
                    </div>

                    <div className="space-y-2">
                      <Label htmlFor="linkInscricao">Link oficial de inscrição *</Label>
                      <Input
                        id="linkInscricao"
                        type="url"
                        placeholder="https://site-das-inscricoes.com.br/seu-torneio"
                        value={linkInscricao}
                        onChange={(e) => setLinkInscricao(e.target.value)}
                        required
                      />
                      <p className="text-[11px] text-slate-500">
                        Use um link completo começando com <code>https://</code>. O site de inscrição
                        será exibido diretamente no card do torneio para os atletas se inscreverem.
                      </p>
                    </div>

                    <div className="grid gap-4 sm:grid-cols-2">
                      <div className="space-y-2">
                        <Label htmlFor="valorInscricao">Valor da inscrição</Label>
                        <Input
                          id="valorInscricao"
                          placeholder="Ex: R$ 140,00 por atleta"
                          value={valorInscricao}
                          onChange={(e) => setValorInscricao(e.target.value)}
                        />
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="premiacao">Premiação / Kits</Label>
                        <Input
                          id="premiacao"
                          placeholder="Ex: R$ 5.000 + Troféus e camiseta"
                          value={premiacao}
                          onChange={(e) => setPremiacao(e.target.value)}
                        />
                      </div>
                    </div>
                  </CardContent>
                </Card>

                {/* Prévia ao vivo */}
                <div className="space-y-4 lg:col-span-5">
                  <div>
                    <p className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-500">
                      Prévia do Card no Calendário
                    </p>
                    <TorneioCard torneio={previewTorneio} previewMode />
                  </div>

                  <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4">
                    <div className="mb-2 flex items-center gap-1.5 text-xs font-extrabold text-emerald-900">
                      <MessageCircle className="h-4 w-4 text-emerald-600" />
                      Prévia da mensagem no WhatsApp (Enviar pra Dupla)
                    </div>
                    <pre className="whitespace-pre-wrap rounded-xl bg-white p-3 font-sans text-xs leading-relaxed text-slate-700 shadow-2xs">
                      {previewWhatsApp}
                    </pre>
                  </div>
                </div>
              </div>
            )}

            {/* Rodapé de Navegação / Salvar */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
              <div>
                {abaAtiva !== 'evento' ? (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() =>
                      setAbaAtiva(abaAtiva === 'inscricao' ? 'local' : 'evento')
                    }
                  >
                    <ArrowLeft className="h-4 w-4" />
                    Aba anterior
                  </Button>
                ) : (
                  <Link to="/divulgar">
                    <Button type="button" variant="ghost">
                      Cancelar
                    </Button>
                  </Link>
                )}
              </div>

              <div className="flex items-center gap-2.5">
                {abaAtiva !== 'inscricao' && (
                  <Button
                    type="button"
                    variant="navy"
                    onClick={() =>
                      setAbaAtiva(abaAtiva === 'evento' ? 'local' : 'inscricao')
                    }
                  >
                    Próxima aba
                    <ArrowRight className="h-4 w-4" />
                  </Button>
                )}

                <Button type="submit" disabled={saving}>
                  {saving ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Salvando...
                    </>
                  ) : (
                    <>
                      <Save className="h-4 w-4" />
                      {isEditing ? 'Salvar alterações' : 'Salvar Torneio'}
                    </>
                  )}
                </Button>
              </div>
            </div>
          </form>
        )}
      </main>
    </div>
  );
}
