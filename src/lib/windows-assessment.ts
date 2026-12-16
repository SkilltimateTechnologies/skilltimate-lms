export type WindowsSecurity = {
  isEnvironmentSecure: (callback: (raw: unknown) => void) => void;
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
          finish(data?.secure === true || data?.secure === "true");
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
