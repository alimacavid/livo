export const RESET_SENT = "If this email belongs to a LIVO admin, we've sent a reset link.";
export function passwordError(password: string, confirmation: string) {
  if (password.length < 12) return 'Use at least 12 characters for your new password.';
  if (password !== confirmation) return 'The passwords do not match.';
  return '';
}
export function recoveryTokens(hash: string) {
  const params = new URLSearchParams(hash.replace(/^#/, ''));
  if (params.has('error') || params.has('error_code') || params.get('type') !== 'recovery') return null;
  const access_token = params.get('access_token'), refresh_token = params.get('refresh_token');
  return access_token && refresh_token ? { access_token, refresh_token } : null;
}
export function recoveryError(error: { status?: number; code?: string } | null) {
  return error?.status === 429 || /rate_limit/.test(error?.code || '')
    ? 'Too many requests. Please wait a few minutes before trying again.'
    : 'We could not send the link right now. Please try again in a few minutes.';
}
