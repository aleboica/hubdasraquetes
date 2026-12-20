import { useEffect, useState, type FormEvent } from 'react';
import {
  CheckCircle2,
  ClipboardPaste,
  Link2,
  Loader2,
  Send,
  Sparkles,
  X,
} from 'lucide-react';
import { ESPORTES, ESTADOS_BRASIL, type Esporte } from '@/lib/constants';
import {
  detectarPlataformaPorUrl,
  getMinActiveDateSaoPauloISO,
} from '@/lib/torneios';
import { cn } from '@/lib/utils';
import type { Torneio } from '@/types/database';
import {
  FORMATOS_INGESTAO,
  parseWhatsAppOrInstagramText,
  previewPublicTournamentUrl,
  submitQuickTournament,
} from '@/services/ingestion';

interface EnvioRapidoTorneioModalProps {
  aberto: boolean;
  onFechar: () => void;
  onSucesso?: () => void;
  plataformaInicial?: string;
  torneioParaAtualizar?: Torneio | null;
}

export function EnvioRapidoTorneioModal({
  aberto,
  onFechar,
  onSucesso,
  plataformaInicial,
  torneioParaAtualizar,
}: EnvioRapidoTorneioModalProps) {
  const modoCorrecao = Boolean(torneioParaAtualizar);

  const [abaCaptura, setAbaCaptura] = useState<'formulario' | 'colar_texto'>('formulario');
  const [textoSocial, setTextoSocial] = useState('');

  const [esporte, setEsporte] = useState<Esporte | ''>('Beach Tennis');
  const [plataformaOrigem, setPlataformaOrigem] = useState('BoraProPlay');
  const [titulo, setTitulo] = useState('');
  const [cidade, setCidade] = useState('');
  const [estado, setEstado] = useState('');
  const [localNome, setLocalNome] = useState('');
  const [dataInicio, setDataInicio] = useState('');
  const [dataFim, setDataFim] = useState('');
  const [modalidades, setModalidades] = useState<string[]>([]);
  const [categoriasTexto, setCategoriasTexto] = useState('');
  const [prazoInscricao, setPrazoInscricao] = useState('');
  const [contatoOrganizador, setContatoOrganizador] = useState('');
  const [confirmacaoAberto, setConfirmacaoAberto] = useState(false);
  const [valorInscricao, setValorInscricao] = useState('');
  const [premiacao, setPremiacao] = useState('');
  const [linkInscricao, setLinkInscricao] = useState('');

  const [lendoUrl, setLendoUrl] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [avisoInfo, setAvisoInfo] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [concluidoMsg, setConcluidoMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!aberto) return;
    setErro(null);
    setAvisoInfo(null);
    setConcluidoMsg(null);

    if (torneioParaAtualizar) {
      setAbaCaptura('formulario');
      setEsporte(torneioParaAtualizar.esporte);
      setPlataformaOrigem(torneioParaAtualizar.plataforma_origem || 'BoraProPlay');
      setTitulo(torneioParaAtualizar.titulo);
      setCidade(torneioParaAtualizar.cidade);
      setEstado(torneioParaAtualizar.estado);
      setLocalNome(torneioParaAtualizar.local_nome);
      setDataInicio(torneioParaAtualizar.data_inicio);
      setDataFim(torneioParaAtualizar.data_fim ?? torneioParaAtualizar.data_inicio);
      setModalidades(
        torneioParaAtualizar.modalidades && torneioParaAtualizar.modalidades.length > 0
          ? torneioParaAtualizar.modalidades
          : []
      );
      setCategoriasTexto(
        torneioParaAtualizar.categorias && torneioParaAtualizar.categorias.length > 0
          ? torneioParaAtualizar.categorias.join(', ')
          : ''
      );
      setValorInscricao(torneioParaAtualizar.valor_inscricao ?? '');
      setPremiacao(torneioParaAtualizar.premiacao ?? '');
      setLinkInscricao(torneioParaAtualizar.link_inscricao);
      setPrazoInscricao(torneioParaAtualizar.prazo_inscricao?.slice(0, 10) ?? '');
      return;
    }

    if (plataformaInicial) {
      setPlataformaOrigem(plataformaInicial);
    }
  }, [aberto, plataformaInicial, torneioParaAtualizar]);

  useEffect(() => {
    if (!aberto) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onFechar();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [aberto, onFechar]);

  if (!aberto) return null;

  function toggleFormato(fmt: string) {
    setModalidades((prev) =>
      prev.includes(fmt) ? prev.filter((item) => item !== fmt) : [...prev, fmt]
    );
  }

  function handleExtrairTextoSocial() {
    if (!textoSocial.trim()) {
      setErro('Cole o texto da divulgação do WhatsApp ou Instagram antes de extrair.');
      return;
    }
    setErro(null);
    const parsed = parseWhatsAppOrInstagramText(textoSocial);
    if (parsed.titulo) setTitulo(parsed.titulo);
    if (parsed.esporte) setEsporte(parsed.esporte);
    if (parsed.plataforma_origem) setPlataformaOrigem(parsed.plataforma_origem);
    if (parsed.data_inicio) setDataInicio(parsed.data_inicio);
    if (parsed.data_fim) setDataFim(parsed.data_fim);
    if (parsed.cidade) setCidade(parsed.cidade);
    if (parsed.estado) setEstado(parsed.estado);
    if (parsed.local_nome) setLocalNome(parsed.local_nome);
    if (parsed.modalidades && parsed.modalidades.length > 0) setModalidades(parsed.modalidades);
    if (parsed.categorias && parsed.categorias.length > 0) {
      setCategoriasTexto(parsed.categorias.join(', '));
    }
    if (parsed.valor_inscricao) setValorInscricao(parsed.valor_inscricao);
    if (parsed.premiacao) setPremiacao(parsed.premiacao);
    if (parsed.link_inscricao) setLinkInscricao(parsed.link_inscricao);

    setAbaCaptura('formulario');
    setAvisoInfo('Dados extraídos do texto. Confira, complete prazo/categorias/formatos e envie para conferência.');
  }

  async function handleLerUrlPublica() {
    const cleanUrl = linkInscricao.trim();
    if (!cleanUrl) {
      setErro('Informe o link oficial do torneio (https://...) para extrair os dados.');
      return;
    }
    setLendoUrl(true);
    setErro(null);
    setAvisoInfo(null);

    const detected = detectarPlataformaPorUrl(cleanUrl);
    if (detected && detected !== 'Site Oficial' && !detected.includes('.')) {
      setPlataformaOrigem(detected);
    }

    try {
      const res = await previewPublicTournamentUrl(cleanUrl);
      if (!res.ok || !res.draft) {
        setAvisoInfo(
          res.error ||
            'Esta plataforma bloqueia leitura automática (ex.: app fechado). Complete os campos rápidos abaixo.'
        );
        return;
      }

      const d = res.draft;
      if (d.titulo) setTitulo(d.titulo);
      if (d.esporte) setEsporte(d.esporte);
      if (d.plataforma_origem) setPlataformaOrigem(d.plataforma_origem);
      if (d.data_inicio) setDataInicio(d.data_inicio);
      if (d.data_fim) setDataFim(d.data_fim);
      if (d.cidade) setCidade(d.cidade);
      if (d.estado) setEstado(d.estado);
      if (d.local_nome) setLocalNome(d.local_nome);
      if (d.modalidades && d.modalidades.length > 0) setModalidades(d.modalidades);
      if (d.categorias && d.categorias.length > 0) setCategoriasTexto(d.categorias.join(', '));
      if (d.valor_inscricao) setValorInscricao(d.valor_inscricao);
      if (res.aviso) setAvisoInfo(res.aviso);
    } finally {
      setLendoUrl(false);
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setErro(null);
    setConcluidoMsg(null);

    if (!esporte) {
      setErro('Selecione o esporte do torneio.');
      return;
    }
    if (!titulo.trim() || !dataInicio || !prazoInscricao || !cidade.trim() || !estado || !localNome.trim() || !linkInscricao.trim() || modalidades.length === 0 || !categoriasTexto.trim() || contatoOrganizador.trim().length < 5 || !confirmacaoAberto) {
      setErro('Preencha os dados reais: arena, cidade/UF, datas, prazo, formatos, categorias, contato e confirme que é aberto com inscrições abertas.');
      return;
    }
    const minDateD1 = getMinActiveDateSaoPauloISO();
    if (dataInicio < minDateD1) {
      setErro(`Informe uma data de início a partir de amanhã (${minDateD1}, horário de Brasília).`);
      return;
    }

    setEnviando(true);
    try {
      const categorias = categoriasTexto
        .split(/[,;|]/)
        .map((s) => s.trim())
        .filter(Boolean);

      const res = await submitQuickTournament(
        {
          titulo: titulo.trim(),
          esporte,
          plataforma_origem: plataformaOrigem,
          data_inicio: dataInicio,
          data_fim: dataFim || dataInicio,
          cidade: cidade.trim(),
          estado,
          local_nome: localNome.trim() || `${cidade.trim()} - ${estado}`,
          modalidades,
          categorias,
          valor_inscricao: valorInscricao.trim() || undefined,
          premiacao: premiacao.trim() || undefined,
          link_inscricao: linkInscricao.trim(),
          prazo_inscricao: prazoInscricao,
          contato_organizador: contatoOrganizador.trim(),
          confirmacao_aberto: confirmacaoAberto,
        },
        torneioParaAtualizar?.id
      );

      if (!res.ok) {
        setErro(res.error || 'Não foi possível salvar o torneio.');
        return;
      }

      if (res.updated) {
        setConcluidoMsg('Informações do torneio atualizadas com sucesso no calendário!');
      } else if (res.duplicados && res.duplicados > 0 && !res.inseridos) {
        setConcluidoMsg(
          'Este torneio já estava no calendário (dedupe_key) e teve as informações complementadas!'
        );
      } else {
        setConcluidoMsg('Recebido para conferência. Depois de confirmado, o torneio entra no calendário.');
      }

      onSucesso?.();
    } finally {
      setEnviando(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 p-0 backdrop-blur-sm sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="envio-rapido-titulo"
      onClick={onFechar}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="max-h-[92dvh] w-full max-w-2xl overflow-y-auto rounded-t-3xl border border-white/12 bg-[#141417] p-5 text-[#F8F7F4] shadow-2xl sm:rounded-3xl sm:p-6"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#A3E635]/35 bg-[#A3E635]/12 px-3 py-0.5 font-mono text-[11px] font-semibold uppercase tracking-wider text-[#A3E635]">
              {modoCorrecao ? 'Correção colaborativa' : 'Envio Rápido · 30 segundos'}
            </span>
            <h2 id="envio-rapido-titulo" className="mt-2 text-xl font-bold sm:text-2xl">
              {modoCorrecao
                ? 'Atualizar informações deste torneio'
                : 'Enviar ou importar torneio gratuitamente'}
            </h2>
            <p className="mt-1 text-xs text-[#A1A1AA] sm:text-sm">
              Ideal para etapas do BoraProPlay, Gripo, SportScore, Placar.app, Pró Torneios, CBBT/SPBT e arenas.
            </p>
          </div>

          <button
            type="button"
            onClick={onFechar}
            aria-label="Fechar janela"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-white/12 bg-white/5 text-[#F8F7F4] hover:bg-white/15 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Alternador: Formulário Rápido vs Colar texto WhatsApp/Instagram */}
        <div className="mt-4 grid grid-cols-2 gap-2 rounded-xl border border-white/10 bg-[#0A0A0A] p-1">
          <button
            type="button"
            onClick={() => setAbaCaptura('formulario')}
            className={cn(
              'rounded-lg px-3 py-2 text-xs font-semibold transition-colors cursor-pointer',
              abaCaptura === 'formulario'
                ? 'bg-[#A3E635] text-[#0A0A0A]'
                : 'text-[#A1A1AA] hover:text-white'
            )}
          >
            Formulário rápido (30s)
          </button>
          <button
            type="button"
            onClick={() => setAbaCaptura('colar_texto')}
            className={cn(
              'inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition-colors cursor-pointer',
              abaCaptura === 'colar_texto'
                ? 'bg-[#A3E635] text-[#0A0A0A]'
                : 'text-[#A1A1AA] hover:text-white'
            )}
          >
            <ClipboardPaste className="h-3.5 w-3.5" />
            Colar texto WhatsApp / Instagram
          </button>
        </div>

        {abaCaptura === 'colar_texto' ? (
          <div className="mt-4 space-y-3">
            <label htmlFor="texto-social-input" className="block text-xs font-medium text-[#D4D4D8]">
              Cole a mensagem de divulgação do grupo de WhatsApp ou legenda do Instagram (com data, arena e link):
            </label>
            <textarea
              id="texto-social-input"
              rows={7}
              value={textoSocial}
              onChange={(e) => setTextoSocial(e.target.value)}
              placeholder={`Exemplo:\n🏆 2º Open Arena Beach\n📅 20 a 22/03/2027\n📍 Arena Beach - Campinas/SP\n🎾 Beach Tennis — Dupla Masculina, Feminina, Mista e Super 8\nCategorias: Iniciante, D, C, B e Open\nInscrições no BoraProPlay: https://boraproplay.com.br/...`}
              className="w-full rounded-2xl border border-white/15 bg-[#0A0A0A] p-3.5 text-sm text-[#F8F7F4] placeholder:text-white/35 focus:border-[#A3E635] focus:outline-none"
            />
            {erro && (
              <p className="rounded-xl border border-red-400/35 bg-red-500/15 px-3.5 py-2 text-xs text-red-200">
                {erro}
              </p>
            )}
            <div className="flex flex-wrap justify-end gap-2">
              <button
                type="button"
                onClick={() => setAbaCaptura('formulario')}
                className="min-h-[44px] rounded-xl border border-white/15 px-4 text-xs font-semibold text-[#D4D4D8] hover:bg-white/10 cursor-pointer"
              >
                Preencher manualmente
              </button>
              <button
                type="button"
                onClick={handleExtrairTextoSocial}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#A3E635] px-5 text-sm font-bold text-[#0A0A0A] hover:bg-[#84CC16] cursor-pointer"
              >
                <Sparkles className="h-4 w-4" />
                Extrair dados e revisar
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-4 space-y-3.5">
            {avisoInfo && (
              <div className="rounded-xl border border-[#A3E635]/35 bg-[#A3E635]/10 px-3.5 py-2.5 text-xs text-[#E4E4E7]">
                {avisoInfo}
              </div>
            )}
            {erro && (
              <div className="rounded-xl border border-red-400/35 bg-red-500/15 px-3.5 py-2.5 text-xs text-red-200">
                {erro}
              </div>
            )}
            {concluidoMsg && (
              <div className="flex items-center gap-2 rounded-xl border border-emerald-400/40 bg-emerald-500/15 px-3.5 py-3 text-xs font-semibold text-emerald-200">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-[#A3E635]" />
                <span>{concluidoMsg}</span>
              </div>
            )}

            {/* Link oficial + botão Ler URL (Pró Torneios / páginas públicas) */}
            <div>
              <label htmlFor="er-link" className="block text-xs font-semibold text-[#D4D4D8]">
                Link de inscrição ou divulgação *
              </label>
              <div className="mt-1 flex flex-col gap-2 sm:flex-row">
                <input
                  id="er-link"
                  type="url"
                  required
                  value={linkInscricao}
                  onChange={(e) => {
                    const val = e.target.value;
                    setLinkInscricao(val);
                    const det = detectarPlataformaPorUrl(val);
                    if (det && det !== 'Site Oficial' && !det.includes('.')) {
                      setPlataformaOrigem(det);
                    }
                  }}
                  placeholder="https://protorneios.com.br/... ou link do app/Instagram"
                  className="h-11 flex-1 rounded-xl border border-white/15 bg-[#0A0A0A] px-3.5 text-sm text-[#F8F7F4] placeholder:text-white/35 focus:border-[#A3E635] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => void handleLerUrlPublica()}
                  disabled={lendoUrl || !linkInscricao.trim()}
                  className="inline-flex h-11 shrink-0 items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-white/6 px-3.5 text-xs font-semibold text-[#F8F7F4] transition-colors hover:border-[#A3E635]/50 hover:text-[#A3E635] disabled:opacity-50 cursor-pointer"
                >
                  {lendoUrl ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Link2 className="h-3.5 w-3.5 text-[#A3E635]" />}
                  Ler URL pública
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="er-esporte" className="block text-xs font-semibold text-[#D4D4D8]">
                  Esporte *
                </label>
                <select
                  id="er-esporte"
                  required
                  value={esporte}
                  onChange={(e) => setEsporte(e.target.value as Esporte)}
                  className="mt-1 h-11 w-full rounded-xl border border-white/15 bg-[#0A0A0A] px-3 text-sm text-[#F8F7F4] focus:border-[#A3E635] focus:outline-none [&>option]:bg-[#141417]"
                >
                  <option value="" disabled>
                    Selecione o esporte
                  </option>
                  {ESPORTES.map((esp) => (
                    <option key={esp} value={esp}>
                      {esp}
                    </option>
                  ))}
                </select>
              </div>

            </div>

            <div>
              <label htmlFor="er-titulo" className="block text-xs font-semibold text-[#D4D4D8]">
                Nome do torneio / etapa *
              </label>
              <input
                id="er-titulo"
                type="text"
                required
                value={titulo}
                onChange={(e) => setTitulo(e.target.value)}
                placeholder="Ex.: 3ª Etapa Open de Padel ou Super 8 Arena Beach"
                className="mt-1 h-11 w-full rounded-xl border border-white/15 bg-[#0A0A0A] px-3.5 text-sm text-[#F8F7F4] placeholder:text-white/35 focus:border-[#A3E635] focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
              <div className="sm:col-span-5">
                <label htmlFor="er-arena" className="block text-xs font-semibold text-[#D4D4D8]">
                  Arena / Clube *
                </label>
                <input
                  id="er-arena"
                  type="text"
                  required
                  value={localNome}
                  onChange={(e) => setLocalNome(e.target.value)}
                  placeholder="Nome da arena ou clube"
                  className="mt-1 h-11 w-full rounded-xl border border-white/15 bg-[#0A0A0A] px-3.5 text-sm text-[#F8F7F4] placeholder:text-white/35 focus:border-[#A3E635] focus:outline-none"
                />
              </div>
              <div className="sm:col-span-4">
                <label htmlFor="er-cidade" className="block text-xs font-semibold text-[#D4D4D8]">
                  Cidade *
                </label>
                <input
                  id="er-cidade"
                  type="text"
                  required
                  value={cidade}
                  onChange={(e) => setCidade(e.target.value)}
                  placeholder="Ex.: Campinas"
                  className="mt-1 h-11 w-full rounded-xl border border-white/15 bg-[#0A0A0A] px-3.5 text-sm text-[#F8F7F4] placeholder:text-white/35 focus:border-[#A3E635] focus:outline-none"
                />
              </div>
              <div className="sm:col-span-3">
                <label htmlFor="er-uf" className="block text-xs font-semibold text-[#D4D4D8]">
                  UF *
                </label>
                <select
                  id="er-uf"
                  required
                  value={estado}
                  onChange={(e) => setEstado(e.target.value)}
                  className="mt-1 h-11 w-full rounded-xl border border-white/15 bg-[#0A0A0A] px-2.5 text-sm text-[#F8F7F4] focus:border-[#A3E635] focus:outline-none [&>option]:bg-[#141417]"
                >
                  <option value="" disabled>UF</option>
                  {ESTADOS_BRASIL.map((uf) => (
                    <option key={uf.uf} value={uf.uf}>
                      {uf.uf}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="er-data-ini" className="block text-xs font-semibold text-[#D4D4D8]">
                  Data início (jogos) *
                </label>
                <input
                  id="er-data-ini"
                  type="date"
                  required
                  min={getMinActiveDateSaoPauloISO()}
                  value={dataInicio}
                  onChange={(e) => {
                    setDataInicio(e.target.value);
                    if (!dataFim || dataFim < e.target.value) {
                      setDataFim(e.target.value);
                    }
                  }}
                  className="mt-1 h-11 w-full rounded-xl border border-white/15 bg-[#0A0A0A] px-3.5 text-sm text-[#F8F7F4] [color-scheme:dark] focus:border-[#A3E635] focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="er-data-fim" className="block text-xs font-semibold text-[#D4D4D8]">
                  Data fim
                </label>
                <input
                  id="er-data-fim"
                  type="date"
                  min={dataInicio || undefined}
                  value={dataFim}
                  onChange={(e) => setDataFim(e.target.value)}
                  className="mt-1 h-11 w-full rounded-xl border border-white/15 bg-[#0A0A0A] px-3.5 text-sm text-[#F8F7F4] [color-scheme:dark] focus:border-[#A3E635] focus:outline-none"
                />
              </div>
            </div>

            {/* Formatos clicáveis */}
            <div>
              <span className="block text-xs font-semibold text-[#D4D4D8]">
                Formatos disputados
              </span>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {FORMATOS_INGESTAO.map((fmt) => {
                  const ativo = modalidades.includes(fmt);
                  return (
                    <button
                      key={fmt}
                      type="button"
                      onClick={() => toggleFormato(fmt)}
                      className={cn(
                        'rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer',
                        ativo
                          ? 'border-[#A3E635] bg-[#A3E635] text-[#0A0A0A]'
                          : 'border-white/12 bg-[#0A0A0A] text-[#D4D4D8] hover:border-white/25'
                      )}
                    >
                      {fmt}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
              <div className="sm:col-span-6">
                <label htmlFor="er-categorias" className="block text-xs font-semibold text-[#D4D4D8]">
                  Categorias (separadas por vírgula)
                </label>
                <input
                  id="er-categorias"
                  type="text"
                  value={categoriasTexto}
                  onChange={(e) => setCategoriasTexto(e.target.value)}
                  placeholder="Iniciante, D, C, B, A, Open"
                  className="mt-1 h-11 w-full rounded-xl border border-white/15 bg-[#0A0A0A] px-3.5 text-sm text-[#F8F7F4] focus:border-[#A3E635] focus:outline-none"
                />
              </div>
              <div className="sm:col-span-3">
                <label htmlFor="er-valor" className="block text-xs font-semibold text-[#D4D4D8]">
                  Inscrição (opcional)
                </label>
                <input
                  id="er-valor"
                  type="text"
                  value={valorInscricao}
                  onChange={(e) => setValorInscricao(e.target.value)}
                  placeholder="R$ 150,00"
                  className="mt-1 h-11 w-full rounded-xl border border-white/15 bg-[#0A0A0A] px-3 text-sm text-[#F8F7F4] placeholder:text-white/35 focus:border-[#A3E635] focus:outline-none"
                />
              </div>
              <div className="sm:col-span-3">
                <label htmlFor="er-premiacao" className="block text-xs font-semibold text-[#D4D4D8]">
                  Premiação (opcional)
                </label>
                <input
                  id="er-premiacao"
                  type="text"
                  value={premiacao}
                  onChange={(e) => setPremiacao(e.target.value)}
                  placeholder="R$ 5 mil"
                  className="mt-1 h-11 w-full rounded-xl border border-white/15 bg-[#0A0A0A] px-3 text-sm text-[#F8F7F4] placeholder:text-white/35 focus:border-[#A3E635] focus:outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="er-prazo" className="block text-xs font-semibold text-[#D4D4D8]">Prazo de inscrição *</label>
                <input id="er-prazo" type="date" required max={dataInicio || undefined} value={prazoInscricao} onChange={(e) => setPrazoInscricao(e.target.value)} className="mt-1 h-11 w-full rounded-xl border border-white/15 bg-[#0A0A0A] px-3.5 text-sm text-[#F8F7F4] [color-scheme:dark] focus:border-[#A3E635] focus:outline-none" />
              </div>
              <div>
                <label htmlFor="er-contato" className="block text-xs font-semibold text-[#D4D4D8]">Contato do organizador *</label>
                <input id="er-contato" type="text" required value={contatoOrganizador} onChange={(e) => setContatoOrganizador(e.target.value)} placeholder="WhatsApp ou e-mail (só para conferência)" className="mt-1 h-11 w-full rounded-xl border border-white/15 bg-[#0A0A0A] px-3.5 text-sm text-[#F8F7F4] placeholder:text-white/35 focus:border-[#A3E635] focus:outline-none" />
              </div>
            </div>
            <label className="flex items-start gap-2.5 text-sm text-[#D4D4D8]">
              <input type="checkbox" required checked={confirmacaoAberto} onChange={(e) => setConfirmacaoAberto(e.target.checked)} className="mt-1 h-4 w-4 accent-[#A3E635]" />
              Confirmo que é torneio aberto a qualquer atleta (não só sócios/membros/alunos) e que as inscrições estão abertas.
            </label>

            <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-white/10 pt-4">
              <button
                type="button"
                onClick={onFechar}
                className="min-h-[44px] rounded-xl border border-white/15 px-4 text-xs font-semibold text-[#D4D4D8] hover:bg-white/10 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={enviando}
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#A3E635] px-6 text-sm font-bold text-[#0A0A0A] transition-colors hover:bg-[#84CC16] disabled:opacity-60 cursor-pointer"
              >
                {enviando ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Send className="h-4 w-4" />
                )}
                {modoCorrecao ? 'Enviar correção' : 'Enviar para conferência'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
