// Synthetic evaluation materials and a deterministic checker for topic analysis drafts.
// The checker verifies structure and grounding against an expected outline. It cannot judge
// academic accuracy or wording: that remains a manual review (see docs/ANALYSIS_EVALUATION.md).
import { chunkSources } from '../../src/lib/materials/processing';
import { chunkSections, documentOutline, type OutlineChunk } from '../../src/lib/analysis/outline';
import type { GeneratedAnalysis } from '../../src/lib/analysis/model';

export type ExpectedUnit = { title: string; aliases?: string[] };
export type EvaluationCase = {
  name: string;
  pages: string[];
  units: ExpectedUnit[];
  // [prerequisite, dependent] pairs the material states; other prerequisites are unsupported.
  prerequisites: [string, string][];
  // Pairs the material explicitly says are not required: these must never be prerequisites.
  notPrerequisites: [string, string][];
};

const page = (...lines: string[]) => lines.join('\n');

export const scienceCase: EvaluationCase = {
  name: 'Science notes (enzymes)',
  units: [
    { title: 'Enzyme Structure', aliases: ['Enzymes and active sites'] },
    { title: 'Factors Affecting Enzyme Activity', aliases: ['Enzyme activity factors'] },
    { title: 'Enzyme Inhibition' },
    { title: 'Industrial Uses of Enzymes', aliases: ['Enzymes in industry'] },
  ],
  prerequisites: [['Enzyme Structure', 'Factors Affecting Enzyme Activity'], ['Enzyme Structure', 'Enzyme Inhibition']],
  notPrerequisites: [['Industrial Uses of Enzymes', 'Enzyme Inhibition'], ['Factors Affecting Enzyme Activity', 'Industrial Uses of Enzymes']],
  pages: [
    page('Enzyme Structure', 'Learning objectives', '●   Describe the active site of an enzyme.', '●   Explain enzyme specificity.', 'Explanation',
      'Enzymes are biological catalysts made of protein. Each enzyme has an active site with a specific shape',
      'that binds a complementary substrate, forming an enzyme-substrate complex.', 'Key points',
      '●   The active site is complementary to one substrate.', '●   Enzymes are not used up in reactions.', 'Example',
      'Amylase breaks down starch into maltose in the mouth.'),
    page('Quick check', 'Explain why an enzyme only catalyses one type of reaction.', 'Factors Affecting Enzyme Activity', 'Learning objectives',
      '●   Explain how temperature and pH affect enzyme activity.', 'Explanation',
      'Building on enzyme structure, activity depends on the active site keeping its shape. Rates rise with',
      'temperature up to an optimum; beyond it the enzyme denatures. Each enzyme also has an optimum pH.', 'Key points',
      '●   High temperatures denature enzymes.', '●   Extreme pH changes the shape of the active site.'),
    page('Enzyme Inhibition', 'Learning objectives', '●   Compare competitive and non-competitive inhibition.', 'Explanation',
      'This section requires an understanding of the active site described in enzyme structure. Competitive',
      'inhibitors occupy the active site, while non-competitive inhibitors bind elsewhere and change its shape.', 'Key points',
      '●   Competitive inhibition can be overcome by more substrate.', '●   Non-competitive inhibition cannot.'),
    page('Industrial Uses of Enzymes', 'Explanation',
      'Enzymes are used in biological washing powders and food production. This section offers useful context',
      'and is not required before studying the other sections.', 'Example', 'Proteases in washing powder digest protein stains.'),
  ],
};

