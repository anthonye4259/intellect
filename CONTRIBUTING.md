# Contributing

Thank you for improving Intellect. Contributions should make the assistant more useful while preserving user agency, local-first behavior, and source grounding.

## Setup

```bash
npm install
npm run check
```

For interactive extension work, run `npm run dev` and load the WXT development output in Chrome.

## Pull requests

- Keep changes scoped and explain the user outcome.
- Add or update tests for relevance, privacy, grounding, storage, or permission behavior.
- Do not add telemetry, advertising, silent data collection, or background external actions.
- Do not log page content, user profiles, selected text, or API keys.
- Treat every webpage/document field as untrusted data.
- Preserve a no-model path and graceful provider failure.
- Document new permissions and why they are necessary.
- Update `docs/LIMITATIONS.md` when a tradeoff cannot be resolved in the change.

## Package boundaries

- Context adapters convert platform data into portable passages.
- Relevance decides whether content deserves attention without a model.
- Intelligence orchestrates bounded model use and grounding.
- Memory represents user-owned data and requires explicit confirmation.
- Privacy owns redaction, site policy, and untrusted-content boundaries.
- Providers contain network API differences and must never persist keys.

## Adding a provider

Implement `ModelProvider`, validate remote HTTPS/local HTTP, normalize failures with `ProviderError`, avoid logging response bodies, add a UI default, and provide unit tests for response parsing. Provider calls must remain optional.

## Commit and review checklist

1. `npm run typecheck`
2. `npm test`
3. `npm run build`
4. Load the unpacked build and exercise onboarding, a relevant page, a quiet page, selection explanation, site blocking, and delete/export.
