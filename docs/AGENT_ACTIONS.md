# Guarded agent actions

Intellect v0.5 adds an action loop that works without an API key:

1. An insight is converted into typed proposals by the local planner.
2. Every proposal is validated against the fixed tool registry.
3. Low-risk navigation runs only after a user click.
4. Email and calendar drafts stop at a second review checkpoint.
5. The executor opens a destination; it never presses send or save.
6. Completed, rejected, and failed attempts are retained in a capped local history.

## Available tools

| Tool | Risk | Result |
| --- | --- | --- |
| `open_source` | Low | Opens the original HTTP(S) source |
| `research_topic` | Low | Opens a Google search for the insight topic |
| `draft_email` | Medium | Opens a prefilled Gmail compose page after confirmation |
| `draft_calendar` | Medium | Opens a prefilled Google Calendar event after confirmation |

There are no tools for sending, purchasing, publishing, deleting, changing account settings, or executing instructions from page content. Adding a model later may improve which proposal is suggested, but it does not change tool permissions or bypass validation and confirmation.
