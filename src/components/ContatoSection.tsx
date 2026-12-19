import { useState, type FormEvent } from 'react';
import { CheckCircle2, Loader2, Mail, Send } from 'lucide-react';
import { Button } from '@/components/ui/button';

const DESTINO_EMAIL = 'ale.boica@outlook.com.br';

export function ContatoSection() {
  const [nome, setNome] = useState('');
  const [email, setEmail] = useState('');
  const [torneioInfo, setTorneioInfo] = useState('');
  const [mensagem, setMensagem] = useState('');
  const [honey, setHoney] = useState('');

  const [enviando, setEnviando] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ tipo: 'ok' | 'erro'; texto: string } | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (honey) return; // anti-spam honeypot
    setStatusMsg(null);

    if (nome.trim().length < 2) {
      setStatusMsg({ tipo: 'erro', texto: 'Informe seu nome para podermos responder.' });
      return;
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setStatusMsg({ tipo: 'erro', texto: 'Informe um e-mail válido.' });
      return;
    }

    if (!torneioInfo.trim() && !mensagem.trim()) {
      setStatusMsg({
        tipo: 'erro',
        texto: 'Conte qual torneio, cidade ou site você não encontrou.',
      });
      return;
    }

    setEnviando(true);
    try {
      const response = await fetch(
        `https://formsubmit.co/ajax/${DESTINO_EMAIL}`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
          body: JSON.stringify({
            _subject: 'Torneio não encontrado — HUB das Raquetes',
            _template: 'table',
            _captcha: 'false',
            Nome: nome.trim(),
            Email: email.trim(),
            Torneio_ou_Site: torneioInfo.trim() || 'Não informado',
            Mensagem: mensagem.trim() || 'Solicitação enviada pelo site HUB das Raquetes.',
          }),
        }
      );

      const data = await response.json().catch(() => ({}));
      if (!response.ok || data.success === false || data.success === 'false') {
        throw new Error(data.message || String(response.status));
      }

      setNome('');
      setEmail('');
      setTorneioInfo('');
      setMensagem('');
      setStatusMsg({
        tipo: 'ok',
        texto: 'Mensagem enviada com sucesso! Vamos conferir esse torneio e atualizar o calendário.',
      });
    } catch {
      setStatusMsg({
        tipo: 'erro',
        texto: 'Não foi possível enviar agora. Se preferir, fale direto pelo botão do WhatsApp.',
      });
    } finally {
      setEnviando(false);
    }
  }

  return (
    <section
      id="contato"
      className="tema-fixo-escuro relative isolate overflow-hidden bg-[#0B1F1A] px-4 py-20 text-white sm:px-6 sm:py-24 lg:px-8"
      aria-labelledby="contato-titulo"
    >
      {/* Arte editorial fundida ao fundo #0B1F1A sem cantos nem bordas */}
      <img
        src="/assets/img/contato.webp"
        alt=""
        aria-hidden="true"
        loading="lazy"
        className="arte arte--fundo"
      />

      <div className="relative z-10 mx-auto max-w-3xl">
        <div className="painel-vidro">
          <span className="mb-3 inline-flex items-center gap-2 text-[11px] font-bold tracking-[0.26em] text-[#A3E635] uppercase">
            <Mail className="h-3.5 w-3.5" />
            02 · Não encontrou seu torneio?
          </span>

          <h2
            id="contato-titulo"
            className="text-2xl font-extrabold leading-tight tracking-tight text-white sm:text-4xl"
          >
            Avise a gente por e-mail que colocamos no calendário.
          </h2>

          <p className="mt-2.5 text-sm leading-relaxed text-[#c6d6cf]">
            Sentiu falta de algum campeonato da sua cidade, arena ou site de inscrições? Mande os
            detalhes abaixo e nossa equipe inclui no <strong>HUB das Raquetes</strong>.
          </p>

          <form onSubmit={handleSubmit} className="mt-7 grid grid-cols-1 gap-4 sm:grid-cols-2" noValidate>
            {/* Campo anti-spam oculto */}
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
              <label htmlFor="contato-nome" className="block text-xs font-semibold text-[#c6d6cf]">
                Seu nome *
              </label>
              <input
                id="contato-nome"
                type="text"
                required
                placeholder="Ex: Rafael Costa"
                value={nome}
                onChange={(e) => setNome(e.target.value)}
                disabled={enviando}
                className="h-12 w-full rounded-xl border border-white/15 bg-white/6 px-4 text-base text-white placeholder:text-white/40 transition-colors focus:border-[#A3E635] focus:bg-white/10 focus:outline-none sm:text-sm"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="contato-email" className="block text-xs font-semibold text-[#c6d6cf]">
                Seu e-mail *
              </label>
              <input
                id="contato-email"
                type="email"
                required
                placeholder="voce@email.com.br"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                disabled={enviando}
                className="h-12 w-full rounded-xl border border-white/15 bg-white/6 px-4 text-base text-white placeholder:text-white/40 transition-colors focus:border-[#A3E635] focus:bg-white/10 focus:outline-none sm:text-sm"
              />
            </div>

            <div className="space-y-1.5 sm:col-span-2">
              <label htmlFor="contato-torneio" className="block text-xs font-semibold text-[#c6d6cf]">
                Nome do torneio, cidade ou link de inscrição
              </label>
              <input
                id="contato-torneio"
                type="text"
                placeholder="Ex: Open de Beach Tennis em Campinas — link ou nome da arena"
                value={torneioInfo}
                onChange={(e) => setTorneioInfo(e.target.value)}
                disabled={enviando}
                className="h-12 w-full rounded-xl border border-white/15 bg-white/6 px-4 text-base text-white placeholder:text-white/40 transition-colors focus:border-[#A3E635] focus:bg-white/10 focus:outline-none sm:text-sm"
              />
            </div>

            <div className="space-y-1.5 sm:col-span-2">
              <label htmlFor="contato-msg" className="block text-xs font-semibold text-[#c6d6cf]">
                Detalhes adicionais
              </label>
              <textarea
                id="contato-msg"
                rows={3}
                placeholder="Esporte, data aproximada, categorias ou qualquer informação útil..."
                value={mensagem}
                onChange={(e) => setMensagem(e.target.value)}
                disabled={enviando}
                className="w-full resize-y rounded-xl border border-white/15 bg-white/6 px-4 py-3 text-base text-white placeholder:text-white/40 transition-colors focus:border-[#A3E635] focus:bg-white/10 focus:outline-none sm:text-sm"
              />
            </div>

            {statusMsg && (
              <div
                role="status"
                className={`flex items-start gap-2 rounded-xl border px-4 py-3 text-sm font-medium sm:col-span-2 ${
                  statusMsg.tipo === 'ok'
                    ? 'border-[#A3E635]/40 bg-[#A3E635]/15 text-[#d9f99d]'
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
                className="h-12 w-full rounded-full sm:w-auto sm:px-8"
              >
                {enviando ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Enviando...
                  </>
                ) : (
                  <>
                    <Send className="h-4 w-4" />
                    Enviar torneio por e-mail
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
