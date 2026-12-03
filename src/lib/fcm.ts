import { initializeApp, getApps } from "firebase/app";
import { getMessaging, getToken, isSupported } from "firebase/messaging";import { supabase } from "@/integrations/supabase/client";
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
      const { status } = await registerNativePush(userId, true);
      if (status !== "granted") return { ok: false, reason: "Registro nativo indisponível: " + status };
      localStorage.removeItem(`push-disabled:${userId}`);      return { ok: true };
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

    const swReg = await navigator.serviceWorker.register("/firebase-messaging-sw.js", {
      scope: "/firebase-cloud-messaging-push-scope",
    });
    if (!swReg.active) {
      const worker = swReg.installing || swReg.waiting;
      if (!worker) throw new Error("Service worker de push indisponível.");
      await new Promise<void>((resolve, reject) => {
        const checkState = () => {
          if (worker.state === "activated") finish();
          if (worker.state === "redundant") finish(new Error("Falha no service worker."));
        };
        const finish = (error?: Error) => {
          clearTimeout(timeout);
          worker.removeEventListener("statechange", checkState);
          if (error) reject(error);
          else resolve();
        };
        const timeout = setTimeout(() => finish(new Error("Tempo limite do service worker.")), 5000);
        worker.addEventListener("statechange", checkState);
        checkState();    
      });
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

    localStorage.setItem(`push-token:${userId}`, token);
    if (error) return { ok: false, reason: error.message };
    return { ok: true, token };
  } catch (err: any) {
    return { ok: false, reason: err?.message || String(err) };
  }
}
export async function isDevicePushEnabled(userId: string) {
  const token = localStorage.getItem(`push-token:${userId}`);
  if (!token) return false;
  const { data, error } = await supabase.from("fcm_tokens").select("id")
    .eq("user_id", userId).eq("token", token).maybeSingle();
  if (error) throw error;
  return !!data;
}


export async function disableFcmPush(userId: string) {
  const key = `push-token:${userId}`;
  const token = localStorage.getItem(key);
  if (!token) return;
  const { error } = await supabase.from("fcm_tokens").delete()
    .eq("user_id", userId).eq("token", token);
  if (error) throw error;
  localStorage.setItem(`push-disabled:${userId}`, "true");
  localStorage.removeItem(key);}
