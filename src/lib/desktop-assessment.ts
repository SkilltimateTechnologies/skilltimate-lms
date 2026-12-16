type ExamApp = {
  isFullScreen: () => Promise<boolean>;
  ticket: () => Promise<string | null>;
  close: () => void;
};
declare global {
  interface Window {
    examApp?: ExamApp;
  }
}
export async function checkDesktop(
  app: Pick<ExamApp, "isFullScreen"> | undefined,
) {
  try {
    return (await app?.isFullScreen()) === true;
  } catch {
    return false;
  }
}
export function closeExamClient(app: Pick<ExamApp, "close"> | undefined) {
  if (!app) return false;
  try {
    app.close();
    return true;
  } catch {
    return false;
  }
}
