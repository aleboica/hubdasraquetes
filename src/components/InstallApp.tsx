import { useEffect, useState } from 'react';
import { Download, Share, X } from 'lucide-react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

type Plataforma = 'iphone' | 'interno' | 'samsung' | 'android' | 'outro';

function jaInstalado(): boolean {
  const standalone = window.matchMedia('(display-mode: standalone)').matches;
  const iosStandalone = (window.navigator as { standalone?: boolean }).standalone === true;
  return standalone || iosStandalone;
}

function detectarPlataforma(): Plataforma {
  const ua = window.navigator.userAgent || '';
  // Navegador interno de WhatsApp/Instagram/Facebook não oferece instalação.
  if (/WhatsApp|Instagram|FBAN|FBAV|FB_IAB|Line\/|; wv\)/i.test(ua)) return 'interno';
  if (/iPhone|iPad|iPod/i.test(ua)) return 'iphone';
  if (/SamsungBrowser/i.test(ua)) return 'samsung';
  if (/Android/i.test(ua)) return 'android';
  return 'outro';
}

/**
 * Botão "Instalar app" do Hub (PWA).
 *
 * No celular o botão fica SEMPRE visível (flutuante, canto inferior),
 * porque o evento de instalação do navegador (beforeinstallprompt)
 * nem sempre dispara: ele some se a pessoa dispensou uma vez, se o
 * navegador ainda não liberou ou se é navegador interno de rede social.
 * Antes o botão só existia quando esse evento disparava, então no
 * celular ele simplesmente não aparecia.
 *
 * - Se o navegador liberou a instalação direta, tocar instala de verdade.
 * - Se não liberou, tocar abre a instrução curta daquele aparelho
 *   (menu do Chrome, Samsung Internet, Compartilhar do iPhone ou
 *   abrir no navegador de verdade a partir de rede social).
 * - Se já está instalado e aberto como app, o botão some.
 * - No desktop, mantém o convite discreto quando o navegador libera.
 */
