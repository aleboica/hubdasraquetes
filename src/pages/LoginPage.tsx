import { useState, type FormEvent } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { AlertCircle, ArrowRight, Calendar, Eye, EyeOff, Loader2, ShieldCheck, Trophy } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { Logo } from '@/components/Logo';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';

export default function LoginPage() {
  const { user, loading, signIn } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const redirectTo =
    (location.state as { from?: string } | null)?.from || '/';

  if (!loading && user) {
    return <Navigate to={redirectTo} replace />;
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setErrorMessage(null);

    if (!email.trim() || !password) {
      setErrorMessage('Preencha seu email e sua senha para entrar.');
      return;
    }

    if (password.length < 6) {
      setErrorMessage('A senha deve ter no mínimo 6 caracteres.');
      return;
    }

    setSubmitting(true);
    const { error } = await signIn(email, password);
    setSubmitting(false);

    if (error) {
      setErrorMessage(error);
      return;
    }

    navigate(redirectTo, { replace: true });
  }

  return (
    <div className="min-h-screen bg-slate-50 lg:grid lg:grid-cols-12">
      {/* Painel institucional lateral (Desktop) */}
      <aside className="relative hidden overflow-hidden bg-slate-900 p-10 text-white lg:col-span-5 lg:flex lg:flex-col lg:justify-between">
        <div
          className="pointer-events-none absolute -top-24 -right-24 h-80 w-80 rounded-full bg-emerald-500/20 blur-3xl"
          aria-hidden="true"
        />
        <div
          className="pointer-events-none absolute -bottom-24 -left-24 h-80 w-80 rounded-full bg-orange-500/20 blur-3xl"
          aria-hidden="true"
        />

        <div className="relative z-10">
          <Link to="/" className="inline-block">
            <Logo size="lg" light />
          </Link>
        </div>

        <div className="relative z-10 space-y-6">
          <Badge variant="accent" className="border-orange-400/30 bg-orange-500/15 text-orange-200">
            Calendário Nacional Gratuito
          </Badge>
          <h1 className="text-3xl font-extrabold leading-tight tracking-tight text-white xl:text-4xl">
            O ponto de encontro central dos esportes de raquete no Brasil.
          </h1>
          <p className="text-sm leading-relaxed text-slate-300">
            Beach Tennis, Tênis, Padel e Pickleball reunidos em um único calendário inteligente,
            atualizado diariamente com torneios de todo o país.
          </p>

          <div className="grid gap-3 pt-2 text-sm text-slate-200">
            <div className="flex items-start gap-3 rounded-xl border border-white/10 bg-white/5 p-3.5">
              <Calendar className="mt-0.5 h-5 w-5 shrink-0 text-emerald-400" />
              <div>
                <p className="font-semibold text-white">Sua agenda de torneios e duplas</p>
                <p className="text-xs text-slate-300">
                  Salve campeonatos, acompanhe inscrições e envie cards no WhatsApp para sua dupla.
                </p>
              </div>
            </div>
            <div className="flex items-start gap-3 rounded-xl border border-white/10 bg-white/5 p-3.5">
              <Trophy className="mt-0.5 h-5 w-5 shrink-0 text-orange-400" />
              <div>
                <p className="font-semibold text-white">Vitrine para arenas e organizadores</p>
                <p className="text-xs text-slate-300">
                  Divulgue torneios gratuitamente e acompanhe cliques de inscrição em tempo real.
                </p>
              </div>
            </div>
          </div>
        </div>

        <div className="relative z-10 flex items-center gap-2 text-xs text-slate-400">
          <ShieldCheck className="h-4 w-4 text-emerald-400" />
          <span>Autenticação segura via Neon Auth</span>
        </div>
      </aside>

      {/* Área do formulário */}
      <main className="flex min-h-screen flex-col items-center justify-center px-4 py-10 sm:px-6 lg:col-span-7">
        <div className="w-full max-w-md space-y-6">
          <div className="flex flex-col items-center text-center">
            <Link to="/" className="mb-2 inline-block">
              <Logo size="lg" />
            </Link>
            <p className="text-sm text-slate-500">
              Entre na sua conta para gerenciar sua agenda ou divulgar torneios
            </p>
          </div>

          <Card className="border-slate-200/80 shadow-md">
            <CardHeader className="space-y-1 pb-4">
              <CardTitle className="text-2xl">Bem-vindo de volta</CardTitle>
              <CardDescription>
                Use seu email e senha cadastrados no HubRaquets
              </CardDescription>
            </CardHeader>

            <CardContent>
              <form onSubmit={handleSubmit} className="space-y-4" noValidate>
                {errorMessage && (
                  <div
                    role="alert"
                    className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-3.5 py-3 text-sm text-red-700"
                  >
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                    <span>{errorMessage}</span>
                  </div>
                )}

                <div className="space-y-2">
                  <Label htmlFor="email">Email</Label>
                  <Input
                    id="email"
                    type="email"
                    autoComplete="email"
                    placeholder="voce@exemplo.com.br"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    disabled={submitting}
                    required
                  />
                </div>

                <div className="space-y-2">
                  <Label htmlFor="password">Senha</Label>
                  <div className="relative">
                    <Input
                      id="password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="current-password"
                      placeholder="Mínimo de 6 caracteres"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      disabled={submitting}
                      className="pr-10"
                      required
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      className="absolute inset-y-0 right-0 flex items-center pr-3 text-slate-400 hover:text-slate-600 cursor-pointer"
                      aria-label={showPassword ? 'Ocultar senha' : 'Mostrar senha'}
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>

                <Button
                  type="submit"
                  size="lg"
                  className="w-full"
                  disabled={submitting}
                >
                  {submitting ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Entrando...
                    </>
                  ) : (
                    <>
                      Entrar
                      <ArrowRight className="h-4 w-4" />
                    </>
                  )}
                </Button>
              </form>

              <div className="mt-6 space-y-3 border-t border-slate-100 pt-5 text-center text-sm">
                <p className="text-slate-600">
                  Não tem conta?{' '}
                  <Link
                    to="/cadastro"
                    state={{ from: redirectTo }}
                    className="font-semibold text-emerald-700 hover:text-emerald-800 hover:underline"
                  >
                    Cadastre-se gratuitamente
                  </Link>
                </p>

                <Link
                  to="/"
                  className="inline-flex items-center justify-center gap-1.5 text-xs font-medium text-slate-500 transition-colors hover:text-slate-800"
                >
                  Explorar calendário sem login
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            </CardContent>
          </Card>
        </div>
      </main>
    </div>
  );
}
