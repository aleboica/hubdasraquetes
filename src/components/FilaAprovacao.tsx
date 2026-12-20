import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, ExternalLink, Inbox, Loader2, Save, Trash2, XCircle } from 'lucide-react';
import { ESPORTES, ESTADOS_BRASIL, type Esporte } from '@/lib/constants';
import { Button } from '@/components/ui/button';

interface Pendente {
  id: string;
  titulo: string;
  esporte: Esporte;
  data_inicio: string;
  data_fim: string | null;
  prazo_inscricao: string | null;
  cidade: string;
  estado: string;
  local_nome: string;
  endereco: string | null;
  categorias: string[];
  modalidades: string[];
  link_inscricao: string;
  valor_inscricao: string | null;
  premiacao: string | null;
  descricao: string | null;
  imagem_url: string | null;
  status: string;
  contato_organizador: string | null;
  motivo_fila?: string | null;
  enviado_em: string;
}

interface PublicadoOrganizador {
  id: string;
  titulo: string;
  esporte: Esporte;
  data_inicio: string;
  cidade: string;
  estado: string;
  local_nome: string;
  link_inscricao: string;
  contato_organizador: string | null;
  publicacao_automatica: boolean | null;
  created_at: string;
}

interface RascunhoEdicao {
  titulo: string;
  esporte: Esporte;
  data_inicio: string;
  data_fim: string;
  prazo_inscricao: string;
  cidade: string;
  estado: string;
  local_nome: string;
  endereco: string;
  categorias: string;
  modalidades: string;
  link_inscricao: string;
  valor_inscricao: string;
  premiacao: string;
  descricao: string;
  imagem_url: string;
  motivo_recusa: string;
}

interface Props {
  token: string;
  onChanged: () => void;
  onCount: (total: number) => void;
}

function paraRascunho(item: Pendente): RascunhoEdicao {
  return {
    titulo: item.titulo ?? '',
    esporte: item.esporte,
    data_inicio: item.data_inicio?.slice(0, 10) ?? '',
    data_fim: item.data_fim?.slice(0, 10) ?? item.data_inicio?.slice(0, 10) ?? '',
    prazo_inscricao: item.prazo_inscricao?.slice(0, 10) ?? '',
    cidade: item.cidade ?? '',
    estado: item.estado ?? '',
    local_nome: item.local_nome ?? '',
    endereco: item.endereco ?? '',
    categorias: (item.categorias ?? []).join(', '),
    modalidades: (item.modalidades ?? []).join(', '),
    link_inscricao: item.link_inscricao ?? '',
    valor_inscricao: item.valor_inscricao ?? '',
    premiacao: item.premiacao ?? '',
    descricao: item.descricao ?? '',
    imagem_url: item.imagem_url ?? '',
    motivo_recusa: '',
  };
}

function formatarEnvio(valor: string): string {
  const data = new Date(valor);
  if (Number.isNaN(data.getTime())) return valor;
  return new Intl.DateTimeFormat('pt-BR', {
    timeZone: 'America/Sao_Paulo',
    dateStyle: 'short',
    timeStyle: 'short',
  }).format(data);
}

const inputClass =
  'h-11 w-full rounded-xl border border-white/12 bg-[#0A0A0A] px-3.5 text-base text-[#F8F7F4] focus:border-[#A3E635] focus:outline-none sm:text-sm';
const labelClass = 'block text-xs font-medium text-[#A1A1AA]';

