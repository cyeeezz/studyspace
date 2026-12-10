import { expect, test } from 'vitest';
import { initial, restoreDemo } from '../src/lib/demo';
import { seedGraph } from '../src/lib/graph';
import { demoQuestionBank } from '../src/lib/quiz-bank';
import { learningResource, taskResource } from '../src/lib/resources';

test('all seeded topics and tasks resolve through their own subject and topic IDs', () => {
  for (const subject of initial.subjects) {
    for (const topic of seedGraph(subject).topics) {
      const resource = learningResource(subject.id, topic.id);
      expect(resource?.notes).toBeTruthy();
      expect(resource?.cards).toHaveLength(3);
      expect(demoQuestionBank.some(question => question.subjectId === subject.id && question.topicId === topic.id)).toBe(true);
    }
  }
  for (const task of initial.tasks) expect(taskResource({ ...task, title: 'Renamed display title' })?.topicId).toBe(task.topicId);
  expect(learningResource('biology', 'maths-1')).toBeUndefined();
  expect(learningResource('custom', 'biology-1')).toBeUndefined();
  expect(new Set(demoQuestionBank.map(question => question.id)).size).toBe(demoQuestionBank.length);
});

test('restoring a pre-expansion demo adds the new fixtures once and retains personal state', () => {
  const legacy = {
    ...initial,
    subjects: initial.subjects.filter(subject => !['physics', 'computing'].includes(subject.id)),
    tasks: initial.tasks.filter(task => !['physics', 'computing'].includes(task.subject)),
    quizzes: 19,
  };
  const restored = restoreDemo(legacy);
  expect(restored.subjects).toEqual(initial.subjects);
  expect(restored.tasks).toEqual(initial.tasks);
  expect(restored.quizzes).toBe(19);
  expect(restoreDemo(restored)).toEqual(restored);
});
