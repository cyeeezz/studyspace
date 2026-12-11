import type { LeafQuestion, QuizQuestion } from './assessment';
import type { Attempt } from './learning';
import { demoResources, type LearningResource } from './resources';

const metadata = (subjectId: string, topicId: string) => ({ subjectId, topicId, source: 'Studyspace sample questions' });
const part = (id: string, prompt: string, explanation: string, difficulty: LeafQuestion['difficulty'] = 'Medium') => ({ id, prompt, explanation, difficulty });
const rubric = (...points: [string, number][]) => points.map(([label, marks], index) => ({ id: String(index + 1), label, marks }));

const seeded: QuizQuestion[] = [
  { ...metadata('maths', 'maths-3'), ...part('derivative-numeric', 'For f(x) = x³, find the derivative at x = 2.', 'The derivative is 3x², which gives 12 at x = 2.'), type: 'numeric', marks: 2, value: 12, tolerance: 0 },
  { ...metadata('maths', 'maths-3'), ...part('derivative-meaning', 'Explain what f′(2) represents on a graph.', 'The derivative describes instantaneous change.'), type: 'short', model: 'It is the slope of the tangent to y = f(x) at x = 2.', rubric: rubric(['Identifies the slope of the tangent', 1], ['Locates it at x = 2', 1]) },
  { ...metadata('physics', 'physics-1'), ...part('motion-cart', 'A 3 kg cart experiences a constant net force of 12 N to the right. Explain and calculate its motion.', 'For a fixed mass, acceleration follows the net force.'), type: 'structured', parts: [
    { ...part('motion-cart-a', 'Calculate the magnitude of the acceleration in m/s².', '12 N ÷ 3 kg = 4 m/s².'), type: 'numeric', marks: 2, value: 4, tolerance: 0.01 },
    { ...part('motion-cart-b', 'State and explain the direction of acceleration.', 'The acceleration points in the direction of the net force.'), type: 'short', model: 'It accelerates to the right because the net force points right and mass is positive.', rubric: rubric(['States right', 1], ['Connects acceleration to the direction of the net force', 1]) },
  ] },
  { ...metadata('physics', 'physics-2'), ...part('energy-push', 'A net force of 5 N acts in the direction of displacement for 4 m. Enter the work in joules.', 'W = Fd when the force is parallel to displacement.'), type: 'numeric', marks: 2, value: 20, tolerance: 0.01, units: [{ label: 'J', factor: 1 }, { label: 'kJ', factor: 1000 }] },
  { ...metadata('physics', 'physics-2'), ...part('energy-direction', 'Explain why a force perpendicular to displacement does no work.', 'The component of force parallel to the displacement is zero.'), type: 'short', model: 'Only the force component along the displacement does work. At 90°, cos θ = 0, so W = 0 J.', rubric: rubric(['Identifies the parallel component', 1], ['Concludes that the component or work is zero at 90°', 1]) },
  { ...metadata('computing', 'computing-1'), ...part('linear-trace', 'Trace linear search for 7 in the list [4, 7, 1, 7]. Explain which index the example returns.', 'Python uses zero-based indexing.'), type: 'short', model: 'It checks 4 first, then finds 7 at index 1 and returns immediately. The duplicate at index 3 is not reached.', rubric: rubric(['Traces 4 then 7', 1], ['Returns zero-based index 1', 1], ['Explains that the first match ends the search', 1]) },
  { ...metadata('computing', 'computing-1'), ...part('linear-sort', 'Linear search only works on sorted data.', 'It tests each item without relying on any ordering.', 'Easy'), type: 'boolean', marks: 1, options: [{ id: 'true', label: 'True' }, { id: 'false', label: 'False' }], correct: ['false'] },
  { ...metadata('computing', 'computing-2'), ...part('binary-trace', 'Use binary search to find 12 in [2, 4, 7, 9, 12, 15, 20]. Start with inclusive indices 0 and 6.', 'The middle index is the floor of (low + high) ÷ 2.'), type: 'structured', parts: [
    { ...part('binary-trace-a', 'What is the first index examined?', 'floor((0 + 6) ÷ 2) = 3.'), type: 'numeric', value: 3, tolerance: 0, marks: 1 },
    { ...part('binary-trace-b', 'Explain how the search reaches index 4.', 'The first middle value is 9; the next one is 15.'), type: 'short', model: 'Since 9 is less than 12, search indices 4 to 6. The midpoint is 5, and 15 is larger than 12, so set high to 4. Index 4 contains 12.', rubric: rubric(['Discards indices 0 to 3 after comparing with 9', 1], ['Compares with 15 and reduces high to 4', 1], ['Finds 12 at index 4', 1]) },
  ] },

  { ...metadata('maths', 'maths-2'), ...part('functions-value', 'Evaluate f(x) = 3x + 2 when x = 4.', 'Substituting gives 3 × 4 + 2 = 14.', 'Easy'), type: 'numeric', marks: 2, value: 14, tolerance: 0 },
  { ...metadata('maths', 'maths-2'), ...part('functions-rule', 'Explain why the rule that maps each real x to x² is a function.', 'The outputs may repeat across inputs, but each input has exactly one output.'), type: 'short', model: 'Squaring each real input produces one real value. Two different inputs may give the same output, which is allowed.', rubric: rubric(['States that each input produces exactly one output', 1], ['Explains that shared outputs are allowed', 1]) },
  { ...metadata('maths', 'maths-1'), ...part('roots-set', 'Which statements about x² − 5x + 6 = 0 are true?', 'The expression factors as (x − 2)(x − 3), so both roots are positive.'), type: 'multiple-select', marks: 2,
    options: [{ id: 'factor', label: '(x − 2)(x − 3) is a factorisation' }, { id: 'root', label: '3 is a root' }, { id: 'negative', label: '−3 is a root' }], correct: ['factor', 'root'] },
  { ...metadata('maths', 'maths-1'), ...part('root-count', 'Every quadratic equation has two distinct real roots.', 'For example, x² = 0 has a repeated root, and x² + 1 = 0 has no real roots.', 'Easy'), type: 'boolean', marks: 1, options: [{ id: 'true', label: 'True' }, { id: 'false', label: 'False' }], correct: ['false'] },
  { ...metadata('maths', 'maths-1'), ...part('factor-blanks', 'Complete the factorisation: x² − 5x + 6 = (x − __)(x − __). Put the smaller number first.', '2 and 3 sum to 5 and multiply to 6.'), type: 'blank', marks: 2, blanks: [{ label: 'Smaller number', accepted: ['2', '2.0'] }, { label: 'Larger number', accepted: ['3', '3.0'] }] },
  { ...metadata('maths', 'maths-1'), ...part('zero-proof', 'Explain why setting both factors equal to zero at the same time is unnecessary.', 'The zero-product rule applies when either factor vanishes.'), type: 'short', model: 'If ab = 0, at least one of a or b is zero. Each factor therefore gives a candidate root separately.', rubric: rubric(['States that at least one factor must be zero', 1], ['Explains that the factors give separate candidate roots', 1]) },
  { ...metadata('maths', 'maths-1'), ...part('root-algorithm', 'Describe an algorithm to determine the number of distinct real roots of ax² + bx + c = 0. Explain how it handles invalid input and give one test case.', 'The sign of the discriminant gives the number of distinct real roots.', 'Hard'), type: 'long',
    model: 'Reject inputs that are not finite numbers and either reject a = 0 or handle the linear case separately. Compute D = b² − 4ac. Return two if D > 0, one if D = 0, and zero if D < 0. For a = 1, b = 0 and c = 1, D = −4 so the result is zero.',
    rubric: rubric(['Checks numeric input and handles a = 0', 2], ['Computes the discriminant correctly', 1], ['Explains all three cases correctly', 2], ['Gives a test case with the expected result', 1]) },
  { ...metadata('maths', 'maths-1'), ...part('projectile', 'A model gives the height of a ball as h(t) = 12t − 3t² metres, with t in seconds. Use the model for the following parts.', 'Factoring gives h(t) = 3t(4 − t).', 'Hard'), type: 'structured', parts: [
    { ...part('projectile-a', 'When does the ball return to ground level after launch?', 'The positive root of h(t) = 0 is 4.'), type: 'numeric', marks: 2, value: 4, tolerance: 0.005, units: [{ label: 's', factor: 1 }, { label: 'ms', factor: 0.001 }] },
    { ...part('projectile-b', 'Explain why t = 0 is excluded from your answer to part (a).', 'Time zero is the launch event.'), type: 'short', model: 'At t = 0 the ball is at ground level because it has just been launched. The question asks for the later return.', rubric: rubric(['Identifies t = 0 as launch', 1], ['Distinguishes launch from the later return', 1]) },
  ] },
  { ...metadata('maths', 'maths-1'), ...part('area-numeric', 'A rectangle has positive side lengths x and x + 1 metres, with x² + x − 6 = 0. Give the shorter length.', 'Factoring gives (x + 3)(x − 2) = 0; only 2 is a positive length.'), type: 'numeric', marks: 2, value: 2, tolerance: 0.005, units: [{ label: 'm', factor: 1 }, { label: 'cm', factor: 0.01 }] },
  { ...metadata('biology', 'biology-1'), ...part('ribosome-blank', 'Name the structure where proteins are assembled.', 'Ribosomes link amino acids in the order specified by a messenger RNA.', 'Easy'), type: 'blank', marks: 1, blanks: [{ label: 'Structure', accepted: ['ribosome', 'ribosomes'], ignoreCase: true }] },
  { ...metadata('biology', 'biology-1'), ...part('cell-compare', 'Explain how the nucleus and ribosomes contribute to protein production.', 'The nucleus stores DNA, and ribosomes translate messenger RNA.'), type: 'short', model: 'DNA in the nucleus is transcribed into messenger RNA. Ribosomes use that RNA as a template to link amino acids.', rubric: rubric(['Names DNA or genetic information in the nucleus', 1], ['Describes messenger RNA as the link', 1], ['Describes ribosomes assembling amino acids', 1]) },
  { ...metadata('biology', 'biology-2'), ...part('membrane-diffusion', 'Explain why a polar solute may need a membrane protein to cross the bilayer, and why movement down its concentration gradient can occur without ATP.', 'A channel or carrier can provide a path for passive transport.', 'Hard'), type: 'long', model: 'The bilayer’s hydrophobic interior impedes polar solutes. A specific channel or carrier can provide a route across it. Net movement down a concentration gradient is passive and does not require ATP.', rubric: rubric(['Identifies the hydrophobic barrier', 1], ['Explains the role of a channel or carrier', 1], ['Connects the gradient to passive movement', 2], ['States that ATP is unnecessary for this movement', 1]) },
  { ...metadata('psychology', 'psychology-1'), ...part('memory-practice', 'Which activities use retrieval practice?', 'Retrieval requires an attempt to recall material before checking.'), type: 'multiple-select', marks: 2, options: [{ id: 'recall', label: 'Recall a definition before turning a card' }, { id: 'read', label: 'Reread a definition with the answer visible' }, { id: 'test', label: 'Write an explanation from memory, then check it' }], correct: ['recall', 'test'] },
  { ...metadata('psychology', 'psychology-1'), ...part('memory-explain', 'Propose one change that turns rereading into spaced retrieval practice.', 'Recall is attempted before checking, and reviews are separated over time.'), type: 'short', model: 'Close the notes and answer a question from memory, then check it. Repeat the exercise on later days.', rubric: rubric(['Includes recall before checking the answer', 1], ['Spreads reviews over time', 1]) },
];

