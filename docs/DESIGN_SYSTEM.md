# Design system

Studyspace uses an independent coral-and-navy visual identity. The reference source informed the palette, expandable agenda, calendar layout and topic inspector. Studyspace retains its own components, wordmark and code. Use UK English in student-facing copy. Use Georgia for page titles and featured topics, and system sans-serif for body, controls and labels. Hierarchy comes from spacing, type and grouping.

| Token | Light value |
| --- | --- |
| Canvas / reading surface | #FFFCF8 / #FFFEFA |
| Text / secondary text / border | #17233A / #566177 / #E5E8EF |
| Coral / accent text / button fill | #FA855A / #983D25 / #A94025 |
| Sky glow / honeydew | #62C4DA / #F6FFEA |
| Subject blue | #E0F4F8 / #26596E |
| Subject lavender | #ECE5FA / #66448B |
| Subject mint | #E8F7DE / #315D3E |
| Subject peach | #FEE8D8 / #884B2B |
| Subject pink | #FAE7ED / #89455F |
| Subject yellow | #FFEFCC / #715717 |

CSS variables provide warm white surfaces, daylight-style glows, subject/foreground pairs, and parallel dark appearance tokens. Keep subject identity separate from mastery, revision priority and completion. Use soft Lucide line icons, thin borders and restrained shadows. Use warm red for actionable errors and green with text for completion.

## Dock and reading surfaces

The web-based glass dock uses translucent warm tint, blur and saturation above cool and coral tonal variation, with a fine rim, lower edge and inset highlight. The selected route has a separate tinted panel and visible label. Reserve dedicated dock space below the scroll region at every viewport. Controls use opaque fallbacks when backdrop filters are unavailable. Keep notes, quizzes, cards and calendar content effectively opaque. Honour reduced motion.

## Layout

Home prioritises the upcoming session, groups the daily agenda and moves daily progress, calendar and exams into the contextual rail. Study pairs an activity checklist with one reading or practice surface at a time. Subjects groups subject switching and study links. Its map uses a dotted canvas, solid directed prerequisites, dashed related edges, selection emphasis and an inspector beside the graph on desktop and collapsible underneath on narrow screens. The list view offers equivalent topic selection without pointer interaction. Calendar and Profile retain compact textual details alongside events or charts. Test contrast, keyboard focus, horizontal overflow, safe-area clearance and responsive layouts.

## Account entry

The welcome page pairs a short product introduction and equal-sized account actions with one decorative sample workspace. The demo link sits below the account actions and explains that it requires no account. On narrow screens the preview follows the actions and drops the sample knowledge map. Use the coral accent with deep warm text for primary actions. Account forms use compact, opaque surfaces, visible field boundaries and text feedback for errors and confirmations. Entry pages follow the system appearance independently of the demo’s saved appearance.

## Personal setup and study routine

Personal setup uses one restrained panel, four progress segments and a small stage counter. Use a single tinted Lucide icon and a serif heading to anchor each stage. The routine offers duration cards and weekday toggles before showing individual time inputs. Pressed states combine coral tint, a visible border and accessible pressed semantics. Keep the custom controls and separate weekly cap behind disclosure controls. Reveal a saved unequal schedule so students can see their actual day values. Profile uses the same routine component. Completion summarises saved records and provides edit links.

Demo and personal setup share the four-stage frame. Routine editors use compact duration steppers and one exact hours-and-minutes field per opened control. Individual days are disclosed on demand. Profile shows settings summaries and opens the shared editor in a dialog.
