export const AUTHORIZED_ADMIN_EMAILS: readonly string[] = [
  'srakshita912@gmail.com',
  'srakshitha912@gmail.com',
];

export function isAuthorizedAdminEmail(email?: string | null): boolean {
  if (!email) return false;
  return AUTHORIZED_ADMIN_EMAILS.includes(email.trim().toLowerCase());
}
