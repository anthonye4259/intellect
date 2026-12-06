export type ConnectorId =
  | 'gmail'
  | 'google-calendar'
  | 'apple-notes'
  | 'apple-reminders'
  | 'apple-calendar'
  | 'notion'
  | 'todoist'
  | 'slack'
  | 'github';

export type ConnectorAvailability = 'available' | 'next';

export interface ConnectorDefinition {
  id: ConnectorId;
  name: string;
  group: 'communication' | 'planning' | 'notes' | 'work';
  description: string;
  capabilities: string[];
  availability: ConnectorAvailability;
  homeUrl?: string;
}

/**
 * Keep this list deliberately small and honest. "Available" means the current
 * laptop action flow can open a reviewed browser draft; it does not imply that
 * Intellect has a background OAuth connection or can send anything for you.
 */
export const CONNECTOR_DEFINITIONS: ConnectorDefinition[] = [
  {
    id: 'gmail',
    name: 'Gmail',
    group: 'communication',
    description: 'Open a reviewed email draft from an insight.',
    capabilities: ['Draft email'],
    availability: 'available',
    homeUrl: 'https://mail.google.com/',
  },
  {
    id: 'google-calendar',
    name: 'Google Calendar',
    group: 'planning',
    description: 'Open a reviewed calendar draft for a deadline or follow-up.',
    capabilities: ['Draft event'],
    availability: 'available',
    homeUrl: 'https://calendar.google.com/',
  },
  {
    id: 'apple-notes',
    name: 'Apple Notes',
    group: 'notes',
    description: 'Send a reviewed note through the Mac companion; confirm it in Apple Notes.',
    capabilities: ['Create note'],
    availability: 'available',
  },
  {
    id: 'apple-reminders',
    name: 'Apple Reminders',
    group: 'planning',
    description: 'Turn a reviewed next step into a reminder.',
    capabilities: ['Create reminder'],
    availability: 'next',
  },
  {
    id: 'apple-calendar',
    name: 'Apple Calendar',
    group: 'planning',
    description: 'Turn a reviewed deadline or meeting idea into an event.',
    capabilities: ['Create event'],
    availability: 'next',
  },
  {
    id: 'notion',
    name: 'Notion',
    group: 'notes',
    description: 'Send a reviewed insight to a workspace or project page.',
    capabilities: ['Create page'],
    availability: 'next',
  },
  {
    id: 'todoist',
    name: 'Todoist',
    group: 'planning',
    description: 'Turn an approved action into a task with a due date.',
    capabilities: ['Create task'],
    availability: 'next',
  },
  {
    id: 'slack',
    name: 'Slack',
    group: 'communication',
    description: 'Prepare a reviewed message for a chosen conversation.',
    capabilities: ['Draft message'],
    availability: 'next',
  },
  {
    id: 'github',
    name: 'GitHub',
    group: 'work',
    description: 'Turn a reviewed technical next step into an issue draft.',
    capabilities: ['Draft issue'],
    availability: 'next',
  },
];
