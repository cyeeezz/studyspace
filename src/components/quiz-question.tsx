'use client';

import { useState } from 'react';
import { hasAnswer, isWritten, maxMarks, objectiveMarks, parts, questionTypes, type AssessmentFields, type LeafQuestion, type QuizQuestion, type Response, type WrittenQuestion } from '@/lib/assessment';

function Options({ question, response, onChange }: { question: Extract<LeafQuestion, { options: unknown }>; response?: Response; onChange: (value: Response) => void }) {
  const multi = question.type === 'multiple-select';
  const selected = Array.isArray(response) ? response : [];
  return <>
    {multi && <p className="quiet">{'partial' in question && question.partial ? 'Select all correct options. Each correct choice earns credit and each incorrect choice loses some.' : 'Select all correct options. Marks require an exact match.'}</p>}
    <div className="answers">{question.options.map(option => <label key={option.id} className="answer"><input
      type={multi ? 'checkbox' : 'radio'} name={question.id}
      checked={multi ? selected.includes(option.id) : response === option.id}
      onChange={() => onChange(multi ? selected.includes(option.id) ? selected.filter(id => id !== option.id) : [...selected, option.id] : option.id)}
    /> {option.label}</label>)}</div>
  </>;
}

function Fields({ question, response, onChange }: { question: LeafQuestion; response?: Response; onChange: (value: Response) => void }) {
  const values = Array.isArray(response) ? response : [];
  function changeField(index: number, value: string) {
    const next = [...values];
    next[index] = value;
    onChange(next);
  }
  if ('options' in question) return <Options question={question} response={response} onChange={onChange} />;
  if (question.type === 'blank') return <div className="stack">{question.blanks.map((blank, index) => <label key={blank.label}>{blank.label}<input value={values[index] ?? ''} onChange={event => changeField(index, event.target.value)} /></label>)}</div>;
  if (question.type === 'numeric') return <div className="quiz-number"><label>Numerical value<input inputMode="text" autoComplete="off" value={values[0] ?? ''} onChange={event => changeField(0, event.target.value)} /><small>Decimals and scientific notation are accepted.</small></label>{question.units && <label>Unit<select aria-label="Unit" value={values[1] ?? ''} onChange={event => changeField(1, event.target.value)}><option value="">Choose unit</option>{question.units.map(unit => <option key={unit.label}>{unit.label}</option>)}</select></label>}</div>;
  if (isWritten(question)) {
    const text = typeof response === 'string' ? response : '';
    return <label>Your written response<textarea rows={question.type === 'long' ? 8 : 4} value={text} onChange={event => onChange(event.target.value)} />{question.type === 'long' && <small>{text.trim() ? text.trim().split(/\s+/).length : 0} words</small>}</label>;
  }
}

function answerLabel(question: LeafQuestion, response?: Response): string {
  if (!hasAnswer(response)) return 'Unanswered';
  const list = Array.isArray(response) ? response : [response!];
  if ('options' in question) return list.map(id => question.options.find(option => option.id === id)?.label ?? id).join(', ');
  return list.join(question.type === 'numeric' ? ' ' : ' · ');
}

export function QuestionFields({ question, attempt, disabled, onChange }: { question: QuizQuestion; attempt: AssessmentFields; disabled: boolean; onChange: (id: string, value: Response) => void }) {
  return <div className="stack">
    <div><div className="row spread wrap quiet"><span>{questionTypes[question.type]} · {question.difficulty}</span><span>{maxMarks(question)} marks</span></div><h3>{question.prompt}</h3></div>
    {parts(question).map((part, index) => <fieldset key={part.id} className={question.type === 'structured' ? 'stack quiz-part' : 'stack'} disabled={disabled}>
      <legend className={question.type === 'structured' ? 'quiz-part-label' : 'sr-only'}>{question.type === 'structured' ? `(${String.fromCharCode(97 + index)}) ${part.prompt} · ${maxMarks(part)} marks` : 'Choose or enter your answer'}</legend>
      <Fields question={part} response={attempt.responses?.[part.id]} onChange={value => onChange(part.id, value)} />
    </fieldset>)}
    {question.source && <p className="quiet">{question.source}</p>}
  </div>;
}

