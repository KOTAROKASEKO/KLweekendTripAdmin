export const ADMIN_SECRET_HEADER = "x-admin-import-secret";

export function checkAdminSecret(request: Request): boolean {
  const secret = process.env.ADMIN_IMPORT_SECRET;
  if (!secret) return true;
  return request.headers.get(ADMIN_SECRET_HEADER) === secret;
}

export function adminFetchHeaders(secret: string): HeadersInit {
  const headers: Record<string, string> = {};
  if (secret.trim()) {
    headers[ADMIN_SECRET_HEADER] = secret.trim();
  }
  return headers;
}
