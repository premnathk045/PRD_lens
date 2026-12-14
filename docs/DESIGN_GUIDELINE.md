# Atlassian Design Guidelines

A concise visual and interaction reference for designing PRD Lenses as a natural part of the Atlassian ecosystem. Follow the current Atlassian Design System (ADS) and use the official references below when choosing components, tokens or patterns.

## 1. Overall design principles

- **Familiar:** Use established Atlassian patterns rather than inventing a separate visual language.
- **Clear:** Establish an obvious hierarchy between page titles, section headings, content and actions.
- **Content-first:** Prioritize requirements, evidence, decisions and specifications over decoration.
- **Consistent:** Reuse the same components, spacing, status language and interaction patterns throughout the app.
- **Purposeful:** Every color, border, icon, card and animation should communicate something useful.
- **Integrated:** Treat Confluence as the host product. Do not recreate its global header, app switcher or host navigation inside the application.

Reference: [Atlassian Design System](https://atlassian.design/design-system/)

## 2. Foundations

### Color and themes

- Use semantic Atlassian design tokens instead of hardcoded hex values.
- Prefer neutral surfaces and text; use the brand accent for primary actions, links and selected navigation.
- Use semantic success, information, warning and danger colors only for their intended meaning.
- Do not rely on color alone to communicate status; pair it with a text label or clear icon.
- Support the active Confluence light or dark theme. Use Forge theme synchronization and ADS tokens rather than building an unrelated theme.
- Avoid gradients, neon colors, large decorative color panels and excessive colored cards.

References: [Color](https://atlassian.design/foundations/color/) · [Design tokens](https://atlassian.design/foundations/tokens/design-tokens/) · [Forge theming](https://developer.atlassian.com/platform/forge/design-tokens-and-theming/)

### Typography

- Use the Atlassian product typography system: Atlassian Sans for interface text and Atlassian Mono for code-like values where appropriate.
- Prefer typography tokens and Atlaskit text/heading components over custom font declarations.
- Use sentence case for headings, labels and actions.
- Maintain a clear hierarchy: page title, section heading, subsection heading, body text and secondary metadata.
- Keep body text readable; use small text only for supporting metadata. Use monospace sparingly for IDs, versions and code.

References: [Typography](https://atlassian.design/foundations/typography/)

### Spacing and layout

- Follow Atlassian's 8px-based spacing scale and use spacing tokens rather than arbitrary values.
- Use tighter spacing for related controls and content; use larger spacing to separate distinct sections.
- Group related information through proximity and alignment before adding borders or containers.
- Use a consistent grid and responsive layout. Let content determine the appropriate width: structured data can use wider layouts, while long-form text should have a comfortable reading width.
- Avoid cramped layouts, excessive padding, unnecessary whitespace and nested scrolling.

References: [Spacing](https://atlassian.design/foundations/spacing/) · [Grid](https://atlassian.design/foundations/grid/)

### Borders, radius and elevation

- Use subtle borders and dividers to establish structure, not to outline every element.
- Apply corner radii consistently using ADS tokens.
- Use elevation sparingly, mainly for overlays, menus, dialogs and floating surfaces.
- Prefer whitespace and clear section headings over repeated bordered or shadowed cards.

References: [Border](https://atlassian.design/foundations/border/) · [Radius](https://atlassian.design/foundations/radius/) · [Elevation](https://atlassian.design/foundations/elevation/)

### Icons

- Use a consistent Atlassian-compatible icon style and sizing.
- Pair unfamiliar icons with text labels; avoid emoji as interface icons.
- Use icon-only controls sparingly and make their purpose clear.
- Avoid decorative icons that do not add meaning.

Reference: [Iconography](https://atlassian.design/foundations/iconography/)

## 3. Application layout and components

- Keep application navigation distinct from Confluence's host navigation.
- Use one consistent primary navigation pattern. Use tabs only for closely related views within a page; use app navigation for major destinations.
- Give each page a clear title, optional concise description and a focused action area.
- Use cards for distinct summaries or actions, not as wrappers for every section.
- Use tables for comparable structured information; use lists or document-style sections when content needs explanation.
- Use expandable sections for secondary detail such as evidence, traceability and technical context.
- Keep primary actions visually prominent and secondary actions restrained.
- Use Atlaskit components where suitable and compatible with the existing application. Check current component guidance and installed package versions before adopting an API.

References: [Components](https://atlassian.design/components/) · [Atlaskit](https://atlaskit.atlassian.com/) · [Page header](https://atlassian.design/components/page-header/usage/)

## 4. Status, feedback and actions

### Status labels

- Use consistent text labels for workflow states, such as Draft, In review, Approved, Published, Stale and Failed.
- Use Atlaskit lozenges or equivalent ADS patterns for compact status display.
- Keep severity, confidence and workflow status as separate concepts; do not encode them with one shared color scheme.

### Buttons and forms

- Use clear, action-oriented labels: “Approve specification”, “Publish to Confluence” and “Update published page”.
- Keep one primary action per page or action group; style secondary actions less prominently.
- Use destructive styling only for genuinely destructive actions.
- Give form fields persistent labels. Placeholder text is supplementary, not a replacement for a label.
- Place validation and helper messages close to the relevant field or control.

### Messages and notifications

- Use inline or section messages for local issues and contextual guidance.
- Use brief notifications for successful actions and acknowledgements.
- Reserve banners for important page-level messages; do not use them for routine feedback.
- Use confirmation dialogs for consequential actions, such as approval or replacing published content.
- Write messages in plain language: explain what happened, its impact and the next useful action.

References: [Designing messages](https://atlassian.design/foundations/content/designing-messages/) · [Error messages](https://atlassian.design/foundations/content/designing-messages/error-messages/) · [Lozenge](https://atlassian.design/components/lozenge/)

## 5. Loading and empty states

### Loading

- Use skeletons when the shape of the incoming content is known. Match their size and layout to the final content to reduce layout shifts.
- Use a small spinner for short, local actions such as saving or refreshing.
- For longer operations, show a contextual progress state with an accurate description of what is happening.
- Show percentage progress only when it can be measured reliably; never invent progress values.
- Avoid blank screens, fake content and unnecessary shimmer effects.

### Empty states

- Explain why the area is empty and what the user can do next.
- Distinguish first-use states, no-data states, no-search-results states and unavailable/permission states.
- Provide one clear next action where appropriate.
- Do not show fabricated sample records or placeholder metrics as real application data.

References: [Skeleton](https://atlassian.design/components/skeleton/usage/) · [Empty states](https://atlassian.design/content/designing-messages/empty-state/)

## 6. Motion and interaction

- Use subtle motion only when it clarifies a transition, confirms an action or helps users understand a state change.
- Keep transitions quick and restrained; avoid decorative animation, pulsing and flashing.
- Do not delay user actions to play an animation.

Reference: [Motion](https://atlassian.design/foundations/motion/)

## 7. Atlassian design references

Use these official resources as the primary reference. Design-system APIs and component guidance can evolve, so consult the current documentation rather than relying on outdated examples.

- [Atlassian Design System](https://atlassian.design/design-system/)
- [Foundations](https://atlassian.design/foundations/)
- [Components](https://atlassian.design/components/)
- [Design tokens](https://atlassian.design/foundations/tokens/design-tokens/)
- [Use tokens in code](https://atlassian.design/foundations/tokens/use-tokens-in-code/)
- [Color](https://atlassian.design/foundations/color/)
- [Typography](https://atlassian.design/foundations/typography/)
- [Spacing](https://atlassian.design/foundations/spacing/)
- [Grid](https://atlassian.design/foundations/grid/)
- [Border](https://atlassian.design/foundations/border/)
- [Radius](https://atlassian.design/foundations/radius/)
- [Elevation](https://atlassian.design/foundations/elevation/)
- [Iconography](https://atlassian.design/foundations/iconography/)
- [Motion](https://atlassian.design/foundations/motion/)
- [Forge design tokens and theming](https://developer.atlassian.com/platform/forge/design-tokens-and-theming/)
- [Atlaskit package reference](https://atlaskit.atlassian.com/)
