import { Flame, Sparkles, Zap } from 'lucide-react';
import { Progress } from './ui';
import styles from './progress-summary.module.css';
import type { Gamification, Reward } from '@/lib/gamification/rules';

// Shared by the demo (labelled sample progress) and the personal workspace (derived from saved activity).
const shortDate = (day: string) => new Date(`${day}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const days = (count: number) => `${count} ${count === 1 ? 'day' : 'days'}`;

export function ProgressSummary({ stats }: { stats: Gamification }) {
  const { level, achievements } = stats;
  const unlocked = achievements.filter(item => item.unlockedOn).length;
  return <section className="card stack progress-summary" aria-labelledby="progress-summary-title">
    <div className="row spread wrap"><h2 id="progress-summary-title">Study progress</h2>{stats.sample && <span className="quiet">Sample progress</span>}</div>
    <div className={styles.grid}>
      <div className={styles.item}>
        <span className="metric-icon tone-lavender"><Zap size={19} /></span>
        <div className={styles.body}><div className={styles.heading}><strong>Level {level.level}</strong><span className="quiet">{level.xp.toLocaleString('en-GB')} XP</span></div>
          <Progress value={level.percent} label={`Progress to level ${level.level + 1}`} />
          <small className="quiet">{(level.nextLevel - level.xp).toLocaleString('en-GB')} XP to level {level.level + 1}{stats.todayXp ? ` · +${stats.todayXp} XP today` : ''}</small></div>
      </div>
      <div className={styles.item}>
        <span className="metric-icon tone-peach"><Flame size={19} /></span>
        <div className={styles.body}><strong>{days(stats.currentStreak)}</strong><small className="quiet">Current streak{stats.currentStreak > 0 && !stats.studiedToday ? ' · study today to extend it' : ''}</small>
          <small className="quiet">Longest · {days(stats.longestStreak)}</small></div>
      </div>
    </div>
    <details className="progress-details"><summary>Achievements · {unlocked} of {achievements.length}</summary>
      <ul className={styles.achievements}>{achievements.map(item => <li key={item.id} className={item.unlockedOn ? styles.unlocked : undefined}>
        <span><strong>{item.title}</strong><small className="quiet">{item.description}</small></span>
        <small className="quiet">{item.unlockedOn ? shortDate(item.unlockedOn) : 'Locked'}</small></li>)}</ul>
    </details>
  </section>;
}

// The quiet notice shown after a completion. Values come from the server; nothing here grants XP.
export function RewardNote({ reward }: { reward: Reward | null | undefined }) {
  if (!reward) return null;
  const parts = [reward.xp ? `+${reward.xp} XP` : 'Already counted today · no extra XP',
    reward.plan ? `+${reward.plan} XP for completing today’s plan` : '', reward.levelUp ? `Level ${reward.levelUp} reached` : '',
    ...reward.achievements.map(title => `Achievement unlocked: ${title}`)].filter(Boolean);
  return <p className={styles.reward} role="status"><Sparkles size={15} /> {parts.join(' · ')}</p>;
}
