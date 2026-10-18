"use client";

import { Bell } from "lucide-react";
import { useEffect, useState } from "react";

const STORAGE_KEY      = "lm_last_notif_date";
const SUB_STORED_KEY   = "lm_push_subscribed";
const BANNER_DISMISSED_KEY = "infinity-notifications-dismissed";

type Props = {
  alertCount: number;
  unvisitedCount: number;
  overdueContentCount: number;
  openRemindersCount: number;
};

async function subscribeToPush() {
  if (!("serviceWorker" in navigator) || !("PushManager" in window)) return;
  const publicKey = process.env.NEXT_PUBLIC_VAPID_KEY;
  if (!publicKey) return;

  try {
    const reg = await navigator.serviceWorker.ready;
    let sub = await reg.pushManager.getSubscription();
    if (!sub) {
      const raw = Uint8Array.from(atob(publicKey.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
      sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: raw });
    }
    const json = sub.toJSON();
    await fetch("/api/push/subscribe", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ endpoint: sub.endpoint, keys: json.keys }),
    });
    localStorage.setItem(SUB_STORED_KEY, "1");
  } catch {
    // ignore — permission denied or browser unsupported
  }
}

export function PushNotifier({ alertCount, unvisitedCount, overdueContentCount, openRemindersCount }: Props) {
  useEffect(() => {
    if (!("Notification" in window) || !("serviceWorker" in navigator)) return;
    if (Notification.permission !== "granted") return;

    // Register/refresh push subscription with server
    if (!localStorage.getItem(SUB_STORED_KEY)) {
      subscribeToPush();
    }

    if (alertCount === 0) return;

    const today = new Date().toISOString().slice(0, 10);
    if (localStorage.getItem(STORAGE_KEY) === today) return;

    navigator.serviceWorker.ready.then((reg) => {
      const parts: string[] = [];
      if (unvisitedCount > 0)
        parts.push(`${unvisitedCount} cliente${unvisitedCount !== 1 ? "s" : ""} sem visita`);
      if (overdueContentCount > 0)
        parts.push(`${overdueContentCount} conteúdo${overdueContentCount !== 1 ? "s" : ""} atrasado${overdueContentCount !== 1 ? "s" : ""}`);
      if (openRemindersCount > 0)
        parts.push(`${openRemindersCount} cobrança${openRemindersCount !== 1 ? "s" : ""} em aberto`);

      reg.showNotification("Sistema LM · Atenção necessária", {
        body: parts.join(" · "),
        icon: "/icon-192.png",
        badge: "/icon-192.png",
        data: { url: "/dashboard" },
        tag: "alertas-diarios",
      });

      localStorage.setItem(STORAGE_KEY, today);
    });
  }, [alertCount, unvisitedCount, overdueContentCount, openRemindersCount]);

  return null;
}

export function NotificationPermissionBanner() {
  const [show, setShow] = useState(false);

  useEffect(() => {
    if (!("Notification" in window)) return;
    try {
      if (sessionStorage.getItem(BANNER_DISMISSED_KEY) === "1") return;
    } catch {}
    // Notification.permission is an external browser value read after hydration.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (Notification.permission === "default") setShow(true);
  }, []);

  if (!show) return null;

  function dismiss() {
    setShow(false);
    try { sessionStorage.setItem(BANNER_DISMISSED_KEY, "1"); } catch {}
  }

  function request() {
    Notification.requestPermission().then((result) => {
      setShow(false);
      if (result === "granted") subscribeToPush();
    });
  }

  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border border-white/10 bg-white/[0.02] px-3 py-2">
      <Bell className="size-4 shrink-0 text-[#9a958b]" />
      <p className="min-w-0 flex-1 text-xs text-[#c9c2b4]">Receber alertas do sistema</p>
      <button type="button" onClick={dismiss} className="min-h-11 px-2 text-xs text-[#9a958b] active:text-white">Agora não</button>
      <button
        type="button"
        onClick={request}
        className="min-h-11 shrink-0 rounded-xl border border-[#d1a04f]/25 bg-[#d1a04f]/10 px-3 text-xs font-semibold text-[#f3dfae] active:bg-[#d1a04f]/20"
      >
        Ativar
      </button>
    </div>
  );
}
