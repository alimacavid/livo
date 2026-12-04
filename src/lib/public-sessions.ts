export const PUBLIC_SESSIONS = ['Morning', 'Midday', 'Afternoon'] as const;
export type PublicSession = typeof PUBLIC_SESSIONS[number];
export const SLOT_UNAVAILABLE = 'That time is no longer available. Please choose another.';
export function windowSession(window: string): PublicSession | null {
  if (PUBLIC_SESSIONS.includes(window as PublicSession)) return window as PublicSession;
  return ({ 'Early Turnover': 'Morning', 'Standard Turnover': 'Midday', 'Late Turnover': 'Afternoon' } as Record<string, PublicSession>)[window] ?? null;
}
export function vancouverToday(now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Vancouver', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}
