# Topic analysis evaluation

Valid JSON and passing schema checks do not show that an analysis is educationally sound. Evaluate in two layers.

## 1. Deterministic checks (automated, mocked inference)

`npm test` runs `tests/topic-analysis-quality.test.ts` with the synthetic science (enzymes) and mathematics (differentiation) materials in `tests/fixtures/analysis-evaluation.ts`. `evaluateDraft` reports:

- **Coverage**: share of the material's learning units that became topics.
- **Granularity**: topics that match no learning unit and are not marked as subtopics, such as single facts or examples.
- **Structural labels**: "Key points", "Example" and similar headings proposed as topics.
- **Duplicates**: two topics for one unit.
- **Grounding**: each topic cites at least one passage from its own section.
- **Prerequisites**: every prerequisite is one the material states; prerequisites the material rules out are reported separately.

These checks cannot judge academic accuracy, wording or whether a summary is correct.

## 2. Manual review of a live run (needs approval: uses analysis credits)

Score each item 0 (no), 1 (partly) or 2 (yes) against the source pages, not against the JSON:

| Criterion | Question |
|---|---|
| Accuracy | Does every summary, objective and concept say what the source says? |
| Coverage | Is each section of the selected pages represented, with nothing invented? |
| Granularity | Is each topic worth one revision session, with facts and examples kept inside topics? |
| Hierarchy | Are subtopics used only where a section contains separate units? |
| Sequence | Do prerequisites match the source's own "building on"/"requires" statements, and are "useful but not essential" links shown as related? |
| Sources | Do the cited passages support each topic? |
| Duplicates | Does a later page range extend existing topics instead of repeating them? |
| Preservation | Are confirmed topics, edits, sources and map positions unchanged? |
| Future use | Could each topic support notes, flashcards and quiz questions from its objectives and sources? |

## Reference: Biology sample notes

The ten-page sample (`sample-a-level-biology-notes.pdf`) has seven sections, each with learning objectives, explanation, key points, an example, "Why this matters" and a quick check. Expected structure:

| Part offered | Topics |
|---|---|
| Pages 1–6 | Cell Structure; Cellular Respiration; Energy Transfer in Cells; DNA Structure (Gene Expression starts on page 6 and is left to the next part) |
| Pages 6–10 | Gene Expression; Genetic Inheritance; Historical Biology Experiments (page 6 opens with the end of DNA Structure, which attaches to the existing topic or is left out) |

Supported prerequisites stated by the notes: Cell Structure → Cellular Respiration ("building on the organelles"), Cellular Respiration → Energy Transfer in Cells, DNA Structure → Gene Expression, DNA Structure → Genetic Inheritance. Gene Expression and Genetic Inheritance should be **related**, because the notes call the link "useful, though not always essential". Historical Biology Experiments is context ("not a required step") and should have at most related links. Polygenic traits, mutations, alleles and Punnett squares are concepts within Genetic Inheritance, not separate topics.
