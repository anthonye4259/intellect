# Guarded agent actions

Intellect v1 adds an action loop that runs only after the user has connected their own API key:

1. An insight is converted into typed proposals by the local planner.
2. Every proposal is validated against the fixed tool registry.
3. Low-risk navigation runs only after a user click.
4. Email and calendar drafts stop at a second review checkpoint; local notes and tasks stay in the Next steps inbox.
5. The executor opens a destination or writes one local workspace item; it never presses send or saves to an external account.
6. Completed, rejected, and failed attempts are retained in a capped local history; local notes and tasks can be undone from that history.

## Available tools

| Tool | Risk | Result |
| --- | --- | --- |
| `open_source` | Low | Opens the original HTTP(S) source |
| `research_topic` | Low | Opens a Google search for the insight topic |
| `draft_email` | Medium | Opens a prefilled Gmail compose page after confirmation |
| `draft_calendar` | Medium | Opens a prefilled Google Calendar event after confirmation |
| `save_note` | Low | Saves a note in the local Next steps inbox |
| `create_task` | Low | Saves an open task in the local Next steps inbox |

The Next steps inbox also has a manual capture form, so a user can add a task or note without first analyzing a page. Manual items are local, searchable through the semantic memory index, and included in encrypted browser sync when sync is enabled.

Agent-created notes and tasks use a stable id derived from the source insight and action kind. Running the same plan again updates the existing item instead of duplicating it. The action history keeps the undo control attached to that local item.

There are no tools for sending, purchasing, publishing, deleting, changing account settings, or executing instructions from page content. Adding a model later may improve which proposal is suggested, but it does not change tool permissions or bypass validation and confirmation.