// marks: server-recorded results by part ID (personal assessments). Without onAssess, written answers are shown as
// awaiting marking with read-only guidance instead of self-assessment.
export type PartMarks = {
  status: string; marks: number | null; markedBy?: 'rule' | 'ai' | null; reviewRequired?: boolean; markingFailure?: string | null;
  criteria?: { id: string; awarded: number; max: number; evidence?: string }[] | null; feedback?: WrittenFeedbackData | null;
};
type WrittenFeedbackData = { explanation: string; correct: string[]; missing: string[]; misconceptions: string[]; improvement: string };
const plural = (count: number) => `${count} ${count === 1 ? 'mark' : 'marks'}`;

// Shared written-answer marking panel: personal AI-assisted or rule marks, and the demo's simulated marking.
export function WrittenFeedback({ question, awarded, criteria, feedback, source, reviewRequired }: {
  question: WrittenQuestion; awarded: number; criteria: { id: string; awarded: number; max: number; evidence?: string }[]; feedback: WrittenFeedbackData;
  source: 'ai' | 'rule' | 'simulated'; reviewRequired?: boolean;
}) {
  const label = source === 'ai' ? 'AI-assisted marking' : source === 'rule' ? 'Marked automatically' : 'Simulated marking · demo only, no AI used';
  return <div className="stack written-feedback">
    <strong>{awarded}/{plural(maxMarks(question))} · {label}</strong>
    {reviewRequired && <small className="quiet">Flagged for review: the marker was unsure about this answer, so treat the mark with caution.</small>}
    {feedback.explanation && <p>{feedback.explanation}</p>}
    {feedback.correct.length > 0 && <div><h4>What you did well</h4><ul>{feedback.correct.map((point, index) => <li key={index}>{point}</li>)}</ul></div>}
    {feedback.missing.length > 0 && <div><h4>Missing or incorrect</h4><ul>{feedback.missing.map((point, index) => <li key={index}>{point}</li>)}</ul></div>}
    {feedback.misconceptions.length > 0 && <div><h4>Misconceptions</h4><ul>{feedback.misconceptions.map((point, index) => <li key={index}>{point}</li>)}</ul></div>}
    {feedback.improvement && <div><h4>How to improve</h4><p>{feedback.improvement}</p></div>}
    <details className="personal-edit"><summary>Marking criteria</summary><ul>{question.rubric.map(point => {
      const result = criteria.find(item => item.id === point.id);
      return <li key={point.id}>{point.label} · {result ? `${result.awarded}/${point.marks}` : `–/${point.marks}`}{result?.evidence ? <><br /><small className="quiet">“{result.evidence}”</small></> : null}</li>;
    })}</ul><small className="quiet">Criteria are generated from your learning materials and are not an official mark scheme.</small></details>
  </div>;
}

function simulated(question: WrittenQuestion, points: string[]) {
  const met = question.rubric.filter(point => points.includes(point.id));
  const missed = question.rubric.filter(point => !points.includes(point.id));
  return {
    criteria: question.rubric.map(point => ({ id: point.id, awarded: points.includes(point.id) ? point.marks : 0, max: point.marks })),
    awarded: met.reduce((sum, point) => sum + point.marks, 0),
    feedback: { explanation: 'This sample shows how written marking feedback is presented, using the criteria you selected. In your own workspace, written answers are marked against these criteria.',
      correct: met.map(point => point.label), missing: missed.map(point => point.label), misconceptions: [], improvement: missed.length ? `Next time, cover: ${missed[0].label.toLowerCase()}.` : '' },
  };
}