export function InstallApp() {
  const [instalado, setInstalado] = useState(false);
  const [promptEvento, setPromptEvento] = useState<BeforeInstallPromptEvent | null>(null);
  const [instrucaoAberta, setInstrucaoAberta] = useState(false);
  const [plataforma] = useState<Plataforma>(() =>
    typeof window === 'undefined' ? 'outro' : detectarPlataforma(),
  );

  useEffect(() => {
    if (jaInstalado()) {
      setInstalado(true);
      return;
    }

    const aoPoderInstalar = (event: Event) => {
      event.preventDefault();
      setPromptEvento(event as BeforeInstallPromptEvent);
    };
    const aoInstalar = () => {
      setInstalado(true);
      setPromptEvento(null);
      setInstrucaoAberta(false);
    };
    const midia = window.matchMedia('(display-mode: standalone)');
    const aoMudarModo = () => {
      if (jaInstalado()) aoInstalar();
    };

    window.addEventListener('beforeinstallprompt', aoPoderInstalar);
    window.addEventListener('appinstalled', aoInstalar);
    midia.addEventListener?.('change', aoMudarModo);
    return () => {
      window.removeEventListener('beforeinstallprompt', aoPoderInstalar);
      window.removeEventListener('appinstalled', aoInstalar);
      midia.removeEventListener?.('change', aoMudarModo);
    };
  }, []);

  if (instalado) return null;

  const tocarBotao = async () => {
    if (promptEvento) {
      await promptEvento.prompt();
      const escolha = await promptEvento.userChoice;
      setPromptEvento(null);
      if (escolha.outcome === 'accepted') {
        setInstalado(true);
        setInstrucaoAberta(false);
      } else {
        // Dispensou a janela do navegador: mostra o caminho manual,
        // sem esconder o botão para sempre como antes.
        setInstrucaoAberta(true);
      }
      return;
    }
    setInstrucaoAberta(true);
  };

  const instrucao = (() => {
    switch (plataforma) {
      case 'iphone':
        return (
          <>
            Toque em{' '}
            <Share className="inline h-4 w-4 align-[-2px]" aria-label="Compartilhar" />{' '}
            <strong>Compartilhar</strong>, depois em{' '}
            <strong>“Adicionar à Tela de Início”</strong> e em <strong>Adicionar</strong>.
          </>
        );
      case 'interno':
        return (
          <>
            Aqui dentro da rede social não dá para instalar. Toque no menu{' '}
            <strong>⋯</strong>, escolha <strong>“Abrir no navegador”</strong> e, já no
            Chrome ou Safari, toque em <strong>Instalar app</strong> de novo.
          </>
        );
      case 'samsung':
        return (
          <>
            Toque no menu <strong>≡</strong> do Samsung Internet, depois em{' '}
            <strong>“Adicionar página a”</strong> e em <strong>“Tela inicial”</strong>.
          </>
        );
      case 'android':
        return (
          <>
            Toque no menu <strong>⋮</strong> do Chrome, no canto de cima, e depois em{' '}
            <strong>“Instalar app”</strong> ou{' '}
            <strong>“Adicionar à tela inicial”</strong>.
          </>
        );
      default:
        return (
          <>
            Toque no menu <strong>⋮</strong> do navegador e procure{' '}
            <strong>“Instalar app”</strong> ou{' '}
            <strong>“Adicionar à tela inicial”</strong>.
          </>
        );
    }
  })();

  return (
    <>
      {/* Celular: botão flutuante sempre visível, fácil de achar. */}
      <button
        type="button"
        onClick={tocarBotao}
        aria-label="Instalar o app Hub das Raquetes"
        className="fixed right-4 bottom-4 z-40 inline-flex cursor-pointer items-center gap-2 rounded-full bg-[#A3E635] px-5 py-3 text-base font-bold text-[#0A0A0A] shadow-[0_12px_32px_var(--sombra)] transition-colors hover:bg-[#84CC16] sm:hidden"
        style={{ marginBottom: 'env(safe-area-inset-bottom)' }}
      >
        <Download className="h-5 w-5" />
        Instalar app
      </button>

      {/* Desktop: convite discreto só quando o navegador libera instalar. */}
      {promptEvento && (
        <div
          role="region"
          aria-label="Instalar o app Hub das Raquetes"
          className="fixed right-5 bottom-5 z-40 mx-0 hidden max-w-md items-center gap-3 rounded-2xl border border-[var(--linha)] bg-[var(--superficie)]/95 p-3 shadow-[0_12px_40px_var(--sombra)] backdrop-blur-md sm:flex"
        >
          <img
            src="/icons/icon-192.png"
            alt=""
            width={44}
            height={44}
            className="h-11 w-11 shrink-0 rounded-xl"
          />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-bold text-[var(--texto)]">
              Instale o Hub das Raquetes
            </p>
            <p className="text-xs leading-snug text-[var(--texto-suave)]">
              Todos os torneios na sua tela inicial, abrindo como app.
            </p>
          </div>
          <button
            type="button"
            onClick={tocarBotao}
            className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full bg-[#A3E635] px-4 py-2 text-sm font-bold text-[#0A0A0A] transition-colors hover:bg-[#84CC16]"
          >
            <Download className="h-4 w-4" />
            Instalar app
          </button>
        </div>
      )}

      {/* Instrução curta quando o navegador não libera instalar direto. */}
      {instrucaoAberta && (
        <div
          role="dialog"
          aria-label="Como instalar o app Hub das Raquetes"
          className="fixed inset-x-3 bottom-20 z-50 mx-auto max-w-md rounded-2xl border border-[var(--linha)] bg-[var(--superficie)] p-4 shadow-[0_16px_48px_var(--sombra)] sm:inset-x-auto sm:right-5 sm:bottom-24"
          style={{ marginBottom: 'env(safe-area-inset-bottom)' }}
        >
          <div className="flex items-start gap-3">
            <img
              src="/icons/icon-192.png"
              alt=""
              width={44}
              height={44}
              className="h-11 w-11 shrink-0 rounded-xl"
            />
            <div className="min-w-0 flex-1">
              <p className="text-base font-bold text-[var(--texto)]">
                Instalar o Hub das Raquetes
              </p>
              <p className="mt-1 text-sm leading-relaxed text-[var(--texto-suave)]">
                {instrucao}
              </p>
              <p className="mt-2 text-xs leading-snug text-[var(--texto-suave)]">
                Depois é só abrir pelo ícone novo na tela inicial, como qualquer app.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setInstrucaoAberta(false)}
              aria-label="Fechar instrução de instalação"
              className="shrink-0 cursor-pointer rounded-full p-1.5 text-[var(--texto-suave)] transition-colors hover:text-[var(--texto)]"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>
      )}
    </>
  );
}
