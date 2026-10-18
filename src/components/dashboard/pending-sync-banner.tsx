"use client";

import { CheckCircle2, ChevronDown, CloudUpload, LoaderCircle, RefreshCw, TriangleAlert, WifiOff, X } from "lucide-react";
import { useCallback, useEffect, useId, useRef, useState, useSyncExternalStore } from "react";

import { getConnectionStatus, getServerConnectionStatus, subscribeConnectionStatus } from "@/lib/connection-status";

import {
  OFFLINE_SUBMISSION_EVENT,
  type OfflineSubmission,
  readOfflineSubmissions,
  syncOfflineSubmissions,
} from "@/lib/offline-submission-queue";

export function PendingSyncBanner({ scope }: { scope: string }) {
  const [items, setItems] = useState<OfflineSubmission[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const syncingRef = useRef(false);
  const panelId = useId();
  const connection = useSyncExternalStore(subscribeConnectionStatus, getConnectionStatus, getServerConnectionStatus);

  const refreshItems = useCallback(async () => {
    try {
      setItems(await readOfflineSubmissions(scope));
    } catch {
      setError("Nao foi possivel ler a fila protegida deste aparelho.");
    } finally {
      setLoaded(true);
    }
  }, [scope]);

  const sync = useCallback(async (manual = false) => {
    if (syncingRef.current || !navigator.onLine) return;
    syncingRef.current = true;
    setSyncing(true);
    try {
      const result = await syncOfflineSubmissions({
        retryAttention: manual,
        ignoreBackoff: manual,
        scope,
      });
      setError(result.lastError ?? null);
      await refreshItems();
    } catch {
      setError("Não foi possível concluir a sincronização. Os registros continuam neste aparelho.");
    } finally {
      syncingRef.current = false;
      setSyncing(false);
    }
  }, [refreshItems, scope]);

  useEffect(() => {
    // Sincroniza o estado React com a fila externa do IndexedDB ao montar.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void refreshItems();
    const handleChange = () => void refreshItems();
    const handleStorage = (event: StorageEvent) => {
      if (event.key === `${OFFLINE_SUBMISSION_EVENT}:pulse`) void refreshItems();
    };
    const handleOnline = () => void sync();
    const handleFocus = () => void sync();
    const handleVisibility = () => {
      if (document.visibilityState === "visible") void sync();
    };
    const timer = window.setInterval(() => {
      if (navigator.onLine) void sync();
    }, 60_000);

    window.addEventListener(OFFLINE_SUBMISSION_EVENT, handleChange);
    window.addEventListener("storage", handleStorage);
    window.addEventListener("online", handleOnline);
    window.addEventListener("focus", handleFocus);
    document.addEventListener("visibilitychange", handleVisibility);
    if (navigator.onLine) void sync();
    return () => {
      window.clearInterval(timer);
      window.removeEventListener(OFFLINE_SUBMISSION_EVENT, handleChange);
      window.removeEventListener("storage", handleStorage);
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("focus", handleFocus);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [refreshItems, sync]);

  const attention = items.filter((item) => item.status === "attention").length;
  const pending = items.length - attention;
  const hasAttention = attention > 0;
  const offline = connection === "offline";
  const unavailable = connection === "server-down";
  const checking = !loaded || connection === "checking";
  const needsReview = hasAttention || Boolean(error);
  const label = offline ? "Offline" : unavailable ? "Reconectando" : checking ? "Conferindo" : syncing && items.length > 0 ? "Sincronizando" : needsReview ? "Conferir sincronização" : items.length > 0 ? `${items.length} aguardando envio` : "Tudo sincronizado";
  const mobileLabel = offline ? "Offline" : unavailable ? "Reconectando" : checking ? "Conferindo" : needsReview ? "Conferir" : items.length > 0 ? `${items.length} pendentes` : "Em dia";
  const Icon = offline ? WifiOff : needsReview || unavailable ? TriangleAlert : checking || syncing && items.length > 0 ? LoaderCircle : items.length > 0 ? CloudUpload : CheckCircle2;
  const tone = needsReview ? "text-red-300" : offline || unavailable || items.length > 0 ? "text-amber-200" : checking ? "text-[#9a958b]" : "text-emerald-300";

  return (
    <div className="relative shrink-0">
      <button type="button" onClick={() => setExpanded((value) => !value)} aria-expanded={expanded} aria-controls={panelId} aria-label={`Sincronização: ${label}`} className={`inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.03] px-2.5 text-xs font-medium active:bg-white/[0.08] ${tone}`}>
        <Icon className={`size-4 shrink-0 ${Icon === LoaderCircle ? "animate-spin" : ""}`} aria-hidden="true" />
        <span className="sm:hidden">{mobileLabel}</span><span className="hidden sm:inline">{label}</span>
        <ChevronDown className={`hidden size-3 sm:block ${expanded ? "rotate-180" : ""}`} aria-hidden="true" />
      </button>
      {expanded ? (
      <aside id={panelId} aria-label="Detalhes da sincronização" className="fixed inset-x-3 top-20 z-[190] max-h-[70dvh] overflow-y-auto rounded-2xl border border-white/15 bg-[#101713] p-3 text-[#f8dfae] shadow-2xl sm:absolute sm:inset-x-auto sm:right-0 sm:top-full sm:mt-2 sm:w-[400px]">
      <div className="mb-2 flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-white">Sincronização deste aparelho</h2>
        <button type="button" onClick={() => setExpanded(false)} aria-label="Fechar sincronização" className="flex size-11 shrink-0 items-center justify-center rounded-xl text-[#9a958b] active:bg-white/5"><X className="size-4" /></button>
      </div>
      <p role="status" className={`mb-3 text-xs ${tone}`}>{label}{offline && items.length > 0 ? ` · ${items.length} aguardando envio` : ""}</p>
      {error ? <p className="mb-3 text-xs text-red-300">{error}</p> : null}
      {items.length > 0 ? <div className="flex items-center gap-3">
        <button
          type="button"
          className="flex min-h-11 min-w-0 flex-1 items-center gap-3 text-left"
          onClick={() => document.getElementById(`${panelId}-items`)?.scrollIntoView({ block: "nearest" })}
        >
          <div className={`flex size-10 shrink-0 items-center justify-center rounded-xl ${hasAttention ? "bg-[#f87171]/15 text-[#fca5a5]" : "bg-[#d6a246]/15"}`}>
            {hasAttention ? <TriangleAlert className="size-5" /> : <CloudUpload className="size-5" />}
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold">
              {items.length} {items.length === 1 ? "operacao protegida" : "operacoes protegidas"}
            </p>
            <p className={`truncate text-xs ${hasAttention ? "text-[#fca5a5]" : "text-[#c8b991]"}`}>
              {hasAttention
                ? `${attention} precisa de conferencia antes do envio.`
                : error ?? `${pending} aguardando sincronizacao com o servidor.`}
            </p>
          </div>
        </button>
        <button
          type="button"
          onClick={() => void sync(true)}
          disabled={syncing || connection !== "online"}
          className="inline-flex min-h-11 shrink-0 items-center gap-2 rounded-xl border border-[#d6a246]/35 px-3 text-xs font-semibold active:bg-[#d6a246]/15 disabled:opacity-50"
        >
          {syncing ? <LoaderCircle className="size-4 animate-spin" /> : <RefreshCw className="size-4" />}
          Enviar
        </button>
      </div> : <p className="py-3 text-xs leading-5 text-[#a7b3aa]">{checking ? "Conferindo a fila protegida deste aparelho." : offline || unavailable ? "As operações confirmadas no aparelho serão enviadas quando a conexão voltar." : "Nenhuma operação aguardando envio neste aparelho."}</p>}

      {items.length > 0 ? (
        <div id={`${panelId}-items`} className="mt-3 space-y-2 border-t border-white/10 pt-3">
          {items.map((item) => (
            <div key={item.id} className="rounded-xl border border-white/10 bg-black/20 px-3 py-2.5">
              <div className="flex items-start justify-between gap-3">
                <p className="text-xs font-semibold text-white">{item.label}</p>
                <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold ${item.status === "attention" ? "bg-[#f87171]/15 text-[#fca5a5]" : "bg-[#d6a246]/15 text-[#f8dfae]"}`}>
                  {item.status === "attention" ? "Conferir" : "Pendente"}
                </span>
              </div>
              <p className="mt-1 text-[11px] text-[#a99d85]">
                {new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short" }).format(new Date(item.createdAt))}
              </p>
              {(item.uploads?.length ?? 0) > 0 ? (
                <div className="mt-2 space-y-1.5 rounded-lg border border-white/[0.07] bg-black/15 p-2">
                  <p className="text-[10px] font-semibold uppercase tracking-wide text-[#c8b991]">
                    Fotos e comprovantes {item.uploads?.filter((upload) => upload.uploadedFileId).length}/{item.uploads?.length}
                  </p>
                  {item.uploads?.map((upload) => {
                    const status = upload.uploadedFileId ? "uploaded" : (upload.status ?? "waiting");
                    const label = status === "uploaded"
                      ? "Enviado"
                      : status === "uploading"
                        ? "Enviando"
                        : status === "attention"
                          ? "Conferir"
                          : "Aguardando";
                    return (
                      <div key={upload.fileKey} className="flex items-start justify-between gap-2 text-[11px]">
                        <span className="min-w-0 truncate text-[#d8d0c0]">{upload.fileName}</span>
                        <span className={status === "attention" ? "shrink-0 text-[#fca5a5]" : status === "uploaded" ? "shrink-0 text-[#bfe3c2]" : "shrink-0 text-[#f8dfae]"}>
                          {label}
                        </span>
                      </div>
                    );
                  })}
                </div>
              ) : null}
              {item.lastError ? <p className="mt-1 text-[11px] leading-4 text-[#fca5a5]">{item.lastError}</p> : null}
            </div>
          ))}
        </div>
      ) : null}
      </aside>
      ) : null}
    </div>
  );
}
