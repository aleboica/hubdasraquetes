import { useState, type FormEvent } from 'react';
import { Bell, CheckCircle2, ChevronDown, Loader2, Send } from 'lucide-react';
import { ESPORTES, ESTADOS_BRASIL } from '@/lib/constants';
import { Button } from '@/components/ui/button';

const DESTINO_EMAIL = 'ale.boica@outlook.com.br';
const CATEGORIAS_ALERTA = ['Iniciante', 'Categoria D', 'Categoria C', 'Categoria B', 'Categoria A', 'Open / Pro', 'Mista'];

export function RadarAlertasSection() {
  const [modo, setModo] = useState<'alerta' | 'sugerir'>('alerta');
  const [nome, setNome] = useState('');
  const [contato, setContato] = useState('');
  const [esporte, setEsporte] = useState<string>('Beach Tennis');
  const [estado, setEstado] = useState('SP');
  const [cidade, setCidade] = useState('');
  const [categoria, setCategoria] = useState('Categoria C');
  const [detalhes, setDetalhes] = useState('');
  const [honey, setHoney] = useState('');

  const [enviando, setEnviando] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ tipo: 'ok' | 'erro'; texto: string } | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (honey) return;
    setStatusMsg(null);

    if (nome.trim().length < 2) {
      setStatusMsg({ tipo: 'erro', texto: 'Informe seu nome para ativar o radar.' });
      return;
    }

    if (contato.trim().length < 5) {
      setStatusMsg({
        tipo: 'erro',
        texto: 'Informe um e-mail ou WhatsApp válido para receber os avisos.',
      });
      return;
    }

    if (modo === 'alerta' && !cidade.trim()) {
      setStatusMsg({ tipo: 'erro', texto: 'Informe sua cidade para filtrar as etapas certas.' });
      return;
    }

    if (modo === 'sugerir' && !detalhes.trim()) {
      setStatusMsg({
        tipo: 'erro',
        texto: 'Informe o nome, cidade ou link do torneio que não encontrou.',
      });
      return;
    }

    setEnviando(true);
    try {
      const payload =
        modo === 'alerta'
          ? {
              _subject: `Radar de Alertas (${esporte} · ${cidade.trim()}/${estado}) — Hub das Raquetes`,
              _template: 'table',
              _captcha: 'false',
              Tipo: 'Alerta de novos torneios para atleta',
              Nome: nome.trim(),
              Contato: contato.trim(),
              Esporte: esporte,
              Estado: estado,
              Cidade: cidade.trim(),
              Categoria: categoria,
            }
          : {
              _subject: 'Torneio não encontrado / Sugestão — Hub das Raquetes',
              _template: 'table',
              _captcha: 'false',
              Tipo: 'Aviso de torneio não encontrado',
              Nome: nome.trim(),
              Contato: contato.trim(),
              Esporte: esporte,
              Local: cidade.trim() ? `${cidade.trim()} - ${estado}` : estado,
              Detalhes_ou_Link: detalhes.trim(),
            };

      const response = await fetch(
        `https://formsubmit.co/ajax/${DESTINO_EMAIL}`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
          body: JSON.stringify(payload),
        }
      );

      const data = await response.json().catch(() => ({}));
      if (!response.ok || data.success === false || data.success === 'false') {
        throw new Error(data.message || String(response.status));
      }

      setNome('');
      setContato('');
      setCidade('');
      setDetalhes('');
      setStatusMsg({
        tipo: 'ok',
        texto:
          modo === 'alerta'
            ? 'Radar ativado. Avisaremos assim que abrir torneio na sua cidade e categoria.'
            : 'Recebido. Vamos conferir esse campeonato e publicar no calendário.',
      });
    } catch {
      setStatusMsg({
        tipo: 'erro',
        texto: 'Não foi possível enviar agora. Se preferir, fale direto pelo WhatsApp.',
      });
    } finally {
      setEnviando(false);
    }
  }

  return (
    <section
      id="alertas"
      className="relative isolate flex min-h-[90vh] items-center overflow-hidden border-t border-white/10 bg-[#0A0A0A] px-4 py-20 text-[#F8F7F4] sm:px-6 sm:py-28 lg:px-8"
      aria-labelledby="alertas-titulo"
    >
      {/* Arte atmosférica de fundo dissolvida em #0A0A0A */}
      <img
        src="/assets/img/radar-alertas.webp"
        alt=""
        aria-hidden="true"
        loading="lazy"
        className="arte arte--fundo"
      />

      <div className="relative z-10 mx-auto w-full max-w-3xl">
        <div className="painel-vidro">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
            <span className="inline-flex items-center gap-2 font-mono text-[11px] font-semibold tracking-[0.24em] text-[#A3E635] uppercase">
              <Bell className="h-3.5 w-3.5" />
              04 · Radar de Alertas para Atletas
            </span>

            <div className="inline-flex rounded-full border border-white/12 bg-[#0A0A0A]/80 p-1">
              <button
                type="button"
                onClick={() => {
                  setModo('alerta');
                  setStatusMsg(null);
                }}
                className={`rounded-full px-3 py-1 text-xs font-semibold transition-colors cursor-pointer ${
                  modo === 'alerta'
                    ? 'bg-[#A3E635] text-[#0A0A0A]'
                    : 'text-[#A1A1AA] hover:text-[#F8F7F4]'
                }`}
              >
                Receber alertas
              </button>
              <button
                type="button"
                onClick={() => {
                  setModo('sugerir');
                  setStatusMsg(null);
                }}
                className={`rounded-full px-3 py-1 text-xs font-semibold transition-colors cursor-pointer ${
                  modo === 'sugerir'
                    ? 'bg-[#A3E635] text-[#0A0A0A]'
                    : 'text-[#A1A1AA] hover:text-[#F8F7F4]'
                }`}
              >
                Não encontrou?
              </button>
            </div>
          </div>

          <h2
            id="alertas-titulo"
            className="mt-4 text-3xl font-bold leading-tight tracking-[-0.025em] text-[#F8F7F4] sm:text-4xl"
          >
            {modo === 'alerta'
              ? 'Saiba antes quando abrir chave na sua cidade.'
              : 'Avise qual torneio ficou fora do calendário.'}
          </h2>

          <p className="mt-2.5 text-sm leading-relaxed text-[#D4D4D8]">
            {modo === 'alerta'
              ? 'Escolha modalidade, região e categoria. Enviamos aviso apenas quando surgir torneio público dentro do seu perfil.'
              : 'Envie o nome do campeonato, arena ou link de inscrição para incluirmos a etapa no Hub das Raquetes.'}
          </p>

          <form onSubmit={handleSubmit} className="mt-7 grid grid-cols-1 gap-4 sm:grid-cols-2" noValidate>
            <input
              type="text"
              name="_honey"
              tabIndex={-1}
              autoComplete="off"
              value={honey}
              onChange={(e) => setHoney(e.target.value)}
              className="pointer-events-none absolute -left-[9999px] opacity-0"
              aria-hidden="true"
            />

            <div className="space-y-1.5">
              <label htmlFor="alerta-esporte" className="block text-xs font-medium text-[#A1A1AA]">
                Esporte
              </label>
              <div className="relative">
                <select
                  id="alerta-esporte"
                  value={esporte}
                  onChange={(e) => setEsporte(e.target.value)}
                  disabled={enviando}
                  className="h-12 w-full appearance-none rounded-xl border border-white/12 bg-[#0A0A0A]/80 pr-9 pl-4 text-base text-[#F8F7F4] focus:border-[#A3E635] focus:outline-none sm:text-sm cursor-pointer [&>option]:bg-[#18181B]"
                >
                  <option value="Todos os esportes">Todos os esportes</option>
                  {ESPORTES.map((esp) => (
                    <option key={esp} value={esp}>
                      {esp}
                    </option>
                  ))}
                </select>
                <ChevronDown className="pointer-events-none absolute top-1/2 right-3 h-4 w-4 -translate-y-1/2 text-[#A3E635]" />
              </div>
            </div>

            {modo === 'alerta' ? (
              <div className="space-y-1.5">
                <label htmlFor="alerta-categoria" className="block text-xs font-medium text-[#A1A1AA]">
                  Categoria
                </label>
                <div className="relative">
                  <select
                    id="alerta-categoria"
                    value={categoria}
                    onChange={(e) => setCategoria(e.target.value)}
                    disabled={enviando}
                    className="h-12 w-full appearance-none rounded-xl border border-white/12 bg-[#0A0A0A]/80 pr-9 pl-4 text-base text-[#F8F7F4] focus:border-[#A3E635] focus:outline-none sm:text-sm cursor-pointer [&>option]:bg-[#18181B]"
                  >
                    {CATEGORIAS_ALERTA.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                  <ChevronDown className="pointer-events-none absolute top-1/2 right-3 h-4 w-4 -translate-y-1/2 text-[#A3E635]" />
                </div>
              </div>
            ) : (
              <div className="space-y-1.5">
                <label htmlFor="alerta-uf-sug" className="block text-xs font-medium text-[#A1A1AA]">
                  Estado (UF)
                </label>
                <div className="relative">
                  <select
                    id="alerta-uf-sug"
                    value={estado}
                    onChange={(e) => setEstado(e.target.value)}
                    disabled={enviando}
                    className="h-12 w-full appearance-none rounded-xl border border-white/12 bg-[#0A0A0A]/80 pr-9 pl-4 text-base text-[#F8F7F4] focus:border-[#A3E635] focus:outline-none sm:text-sm cursor-pointer [&>option]:bg-[#18181B]"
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
            )}

            {modo === 'alerta' && (
              <>
                <div className="space-y-1.5">
                  <label htmlFor="alerta-uf" className="block text-xs font-medium text-[#A1A1AA]">
                    Estado (UF)
                  </label>
                  <div className="relative">
                    <select
                      id="alerta-uf"
                      value={estado}
                      onChange={(e) => setEstado(e.target.value)}
                      disabled={enviando}
                      className="h-12 w-full appearance-none rounded-xl border border-white/12 bg-[#0A0A0A]/80 pr-9 pl-4 text-base text-[#F8F7F4] focus:border-[#A3E635] focus:outline-none sm:text-sm cursor-pointer [&>option]:bg-[#18181B]"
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
                  <label htmlFor="alerta-cidade" className="block text-xs font-medium text-[#A1A1AA]">
                    Cidade *
                  </label>
                  <input
                    id="alerta-cidade"
                    type="text"
                    required
                    placeholder="Ex: São Paulo, Campinas, Florianópolis"
                    value={cidade}
                    onChange={(e) => setCidade(e.target.value)}
                    disabled={enviando}
                    className="h-12 w-full rounded-xl border border-white/12 bg-[#0A0A0A]/80 px-4 text-base text-[#F8F7F4] placeholder:text-white/35 focus:border-[#A3E635] focus:outline-none sm:text-sm"
                  />
                </div>
              </>
            )}

            <div className="space-y-1.5">
              <label htmlFor="alerta-nome" className="block text-xs font-medium text-[#A1A1AA]">
                Seu nome *
              </label>
              <input
                id="alerta-nome"
                type="text"
                required
                placeholder="Ex: Rafael Costa"
                value={nome}
                onChange={(e) => setNome(e.target.value)}
                disabled={enviando}
                className="h-12 w-full rounded-xl border border-white/12 bg-[#0A0A0A]/80 px-4 text-base text-[#F8F7F4] placeholder:text-white/35 focus:border-[#A3E635] focus:outline-none sm:text-sm"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="alerta-contato" className="block text-xs font-medium text-[#A1A1AA]">
                E-mail ou WhatsApp *
              </label>
              <input
                id="alerta-contato"
                type="text"
                required
                placeholder="voce@email.com.br ou (11) 99999-0000"
                value={contato}
                onChange={(e) => setContato(e.target.value)}
                disabled={enviando}
                className="h-12 w-full rounded-xl border border-white/12 bg-[#0A0A0A]/80 px-4 text-base text-[#F8F7F4] placeholder:text-white/35 focus:border-[#A3E635] focus:outline-none sm:text-sm"
              />
            </div>

            {modo === 'sugerir' && (
              <div className="space-y-1.5 sm:col-span-2">
                <label htmlFor="alerta-detalhes" className="block text-xs font-medium text-[#A1A1AA]">
                  Nome do torneio, arena ou link de inscrição *
                </label>
                <textarea
                  id="alerta-detalhes"
                  rows={3}
                  required
                  placeholder="Informe cidade, data aproximada, nome da etapa e link (LetzPlay, OTicket, Sympla, etc.)"
                  value={detalhes}
                  onChange={(e) => setDetalhes(e.target.value)}
                  disabled={enviando}
                  className="w-full resize-y rounded-xl border border-white/12 bg-[#0A0A0A]/80 px-4 py-3 text-base text-[#F8F7F4] placeholder:text-white/35 focus:border-[#A3E635] focus:outline-none sm:text-sm"
                />
              </div>
            )}

            {statusMsg && (
              <div
                role="status"
                className={`flex items-start gap-2 rounded-xl border px-4 py-3 text-sm font-medium sm:col-span-2 ${
                  statusMsg.tipo === 'ok'
                    ? 'border-[#A3E635]/40 bg-[#A3E635]/12 text-[#d9f99d]'
                    : 'border-red-400/35 bg-red-500/15 text-red-200'
                }`}
              >
                {statusMsg.tipo === 'ok' && <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />}
                <span>{statusMsg.texto}</span>
              </div>
            )}

            <div className="pt-1 sm:col-span-2">
              <Button
                type="submit"
                variant="lime"
                size="lg"
                disabled={enviando}
                className="h-12 w-full rounded-full bg-[#A3E635] font-bold text-[#0A0A0A] hover:bg-[#84CC16] sm:w-auto sm:px-8"
              >
                {enviando ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Enviando...
                  </>
                ) : (
                  <>
                    <Send className="h-4 w-4" />
                    {modo === 'alerta' ? 'Ativar alerta de vagas' : 'Enviar torneio para o radar'}
                  </>
                )}
              </Button>
            </div>
          </form>
        </div>
      </div>
    </section>
  );
}
