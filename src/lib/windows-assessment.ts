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
