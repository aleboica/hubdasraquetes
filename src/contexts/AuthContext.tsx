import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { neon } from '@/lib/neon';
import type { Perfil, TipoConta } from '@/types/database';

export interface AuthUser {
  id: string;
  email: string;
  name?: string | null;
}

export interface SignUpPayload {
  nome: string;
  email: string;
  password: string;
  tipo_conta: TipoConta;
  cidade: string;
  estado: string;
  esportes_favoritos: string[];
}

interface AuthActionResult {
  error: string | null;
}

interface AuthContextValue {
  user: AuthUser | null;
  perfil: Perfil | null;
  loading: boolean;
  signIn: (email: string, password: string) => Promise<AuthActionResult>;
  signUp: (payload: SignUpPayload) => Promise<AuthActionResult>;
  signOut: () => Promise<void>;
  refreshPerfil: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

function translateAuthError(message?: string | null): string {
  if (!message) return 'Ocorreu um erro inesperado. Tente novamente.';
  const lower = message.toLowerCase();

  if (
    lower.includes('invalid email or password') ||
    lower.includes('invalid credentials') ||
    lower.includes('incorrect')
  ) {
    return 'Email ou senha incorretos. Verifique seus dados e tente novamente.';
  }
  if (lower.includes('already exists') || lower.includes('duplicate') || lower.includes('in use')) {
    return 'Já existe uma conta cadastrada com este email. Faça login ou use outro email.';
  }
  if (lower.includes('password') && (lower.includes('short') || lower.includes('at least'))) {
    return 'A senha deve ter no mínimo 6 caracteres.';
  }
  if (lower.includes('valid email') || lower.includes('invalid email')) {
    return 'Informe um endereço de email válido.';
  }
  if (lower.includes('network') || lower.includes('failed to fetch')) {
    return 'Não foi possível conectar ao servidor. Verifique sua conexão e tente novamente.';
  }
  return message;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const sessionQuery = neon.auth.useSession();
  const sessionUser = sessionQuery.data?.user ?? null;
  const sessionPending = sessionQuery.isPending;

  const [perfil, setPerfil] = useState<Perfil | null>(null);
  const [perfilLoading, setPerfilLoading] = useState(false);

  const user: AuthUser | null = useMemo(() => {
    if (!sessionUser) return null;
    return {
      id: sessionUser.id,
      email: sessionUser.email,
      name: sessionUser.name,
    };
  }, [sessionUser]);

  const fetchPerfil = useCallback(async (userId: string) => {
    setPerfilLoading(true);
    try {
      const { data, error } = await neon
        .from('perfis')
        .select('*')
        .eq('id', userId)
        .maybeSingle();

      if (error) {
        console.error('[HubRaquets] Erro ao carregar perfil:', error);
        setPerfil(null);
      } else {
        setPerfil((data as Perfil | null) ?? null);
      }
    } catch (err) {
      console.error('[HubRaquets] Falha ao buscar perfil:', err);
      setPerfil(null);
    } finally {
      setPerfilLoading(false);
    }
  }, []);

  useEffect(() => {
    if (sessionPending) return;
    if (user?.id) {
      void fetchPerfil(user.id);
    } else {
      setPerfil(null);
    }
  }, [user?.id, sessionPending, fetchPerfil]);

  const refreshPerfil = useCallback(async () => {
    if (user?.id) {
      await fetchPerfil(user.id);
    }
  }, [user?.id, fetchPerfil]);

  const signIn = useCallback(
    async (email: string, password: string): Promise<AuthActionResult> => {
      try {
        const result = await neon.auth.signIn.email({
          email: email.trim().toLowerCase(),
          password,
        });

        if (result.error) {
          return { error: translateAuthError(result.error.message) };
        }

        const loggedUserId = result.data?.user?.id;
        if (loggedUserId) {
          await fetchPerfil(loggedUserId);
        }

        return { error: null };
      } catch (err) {
        const message = err instanceof Error ? err.message : null;
        return { error: translateAuthError(message) };
      }
    },
    [fetchPerfil]
  );

  const signUp = useCallback(
    async (payload: SignUpPayload): Promise<AuthActionResult> => {
      try {
        const cleanEmail = payload.email.trim().toLowerCase();
        const cleanName = payload.nome.trim();

        const result = await neon.auth.signUp.email({
          name: cleanName,
          email: cleanEmail,
          password: payload.password,
        });

        if (result.error) {
          return { error: translateAuthError(result.error.message) };
        }

        // Garante que o token da sessão esteja sincronizado antes de gravar o perfil com RLS
        await neon.auth.getSession();

        const newUserId = result.data?.user?.id;
        if (newUserId) {
          const { data: savedPerfil, error: perfilError } = await neon
            .from('perfis')
            .upsert(
              {
                id: newUserId,
                nome: cleanName,
                email: cleanEmail,
                tipo_conta: payload.tipo_conta,
                cidade: payload.cidade.trim() || null,
                estado: payload.estado || null,
                esportes_favoritos: payload.esportes_favoritos,
              },
              { onConflict: 'id' }
            )
            .select()
            .single();

          if (perfilError) {
            console.error('[HubRaquets] Erro ao salvar perfil no Neon:', perfilError);
            return {
              error:
                'Sua conta foi criada, mas houve um problema ao salvar os dados do perfil. Tente entrar novamente.',
            };
          }

          setPerfil(savedPerfil as Perfil);
        }

        return { error: null };
      } catch (err) {
        const message = err instanceof Error ? err.message : null;
        return { error: translateAuthError(message) };
      }
    },
    []
  );

  const signOut = useCallback(async () => {
    try {
      await neon.auth.signOut();
    } finally {
      setPerfil(null);
    }
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      perfil,
      loading: sessionPending || (Boolean(user) && perfilLoading && !perfil),
      signIn,
      signUp,
      signOut,
      refreshPerfil,
    }),
    [user, perfil, sessionPending, perfilLoading, signIn, signUp, signOut, refreshPerfil]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth deve ser utilizado dentro de um AuthProvider');
  }
  return ctx;
}
