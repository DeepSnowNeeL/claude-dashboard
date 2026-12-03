// Levels, XP and achievements: reading the progress computed by the engine, and "all seen".
import { api } from '../core/api.js';
import { progress, decisionStats, lineStats } from '../core/state.js';

export async function loadProgress() {
  try { progress.set(await api('/api/progress')); } catch { /* engine restarting: we keep what is displayed */ }
}
export async function markAchievementsSeen() {
  await api('/api/progress/seen', {}).catch(() => {});
  await loadProgress();
}
/** 📊 Statistics tab of the 🏆 window. */
export async function loadDecisionStats() {
  try { decisionStats.set(await api('/api/stats/decisions')); } catch { /* engine restarting: we keep what is displayed */ }
}
export async function loadLineStats() {
  try { lineStats.set(await api('/api/stats/lines')); } catch { /* engine restarting: we keep what is displayed */ }
}
