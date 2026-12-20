# LinguaDeck Interface System

## Direction

**Personality:** Utility & Function, adapted for independent language learners. The interface treats study material like a clean printed workbook: words, prompts and progress form the content; graphite and paper neutrals frame it.

**Intent:** A learner should be able to resume a lesson, practise a word or see what to do next without navigating a decorative dashboard. The experience should feel calm and precise across a short daily session and a longer lesson.

**Signature:** Lesson progress is a segmented reading path. It shows the learner's position through vocabulary, examples, practice and recap in one restrained line, and stays connected to the topic and level.

**Reject:** Gradient hero panels → plain surfaces; decorative card grids → content grouped by task; brand-logo claims around AI → neutral sparkle mark beside the AI disclosure.

## Design audit

- The product has dashboard, progress, study plan, lesson catalogue and runner, vocabulary, review, speaking practice, scenarios, onboarding, settings, admin and legal views. These share navigation but had accumulated conflicting page styling and radius, shadow and selected-state rules.
- The top navigation exposes seven destinations at once. It stays compact on desktop and scrolls horizontally on narrow screens so all destinations remain available without wrapping into several rows.
- Existing page content, search, filtering, study state, language settings and actions remain intact. Layout and tokens provide hierarchy while page-specific content keeps its established interaction model.
- Loading, error, empty and completed states are present in the feature components. Shared surface and focus rules make them read consistently.

## Tokens

### Colors

The interface uses neutral graphite, white and gray. Semantic error color remains available for actual errors. Success and warning surfaces stay neutral and pair with text labels/icons.

| Token | Light | Dark |
| --- | --- | --- |
| Canvas | `#f5f5f5` | `#151515` |
| Surface | `#ffffff` | `#202020` |
| Elevated surface | `#ffffff` | `#292929` |
| Text primary | `#171717` | `#f5f5f5` |
| Text secondary | `#525252` | `#c4c4c4` |
| Text tertiary | `#666666` | `#a3a3a3` |
| Action | `#262626` | `#e5e5e5` |
| Border | `#d4d4d4` | `#454545` |
| Subtle border | `#e8e8e8` | `#343434` |

### Typography

- Family: DM Sans with system sans-serif fallbacks. It is already part of the app's stack and supports the multilingual interface.
- Page title: fluid 27–34px, 650 weight, tight tracking.
- Section title: fluid 19–24px, 620 weight.
- Body: 15px, 1.5 line-height; helper text 12–13px.
- Progress and scores use tabular numerals.

### Spacing and shape

- Base unit: 4px; scale: 4, 8, 12, 16, 24, 32, 48px.
- Cards: 10px radius; controls and buttons: 8px; small tags: 6–8px.
- Borders-only depth. No card shadows. Surfaces shift by a small neutral value; overlays sit above the surface scale.
- Motion: 150ms interactions; reduced-motion preference respected.

## Component patterns

- One dark/light-neutral primary action per task; secondary actions use borders or text.
- Search/filter controls stay adjacent to their catalogue/list and retain selected state.
- Inputs are inset neutral surfaces with visible labels and keyboard focus rings.
- Content cards are used for distinct study units, feedback, or grouped settings. Lists and legal text use open spacing and separators.
- The footer AI disclosure uses a generic sparkle icon, not a provider mark.

## Responsive and accessibility

- Desktop content max width: 1200px; consistent page gutters.
- At 780px the header becomes two rows and the destination row scrolls horizontally; cards and data summaries collapse to a readable single/two-column layout.
- At 460px scenario choices become one column and footer details stack. Tables/code may scroll within their own region so the page does not overflow.
- Keyboard focus uses a 2px high-contrast outline. Form controls have visible labels, disabled states and 42px minimum height. Interactive navigation targets remain at least 40px high where the layout allows.
- Color is not the only status cue; error, warning and completion text/icons stay present. Animations respect reduced motion.

## Decisions

- Default theme is light; the user can still choose dark or system mode.
- Brand and action color is neutral so emphasis comes from hierarchy and state, not a colored accent.
- Keep existing lesson, vocabulary, study plan, review, pronunciation and admin behavior while unifying their presentation.
