import type { Preferences } from './personal-workspace';

export const newRoutine: Preferences = { weekday_minutes: [60, 60, 60, 60, 60, 0, 0], weekly_limit: 300, session_minutes: 25 };

export function setupStage(checkpoint: number) {
  return checkpoint <= 1 ? 1 : checkpoint <= 3 ? 2 : checkpoint <= 6 ? 3 : 4;
}

export function selectedSetupStage(checkpoint: number, requested?: string) {
  const current = setupStage(checkpoint);
  const number = Number(requested);
  return Number.isInteger(number) && number >= 1 && number <= current ? number : current;
}

export function routineSummary(days: number[], limit?: number) {
  const total = days.reduce((sum, minutes) => sum + minutes, 0);
  return { total, active: days.filter(Boolean).length, effective: Math.min(total, limit ?? total) };
}

export function durationLabel(minutes: number) {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return [hours ? `${hours} ${hours === 1 ? 'hour' : 'hours'}` : '', rest || !hours ? `${rest} ${rest === 1 ? 'minute' : 'minutes'}` : ''].filter(Boolean).join(' ');
}

export function setupHref(stage: number, review = false) {
  return `/account/onboarding?stage=${stage}${review ? '&review=1' : ''}`;
}

export function independentWeeklyLimit(preferences: Preferences) {
  return preferences.weekly_limit === routineSummary(preferences.weekday_minutes).total ? undefined : preferences.weekly_limit;
}

export function shortDuration(minutes: number) {
  const hours = Math.floor(minutes / 60);
  return [hours ? `${hours} hr` : '', minutes % 60 || !hours ? `${minutes % 60} min` : ''].filter(Boolean).join(' ');
}

export function routineDescription(preferences: Preferences) {
  const { active, total, effective } = routineSummary(preferences.weekday_minutes, preferences.weekly_limit);
  const activeDays = preferences.weekday_minutes.filter(Boolean);
  if (!active) return 'No study days selected';
  const names = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].filter((_, index) => preferences.weekday_minutes[index]);
  const days = names.join(', ') === 'Mon, Tue, Wed, Thu, Fri' ? 'Mon–Fri' : active === 7 ? 'Every day' : names.join(', ');
  const limit = effective < total ? ` · ${shortDuration(effective)} weekly cap` : '';
  return new Set(activeDays).size === 1
    ? `${shortDuration(activeDays[0])}/day · ${days} · ${shortDuration(preferences.session_minutes)} sessions${limit}`
    : `Custom routine · ${active} study days · ${shortDuration(effective)}/week · ${shortDuration(preferences.session_minutes)} sessions`;
}
