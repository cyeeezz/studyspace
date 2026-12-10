import type { Demo } from './demo';
import { newRoutine, routineSummary } from './study-routine';

export function demoRoutine(demo: Demo) {
  if (demo.routine) return demo.routine;
  const weekday_minutes = newRoutine.weekday_minutes.map(day => day ? demo.availability : 0);
  return { weekday_minutes, weekly_limit: routineSummary(weekday_minutes).total, session_minutes: demo.duration };
}

export function saveDemoRoutine(demo: Demo, routine: ReturnType<typeof demoRoutine>): Demo {
  return { ...demo, routine, availability: routine.weekday_minutes.find(Boolean) ?? 0, duration: routine.session_minutes };
}
