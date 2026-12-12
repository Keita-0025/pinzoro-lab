import type { AppUserRecord } from "@/infrastructure/db/mappers";

export interface AuthPort {
  isConfigured(): boolean;
  getCurrentUser(): Promise<AppUserRecord | null>;
  signInWithGoogle(): Promise<AppUserRecord | null>;
  completeOAuthCallbackUrl(callbackUrl: string): Promise<AppUserRecord | null>;
  updateDisplayName(displayName: string): Promise<AppUserRecord>;
  signOut(): Promise<void>;
  onAuthStateChange(listener: (user: AppUserRecord | null) => void): () => void;
}
