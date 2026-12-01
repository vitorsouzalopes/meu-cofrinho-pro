import { initializeApp, getApps } from "firebase/app";
import { getMessaging, getToken, isSupported, deleteToken } from "firebase/messaging";
import { supabase } from "@/integrations/supabase/client";
import { FIREBASE_CONFIG, VAPID_KEY, isFirebaseConfigured } from "@/constants/firebase";
import { Capacitor } from '@capacitor/core';
import { registerNativePush } from './native-push';

let appInstance: ReturnType<typeof initializeApp> | null = null;

const getApp = () => {
  if (appInstance) return appInstance;
  appInstance = getApps()[0] ?? initializeApp(FIREBASE_CONFIG);
  return appInstance;
};

export async function enableFcmPush(userId: string): Promise<{ ok: boolean; reason?: string; token?: string }> {
  try {
    if (Capacitor.isNativePlatform()) {
      await registerNativePush(userId);
      return { ok: true };
    }

    if (!isFirebaseConfigured()) {
      return { ok: false, reason: "Firebase não está configurado. Atualize src/constants/firebase.ts e public/firebase-messaging-sw.js." };
    }
    if (!(await isSupported())) {
      return { ok: false, reason: "Push não suportado neste navegador." };
    }

    const permission = await Notification.requestPermission();
    if (permission !== "granted") {
      return { ok: false, reason: "Permissão de notificação negada." };
    }

    let swReg = await navigator.serviceWorker.getRegistration("/firebase-messaging-sw.js");
    if (!swReg) {
      swReg = await navigator.serviceWorker.register("/firebase-messaging-sw.js");
    }
    
    // Aguarda o Service Worker estar pronto e ativo com timeout de 5s
    const swTimeout = new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error("Timeout ao aguardar ativação do Service Worker (possível restrição de iframe/preview).")), 5000)
    );

    await Promise.race([navigator.serviceWorker.ready, swTimeout]);

    // Garantir que o Service Worker está ativado antes de pedir o token
    const worker = swReg.installing || swReg.waiting;
    if (worker) {
      const workerStatePromise = new Promise<void>((resolve) => {
        worker.addEventListener("statechange", (e: any) => {
          if (e.target.state === "activated") resolve();
        });
      });
      await Promise.race([workerStatePromise, swTimeout]);
    }

    const messaging = getMessaging(getApp());
    const token = await getToken(messaging, { vapidKey: VAPID_KEY, serviceWorkerRegistration: swReg });

    if (!token) return { ok: false, reason: "Não foi possível obter token FCM." };

    // upsert by token (unique)
    const { error } = await supabase
      .from("fcm_tokens")
      .upsert(
        { user_id: userId, token, platform: "web", user_agent: navigator.userAgent },
        { onConflict: "token" },
      );

    if (error) return { ok: false, reason: error.message };
    return { ok: true, token };
  } catch (err: any) {
    return { ok: false, reason: err?.message || String(err) };
  }
}

export async function disableFcmPush(userId: string) {
  try {
    if (await isSupported()) {
      const messaging = getMessaging(getApp());
      try { await deleteToken(messaging); } catch { /* noop */ }
    }
    await supabase.from("fcm_tokens").delete().eq("user_id", userId);
  } catch (err) {
    console.warn("disableFcmPush:", err);
  }
}
