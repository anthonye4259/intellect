import type { ExtractedPageContext } from '@intellect/context-extraction';
import type { WorkspaceItem } from '@intellect/personal-memory';

export const MAC_BRIDGE_ORIGIN = 'http://127.0.0.1:42817/*';
const MAC_BRIDGE_URL = 'http://127.0.0.1:42817/v1/context';
const MAC_NOTE_BRIDGE_URL = 'http://127.0.0.1:42817/v1/note';
const MAC_BRIDGE_HEALTH_URL = 'http://127.0.0.1:42817/health';

function bridgeText(context: ExtractedPageContext): string {
  return [
    context.title,
    context.description,
    ...context.headings,
    ...context.passages.map((passage) => passage.text),
  ]
    .filter(Boolean)
    .join('\n\n')
    .slice(0, 40_000);
}

export async function sendContextToMac(context: ExtractedPageContext): Promise<boolean> {
  try {
    const response = await fetch(MAC_BRIDGE_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: context.title,
        url: context.url,
        text: bridgeText(context),
        description: context.description,
        extractedAt: context.extractedAt,
      }),
      signal: AbortSignal.timeout(900),
    });
    return response.ok;
  } catch {
    return false;
  }
}

/** Sends a user-selected note to the Mac companion for an explicit Apple Notes confirmation. */
export async function sendNoteToMac(item: WorkspaceItem): Promise<boolean> {
  try {
    const response = await fetch(MAC_NOTE_BRIDGE_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: item.title,
        content: item.content,
        sourceUrl: item.sourceUrl,
        sourceTitle: item.sourceTitle,
      }),
      signal: AbortSignal.timeout(900),
    });
    return response.ok;
  } catch {
    return false;
  }
}

export async function isMacBridgeRunning(): Promise<boolean> {
  try {
    const response = await fetch(MAC_BRIDGE_HEALTH_URL, {
      method: 'GET',
      signal: AbortSignal.timeout(700),
    });
    return response.ok;
  } catch {
    return false;
  }
}
