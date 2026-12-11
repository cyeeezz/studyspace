import { lessons, type Task } from './demo';

export type Question = { id: string; question: string; choices: string[]; answer: number; explanation: string };
export type Flashcard = { id: string; front: string; back: string };
export type LearningResource = {
  subjectId: string;
  topicId: string;
  // Set on a combined Free study resource: the topics it covers, whose quiz banks it draws from.
  topicIds?: string[];
  objective: string;
  notes: string;
  code?: string;
  cards: Flashcard[];
  questions: Question[];
};

const practice: Record<string, [string, string[], number, string][]> = {
  'Forces and motion': [
    ['What is the SI unit of acceleration?', ['N', 'm/s', 'm/s²'], 2, 'Acceleration measures change in velocity per second.'],
    ['What is the acceleration when the net force is zero?', ['Zero', '9.81 m/s²', 'It depends on speed'], 0, 'F = ma gives zero acceleration for zero net force.'],
  ],
  'Work and energy': [
    ['What is the work done by a force perpendicular to displacement?', ['Zero', 'Fd', 'F/d'], 0, 'cos 90° = 0.'],
    ['What happens to kinetic energy when speed doubles at fixed mass?', ['It doubles', 'It quadruples', 'It stays constant'], 1, 'Kinetic energy is proportional to speed squared.'],
  ],
  'Linear search': [
    ['Does linear search require sorted data?', ['Yes', 'No'], 1, 'Every candidate can be checked independently.'],
    ['What does the example return for a missing target?', ['0', '−1', 'The last index'], 1, '−1 is the chosen sentinel.'],
  ],
  'Binary search': [
    ['What is binary search’s worst-case time on an array?', ['O(log n)', 'O(n)', 'O(n²)'], 0, 'The candidate range is roughly halved each step.'],
    ['If the middle element is smaller than the target, which half remains?', ['The lower half', 'The upper half', 'Both halves'], 1, 'Only indices after the middle can contain the larger target.'],
  ],
  'Quadratic equations': [
    ['What does the zero-product rule say about ab = 0?', ['Both a and b must be one', 'At least one factor must be zero', 'The factors must be equal'], 1, 'A product is zero if at least one of its factors is zero.'],
    ['Which numbers multiply to 6 and add to −5?', ['−2 and −3', '2 and 3', '−1 and −6'], 0, 'The two negative numbers give a positive product and a sum of −5.'],
  ],
  'Cell structure': [
    ['What do ribosomes build?', ['Lipids', 'Proteins', 'Chromosomes'], 1, 'Ribosomes assemble proteins.'],
    ['Where does most aerobic respiration occur in a eukaryotic cell?', ['Mitochondria', 'Cell membrane', 'Nucleus'], 0, 'Mitochondria are the main site of aerobic respiration in eukaryotic cells.'],
  ],
  'Memory and recall': [
    ['What makes practice spaced?', ['Reviewing everything twice in a row', 'Leaving time between reviews', 'Reading without pauses'], 1, 'Spacing means distributing reviews across time.'],
    ['When should you turn over a retrieval flashcard?', ['After trying to recall the answer', 'Before reading the question', 'Immediately after seeing the prompt'], 0, 'Trying to recall first is the retrieval step.'],
  ],
  'Cell membranes': [
    ['What forms the main membrane barrier?', ['A starch layer', 'A phospholipid bilayer', 'A DNA strand'], 1, 'The membrane barrier is a phospholipid bilayer.'],
    ['What passes readily through the bilayer?', ['A small non-polar molecule', 'A large charged protein', 'A sodium ion'], 0, 'Small non-polar molecules can move through the hydrophobic interior.'],
  ],
  'Photosynthesis': [
    ['Which gas is released during photosynthesis?', ['Nitrogen', 'Oxygen', 'Carbon dioxide'], 1, 'Oxygen is released during photosynthesis.'],
    ['What is made using light energy?', ['Sugars', 'Chlorophyll only', 'Water only'], 0, 'The cell uses light energy to make sugars from carbon dioxide and water.'],
  ],
  'Functions': [
    ['How many outputs does a function assign to each input in its domain?', ['Exactly one', 'At least two', 'Any number'], 0, 'Every input in the domain has exactly one output.'],
    ['For f(x) = 2x + 1, what is f(0)?', ['0', '1', '2'], 1, 'Substituting zero leaves 2 × 0 + 1 = 1.'],
  ],
  'Differentiation': [
    ['What does the derivative describe?', ['The average of all outputs', 'The rate of change', 'The input domain'], 1, 'A derivative measures instantaneous rate of change.'],
    ['What is the derivative of x²?', ['2x', 'x', '2x²'], 0, 'The power rule gives 2 × x to the power 1.'],
  ],
  'Research methods': [
    ['What is the dependent variable?', ['The factor manipulated', 'The outcome measured', 'The condition kept fixed'], 1, 'The dependent variable is the measured outcome.'],
    ['Why use controls?', ['To reduce alternative explanations', 'To make every outcome identical', 'To remove the need to measure'], 0, 'Controls help isolate the effect of the independent variable.'],
  ],
  'Cognitive biases': [
    ['What can counter confirmation bias?', ['Ignoring contrary results', 'Looking for disconfirming examples', 'Collecting only familiar sources'], 1, 'Disconfirming examples test rather than reinforce the initial belief.'],
    ['What does confirmation bias favour?', ['Evidence consistent with existing beliefs', 'Randomly selected evidence', 'Every claim equally'], 0, 'The bias gives extra weight to evidence that supports an existing belief.'],
  ],
};

