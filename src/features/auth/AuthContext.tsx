import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { supabaseAuthPort } from "@/infrastructure/auth/supabaseAuth";
import type { AppUserRecord } from "@/infrastructure/db/mappers";

interface AuthContextValue {
  readonly configured: boolean;
  readonly loading: boolean;
  readonly user: AppUserRecord | null;
  readonly error: string | null;
  signInWithGoogle(): Promise<void>;
  updateDisplayName(displayName: string): Promise<boolean>;
  signOut(): Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { readonly children: ReactNode }) {
  const configured = supabaseAuthPort.isConfigured();
  const [loading, setLoading] = useState(configured);
  const [user, setUser] = useState<AppUserRecord | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!configured) return;
    let active = true;

    void supabaseAuthPort
      .getCurrentUser()
      .then((current) => {
        if (active) setUser(current);
      })
      .catch((err: unknown) => {
        if (active) setError(err instanceof Error ? err.message : "認証状態の取得に失敗しました");
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    const unsubscribe = supabaseAuthPort.onAuthStateChange((nextUser) => {
      if (active) setUser(nextUser);
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, [configured]);

  const signInWithGoogle = useCallback(async () => {
    setError(null);
    setLoading(true);
    try {
      const signedIn = await supabaseAuthPort.signInWithGoogle();
      if (signedIn) setUser(signedIn);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "ログインに失敗しました");
    } finally {
      setLoading(false);
    }
  }, []);

  const updateDisplayName = useCallback(async (displayName: string) => {
    setError(null);
    setLoading(true);
    try {
      const updated = await supabaseAuthPort.updateDisplayName(displayName);
      setUser(updated);
      return true;
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "表示名の更新に失敗しました");
      return false;
    } finally {
      setLoading(false);
    }
  }, []);

  const signOut = useCallback(async () => {
    setError(null);
    setLoading(true);
    try {
      await supabaseAuthPort.signOut();
      setUser(null);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "ログアウトに失敗しました");
    } finally {
      setLoading(false);
    }
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      configured,
      loading,
      user,
      error,
      signInWithGoogle,
      updateDisplayName,
      signOut,
    }),
    [configured, loading, user, error, signInWithGoogle, updateDisplayName, signOut],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth は AuthProvider 配下で使用してください");
  }
  return context;
}