export function FilaAprovacao({ token, onChanged, onCount }: Props) {
  const [pendentes, setPendentes] = useState<Pendente[]>([]);
  const [publicados, setPublicados] = useState<PublicadoOrganizador[]>([]);
  const [rascunhos, setRascunhos] = useState<Record<string, RascunhoEdicao>>({});
  const [carregando, setCarregando] = useState(true);
  const [acaoEmCurso, setAcaoEmCurso] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ tipo: 'ok' | 'erro'; texto: string } | null>(null);

  const carregar = useCallback(async () => {
    setCarregando(true);
    try {
      const res = await fetch('/api/importar-torneio?view=pendentes', {
        headers: { 'x-admin-token': token },
      });
      const json = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        pendentes?: Pendente[];
        publicados?: PublicadoOrganizador[];
        total?: number;
      };
      if (!res.ok || !json.ok) {
        setFeedback({ tipo: 'erro', texto: json.error || 'Não foi possível carregar os pendentes.' });
        return;
      }
      const lista = json.pendentes ?? [];
      setPendentes(lista);
      setPublicados(json.publicados ?? []);
      setRascunhos(Object.fromEntries(lista.map((item) => [item.id, paraRascunho(item)])));
      onCount(json.total ?? lista.length);
    } catch {
      setFeedback({ tipo: 'erro', texto: 'Erro de conexão ao carregar os pendentes.' });
    } finally {
      setCarregando(false);
    }
  }, [token, onCount]);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  function atualizarCampo(id: string, campo: keyof RascunhoEdicao, valor: string) {
    setRascunhos((atual) => ({
      ...atual,
      [id]: { ...atual[id], [campo]: valor },
    }));
  }

  async function executarAcao(
    item: Pendente,
    action: 'salvar_edicao_pendente' | 'aprovar_pendente' | 'recusar_pendente'
  ) {
    const rascunho = rascunhos[item.id];
    if (!rascunho) return;

    if (action === 'aprovar_pendente') {
      const confirmou = window.confirm(
        `Publicar "${rascunho.titulo}" no Hub agora? Confira link, datas, cidade e prazo antes.`
      );
      if (!confirmou) return;
    }
    if (action === 'recusar_pendente') {
      if (rascunho.motivo_recusa.trim().length < 3) {
        setFeedback({ tipo: 'erro', texto: 'Escreva o motivo interno antes de recusar.' });
        return;
      }
      const confirmou = window.confirm(`Recusar "${rascunho.titulo}"? Ele não entrará no site.`);
      if (!confirmou) return;
    }

    setAcaoEmCurso(`${item.id}:${action}`);
    setFeedback(null);
    try {
      const res = await fetch('/api/importar-torneio', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-admin-token': token,
        },
        body: JSON.stringify({
          action,
          torneio_id: item.id,
          motivo_recusa: rascunho.motivo_recusa,
          torneio: {
            titulo: rascunho.titulo,
            esporte: rascunho.esporte,
            data_inicio: rascunho.data_inicio,
            data_fim: rascunho.data_fim,
            prazo_inscricao: rascunho.prazo_inscricao,
            cidade: rascunho.cidade,
            estado: rascunho.estado,
            local_nome: rascunho.local_nome,
            endereco: rascunho.endereco,
            categorias: rascunho.categorias,
            modalidades: rascunho.modalidades
              .split(',')
              .map((valor) => valor.trim())
              .filter(Boolean),
            link_inscricao: rascunho.link_inscricao,
            valor_inscricao: rascunho.valor_inscricao,
            premiacao: rascunho.premiacao,
            descricao: rascunho.descricao,
            imagem_url: rascunho.imagem_url,
          },
        }),
      });
      const json = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (!res.ok || !json.ok) {
        setFeedback({ tipo: 'erro', texto: json.error || 'Não foi possível concluir a ação.' });
        return;
      }

      if (action === 'salvar_edicao_pendente') {
        setFeedback({ tipo: 'ok', texto: 'Edição salva. O torneio continua pendente, fora do site.' });
      } else {
        setPendentes((atual) => {
          const novaLista = atual.filter((pendente) => pendente.id !== item.id);
          onCount(novaLista.length);
          return novaLista;
        });
        setFeedback({
          tipo: 'ok',
          texto:
            action === 'aprovar_pendente'
              ? 'Torneio aprovado e publicado no Hub.'
              : 'Torneio recusado e fora da fila.',
        });
      }
      onChanged();
    } catch {
      setFeedback({ tipo: 'erro', texto: 'Erro de conexão ao concluir a ação.' });
    } finally {
      setAcaoEmCurso(null);
    }
  }

  async function despublicar(item: PublicadoOrganizador) {
    if (!window.confirm(`Remover "${item.titulo}" do site agora?`)) return;
    setAcaoEmCurso(`${item.id}:despublicar_publicado`);
    setFeedback(null);
    try {
      const res = await fetch('/api/importar-torneio', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-admin-token': token },
        body: JSON.stringify({ action: 'despublicar_publicado', torneio_id: item.id }),
      });
      const json = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (!res.ok || !json.ok) {
        setFeedback({ tipo: 'erro', texto: json.error || 'Não foi possível remover o torneio.' });
        return;
      }
      setPublicados((atual) => atual.filter((publicado) => publicado.id !== item.id));
      setFeedback({ tipo: 'ok', texto: 'Torneio removido do site.' });
      onChanged();
    } catch {
      setFeedback({ tipo: 'erro', texto: 'Erro de conexão ao remover o torneio.' });
    } finally {
      setAcaoEmCurso(null);
    }
  }

  return (
    <section className="space-y-4">
      <div className="rounded-3xl border border-white/12 bg-[#18181B] p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-[#F8F7F4]">
              Torneios enviados pelo organizador
            </h2>
            <p className="mt-1 max-w-2xl text-xs leading-relaxed text-[#A1A1AA]">
              Torneio válido do organizador entra no ar automaticamente. Aqui ficam só os envios
              suspeitos, com o motivo da conferência. Abaixo, os publicados pelo organizador podem
              ser removidos do site.
            </p>
          </div>
          <span className="rounded-full border border-[#A3E635]/40 bg-[#A3E635]/12 px-3 py-1 text-xs font-bold text-[#A3E635]">
            {pendentes.length} pendente{pendentes.length === 1 ? '' : 's'}
          </span>
        </div>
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

      {carregando ? (
        <div className="flex items-center gap-2 rounded-3xl border border-white/12 bg-[#18181B] p-6 text-sm text-[#A1A1AA]">
          <Loader2 className="h-4 w-4 animate-spin text-[#A3E635]" />
          Carregando envios pendentes...
        </div>
      ) : pendentes.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-white/16 bg-[#18181B] p-8 text-center">
          <Inbox className="mx-auto h-8 w-8 text-[#A3E635]" />
          <h3 className="mt-3 font-bold text-[#F8F7F4]">Nenhum envio suspeito aguardando conferência</h3>
          <p className="mx-auto mt-1 max-w-md text-xs leading-relaxed text-[#A1A1AA]">
            Envio válido publica automaticamente. Só aparece aqui o que falhou em alguma
            validação ou pareceu suspeito.
          </p>
        </div>
      ) : (
        pendentes.map((item) => {
          const rascunho = rascunhos[item.id];
          if (!rascunho) return null;
          const ocupado = acaoEmCurso?.startsWith(`${item.id}:`) ?? false;

          return (
            <article
              key={item.id}
              className="space-y-5 rounded-3xl border border-white/12 bg-[#18181B] p-6"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="font-mono text-[10px] uppercase tracking-wider text-[#A3E635]">
                    {item.status === 'rascunho' ? 'Rascunho fora do site' : 'Correção pendente'}
                  </p>
                  <h3 className="mt-1 text-lg font-bold text-[#F8F7F4]">{item.titulo}</h3>
                  <p className="mt-1 text-xs text-[#A1A1AA]">
                    Enviado em {formatarEnvio(item.enviado_em)}
                    {item.contato_organizador
                      ? ` · Contato do organizador: ${item.contato_organizador}`
                      : ' · Contato do organizador não registrado'}
                  </p>
                </div>
                <a
                  href={rascunho.link_inscricao}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-[#A3E635]/40 bg-[#A3E635]/12 px-3 text-xs font-semibold text-[#A3E635] hover:bg-[#A3E635]/20"
                >
                  Abrir link oficial
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              </div>

              {item.motivo_fila && (
                <p className="rounded-xl border border-amber-400/35 bg-amber-500/10 px-4 py-3 text-sm text-amber-100">
                  <strong>Por que caiu na conferência:</strong> {item.motivo_fila}
                </p>
              )}

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="space-y-1.5 sm:col-span-2">
                  <label htmlFor={`pendente-titulo-${item.id}`} className={labelClass}>
                    Nome do torneio
                  </label>
                  <input
                    id={`pendente-titulo-${item.id}`}
                    value={rascunho.titulo}
                    onChange={(e) => atualizarCampo(item.id, 'titulo', e.target.value)}
                    className={inputClass}
                  />
                </div>

                <div className="space-y-1.5">
                  <label htmlFor={`pendente-esporte-${item.id}`} className={labelClass}>
                    Esporte
                  </label>
                  <select
                    id={`pendente-esporte-${item.id}`}
                    value={rascunho.esporte}
                    onChange={(e) => atualizarCampo(item.id, 'esporte', e.target.value)}
                    className={`${inputClass} [&>option]:bg-[#18181B]`}
                  >
                    {ESPORTES.map((esporte) => (
                      <option key={esporte} value={esporte}>
                        {esporte}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor={`pendente-arena-${item.id}`} className={labelClass}>
                    Arena / clube
                  </label>
                  <input
                    id={`pendente-arena-${item.id}`}
                    value={rascunho.local_nome}
                    onChange={(e) => atualizarCampo(item.id, 'local_nome', e.target.value)}
                    className={inputClass}
                  />
                </div>

                <div className="space-y-1.5">
                  <label htmlFor={`pendente-cidade-${item.id}`} className={labelClass}>
                    Cidade
                  </label>
                  <input
                    id={`pendente-cidade-${item.id}`}
                    value={rascunho.cidade}
                    onChange={(e) => atualizarCampo(item.id, 'cidade', e.target.value)}
                    className={inputClass}
                  />
                </div>

                <div className="space-y-1.5">
                  <label htmlFor={`pendente-uf-${item.id}`} className={labelClass}>
                    UF
                  </label>
                  <select
                    id={`pendente-uf-${item.id}`}
                    value={rascunho.estado}
                    onChange={(e) => atualizarCampo(item.id, 'estado', e.target.value)}
                    className={`${inputClass} [&>option]:bg-[#18181B]`}
                  >
                    <option value="">Selecione</option>
                    {ESTADOS_BRASIL.map((estado) => (
                      <option key={estado.uf} value={estado.uf}>
                        {estado.uf} — {estado.nome}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor={`pendente-inicio-${item.id}`} className={labelClass}>
                    Data de início
                  </label>
                  <input
                    id={`pendente-inicio-${item.id}`}
                    type="date"
                    value={rascunho.data_inicio}
                    onChange={(e) => atualizarCampo(item.id, 'data_inicio', e.target.value)}
                    className={inputClass}
                  />
                </div>

                <div className="space-y-1.5">
                  <label htmlFor={`pendente-fim-${item.id}`} className={labelClass}>
                    Data de término
                  </label>
                  <input
                    id={`pendente-fim-${item.id}`}
                    type="date"
                    value={rascunho.data_fim}
                    onChange={(e) => atualizarCampo(item.id, 'data_fim', e.target.value)}
                    className={inputClass}
                  />
                </div>

                <div className="space-y-1.5">
                  <label htmlFor={`pendente-prazo-${item.id}`} className={labelClass}>
                    Prazo de inscrição
                  </label>
                  <input
                    id={`pendente-prazo-${item.id}`}
                    type="date"
                    value={rascunho.prazo_inscricao}
                    onChange={(e) => atualizarCampo(item.id, 'prazo_inscricao', e.target.value)}
                    className={inputClass}
                  />
                </div>

                <div className="space-y-1.5">
                  <label htmlFor={`pendente-valor-${item.id}`} className={labelClass}>
                    Valor informado
                  </label>
                  <input
                    id={`pendente-valor-${item.id}`}
                    value={rascunho.valor_inscricao}
                    onChange={(e) => atualizarCampo(item.id, 'valor_inscricao', e.target.value)}
                    className={inputClass}
                  />
                </div>

                <div className="space-y-1.5 sm:col-span-2">
                  <label htmlFor={`pendente-link-${item.id}`} className={labelClass}>
                    Link oficial de inscrição
                  </label>
                  <input
                    id={`pendente-link-${item.id}`}
                    type="url"
                    value={rascunho.link_inscricao}
                    onChange={(e) => atualizarCampo(item.id, 'link_inscricao', e.target.value)}
                    className={inputClass}
                  />
                </div>

                <div className="space-y-1.5">
                  <label htmlFor={`pendente-categorias-${item.id}`} className={labelClass}>
                    Categorias, separadas por vírgula
                  </label>
                  <input
                    id={`pendente-categorias-${item.id}`}
                    value={rascunho.categorias}
                    onChange={(e) => atualizarCampo(item.id, 'categorias', e.target.value)}
                    className={inputClass}
                  />
                </div>

                <div className="space-y-1.5">
                  <label htmlFor={`pendente-formatos-${item.id}`} className={labelClass}>
                    Formatos, separados por vírgula
                  </label>
                  <input
                    id={`pendente-formatos-${item.id}`}
                    value={rascunho.modalidades}
                    onChange={(e) => atualizarCampo(item.id, 'modalidades', e.target.value)}
                    className={inputClass}
                  />
                </div>

                <div className="space-y-1.5">
                  <label htmlFor={`pendente-endereco-${item.id}`} className={labelClass}>
                    Endereço
                  </label>
                  <input
                    id={`pendente-endereco-${item.id}`}
                    value={rascunho.endereco}
                    onChange={(e) => atualizarCampo(item.id, 'endereco', e.target.value)}
                    className={inputClass}
                  />
                </div>

                <div className="space-y-1.5">
                  <label htmlFor={`pendente-premiacao-${item.id}`} className={labelClass}>
                    Premiação
                  </label>
                  <input
                    id={`pendente-premiacao-${item.id}`}
                    value={rascunho.premiacao}
                    onChange={(e) => atualizarCampo(item.id, 'premiacao', e.target.value)}
                    className={inputClass}
                  />
                </div>

                <div className="space-y-1.5 sm:col-span-2">
                  <label htmlFor={`pendente-descricao-${item.id}`} className={labelClass}>
                    Descrição enviada
                  </label>
                  <textarea
                    id={`pendente-descricao-${item.id}`}
                    rows={3}
                    value={rascunho.descricao}
                    onChange={(e) => atualizarCampo(item.id, 'descricao', e.target.value)}
                    className="w-full rounded-xl border border-white/12 bg-[#0A0A0A] px-3.5 py-3 text-base text-[#F8F7F4] focus:border-[#A3E635] focus:outline-none sm:text-sm"
                  />
                </div>

                <div className="space-y-1.5 sm:col-span-2">
                  <label htmlFor={`pendente-imagem-${item.id}`} className={labelClass}>
                    Imagem enviada (link)
                  </label>
                  <input
                    id={`pendente-imagem-${item.id}`}
                    type="url"
                    value={rascunho.imagem_url}
                    onChange={(e) => atualizarCampo(item.id, 'imagem_url', e.target.value)}
                    className={inputClass}
                  />
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  variant="outline"
                  disabled={ocupado}
                  onClick={() => void executarAcao(item, 'salvar_edicao_pendente')}
                  className="h-11 rounded-xl border-white/18 bg-white/6 px-5 text-xs font-semibold text-[#F8F7F4] hover:bg-white/12"
                >
                  {acaoEmCurso === `${item.id}:salvar_edicao_pendente` ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Save className="h-4 w-4" />
                  )}
                  Salvar edição
                </Button>
                <Button
                  type="button"
                  variant="lime"
                  disabled={ocupado}
                  onClick={() => void executarAcao(item, 'aprovar_pendente')}
                  className="h-11 rounded-xl bg-[#A3E635] px-5 text-xs font-bold text-[#0A0A0A] hover:bg-[#84CC16]"
                >
                  {acaoEmCurso === `${item.id}:aprovar_pendente` ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <CheckCircle2 className="h-4 w-4" />
                  )}
                  Aprovar e publicar
                </Button>
              </div>

              <div className="space-y-2 rounded-2xl border border-red-400/25 bg-red-500/8 p-4">
                <label htmlFor={`pendente-motivo-${item.id}`} className={labelClass}>
                  Motivo interno da recusa
                </label>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <input
                    id={`pendente-motivo-${item.id}`}
                    value={rascunho.motivo_recusa}
                    onChange={(e) => atualizarCampo(item.id, 'motivo_recusa', e.target.value)}
                    placeholder="Ex.: link não confirma inscrição aberta"
                    className={`${inputClass} flex-1`}
                  />
                  <Button
                    type="button"
                    variant="outline"
                    disabled={ocupado}
                    onClick={() => void executarAcao(item, 'recusar_pendente')}
                    className="h-11 rounded-xl border-red-400/40 bg-red-500/12 px-5 text-xs font-semibold text-red-100 hover:bg-red-500/20"
                  >
                    {acaoEmCurso === `${item.id}:recusar_pendente` ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <XCircle className="h-4 w-4" />
                    )}
                    Recusar
                  </Button>
                </div>
              </div>
            </article>
          );
        })
      )}

      <div className="rounded-3xl border border-white/12 bg-[#18181B] p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-[#F8F7F4]">Publicados pelo organizador</h2>
            <p className="mt-1 text-xs leading-relaxed text-[#A1A1AA]">
              Torneios que entraram pelo formulário e estão no site. Remover tira do ar na hora.
            </p>
          </div>
          <span className="rounded-full border border-white/15 bg-white/5 px-3 py-1 text-xs font-bold text-[#F8F7F4]">
            {publicados.length} no ar
          </span>
        </div>
        {publicados.length === 0 ? (
          <p className="mt-4 text-xs text-[#A1A1AA]">Nenhum torneio de organizador publicado ainda.</p>
        ) : (
          <ul className="mt-4 divide-y divide-white/8">
            {publicados.map((item) => (
              <li key={item.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-[#F8F7F4]">{item.titulo}</p>
                  <p className="mt-0.5 text-xs text-[#A1A1AA]">
                    {item.esporte} · {item.data_inicio?.slice(0, 10)} · {item.cidade}/{item.estado} · {item.local_nome}
                    {item.publicacao_automatica ? ' · publicado automaticamente' : ' · aprovado no painel'}
                    {item.contato_organizador ? ` · contato: ${item.contato_organizador}` : ''}
                  </p>
                </div>
                <div className="flex shrink-0 gap-2">
                  <a
                    href={item.link_inscricao}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 text-xs font-semibold text-[#F8F7F4] hover:bg-white/10"
                  >
                    Link oficial
                    <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={acaoEmCurso === `${item.id}:despublicar_publicado`}
                    onClick={() => void despublicar(item)}
                    className="h-10 rounded-xl border-red-400/40 bg-red-500/12 px-3 text-xs font-semibold text-red-100 hover:bg-red-500/20"
                  >
                    {acaoEmCurso === `${item.id}:despublicar_publicado` ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Trash2 className="h-4 w-4" />
                    )}
                    Remover do site
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