const ownResource = (subjectId: string, topicId: string) => demoResources.find(item => item.subjectId === subjectId && item.topicId === topicId);

export function defaultQuiz(resource: LearningResource): QuizQuestion[] {
  const { subjectId, topicId } = resource;
  // A combined resource's default quiz is each topic's, with bank IDs so every question keeps its own topic.
  if (resource.topicIds) return resource.topicIds.flatMap(id => { const own = ownResource(subjectId, id); return own ? defaultQuiz(own).map(question => ({ ...question, id: `${id}-${question.id}` })) : []; });
  return resource.questions.map((question, index) => ({
    ...metadata(subjectId, topicId), ...part(question.id, question.question, question.explanation, index === 0 ? 'Easy' : 'Medium'),
    type: 'multiple-choice', marks: 1, options: question.choices.map((label, position) => ({ id: String(position), label })), correct: [String(question.answer)],
  }));
}

export function quizBank(resource: LearningResource): QuizQuestion[] {
  const { subjectId, topicId } = resource;
  // A combined Free study resource draws on each of its topics' banks.
  if (resource.topicIds) return resource.topicIds.flatMap(id => { const own = ownResource(subjectId, id); return own ? quizBank(own) : []; });
  return [...seeded.filter(question => question.subjectId === subjectId && question.topicId === topicId),
    ...defaultQuiz(resource).map(question => ({ ...question, id: `${topicId}-${question.id}` }))];
}

export const demoQuestionBank = demoResources.flatMap(quizBank);
const bankById = new Map(demoQuestionBank.map(question => [question.id, question]));

export function attemptQuestions(attempt: Attempt, resource: LearningResource) {
  return attempt.questionIds ? attempt.questionIds.flatMap(id => bankById.get(id) ?? []) : defaultQuiz(resource);
}

export function withLegacyResponses(attempt: Attempt): Attempt {
  if (attempt.responses) return attempt;
  return {
    ...attempt, responses: Object.fromEntries(Object.entries(attempt.answers).map(([id, answer]) => [id, String(answer.choice)])),
    checkedQuestions: Object.fromEntries(Object.entries(attempt.answers).filter(([, answer]) => answer.checked).map(([id]) => [id, true])),
  };
}