export const mathsCase: EvaluationCase = {
  name: 'Mathematics methods (differentiation)',
  units: [
    { title: '1. Gradients and the Derivative', aliases: ['The derivative', 'Gradients and the derivative'] },
    { title: '2. The Power Rule', aliases: ['Power rule'] },
    { title: '3. The Chain Rule', aliases: ['Chain rule'] },
    { title: '4. Stationary Points', aliases: ['Stationary points'] },
  ],
  prerequisites: [['1. Gradients and the Derivative', '2. The Power Rule'], ['2. The Power Rule', '3. The Chain Rule'], ['2. The Power Rule', '4. Stationary Points']],
  notPrerequisites: [['3. The Chain Rule', '4. Stationary Points']],
  pages: [
    page('Calculus Notes', '1. Gradients and the Derivative',
      'The derivative measures the gradient of a curve at a point. It is the limit of the gradient of a chord.',
      'Worked example', 'For y = x^2 the gradient at x = 3 is 6.', 'Key points', '●   dy/dx is the rate of change of y with respect to x.', '1'),
    page('Calculus Notes', '2. The Power Rule', 'Using the derivative defined above, powers of x are differentiated by a rule.',
      'dy/dx = n x^(n-1)', 'Worked example', 'If y = 5x^3 then dy/dx = 15x^2.', '3. The Chain Rule',
      'The chain rule extends the power rule to composite functions.', '2'),
    page('Calculus Notes', 'dy/dx = dy/du × du/dx', 'Worked example', 'If y = (2x + 1)^4 then dy/dx = 8(2x + 1)^3.',
      '4. Stationary Points', 'Stationary points occur where dy/dx = 0. Find them with the power rule. The chain rule is not',
      'needed for the polynomial examples in this section.', 'Key points', '●   A stationary point can be a maximum, minimum or point of inflection.', '3'),
  ],
};

export function caseChunks(evaluation: EvaluationCase) {
  return chunkSources(evaluation.pages, true).map((chunk, index) => ({ ...chunk, id: `00000000-0000-4000-8000-${String(index + 1).padStart(12, '0')}`, ordinal: index }));
}

const equivalent = (title: string) => title.normalize('NFKC').toLowerCase().replace(/^\d+[.)]\s*/, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const labels = /^(learning objectives|key points|explanation|example|worked example|why this matters|quick check|summary)$/i;

export function evaluateDraft(evaluation: EvaluationCase, draft: GeneratedAnalysis, chunks: (OutlineChunk & { id: string })[]) {
  const outline = documentOutline(chunks);
  const unitOf = (title: string) => evaluation.units.find(unit => [unit.title, ...(unit.aliases ?? [])].some(name => equivalent(name) === equivalent(title)));
  const parented = new Set(draft.edges.filter(edge => edge.kind === 'parent').map(edge => edge.target));
  const issues: string[] = [];
  const matched = new Map<string, string>();
  for (const topic of draft.topics) {
    const unit = unitOf(topic.title);
    if (labels.test(topic.title.trim())) issues.push(`Structural label became a topic: ${topic.title}`);
    else if (!unit && !parented.has(topic.key)) issues.push(`Topic does not match a learning unit in the material: ${topic.title}`);
    if (!unit) continue;
    if (matched.has(unit.title)) issues.push(`Duplicate topic for ${unit.title}`);
    matched.set(unit.title, topic.key);
    const cited = chunks.filter(chunk => topic.sources.includes(chunk.id)).flatMap(chunk => chunkSections(outline, chunk));
    if (!cited.some(section => equivalent(section) === equivalent(unit.title))) issues.push(`${topic.title} cites no passage from its own section`);
  }
  const keyOf = (title: string) => matched.get(title);
  const supported = new Set(evaluation.prerequisites.map(([from, to]) => `${keyOf(from)}>${keyOf(to)}`));
  const forbidden = new Set(evaluation.notPrerequisites.map(([from, to]) => `${keyOf(from)}>${keyOf(to)}`));
  const prerequisites = draft.edges.filter(edge => edge.kind === 'prerequisite');
  for (const edge of prerequisites) {
    const id = `${edge.source}>${edge.target}`;
    if (forbidden.has(id)) issues.push(`Prerequisite contradicts the material: ${edge.source} → ${edge.target}`);
    else if (!supported.has(id)) issues.push(`Unsupported prerequisite: ${edge.source} → ${edge.target}`);
  }
  return {
    coverage: matched.size / evaluation.units.length,
    prerequisiteRecall: evaluation.prerequisites.filter(([from, to]) => prerequisites.some(edge => edge.source === keyOf(from) && edge.target === keyOf(to))).length / Math.max(1, evaluation.prerequisites.length),
    issues,
  };
}