function getQuestions(lessonKey: string): Question[] {
  const lesson = lessons[lessonKey];
  if (!lesson) return [];
  return [
    { id: 'q1', question: lesson.question, choices: lesson.choices, answer: lesson.answer, explanation: lesson.explanation },
    ...(practice[lessonKey] ?? []).map(([question, choices, answer, explanation], index) => ({ id: `q${index + 2}`, question, choices, answer, explanation })),
  ];
}
export function getCards(questions: Question[]) {
  return questions.map(question => ({ id: `card-${question.id}`, front: question.question, back: question.choices[question.answer] }));
}


const identities = [
  ['biology', 'biology-1', 'Cell structure'], ['biology', 'biology-2', 'Cell membranes'], ['biology', 'biology-3', 'Photosynthesis'],
  ['maths', 'maths-1', 'Quadratic equations'], ['maths', 'maths-2', 'Functions'], ['maths', 'maths-3', 'Differentiation'],
  ['psychology', 'psychology-1', 'Memory and recall'], ['psychology', 'psychology-2', 'Research methods'], ['psychology', 'psychology-3', 'Cognitive biases'],
  ['physics', 'physics-1', 'Forces and motion'], ['physics', 'physics-2', 'Work and energy'],
  ['computing', 'computing-1', 'Linear search'], ['computing', 'computing-2', 'Binary search'],
] as const;

export const demoResources: LearningResource[] = identities.map(([subjectId, topicId, title]) => {
  const lesson = lessons[title];
  const questions = getQuestions(title);
  return { subjectId, topicId, objective: lesson.objective, notes: lesson.notes, code: lesson.code, cards: getCards(questions), questions };
});

export function learningResource(subjectId: string, topicId: string) {
  return demoResources.find(resource => resource.subjectId === subjectId && resource.topicId === topicId);
}

export function taskResource(task: Task) {
  if (task.topicId) return learningResource(task.subject, task.topicId);
  // Earlier demo saves can have a title-only task. Restrict the migration to its subject.
  const legacy = identities.find(([subjectId, , title]) => subjectId === task.subject && title === (task.lessonKey ?? task.title));
  return legacy && learningResource(legacy[0], legacy[1]);
}

export { getQuestions };
