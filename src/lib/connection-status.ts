export type ConnectionStatus = "checking" | "online" | "offline" | "server-down";

const CONNECTION_EVENT = "infinity:connection-status";
let status: ConnectionStatus = "checking";

// Only connectivity is shared; no session or operation data goes into this event.
export function publishConnectionStatus(next: ConnectionStatus) {
  if (status === next) return;
  status = next;
  window.dispatchEvent(new Event(CONNECTION_EVENT));
}

export function getConnectionStatus() {
  return status;
}

export function getServerConnectionStatus(): ConnectionStatus {
  return "checking";
}

export function subscribeConnectionStatus(onChange: () => void) {
  window.addEventListener(CONNECTION_EVENT, onChange);
  return () => window.removeEventListener(CONNECTION_EVENT, onChange);
}
