import { useState, type FormEvent } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  Building2,
  Check,
  Eye,
  EyeOff,
  Loader2,
  UserRound,
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { ESPORTES, ESTADOS_BRASIL } from '@/lib/constants';
import type { TipoConta } from '@/types/database';
import { Logo } from '@/components/Logo';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { cn } from '@/lib/utils';

const PERFIL_OPCOES: {
  value: TipoConta;
  titulo: string;
  descricao: string;
  icon: typeof UserRound;
}[] = [
  {
    value: 'atleta',
    titulo: 'Sou Atleta',
    descricao: 'Salve torneios e organize jogos com sua dupla',
    icon: UserRound,
  },
  {
    value: 'organizador',
    titulo: 'Sou Organizador / Arena',
    descricao: 'Adicione seus torneios com o link oficial das inscrições',
    icon: Building2,
  },
];

export default function CadastroPage() {
  const { user, loading, signUp } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const [tipoConta, setTipoConta] = useState<TipoConta>('atleta');
  const [nome, setNome] = useState('');
  const [email, setEmail] = useState('');
  const [cidade, setCidade] = useState('');
  const [estado, setEstado] = useState('');
  const [esportesFavoritos, setEsportesFavoritos] = useState<string[]>(['Beach Tennis']);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const redirectTo =
    (location.state as { from?: string } | null)?.from || '/';

  if (!loading && user) {
    return <Navigate to={redirectTo} replace />;
  }

  function toggleEsporte(esporte: string) {
    setEsportesFavoritos((prev) =>
      prev.includes(esporte)
        ? prev.filter((item) => item !== esporte)
        : [...prev, esporte]
    );
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setErrorMessage(null);

    if (!nome.trim()) {
      setErrorMessage('Informe seu nome completo ou nome da arena/organização.');
      return;
    }

    if (!email.trim() || !email.includes('@')) {
      setErrorMessage('Informe um endereço de email válido.');
      return;
    }

    if (password.length < 6) {
      setErrorMessage('A senha deve ter no mínimo 6 caracteres.');
      return;
    }

    if (password !== confirmPassword) {
      setErrorMessage('As senhas não coincidem. Confira e tente novamente.');
      return;
    }

    setSubmitting(true);
    const { error } = await signUp({
      nome,
      email,
      password,
      tipo_conta: tipoConta,
      cidade,
      estado,
      esportes_favoritos: esportesFavoritos,
    });
    setSubmitting(false);

    if (error) {
      setErrorMessage(error);
      return;
    }

    navigate(redirectTo, { replace: true });
  }

  const nomeLabel =
    tipoConta === 'atleta' ? 'Nome completo' : 'Nome do Organizador ou Arena';

  return (
    <div className="min-h-screen bg-slate-50 px-4 py-8 sm:px-6 lg:py-12">
      <div className="mx-auto w-full max-w-2xl space-y-6">
        <div className="flex flex-col items-center text-center">
          <Link to="/" className="mb-2 inline-block">
            <Logo size="lg" />
          </Link>
          <p className="max-w-md text-sm text-slate-500">
            Crie sua conta gratuita para organizar seus torneios ou divulgar campeonatos com link de
            inscrição
          </p>
        </div>

        <Card className="border-slate-200/80 shadow-md">
          <CardHeader className="space-y-1 pb-4">
            <CardTitle className="text-2xl">Criar conta gratuita</CardTitle>
            <CardDescription>
              Escolha seu perfil para personalizar sua experiência no HubRaquets
            </CardDescription>
          </CardHeader>

          <CardContent>
            <form onSubmit={handleSubmit} className="space-y-5" noValidate>
              {errorMessage && (
                <div
                  role="alert"
                  className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-3.5 py-3 text-sm text-red-700"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{errorMessage}</span>
                </div>
              )}

              {/* Seleção do tipo de perfil */}
              <div className="space-y-2">
                <Label>Qual é o seu perfil?</Label>
                <div className="grid gap-2.5 sm:grid-cols-2">
                  {PERFIL_OPCOES.map((opcao) => {
                    const Icon = opcao.icon;
                    const selected = tipoConta === opcao.value;
                    return (
                      <button
                        key={opcao.value}
                        type="button"
                        onClick={() => setTipoConta(opcao.value)}
                        className={cn(
                          'flex flex-col items-start rounded-xl border p-3.5 text-left transition-all cursor-pointer',
                          selected
                            ? 'border-emerald-600 bg-emerald-50/70 ring-2 ring-emerald-600/20'
                            : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50'
                        )}
                      >
                        <div className="mb-2 flex w-full items-center justify-between">
                          <span
                            className={cn(
                              'flex h-8 w-8 items-center justify-center rounded-lg',
                              selected
                                ? 'bg-emerald-600 text-white'
                                : 'bg-slate-100 text-slate-600'
                            )}
                          >
                            <Icon className="h-4 w-4" />
                          </span>
                          {selected && (
                            <span className="flex h-5 w-5 items-center justify-center rounded-full bg-emerald-600 text-white">
                              <Check className="h-3 w-3" />
                            </span>
                          )}
                        </div>
                        <span className="text-sm font-bold text-slate-900">{opcao.titulo}</span>
                        <span className="mt-0.5 text-xs leading-snug text-slate-500">
                          {opcao.descricao}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Nome e Email */}
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="nome">{nomeLabel} *</Label>
                  <Input
                    id="nome"
                    type="text"
                    placeholder={
                      tipoConta === 'atleta' ? 'Ex: Mariana Silva' : 'Ex: Arena Barra Beach'
                    }
                    value={nome}
                    onChange={(e) => setNome(e.target.value)}
                    disabled={submitting}
                    required
                  />
                </div>

                <div className="space-y-2">
                  <Label htmlFor="email">Email *</Label>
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
              </div>

              {/* Cidade e Estado */}
              <div className="grid gap-4 sm:grid-cols-3">
                <div className="space-y-2 sm:col-span-2">
                  <Label htmlFor="cidade">Cidade</Label>
                  <Input
                    id="cidade"
                    type="text"
                    placeholder="Ex: Florianópolis"
                    value={cidade}
                    onChange={(e) => setCidade(e.target.value)}
                    disabled={submitting}
                  />
                </div>

                <div className="space-y-2">
                  <Label htmlFor="estado">Estado (UF)</Label>
                  <select
                    id="estado"
                    value={estado}
                    onChange={(e) => setEstado(e.target.value)}
                    disabled={submitting}
                    className="flex h-10 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 focus-visible:border-emerald-600 disabled:opacity-50"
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

              {/* Esportes de interesse */}
              <div className="space-y-2">
                <Label>Esportes de interesse</Label>
                <div className="flex flex-wrap gap-2">
                  {ESPORTES.map((esporte) => {
                    const active = esportesFavoritos.includes(esporte);
                    return (
                      <button
                        key={esporte}
                        type="button"
                        onClick={() => toggleEsporte(esporte)}
                        className={cn(
                          'inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-all cursor-pointer',
                          active
                            ? 'border-slate-900 bg-slate-900 text-white shadow-xs'
                            : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50'
                        )}
                      >
                        {active && <Check className="h-3.5 w-3.5 text-lime-400" />}
                        {esporte}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Senha e Confirmar senha */}
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="password">Senha *</Label>
                  <div className="relative">
                    <Input
                      id="password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      placeholder="Mínimo 6 caracteres"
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

                <div className="space-y-2">
                  <Label htmlFor="confirmPassword">Confirmar senha *</Label>
                  <Input
                    id="confirmPassword"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    placeholder="Repita sua senha"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    disabled={submitting}
                    required
                  />
                </div>
              </div>

              <Button type="submit" size="lg" className="w-full" disabled={submitting}>
                {submitting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Criando conta...
                  </>
                ) : (
                  <>
                    Criar conta gratuita
                    <ArrowRight className="h-4 w-4" />
                  </>
                )}
              </Button>
            </form>

            <div className="mt-6 flex flex-col items-center justify-between gap-3 border-t border-slate-100 pt-5 text-sm sm:flex-row">
              <p className="text-slate-600">
                Já tem conta?{' '}
                <Link
                  to="/login"
                  state={{ from: redirectTo }}
                  className="font-semibold text-emerald-700 hover:text-emerald-800 hover:underline"
                >
                  Faça login
                </Link>
              </p>

              <Link
                to="/"
                className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 transition-colors hover:text-slate-800"
              >
                Explorar calendário sem login
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
