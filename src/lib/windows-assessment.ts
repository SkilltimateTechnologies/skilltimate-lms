export type WindowsSecurity = {
  isEnvironmentSecure: (callback: (raw: unknown) => void) => void;
  getPermissiveMode?: (callback: (enabled: unknown) => void) => void;
  close?: (restart: boolean) => void;
};
declare global {
  interface Window {
    SecureBrowser?: { security?: WindowsSecurity };
  }
}

export async function checkWindows(
  api: WindowsSecurity | undefined,
): Promise<boolean> {
  if (!api || typeof api.isEnvironmentSecure !== "function") return false;
  return new Promise((resolve) => {
    const timeout = setTimeout(() => resolve(false), 4500);
    const finish = (secure: boolean) => {
      clearTimeout(timeout);
      resolve(secure);
    };
    try {
      api.isEnvironmentSecure((raw) => {
        try {
          const data = typeof raw === "string" ? JSON.parse(raw) : raw;
          if (data?.secure !== true && data?.secure !== "true")
            return finish(false);
          if (typeof api.getPermissiveMode === "function") {
            api.getPermissiveMode((enabled) => finish(enabled === false));
          } else finish(true);
        } catch {
          finish(false);
        }
      });
    } catch {
      finish(false);
    }
  });
}

// Only while opening: Windows may still be initializing the assessment API.
// Never retry or relax the security check for an already open paper.
export async function checkStartup(getApi: () => WindowsSecurity | undefined) {
  const started = Date.now();
  for (const wait of [0, 300, 650]) {
    if (wait) await new Promise((resolve) => setTimeout(resolve, wait));
    if (await checkWindows(getApi())) return true;
    if (Date.now() - started >= 4000) break;
  }
  return false;
}
// This client signal never substitutes for the ticket and session-bound lease.
export function secureRequest(
  body: { client?: unknown; secure?: unknown } | null | undefined,
) {
  return body?.client === "portable-4" && body.secure === true;
}
