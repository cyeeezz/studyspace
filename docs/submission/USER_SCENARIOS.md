# Learner scenarios

Maya is the sample workspace persona. She has an approaching maths exam, several subjects and short evening study windows. Malaysian SPM learners revising multiple subjects are the initial intended audience. The [research references](REFERENCES.md#education-and-responsible-ai) explain the design motivation. They do not establish outcomes for Studyspace.

## From materials to a next action

1. In a personal workspace Maya adds her digital PDF or text, selects ready sources and explicitly requests topic analysis. She checks citations against the original excerpt, edits or excludes suggestions, then confirms the draft. The map changes after confirmation.
2. She uses source-linked notes and flashcards, then takes objective practice. The marking rules check submitted answers and give feedback. Marked evidence informs her topic estimate and evidence confidence. Unassessed topics remain visible.
3. A weak result can change eligible revision. The seven-day planner considers available minutes, exams, evidence, review urgency and prerequisites. It preserves protected sessions, including completed and pinned work. Opening a session alone does not start it.

| Circumstance | Option and system behaviour |
|---|---|
| Short study windows | Set available minutes by day, preferred duration and optional weekly cap. Home explains the next action |
| A day reserved for rest | Zero availability leaves it out of automatic scheduling. A manual move that overfills a day can trigger a capacity warning |
| Wants to skip the diagnostic | Skip it and choose a topic. The system keeps topics unassessed until evidence exists |
| Wants another day | Move a session in Calendar. The planner preserves the pinned date |
| Prefers to choose the next activity | Use Free Study. Guided Study follows the planned session |
| Written test parts are pending | In the personal workspace, eligible objective marks may count. Pending written parts contribute only once validly marked |
| Wants to see progress | Activity, levels, XP and streaks reflect engagement, separately from topic mastery |

## Judge walkthrough and evidence

Open the [public demo](https://studyspace-beta-lovat.vercel.app/demo), reset sample changes in Profile and note the Calendar baseline. Open Differentiation in Mathematics, review the flashcards, check an objective answer and submit. Return to Subjects and Calendar to inspect updated evidence and any plan change. The [demo guide](../DEMO_GUIDE.md) documents one weak-result example that brought Functions forward and moved Differentiation to the next study day. Results depend on the answers and schedule. The approved presentation’s slides 5, 8 and 9 are a fallback using separate sample views. They do not constitute a recorded before-and-after sequence.

The demo uses authored resources, seeded history and a fixed example date. It stores changes in the current browser and makes no live AI requests. Newly submitted eligible objective parts count. Demo written self-assessment provides simulated feedback and never contributes to mastery. See [topic analysis](../TOPIC_ANALYSIS.md), [assessments](../ASSESSMENTS.md), [mastery](../MASTERY.md) and [planning](../PLANNER.md).