export function QuestionFeedback({ question, attempt, onAssess, marks }: {
  question: QuizQuestion; attempt: AssessmentFields; onAssess?: (id: string, points: string[]) => void; marks?: Record<string, PartMarks>;
}) {
  return <div className="stack">
    {parts(question).map((part, index) => {
      const response = attempt.responses?.[part.id];
      const attempted = hasAnswer(response);
      const awarded = marks?.[part.id] ? marks[part.id].marks ?? 0 : objectiveMarks(part, response);
      return <div key={part.id} className="reading quiz-feedback stack">
        {question.type === 'structured' && <h4>({String.fromCharCode(97 + index)}) {part.prompt}</h4>}
        <p className="quiz-response">Your answer · {answerLabel(part, response)}</p>
        {isWritten(part) ? <>
          <div><h4>Model answer</h4><p>{part.model}</p></div>
          {!onAssess ? (() => {
            const result = marks?.[part.id];
            if (result?.status === 'marked' && result.criteria && result.feedback) return <WrittenFeedback question={part} awarded={result.marks ?? 0} criteria={result.criteria} feedback={result.feedback}
              source={result.markedBy === 'ai' ? 'ai' : 'rule'} reviewRequired={result.reviewRequired} />;
            return <div className="stack"><strong>{attempted ? `Awaiting marking · ${plural(maxMarks(part))} not yet counted` : 'Unanswered.'}</strong>
              {attempted && result?.markingFailure && <small className="quiet">The last marking attempt did not complete for this answer. It is saved and can be marked again.</small>}
              <div><h4>Marking guidance</h4><ul>{part.rubric.map(point => <li key={point.id}>{point.label} · {plural(point.marks)}</li>)}</ul></div></div>;
          })()
          : attempted ? <fieldset className="stack"><legend>Self-assessment · {attempt.selfAssessment?.[part.id] ? 'Mark recorded' : 'Pending assessment'}</legend>
            <Rubric key={part.id} question={part} saved={attempt.selfAssessment?.[part.id]} onAssess={points => onAssess(part.id, points)} />
            {attempt.selfAssessment?.[part.id] && (() => { const sample = simulated(part, attempt.selfAssessment![part.id]); return <WrittenFeedback question={part} awarded={sample.awarded} criteria={sample.criteria} feedback={sample.feedback} source="simulated" />; })()}
          </fieldset> : <small>Unanswered · no self-assessment available.</small>}
        </> : <>
          <strong>{attempted ? awarded === maxMarks(part) ? 'Correct.' : awarded > 0 ? 'Partly correct.' : 'Incorrect.' : 'Unanswered.'} {awarded}/{maxMarks(part)} marks</strong>
          <p>Correct answer · {'correct' in part ? answerLabel(part, part.correct) : part.type === 'blank' ? part.blanks.map(blank => blank.accepted.join(' or ')).join(' · ') : part.type === 'numeric' ? `${part.value}${part.units ? ` ${part.units[0].label}` : ''}` : ''}</p>
        </>}
        <p>{part.explanation}</p>
      </div>;
    })}
  </div>;
}

function Rubric({ question, saved, onAssess }: { question: WrittenQuestion; saved?: string[]; onAssess: (points: string[]) => void }) {
  const [selected, setSelected] = useState(saved ?? []);
  const mark = question.rubric.filter(point => selected.includes(point.id)).reduce((sum, point) => sum + point.marks, 0);
  return <>
    <p className="quiet">Select the marking points your response achieved.</p>
    {question.rubric.map(point => <label key={point.id} className="answer"><input type="checkbox" checked={selected.includes(point.id)} onChange={event => setSelected(previous => event.target.checked ? [...previous, point.id] : previous.filter(id => id !== point.id))} />{point.label} · {point.marks} {point.marks === 1 ? 'mark' : 'marks'}</label>)}
    <button type="button" className="button small" onClick={() => onAssess(selected)}>Record self-assessed mark · {mark}/{maxMarks(question)}</button>
  </>;
}
