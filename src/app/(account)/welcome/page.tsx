import Link from 'next/link';
import {
  ArrowRight, BookOpen, CalendarDays, Check, Layers3, Network, Orbit, Sigma,
} from 'lucide-react';

const benefits = [
  { icon: CalendarDays, tone: 'peach', text: 'Plan revision around your subjects and exams' },
  { icon: Network, tone: 'blue', text: 'Organise materials and see how topics connect' },
  { icon: Layers3, tone: 'lavender', text: 'Practise with quizzes and flashcards' },
];

export default async function Welcome({ searchParams }: { searchParams: Promise<{ signedOut?: string }> }) {
  const { signedOut } = await searchParams;
  return <div className="auth-entry welcome-entry">
    <section className="welcome-copy" aria-labelledby="welcome-title">
      <h1 id="welcome-title">Bring your revision <em>together.</em></h1>
      <p className="welcome-intro">Studyspace brings your study plan, materials and practice into one place, so you can see what to study next.</p>
      {signedOut === '1' && <p className="auth-feedback" role="status">You’re signed out.</p>}
      <div className="welcome-actions">
        <Link href="/register" className="button entry-primary">Create account <ArrowRight size={17} aria-hidden="true" /></Link>
        <Link href="/login" className="button entry-secondary">Sign in</Link>
      </div>
      <div className="welcome-demo">
        <Link href="/" className="text-link">Explore demo <ArrowRight size={16} aria-hidden="true" /></Link>
        <small>No account needed.</small>
      </div>
      <ul className="welcome-benefits">
        {benefits.map(({ icon: Icon, tone, text }) => <li key={text}>
          <span className={`metric-icon tone-${tone}`}><Icon size={17} aria-hidden="true" /></span>
          {text}
        </li>)}
      </ul>
    </section>
    <WorkspacePreview />
  </div>;
}

function WorkspacePreview() {
  return <figure className="workspace-sample">
    <figcaption><span><BookOpen size={17} aria-hidden="true" /> Study workspace</span> <small>Sample data</small></figcaption>
    <div className="sample-body" aria-hidden="true">
      <div className="sample-progress">
        <div className="row spread"><h2>Today’s plan</h2><span>1 of 3 complete</span></div>
        <div className="progress"><span /></div>
      </div>
      <ul className="sample-tasks">
        <li><span className="task-icon tone-blue"><Sigma size={17} /></span><div><strong>Functions and graphs</strong><small>Mathematics · Practice quiz</small></div><span className="sample-done"><Check size={15} /></span></li>
        <li><span className="task-icon tone-mint"><Orbit size={17} /></span><div><strong>Cell structure</strong><small>Biology · Review notes</small></div><small>20 min</small></li>
        <li><span className="task-icon tone-lavender"><Layers3 size={17} /></span><div><strong>Forces and motion</strong><small>Physics · Flashcards</small></div><small>15 min</small></li>
      </ul>
      <div className="sample-map">
        <div className="row"><Network size={17} /><h2>Knowledge map</h2></div>
        <div className="sample-graph">
          <span className="tone-mint">Cell structure</span>
          <svg viewBox="0 0 54 76" preserveAspectRatio="none"><path d="M0 38H10Q20 38 25 27L27 22Q32 13 43 13H54M10 38Q20 38 25 49L27 54Q32 63 43 63H54" /></svg>
          <div><span className="tone-blue">Membranes</span><span className="tone-lavender">Organelles</span></div>
        </div>
      </div>
    </div>
  </figure>;
}
