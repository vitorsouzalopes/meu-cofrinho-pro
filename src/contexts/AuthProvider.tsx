import { useEffect, useState, ReactNode, useCallback, useRef } from "react";
import { Session, User } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import { Capacitor } from "@capacitor/core";
import { App as CapacitorApp } from "@capacitor/app";
import { AuthContext } from "./AuthContext";

export const AuthProvider = ({ children }: { children: ReactNode }) => {
  const [state, setState] = useState<{
    session: Session | null;
    user: User | null;
    isAdmin: boolean;
    loading: boolean;
    pushStatus: string | null;
    pushChecked: boolean;
  }>({
    session: null,
    user: null,
    isAdmin: false,
    loading: true,
    pushStatus: null,
    pushChecked: false,
  });

  const checkingPushRef = useRef(false);

  const checkPushPermission = useCallback(async (force = false) => {
    if (!state.user) return;
    if (!force && (state.pushChecked || checkingPushRef.current)) return;

    if (!Capacitor.isNativePlatform()) {
      setState(prev => ({ ...prev, pushStatus: 'web', pushChecked: true }));
      return;
    }

    console.log("[AuthProvider] Checking push permission...");
    checkingPushRef.current = true;

    try {
      // Dynamic import to avoid TDZ/Circular dependency during auth state change
      const { registerNativePush } = await import("@/lib/native-push");
      const res = await registerNativePush(state.user.id);
      setState(prev => ({ ...prev, pushStatus: res.status, pushChecked: true }));
    } catch (e) {
      console.error("[AuthProvider] Push check failed:", e);
      setState(prev => ({ ...prev, pushStatus: 'error', pushChecked: true }));
    } finally {
      checkingPushRef.current = false;
    }
  }, [state.user, state.pushChecked]);

  useEffect(() => {
    let isMounted = true;

    let revision = 0;

    const checkAdmin = async (userId: string) => {
      try {
        const { data } = await supabase
          .from("user_roles")
          .select("role")
          .eq("user_id", userId)
          .eq("role", "admin")
          .maybeSingle();
        return !!data;
      } catch {
        return false;
      }
    };

    if (Capacitor.isNativePlatform()) {
      CapacitorApp.addListener('appUrlOpen', async (event) => {
        const url = event.url;
        if (url && (url.includes('access_token') || url.includes('code='))) {
          try {
            const { Browser } = await import("@capacitor/browser");
            await Browser.close();
          } catch (e) {
            // Ignore if browser not open
          }

          const hashIdx = url.indexOf('#');
          if (hashIdx !== -1) {
            const hash = url.substring(hashIdx + 1);
            const params = new URLSearchParams(hash);
            const accessToken = params.get('access_token');
            const refreshToken = params.get('refresh_token');
            if (accessToken && refreshToken) {
              await supabase.auth.setSession({
                access_token: accessToken,
                refresh_token: refreshToken
              });
            }
          }
        }
      });
    }

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!isMounted) return;
      const current = ++revision;
      const user = session?.user ?? null;
      setState(prev => {
        const sameUser = !!user && prev.user?.id === user.id;
        return {
          ...prev, session, user, loading: false,
          isAdmin: sameUser && prev.isAdmin,
          pushChecked: sameUser && prev.pushChecked,
          pushStatus: sameUser ? prev.pushStatus : null
        };
      });
      if (user) {
        setTimeout(async () => {
          if (!isMounted || current !== revision) return;
          const isAdmin = await checkAdmin(user.id);
          if (isMounted && current === revision) {
            setState(prev => ({ ...prev, isAdmin }));
          }
        }, 0);
      }
    });

    return () => {
      isMounted = false;
      subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (state.user && !state.pushChecked && !state.loading) {
      const t = setTimeout(() => {
        checkPushPermission();
      }, 1500); // Wait for app to be stable
      return () => clearTimeout(t);
    }
  }, [state.user, state.pushChecked, state.loading, checkPushPermission]);

  const signOut = async () => {
    await supabase.auth.signOut();
  };

  const skipPush = () => {
    setState(prev => ({ ...prev, pushStatus: 'skipped', pushChecked: true }));
  };

  return (
    <AuthContext.Provider value={{
      ...state,
      signOut,
      checkPushPermission,
      skipPush
    }}>
      {children}
    </AuthContext.Provider>
  );
};
