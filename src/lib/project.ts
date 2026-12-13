export const maxProjectBytes = 2 * 1024 * 1024;
export function projectSize(bytes: number) {
  return bytes >= 1024 * 1024
    ? `${(bytes / 1024 / 1024).toFixed(1)} MB`
    : `${Math.ceil(bytes / 1024)} KB`;
}
export function projectURL(id: string) {
  return `/api/projects/${encodeURIComponent(id)}`;
}
