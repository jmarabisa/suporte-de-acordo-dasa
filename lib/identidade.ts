import { isDemoMode } from "./config";

/** Headers que o Control Room (ingress da Enter) pode injetar com o e-mail do login. */
export function candidatosHeaderEmail(): string[] {
  const base = ["x-enter-email", "x-auth-request-email", "x-forwarded-email", "x-auth-request-user", "x-forwarded-user", "x-control-room-email"];
  return process.env.CONTROL_ROOM_USER_EMAIL_HEADER ? [process.env.CONTROL_ROOM_USER_EMAIL_HEADER, ...base] : base;
}

/** E-mail da requisição, em minúsculas. `?as=` só vale em demo ou fora de produção. */
export function emailDaRequisicao(lerHeader: (nome: string) => string | null | undefined, fallbackDaUrl?: string | null): string | null {
  for (const nome of candidatosHeaderEmail()) {
    const v = lerHeader(nome);
    if (v) return v.trim().toLowerCase();
  }
  if ((isDemoMode() || process.env.NODE_ENV !== "production") && fallbackDaUrl) return fallbackDaUrl.trim().toLowerCase();
  return null;
}
