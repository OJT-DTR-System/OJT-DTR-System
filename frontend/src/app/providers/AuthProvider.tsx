import { useQueryClient } from "@tanstack/react-query";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { LoadingAnimation } from "@/components/Loader/LoadingAnimation";
import {
  clearAuthToken,
  getAuthToken,
  setAuthToken,
  setUnauthorizedHandler,
} from "@/lib/api/client";
import { authApi } from "@/lib/api/endpoints/auth";
import type { LoginPayload, User } from "@/types/auth";

interface AuthContextValue {
  user: User | null;
  isLoading: boolean;
  isAuthenticated: boolean;
  login: (payload: LoginPayload) => Promise<User>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<User | null>;
  updateUser: (nextUser: User) => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(() =>
    Boolean(getAuthToken()),
  );
  const [isLoggingOut, setIsLoggingOut] = useState(false);

  const refreshUser = useCallback(async (): Promise<User | null> => {
    if (!getAuthToken()) {
      setUser(null);
      setIsLoading(false);
      return null;
    }

    try {
      const currentUser = await authApi.me();
      setUser(currentUser);
      return currentUser;
    } catch {
      clearAuthToken();
      setUser(null);
      return null;
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      setUser(null);
      queryClient.clear();
    });

    return () => setUnauthorizedHandler(null);
  }, [queryClient]);

  useEffect(() => {
    if (getAuthToken()) {
      void refreshUser();
    }
  }, [refreshUser]);

  const login = useCallback(async (payload: LoginPayload): Promise<User> => {
    const { token, user: loggedInUser } = await authApi.login(payload);
    setAuthToken(token);
    setUser(loggedInUser);
    return loggedInUser;
  }, []);

  const logout = useCallback(async (): Promise<void> => {
    setIsLoggingOut(true);
    try {
      if (getAuthToken()) {
        await authApi.logout();
      }
    } catch {
      // Clear local session even if server token was already revoked.
    } finally {
      clearAuthToken();
      setUser(null);
      queryClient.clear();
      setIsLoggingOut(false);
    }
  }, [queryClient]);

  const updateUser = useCallback((nextUser: User) => {
    setUser(nextUser);
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      isLoading,
      isAuthenticated: user !== null,
      login,
      logout,
      refreshUser,
      updateUser,
    }),
    [user, isLoading, login, logout, refreshUser, updateUser],
  );

  return (
    <AuthContext.Provider value={value}>
      {children}
      {isLoggingOut && <LoadingAnimation overlay label="Signing out..." />}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
}
