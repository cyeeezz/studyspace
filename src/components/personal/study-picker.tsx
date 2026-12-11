'use client';

import { useRouter } from 'next/navigation';
import { TopicSelects } from '@/components/study-layout';

// Free study topic picker for the personal workspace: the shared selects, navigating to the chosen subject and topic.
export function PersonalTopicPicker({ subjects, topics, subject, topic }: {
  subjects: { id: string; name: string }[]; topics: { id: string; subject_id: string; title: string }[]; subject: string; topic: string;
}) {
  const router = useRouter();
  return <TopicSelects subjects={subjects} subject={subject} topics={topics.filter(item => item.subject_id === subject)} topic={topic}
    onSubject={id => router.push(`/account/study?mode=free&subject=${id}`)} onTopic={id => router.push(`/account/study?mode=free&subject=${subject}&topic=${id}`)} />;
}

export function PersonalSubjectSelect({ subjects, subject }: { subjects: { id: string; name: string }[]; subject: string }) {
  const router = useRouter();
  return <label>Subject<select value={subject} onChange={event => router.push(`/account/study?mode=guided&subject=${event.target.value}`)}>
    {subjects.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>;
}
