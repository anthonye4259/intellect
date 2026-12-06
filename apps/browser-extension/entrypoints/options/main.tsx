import { clusterSavedInsights, hasProfileContext, parseNaturalLanguageProfile, PersonalMemoryRepository, type MemoryRecord, type PersonalProfile, type SavedInsight, type WorkspaceItem } from '@intellect/personal-memory';
import { Button, Card, LogoMark, Spinner } from '@intellect/shared-ui';
import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import type { ProviderId } from '@intellect/model-providers';
import type { ActionLogEntry, AgentActionProposal } from '@intellect/action-engine';
import { sendRuntimeMessage } from '../../lib/messages';
import { CONNECTOR_DEFINITIONS } from '../../lib/connectors';
import {
  enableBrowserAwareness,
  hasBrowserAwarenessAccess,
  requestRequiredOrigins,
  revokeAllOptionalOrigins,
  activateExistingWebTabs,
  deactivateExistingWebTabs,
  setExistingWebTabsEnabled,
  syncPassiveContentRegistration,
} from '../../lib/permissions';
import { IndexedDbVectorMemory } from '../../lib/vector-memory';
import {
  createSyncVault,
  deleteSyncVault,
  disconnectSync,
  getSyncConfiguration,
  pairSyncVault,
  pairingLink,
  recordSyncTombstone,
  syncIfConnected,
  syncNow,
  SYNC_CONFIGURATION_KEY,
  type SyncConfiguration,
} from '../../lib/sync';
import {
  ChromeStorageStore,
  clearAnalysisCache,
  DEFAULT_SETTINGS,
  getDailyUsage,
  getSettings,
  hasProviderKey,
  saveProviderKey,
  saveSettings,
  setProviderKeyPersistence,
  type AppSettings,
  type DailyUsage,
} from '../../lib/storage';
import './style.css';

type Tab = 'profile' | 'intelligence' | 'actions' | 'privacy' | 'memory' | 'inbox' | 'apps' | 'sync';
const memory = new PersonalMemoryRepository(new ChromeStorageStore());
const semanticMemory = new IndexedDbVectorMemory();
const PROVIDER_LABELS: Record<ProviderId, string> = {
  ollama: 'Ollama · local',
  openai: 'OpenAI',
  anthropic: 'Anthropic',
  gemini: 'Google Gemini · free tier',
  openrouter: 'OpenRouter · free models',
};

const FREE_CHAT_OPTIONS: Array<{
  id: 'gemini' | 'openrouter' | 'ollama';
  title: string;
  description: string;
}> = [
  { id: 'gemini', title: 'Gemini Free', description: 'Easiest setup · strong simple explanations' },
  { id: 'openrouter', title: 'OpenRouter Free', description: 'Rotating free models · daily limits' },
  { id: 'ollama', title: 'Ollama Private', description: 'Unlimited on your computer · no cloud' },
];

const MEMORY_CATEGORIES: Array<{ value: MemoryRecord['category']; label: string }> = [
  { value: 'interest', label: 'Interest' },
  { value: 'goal', label: 'Goal' },
  { value: 'project', label: 'Project' },
  { value: 'knowledge', label: 'Knowledge' },
  { value: 'preference', label: 'Preference' },
  { value: 'person', label: 'Person' },
  { value: 'organization', label: 'Organization' },
  { value: 'decision', label: 'Decision' },
  { value: 'challenge', label: 'Challenge' },
];

function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="field">
      <span className="field-label">{label}</span>
      {hint && <span className="field-hint">{hint}</span>}
      {children}
    </label>
  );
}

function ListField({ label, hint, value, onChange }: { label: string; hint?: string; value: string[]; onChange: (value: string[]) => void }) {
  return (
    <Field label={label} {...(hint ? { hint } : {})}>
      <textarea
        rows={3}
        value={value.join('\n')}
        onChange={(event) => onChange(event.target.value.split('\n').map((item) => item.trim()).filter(Boolean))}
        placeholder="One item per line"
      />
    </Field>
  );
}

function workspaceItemFromInsight(insight: SavedInsight, kind: WorkspaceItem['kind']): WorkspaceItem {
  const now = new Date().toISOString();
  const isTask = kind === 'task';
  const title = isTask ? insight.title.startsWith('Review:') ? insight.title : `Review: ${insight.title}` : insight.title;
  const content = isTask
    ? `${insight.whyItMatters}${insight.potentialEffect ? `\n\nPotential effect: ${insight.potentialEffect}` : ''}`
    : `${insight.summary}\n\nWhy it matters: ${insight.whyItMatters}`;
  return {
    id: `workspace-${kind}-${insight.id}`,
    kind,
    title: title.slice(0, 240),
    content: content.slice(0, 4_000),
    status: 'open',
    sourceUrl: insight.url,
    createdAt: now,
    updatedAt: now,
  };
}

const NOTE_SECTION_LABELS = ['Summary', 'What stood out', 'Action points', 'You may have missed', 'Sources', 'Why it matters', 'Possible help or risk', 'Relevant areas', 'Source passage', 'People worth knowing'] as const;
type NoteSection = { label: string; body: string };

function parseNoteSections(content: string): NoteSection[] | undefined {
  const blocks = content.split(/\n{2,}/).map((block) => block.trim()).filter(Boolean);
  const sections: NoteSection[] = [];
  for (const [index, block] of blocks.entries()) {
    const lines = block.split('\n');
    const firstLine = lines.shift()?.trim() ?? '';
    const match = new RegExp(`^(${NOTE_SECTION_LABELS.join('|')})(?::\\s*(.*))?$`, 'i').exec(firstLine);
    if (match) {
      const body = [match[2]?.trim(), ...lines].filter(Boolean).join('\n').trim();
      if (body) sections.push({ label: match[1] ?? firstLine, body });
    } else if (index === 0 && blocks.length > 1) {
      sections.push({ label: 'Summary', body: block });
    }
  }
  return sections.length >= 2 ? sections : undefined;
}

function WorkspaceNoteBody({ item }: { item: WorkspaceItem }) {
  const sections = parseNoteSections(item.content);
  if (!sections) return <p>{item.content}</p>;
  return <ul className="workspace-note-points">{sections.map((section) => <li key={section.label}><strong>{section.label}</strong><span>{section.body}</span></li>)}</ul>;
}

function formatWorkspaceItemForCopy(item: WorkspaceItem): string {
  const sections = parseNoteSections(item.content);
  const content = sections ? sections.map((section) => `• ${section.label}: ${section.body}`).join('\n') : item.content;
  const source = item.sourceUrl ? `\n\nSource: ${item.sourceUrl}` : '';
  return `${item.title}\n\n${content}${source}`;
}

function emailActionForWorkspaceItem(item: WorkspaceItem): AgentActionProposal {
  const now = new Date().toISOString();
  const sourceUrl = item.sourceUrl && /^https?:\/\//i.test(item.sourceUrl) ? item.sourceUrl : 'https://mail.google.com/';
  return {
    id: `workspace-email:${item.id}`,
    tool: 'draft_email',
    title: 'Email this note',
    description: 'Open a prefilled Gmail draft for your review. Nothing is sent automatically.',
    risk: 'medium',
    requiresConfirmation: true,
    input: {
      kind: 'draft_email',
      subject: `Intellect note: ${item.title}`.slice(0, 180),
      body: formatWorkspaceItemForCopy(item),
    },
    source: {
      insightId: item.id,
      url: sourceUrl,
      title: item.sourceTitle ?? item.title,
    },
    createdAt: now,
  };
}

function emailActionForWorkspaceItems(items: WorkspaceItem[]): AgentActionProposal {
  const notes = items.filter((item) => item.kind === 'note');
  const firstSource = notes.find((item) => item.sourceUrl && /^https?:\/\//i.test(item.sourceUrl));
  const sourceUrl = firstSource?.sourceUrl ?? 'https://mail.google.com/';
  const date = new Date().toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' });
  return {
    id: `workspace-email-digest:${Date.now()}`,
    tool: 'draft_email',
    title: 'Email Intellect notes',
    description: 'Open one prefilled Gmail draft with your selected notes. Nothing is sent automatically.',
    risk: 'medium',
    requiresConfirmation: true,
    input: {
      kind: 'draft_email',
      subject: `Intellect notes — ${date}`.slice(0, 180),
      body: notes.map(formatWorkspaceItemForCopy).join('\n\n---\n\n').slice(0, 4_000),
    },
    source: {
      insightId: 'workspace-digest',
      url: sourceUrl,
      title: 'Intellect notes',
    },
    createdAt: new Date().toISOString(),
  };
}

function Toggle({ checked, onChange, label, description, disabled = false }: { checked: boolean; onChange: (value: boolean) => void; label: string; description: string; disabled?: boolean }) {
  return (
    <label className="toggle-row">
      <span><strong>{label}</strong><small>{description}</small></span>
      <input type="checkbox" checked={checked} disabled={disabled} onChange={(event) => onChange(event.target.checked)} />
    </label>
  );
}

function App() {
  const requestedTab = new URLSearchParams(window.location.search).get('tab');
  const [tab, setTab] = useState<Tab>(requestedTab === 'intelligence' ? 'intelligence' : requestedTab === 'apps' ? 'apps' : requestedTab === 'inbox' ? 'inbox' : requestedTab === 'memory' ? 'memory' : 'profile');
  const [profile, setProfile] = useState<PersonalProfile>();
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [insights, setInsights] = useState<SavedInsight[]>([]);
  const [records, setRecords] = useState<MemoryRecord[]>([]);
  const [workspaceItems, setWorkspaceItems] = useState<WorkspaceItem[]>([]);
  const [usage, setUsage] = useState<DailyUsage>();
  const [actionLog, setActionLog] = useState<ActionLogEntry[]>([]);
  const [actionQuery, setActionQuery] = useState('');
  const [actionFilter, setActionFilter] = useState<'all' | 'completed' | 'rejected' | 'failed'>('all');
  const [actionUndoBusyId, setActionUndoBusyId] = useState<string>();
  const [onboardingText, setOnboardingText] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [rememberKey, setRememberKey] = useState(false);
  const [keyConfigured, setKeyConfigured] = useState(false);
  const [profileSaving, setProfileSaving] = useState(false);
  const [intelligenceSaving, setIntelligenceSaving] = useState(false);
  const [memoryBusyId, setMemoryBusyId] = useState<string>();
  const [memoryEditingId, setMemoryEditingId] = useState<string>();
  const [memoryEditContent, setMemoryEditContent] = useState('');
  const [memoryEditCategory, setMemoryEditCategory] = useState<MemoryRecord['category']>('interest');
  const [actionBusy, setActionBusy] = useState<'refresh' | 'toggle' | 'clear' | undefined>();
  const [privacyBusy, setPrivacyBusy] = useState<'enable' | 'revoke' | undefined>();
  const [busy, setBusy] = useState(true);
  const [notice, setNotice] = useState<{ tone: 'success' | 'error' | 'neutral'; text: string }>();
  const [syncConfiguration, setSyncConfiguration] = useState<SyncConfiguration>();
  const [syncServer, setSyncServer] = useState('http://127.0.0.1:8787');
  const [pairingInput, setPairingInput] = useState('');
  const [rememberSync, setRememberSync] = useState(false);
  const [syncBusy, setSyncBusy] = useState(false);
  const [browserAwarenessActive, setBrowserAwarenessActive] = useState(false);
  const [workspaceDraftKind, setWorkspaceDraftKind] = useState<WorkspaceItem['kind']>('task');
  const [workspaceDraftTitle, setWorkspaceDraftTitle] = useState('');
  const [workspaceDraftContent, setWorkspaceDraftContent] = useState('');
  const [workspaceSaving, setWorkspaceSaving] = useState(false);
  const [workspaceEditingId, setWorkspaceEditingId] = useState<string>();
  const [workspaceEditTitle, setWorkspaceEditTitle] = useState('');
  const [workspaceEditContent, setWorkspaceEditContent] = useState('');
  const [workspaceEditSaving, setWorkspaceEditSaving] = useState(false);
  const [workspaceBusyId, setWorkspaceBusyId] = useState<string>();
  const [insightActionId, setInsightActionId] = useState<string>();
  const [insightQuery, setInsightQuery] = useState('');
  const [insightFilter, setInsightFilter] = useState<'all' | 'useful' | 'not-useful'>('all');
  const [relatedInsightId, setRelatedInsightId] = useState<string>();
  const [relatedInsights, setRelatedInsights] = useState<Record<string, SavedInsight[]>>({});
  const [relatedBusyId, setRelatedBusyId] = useState<string>();
  const [workspaceQuery, setWorkspaceQuery] = useState('');
  const [workspaceView, setWorkspaceView] = useState<'open' | 'all' | 'done'>('open');

  const activeProvider = settings.providerSettings[settings.activeProvider];
  const syncHasCredentials = Boolean(syncConfiguration?.accessToken && syncConfiguration.secret);
  const syncStatus = !syncConfiguration
    ? 'Not connected'
    : syncConfiguration.lastSyncError
      ? 'Needs attention'
      : syncConfiguration.lastSyncedAt
        ? 'Synced'
        : 'Connected';
  const isOnboarding = useMemo(() => !profile || !hasProfileContext(profile), [profile]);
  const visibleWorkspaceItems = useMemo(() => {
    const query = workspaceQuery.trim().toLowerCase();
    return workspaceItems
      .filter((item) => workspaceView === 'all' || (workspaceView === 'done' ? item.status === 'done' : item.status === 'open'))
      .filter((item) => !query || `${item.title} ${item.content} ${item.sourceTitle ?? ''}`.toLowerCase().includes(query))
      .sort((left, right) => Number(left.status === 'done') - Number(right.status === 'done') || right.updatedAt.localeCompare(left.updatedAt));
  }, [workspaceItems, workspaceQuery, workspaceView]);
  const workspaceSummary = useMemo(() => ({
    open: workspaceItems.filter((item) => item.status === 'open').length,
    done: workspaceItems.filter((item) => item.status === 'done').length,
    notes: workspaceItems.filter((item) => item.kind === 'note').length,
  }), [workspaceItems]);
  const insightCounts = useMemo(() => ({
    useful: insights.filter((insight) => insight.feedback === 'useful').length,
    notUseful: insights.filter((insight) => insight.feedback === 'not-useful').length,
  }), [insights]);
  const automaticInsightCount = useMemo(() => insights.filter((insight) => insight.capture === 'automatic').length, [insights]);
  const visibleInsights = useMemo(() => {
    const query = insightQuery.trim().toLowerCase();
    return insights
      .filter((insight) => insightFilter === 'all' || insight.feedback === insightFilter)
      .filter((insight) => !query || `${insight.title} ${insight.summary} ${insight.whyItMatters} ${insight.potentialEffect ?? ''} ${insight.url}`.toLowerCase().includes(query))
      .sort((left, right) => right.createdAt.localeCompare(left.createdAt));
  }, [insights, insightFilter, insightQuery]);
  const insightThemes = useMemo(() => clusterSavedInsights(visibleInsights), [visibleInsights]);
  const actionSummary = useMemo(() => ({
    completed: actionLog.filter((entry) => entry.status === 'completed').length,
    rejected: actionLog.filter((entry) => entry.status === 'rejected').length,
    failed: actionLog.filter((entry) => entry.status === 'failed').length,
  }), [actionLog]);
  const visibleActionLog = useMemo(() => {
    const query = actionQuery.trim().toLowerCase();
    return actionLog.filter((entry) => actionFilter === 'all' || entry.status === actionFilter)
      .filter((entry) => !query || `${entry.title} ${entry.message} ${entry.tool}`.toLowerCase().includes(query));
  }, [actionFilter, actionLog, actionQuery]);

  useEffect(() => {
    void Promise.all([memory.getProfile(), getSettings(), memory.listInsights(), memory.listRecords(), memory.listWorkspaceItems(), getDailyUsage()]).then(
      ([loadedProfile, loadedSettings, loadedInsights, loadedRecords, loadedWorkspaceItems, loadedUsage]) => {
        setProfile(loadedProfile);
        setOnboardingText(loadedProfile.onboardingText);
        setSettings(loadedSettings);
        setInsights(loadedInsights);
        setRecords(loadedRecords);
        setWorkspaceItems(loadedWorkspaceItems);
        setUsage(loadedUsage);
        setBusy(false);
        void hasBrowserAwarenessAccess(loadedSettings).then(setBrowserAwarenessActive);
      },
    );
  }, []);

  useEffect(() => {
    void getSyncConfiguration().then((configuration) => {
      setSyncConfiguration(configuration);
      if (configuration) {
        setSyncServer(configuration.serverUrl);
        setRememberSync(configuration.rememberCredentials);
      }
    });
  }, []);

  useEffect(() => {
    const handleStorageChange = (changes: { [key: string]: chrome.storage.StorageChange }, areaName: string) => {
      if (areaName !== 'local' || !changes[SYNC_CONFIGURATION_KEY]) return;
      void getSyncConfiguration().then(setSyncConfiguration);
    };
    chrome.storage.onChanged.addListener(handleStorageChange);
    return () => chrome.storage.onChanged.removeListener(handleStorageChange);
  }, []);

  const refreshActionLog = async () => {
    if (actionBusy) return;
    setActionBusy('refresh');
    try {
      const response = await sendRuntimeMessage({ type: 'GET_ACTION_LOG' });
      if (response.ok && 'actionLog' in response) {
        setActionLog(response.actionLog);
      } else if (!response.ok) {
        setNotice({ tone: 'error', text: response.error });
      }
    } catch (error) {
      setNotice({ tone: 'error', text: error instanceof Error ? error.message : 'Could not refresh action history.' });
    } finally {
      setActionBusy(undefined);
    }
  };

  useEffect(() => {
    void refreshActionLog();
  }, []);

  useEffect(() => {
    setApiKey('');
    setRememberKey(Boolean(activeProvider.rememberKey));
    void hasProviderKey(settings.activeProvider).then(setKeyConfigured);
  }, [settings.activeProvider, activeProvider.rememberKey]);

  const updateProfile = <K extends keyof PersonalProfile>(key: K, value: PersonalProfile[K]) => {
    setProfile((current) => (current ? { ...current, [key]: value } : current));
  };

  const draftProfile = () => {
    if (!profile || !onboardingText.trim()) return;
    setProfile(parseNaturalLanguageProfile(onboardingText, profile));
    setNotice({ tone: 'neutral', text: 'Drafted locally. Review every field, then save to confirm it.' });
  };

  const saveProfile = async () => {
    if (!profile || profileSaving) return;
    setProfileSaving(true);
    try {
      await memory.saveProfile({ ...profile, onboardingText });
      await clearAnalysisCache();
      const snapshot = await memory.exportAll();
      await semanticMemory.sync(snapshot);
      setProfile(snapshot.profile);
      // Profile setup is the one clear user gesture we can use for Chrome's
      // optional site-access prompt. New installs are automatic by default, so
      // finish that setup here instead of making people hunt for a second
      // "enable" button later.
      const currentSettings = await getSettings();
      const modelConfigured = currentSettings.activeProvider === 'ollama'
        ? currentSettings.providerSettings.ollama.enabled
        : await hasProviderKey(currentSettings.activeProvider);
      if (currentSettings.autoAnalyze && modelConfigured && currentSettings.siteAccess.mode === 'manual') {
        const automaticSettings = await enableBrowserAwareness(currentSettings);
        if (automaticSettings) {
          setSettings(automaticSettings);
          setBrowserAwarenessActive(true);
        }
      }
      void syncIfConnected().catch(() => undefined);
      setNotice({
        tone: 'success',
        text: modelConfigured
          ? 'Profile saved locally. Future analysis will use these confirmed details.'
          : 'Profile saved. Connect an AI model before enabling automatic awareness.',
      });
    } catch (error) {
      setNotice({ tone: 'error', text: error instanceof Error ? error.message : 'Could not save your profile.' });
    } finally {
      setProfileSaving(false);
    }
  };

  const updateProvider = (patch: Partial<typeof activeProvider>) => {
    setSettings((current) => ({
      ...current,
      providerSettings: {
        ...current.providerSettings,
        [current.activeProvider]: { ...current.providerSettings[current.activeProvider], ...patch },
      },
    }));
  };

  const selectFreeChatProvider = (id: 'gemini' | 'openrouter' | 'ollama') => {
    setSettings((current) => ({
      ...current,
      activeProvider: id,
      providerSettings: {
        ...current.providerSettings,
        [id]: {
          ...current.providerSettings[id],
          model: DEFAULT_SETTINGS.providerSettings[id].model,
          baseUrl: DEFAULT_SETTINGS.providerSettings[id].baseUrl,
          enabled: true,
        },
      },
    }));
    setNotice({
      tone: 'neutral',
      text: id === 'ollama'
        ? 'Ollama selected. Install the model shown below, then save and test.'
        : `${id === 'gemini' ? 'Gemini Free' : 'OpenRouter Free'} selected. Create your own free key, paste it below, then save.`,
    });
  };

  const saveIntelligence = async (): Promise<boolean> => {
    if (intelligenceSaving) return false;
    const model = activeProvider.model.trim();
    const baseUrl = activeProvider.baseUrl.trim();
    if (!model) {
      setNotice({ tone: 'error', text: 'Add a model name before saving provider settings.' });
      return false;
    }
    try {
      new URL(baseUrl);
    } catch {
      setNotice({ tone: 'error', text: 'Use a complete provider URL, including https:// or http://.' });
      return false;
    }
    const bounded = (value: number, minimum: number, maximum: number, fallback: number) => Number.isFinite(value) ? Math.min(maximum, Math.max(minimum, value)) : fallback;
    const firstAutomaticSetup = !settings.autoAnalyzeConfigured;
    const hasSavedProviderKey = settings.activeProvider !== 'ollama' && (
      apiKey.trim().length > 0 || keyConfigured
    );
    if (settings.activeProvider !== 'ollama' && activeProvider.enabled && !hasSavedProviderKey) {
      setNotice({ tone: 'error', text: 'Add an API key before enabling this provider. Choose Ollama if you want a keyless local model.' });
      return false;
    }
    setIntelligenceSaving(true);
    const next = {
      ...settings,
      autoAnalyze: firstAutomaticSetup ? true : settings.autoAnalyze,
      autoAnalyzeConfigured: true,
      ...(settings.dailyDigestEnabled ? { automaticMemoryEnabled: true } : {}),
      relevanceThreshold: bounded(settings.relevanceThreshold, 10, 70, DEFAULT_SETTINGS.relevanceThreshold),
      maxModelCallsPerDay: bounded(settings.maxModelCallsPerDay, 1, 500, DEFAULT_SETTINGS.maxModelCallsPerDay),
      maxSourceCharacters: bounded(settings.maxSourceCharacters, 2_000, 50_000, DEFAULT_SETTINGS.maxSourceCharacters),
      providerSettings: {
        ...settings.providerSettings,
        [settings.activeProvider]: {
          ...activeProvider,
          model,
          baseUrl,
          rememberKey,
          // Entering a key is the user's consent to use that provider. This
          // also repairs profiles created by older builds where the key was
          // saved but the provider's separate enabled flag stayed false.
          enabled: activeProvider.enabled || hasSavedProviderKey,
        },
      },
    };
    try {
      const permissionGranted = await requestRequiredOrigins(next);
      const recapPermissionGranted = next.recapNotificationsEnabled || next.dailyDigestEnabled
        ? await chrome.permissions.request({ permissions: ['alarms', 'notifications'] })
        : true;
      const settingsToSave = recapPermissionGranted ? next : { ...next, recapNotificationsEnabled: false, dailyDigestEnabled: false };
      await saveSettings(settingsToSave);
      if (settings.activeProvider !== 'ollama') {
        if (apiKey.trim()) {
          await saveProviderKey(settings.activeProvider, apiKey, rememberKey);
          setApiKey('');
          setKeyConfigured(true);
        } else {
          await setProviderKeyPersistence(settings.activeProvider, rememberKey);
        }
      }
      await clearAnalysisCache();
      let saved = await getSettings();
      // If the first setup step was the model card rather than the profile,
      // use this save click for Chrome's one-time ordinary-tab approval too.
      const savedProvider = saved.providerSettings[saved.activeProvider];
      const modelConfigured = saved.activeProvider === 'ollama'
        ? savedProvider.enabled
        : await hasProviderKey(saved.activeProvider);
      if (firstAutomaticSetup && saved.autoAnalyze && modelConfigured && saved.siteAccess.mode === 'manual') {
        const automaticSettings = await enableBrowserAwareness(saved);
        if (automaticSettings) saved = automaticSettings;
      }
      await syncPassiveContentRegistration(saved);
      if (saved.assistantEnabled && !settings.assistantEnabled) {
        await activateExistingWebTabs(saved);
        await setExistingWebTabsEnabled(true);
      }
      if (!saved.assistantEnabled && settings.assistantEnabled) await deactivateExistingWebTabs();
      setSettings(saved);
      void syncIfConnected().catch(() => undefined);
      setNotice(
        permissionGranted && recapPermissionGranted
          ? { tone: 'success', text: 'Intelligence settings and site access saved.' }
          : { tone: 'error', text: 'Settings saved, but Chrome did not grant one of the requested permissions.' },
      );
      return true;
    } catch (error) {
      setNotice({ tone: 'error', text: error instanceof Error ? error.message : 'Could not save intelligence settings.' });
      return false;
    } finally {
      setIntelligenceSaving(false);
    }
  };

  const forgetProviderKey = async () => {
    if (settings.activeProvider === 'ollama' || !keyConfigured) return;
    if (!confirm(`Forget the ${PROVIDER_LABELS[settings.activeProvider]} API key on this browser?`)) return;
    await saveProviderKey(settings.activeProvider, '', false);
    const next = {
      ...settings,
      providerSettings: {
        ...settings.providerSettings,
        [settings.activeProvider]: {
          ...activeProvider,
          rememberKey: false,
          enabled: false,
        },
      },
    };
    await saveSettings(next);
    setSettings(next);
    setApiKey('');
    setRememberKey(false);
    setKeyConfigured(false);
    await clearAnalysisCache();
    setNotice({ tone: 'success', text: 'The provider key was forgotten on this browser.' });
  };

  const testProvider = async () => {
    if (!(await saveIntelligence())) return;
    setNotice({ tone: 'neutral', text: 'Checking the provider…' });
    const response = await sendRuntimeMessage({ type: 'TEST_PROVIDER', providerId: settings.activeProvider });
    setNotice(
      response.ok && 'message' in response
        ? { tone: 'success', text: response.message }
        : response.ok
          ? { tone: 'error', text: 'Unexpected provider response.' }
          : { tone: 'error', text: response.error },
    );
  };

  const exportMemory = async () => {
    const snapshot = await memory.exportAll();
    const url = URL.createObjectURL(new Blob([JSON.stringify(snapshot, null, 2)], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `intellect-memory-${new Date().toISOString().slice(0, 10)}.json`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const deleteMemory = async () => {
    if (!confirm('Delete your profile, memories, saved insights, notes, and tasks from this browser? This cannot be undone.')) return;
    if (memoryBusyId) return;
    setMemoryBusyId('all');
    try {
      const previous = await memory.exportAll();
      await Promise.all([
        ...previous.records.map((record) => recordSyncTombstone('record', record.id)),
        ...previous.insights.map((insight) => recordSyncTombstone('insight', insight.id)),
        ...(previous.workspace ?? []).map((item) => recordSyncTombstone('workspace', item.id)),
      ]);
      await memory.deleteAll();
      await semanticMemory.deleteAll().catch(() => undefined);
      await clearAnalysisCache();
      const next = await memory.getProfile();
      setProfile(next);
      setOnboardingText('');
      setInsights([]);
      setRecords([]);
      setWorkspaceItems([]);
      setTab('profile');
      setNotice({ tone: 'success', text: 'All personal memory was deleted from this browser.' });
      void syncIfConnected().catch(() => undefined);
    } catch (error) {
      setNotice({ tone: 'error', text: error instanceof Error ? error.message : 'Could not delete personal memory.' });
    } finally {
      setMemoryBusyId(undefined);
    }
  };

  const setMemoryStatus = async (id: string, status: 'confirmed' | 'inferred') => {
    if (memoryBusyId) return;
    setMemoryBusyId(id);
    try {
      await memory.setRecordStatus(id, status);
      const snapshot = await memory.exportAll();
      await semanticMemory.sync(snapshot);
      await clearAnalysisCache();
      setRecords(snapshot.records);
      setNotice({
        tone: 'success',
        text: status === 'confirmed' ? 'Memory confirmed and available for personalization.' : 'Memory moved back to review.',
      });
      void syncIfConnected().catch(() => undefined);
    } catch (error) {
      setNotice({ tone: 'error', text: error instanceof Error ? error.message : 'Could not update that memory.' });
    } finally {
      setMemoryBusyId(undefined);
    }
  };

  const beginMemoryEdit = (record: MemoryRecord) => {
    setMemoryEditingId(record.id);
    setMemoryEditContent(record.content);
    setMemoryEditCategory(record.category);
  };

  const cancelMemoryEdit = () => {
    setMemoryEditingId(undefined);
    setMemoryEditContent('');
    setMemoryEditCategory('interest');
  };

  const saveMemoryEdit = async (record: MemoryRecord) => {
    if (!memoryEditContent.trim()) {
      setNotice({ tone: 'error', text: 'Add a short memory before saving.' });
      return;
    }
    if (memoryBusyId) return;
    setMemoryBusyId(record.id);
    try {
      const updated = await memory.updateRecord(record.id, {
        content: memoryEditContent,
        category: memoryEditCategory,
      });
      if (!updated) throw new Error('That memory no longer exists.');
      const snapshot = await memory.exportAll();
      await semanticMemory.sync(snapshot);
      await clearAnalysisCache();
      setRecords(snapshot.records);
      cancelMemoryEdit();
      setNotice({ tone: 'success', text: 'Memory updated.' });
      void syncIfConnected().catch(() => undefined);
    } catch (error) {
      setNotice({ tone: 'error', text: error instanceof Error ? error.message : 'Could not update that memory.' });
    } finally {
      setMemoryBusyId(undefined);
    }
  };

  const deleteMemoryRecord = async (id: string) => {
    if (memoryBusyId) return;
    setMemoryBusyId(id);
    try {
      await memory.deleteRecord(id);
      await recordSyncTombstone('record', id);
      const snapshot = await memory.exportAll();
      await semanticMemory.sync(snapshot);
      await clearAnalysisCache();
      setRecords(snapshot.records);
      setNotice({ tone: 'success', text: 'Memory deleted.' });
      void syncIfConnected().catch(() => undefined);
    } catch (error) {
      setNotice({ tone: 'error', text: error instanceof Error ? error.message : 'Could not delete that memory.' });
    } finally {
      setMemoryBusyId(undefined);
    }
  };

  const deleteSavedInsight = async (id: string) => {
    const insight = insights.find((item) => item.id === id);
    if (insight && !confirm(`Delete “${insight.title}” from saved intelligence? This cannot be undone.`)) return;
    setInsightActionId(`${id}:delete`);
    try {
      await memory.deleteInsight(id);
      await recordSyncTombstone('insight', id);
      const snapshot = await memory.exportAll();
      await semanticMemory.sync(snapshot);
      await clearAnalysisCache();
      setInsights(snapshot.insights);
      setNotice({ tone: 'success', text: 'Saved insight deleted.' });
      void syncIfConnected().catch(() => undefined);
    } catch (error) {
      setNotice({ tone: 'error', text: error instanceof Error ? error.message : 'Could not delete that insight.' });
    } finally {
      setInsightActionId(undefined);
    }
  };

  const findRelatedInsights = async (insight: SavedInsight) => {
    if (relatedInsightId === insight.id) {
      setRelatedInsightId(undefined);
      return;
    }
    setRelatedInsightId(insight.id);
    if (relatedInsights[insight.id]) return;
    setRelatedBusyId(insight.id);
    try {
      const snapshot = await memory.exportAll();
      await semanticMemory.sync(snapshot);
      const matches = await semanticMemory.search(
        `${insight.title}. ${insight.summary}. ${insight.whyItMatters}`.slice(0, 8_000),
        8,
      );
      const byId = new Map(insights.map((candidate) => [candidate.id, candidate]));
      const related = matches
        .filter((match) => match.document.kind === 'saved-insight' && match.document.sourceId !== insight.id)
        .map((match) => byId.get(match.document.sourceId))
        .filter((candidate): candidate is SavedInsight => Boolean(candidate))
        .slice(0, 3);
      setRelatedInsights((current) => ({ ...current, [insight.id]: related }));
    } catch (error) {
      setRelatedInsightId(undefined);
      setNotice({ tone: 'error', text: error instanceof Error ? error.message : 'Could not find related intelligence.' });
    } finally {
      setRelatedBusyId(undefined);
    }
  };

  const saveInsightToWorkspace = async (insight: SavedInsight, kind: WorkspaceItem['kind']) => {
    const actionId = `${insight.id}:${kind}`;
    const existing = workspaceItems.find((item) => item.id === `workspace-${kind}-${insight.id}`);
    if (existing) {
      setTab('inbox');
      setNotice({ tone: 'neutral', text: `This insight is already saved as a ${kind}.` });
      return;
    }
    setInsightActionId(actionId);
    try {
      await memory.upsertWorkspaceItem(workspaceItemFromInsight(insight, kind));
      const snapshot = await memory.exportAll();
      await semanticMemory.sync(snapshot);
      setWorkspaceItems(snapshot.workspace ?? []);
      setTab('inbox');
      setNotice({ tone: 'success', text: `${kind === 'task' ? 'Task' : 'Note'} added to Next steps.` });
      void syncIfConnected().catch(() => undefined);
    } catch (error) {
      setNotice({ tone: 'error', text: error instanceof Error ? error.message : 'Could not add that insight.' });
    } finally {
      setInsightActionId(undefined);
    }
  };

  const setWorkspaceStatus = async (id: string, status: WorkspaceItem['status']) => {
    setWorkspaceBusyId(id);
    try {
      await memory.setWorkspaceItemStatus(id, status);
      const snapshot = await memory.exportAll();
      await semanticMemory.sync(snapshot);
      setWorkspaceItems(snapshot.workspace ?? []);
      setNotice({ tone: 'success', text: status === 'done' ? 'Task marked done.' : 'Task reopened.' });
      void syncIfConnected().catch(() => undefined);
    } catch (error) {
      setNotice({ tone: 'error', text: error instanceof Error ? error.message : 'Could not update that task.' });
    } finally {
      setWorkspaceBusyId(undefined);
    }
  };

  const copyWorkspaceItem = async (item: WorkspaceItem) => {
    if (workspaceBusyId) return;
    setWorkspaceBusyId(item.id);
    try {
      await navigator.clipboard.writeText(formatWorkspaceItemForCopy(item));
      setNotice({ tone: 'success', text: 'Note copied to the clipboard.' });
    } catch (error) {
      setNotice({ tone: 'error', text: error instanceof Error ? error.message : 'Could not copy that note.' });
    } finally {
      setWorkspaceBusyId(undefined);
    }
  };

  const openNotes = () => workspaceItems.filter((item) => item.kind === 'note' && item.status === 'open');

  const copyWorkspaceNotes = async () => {
    const notes = openNotes();
    if (workspaceBusyId || notes.length === 0) return;
    setWorkspaceBusyId('notes');
    try {
      await navigator.clipboard.writeText(notes.map(formatWorkspaceItemForCopy).join('\n\n---\n\n'));
      setNotice({ tone: 'success', text: `${notes.length} ${notes.length === 1 ? 'note' : 'notes'} copied to the clipboard.` });
    } catch (error) {
      setNotice({ tone: 'error', text: error instanceof Error ? error.message : 'Could not copy those notes.' });
    } finally {
      setWorkspaceBusyId(undefined);
    }
  };

  const emailWorkspaceNotes = async () => {
    const notes = openNotes();
    if (workspaceBusyId || notes.length === 0 || !window.confirm(`Open one prefilled Gmail draft with ${notes.length} ${notes.length === 1 ? 'note' : 'notes'}? Nothing will be sent automatically.`)) return;
    setWorkspaceBusyId('notes');
    try {
      const response = await sendRuntimeMessage({ type: 'EXECUTE_ACTION', action: emailActionForWorkspaceItems(notes), confirmed: true });
      if (!response.ok) throw new Error(response.error);
      setNotice({ tone: 'success', text: 'Gmail notes draft opened for review.' });
    } catch (error) {
      setNotice({ tone: 'error', text: error instanceof Error ? error.message : 'Could not open the Gmail notes draft.' });
    } finally {
      setWorkspaceBusyId(undefined);
    }
  };

  const emailWorkspaceItem = async (item: WorkspaceItem) => {
    if (workspaceBusyId || !window.confirm('Open a prefilled Gmail draft for this note? Nothing will be sent automatically.')) return;
    setWorkspaceBusyId(item.id);
    try {
      const response = await sendRuntimeMessage({ type: 'EXECUTE_ACTION', action: emailActionForWorkspaceItem(item), confirmed: true });
      if (!response.ok) throw new Error(response.error);
      setNotice({ tone: 'success', text: 'Gmail draft opened for review.' });
    } catch (error) {
      setNotice({ tone: 'error', text: error instanceof Error ? error.message : 'Could not open the Gmail draft.' });
    } finally {
      setWorkspaceBusyId(undefined);
    }
  };

  const saveWorkspaceDraft = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const title = workspaceDraftTitle.trim();
    if (!title) {
      setNotice({ tone: 'error', text: 'Add a short title first.' });
      return;
    }
    setWorkspaceSaving(true);
    const now = new Date().toISOString();
    const item: WorkspaceItem = {
      id: `workspace:manual:${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      kind: workspaceDraftKind,
      title,
      content: workspaceDraftContent.trim() || title,
      status: 'open',
      createdAt: now,
      updatedAt: now,
    };
    try {
      await memory.upsertWorkspaceItem(item);
      const snapshot = await memory.exportAll();
      await semanticMemory.sync(snapshot);
      setWorkspaceItems(snapshot.workspace ?? []);
      setWorkspaceDraftTitle('');
      setWorkspaceDraftContent('');
      setNotice({ tone: 'success', text: `${workspaceDraftKind === 'task' ? 'Task' : 'Note'} added to your local inbox.` });
      void syncIfConnected().catch(() => undefined);
    } catch (error) {
      setNotice({ tone: 'error', text: error instanceof Error ? error.message : 'Could not save that item.' });
    } finally {
      setWorkspaceSaving(false);
    }
  };

  const beginWorkspaceEdit = (item: WorkspaceItem) => {
    setWorkspaceEditingId(item.id);
    setWorkspaceEditTitle(item.title);
    setWorkspaceEditContent(item.content);
  };

  const cancelWorkspaceEdit = () => {
    setWorkspaceEditingId(undefined);
    setWorkspaceEditTitle('');
    setWorkspaceEditContent('');
  };

  const saveWorkspaceEdit = async (item: WorkspaceItem) => {
    const title = workspaceEditTitle.trim();
    if (!title) {
      setNotice({ tone: 'error', text: 'Add a short title first.' });
      return;
    }
    setWorkspaceEditSaving(true);
    try {
      await memory.upsertWorkspaceItem({
        ...item,
        capture: 'manual',
        title,
        content: workspaceEditContent.trim() || title,
      });
      const snapshot = await memory.exportAll();
      await semanticMemory.sync(snapshot);
      setWorkspaceItems(snapshot.workspace ?? []);
      cancelWorkspaceEdit();
      setNotice({ tone: 'success', text: 'Next step updated.' });
      void syncIfConnected().catch(() => undefined);
    } catch (error) {
      setNotice({ tone: 'error', text: error instanceof Error ? error.message : 'Could not update that item.' });
    } finally {
      setWorkspaceEditSaving(false);
    }
  };

  const deleteWorkspaceItem = async (id: string) => {
    const item = workspaceItems.find((candidate) => candidate.id === id);
    if (item && !confirm(`Delete this ${item.kind}? This cannot be undone.`)) return;
    setWorkspaceBusyId(id);
    try {
      await memory.deleteWorkspaceItem(id);
      await recordSyncTombstone('workspace', id);
      const snapshot = await memory.exportAll();
      await semanticMemory.sync(snapshot);
      setWorkspaceItems(snapshot.workspace ?? []);
      if (workspaceEditingId === id) cancelWorkspaceEdit();
      setNotice({ tone: 'success', text: `${item?.kind === 'task' ? 'Task' : 'Note'} deleted.` });
      void syncIfConnected().catch(() => undefined);
    } catch (error) {
      setNotice({ tone: 'error', text: error instanceof Error ? error.message : 'Could not delete that item.' });
    } finally {
      setWorkspaceBusyId(undefined);
    }
  };

  const reloadSyncedState = async (configuration: SyncConfiguration) => {
    const [snapshot, loadedSettings] = await Promise.all([memory.exportAll(), getSettings()]);
    setProfile(snapshot.profile);
    setOnboardingText(snapshot.profile.onboardingText);
    setRecords(snapshot.records);
    setInsights(snapshot.insights);
    setWorkspaceItems(snapshot.workspace ?? []);
    setSettings(loadedSettings);
    setSyncConfiguration(configuration);
  };

  const runSyncAction = async (action: () => Promise<SyncConfiguration>, success: string) => {
    setSyncBusy(true);
    setNotice({ tone: 'neutral', text: 'Synchronizing encrypted memory…' });
    try {
      const configuration = await action();
      await reloadSyncedState(configuration);
      setNotice({ tone: 'success', text: success });
    } catch (error) {
      const failedConfiguration = await getSyncConfiguration().catch(() => undefined);
      if (failedConfiguration) setSyncConfiguration(failedConfiguration);
      setNotice({ tone: 'error', text: error instanceof Error ? error.message : 'Sync failed.' });
    } finally {
      setSyncBusy(false);
    }
  };

  const copyPairingLink = async () => {
    if (!syncConfiguration) return;
    try {
      await navigator.clipboard.writeText(pairingLink(syncConfiguration));
      setNotice({ tone: 'success', text: 'Private pairing link copied. Treat it like a password.' });
    } catch (error) {
      setNotice({ tone: 'error', text: error instanceof Error ? error.message : 'Could not copy the pairing link.' });
    }
  };

  const disconnect = async () => {
    if (syncBusy) return;
    setSyncBusy(true);
    try {
      await disconnectSync();
      setSyncConfiguration(undefined);
      setPairingInput('');
      setNotice({ tone: 'success', text: 'This device was disconnected. The encrypted remote vault was not deleted.' });
    } catch (error) {
      setNotice({ tone: 'error', text: error instanceof Error ? error.message : 'Could not disconnect this browser.' });
    } finally {
      setSyncBusy(false);
    }
  };

  const deleteRemoteVault = async () => {
    if (!confirm('Permanently delete the encrypted remote vault for every paired device? Local memory will remain on each device.')) return;
    setSyncBusy(true);
    try {
      await deleteSyncVault();
      setSyncConfiguration(undefined);
      setPairingInput('');
      setNotice({ tone: 'success', text: 'The encrypted remote vault was permanently deleted. Local memory was kept.' });
    } catch (error) {
      setNotice({ tone: 'error', text: error instanceof Error ? error.message : 'Could not delete the remote vault.' });
    } finally {
      setSyncBusy(false);
    }
  };

  const revokeSiteAccess = async () => {
    if (privacyBusy) return;
    setPrivacyBusy('revoke');
    const next: AppSettings = {
      ...settings,
      autoAnalyze: false,
      automaticMemoryEnabled: false,
      siteAccess: { ...settings.siteAccess, mode: 'manual' },
    };
    try {
      const revoked = await revokeAllOptionalOrigins();
      await saveSettings(next);
      await syncPassiveContentRegistration(next);
      setSettings(next);
      setBrowserAwarenessActive(false);
      setNotice({
        tone: revoked ? 'success' : 'error',
        text: revoked
          ? 'All optional website and provider access was revoked. Manual local relevance still works on click.'
          : 'Chrome could not revoke one or more optional origins. Review this extension’s site settings in Chrome.',
      });
    } catch (error) {
      setNotice({ tone: 'error', text: error instanceof Error ? error.message : 'Could not revoke optional site access.' });
    } finally {
      setPrivacyBusy(undefined);
    }
  };

  const enableEveryTab = async () => {
    if (privacyBusy) return;
    setPrivacyBusy('enable');
    try {
      const modelConfigured = settings.activeProvider === 'ollama'
        ? settings.providerSettings.ollama.enabled
        : await hasProviderKey(settings.activeProvider);
      if (!modelConfigured) {
        setNotice({ tone: 'error', text: 'Connect an AI model before enabling automatic awareness. Manual, one-tab analysis remains available.' });
        return;
      }
      setNotice({ tone: 'neutral', text: 'Waiting for Chrome’s one-time site-access approval…' });
      const next = await enableBrowserAwareness(settings);
      if (!next) {
        setNotice({ tone: 'error', text: 'Site access was not granted. Automatic browser awareness remains off.' });
        return;
      }
      setSettings(next);
      setBrowserAwarenessActive(true);
      setNotice({ tone: 'success', text: 'Browser awareness is active across ordinary Chrome tabs.' });
    } catch (error) {
      setNotice({ tone: 'error', text: error instanceof Error ? error.message : 'Could not enable browser awareness.' });
    } finally {
      setPrivacyBusy(undefined);
    }
  };

  const saveAgentSetting = async (enabled: boolean) => {
    if (actionBusy) return;
    setActionBusy('toggle');
    try {
      await saveSettings({ ...settings, agentEnabled: enabled });
      setSettings(await getSettings());
      setNotice({ tone: 'success', text: enabled ? 'Guarded agent actions enabled.' : 'Agent actions paused.' });
    } catch (error) {
      setNotice({ tone: 'error', text: error instanceof Error ? error.message : 'Could not update guarded actions.' });
    } finally {
      setActionBusy(undefined);
    }
  };

  const clearAgentHistory = async () => {
    if (actionBusy || !confirm('Clear all local action history from this browser?')) return;
    setActionBusy('clear');
    try {
      const response = await sendRuntimeMessage({ type: 'CLEAR_ACTION_LOG' });
      if (response.ok) {
        setActionLog([]);
        setNotice({ tone: 'success', text: 'Local action history cleared.' });
      } else {
        setNotice({ tone: 'error', text: response.error });
      }
    } catch (error) {
      setNotice({ tone: 'error', text: error instanceof Error ? error.message : 'Could not clear action history.' });
    } finally {
      setActionBusy(undefined);
    }
  };

  const undoAgentAction = async (entry: ActionLogEntry) => {
    if (actionUndoBusyId || !entry.undo || entry.undo.state === 'undone') return;
    setActionUndoBusyId(entry.id);
    try {
      const response = await sendRuntimeMessage({ type: 'UNDO_ACTION', actionLogId: entry.id });
      if (!response.ok) {
        setNotice({ tone: 'error', text: response.error });
        return;
      }
      await refreshActionLog();
      setNotice({ tone: 'success', text: response.ok && 'message' in response ? response.message : 'The local item was removed.' });
    } catch (error) {
      setNotice({ tone: 'error', text: error instanceof Error ? error.message : 'Could not undo that action.' });
    } finally {
      setActionUndoBusyId(undefined);
    }
  };

  if (busy || !profile) return <div className="loading-page"><Spinner label="Opening your private workspace" /></div>;

  const renderMemoryCard = (record: MemoryRecord) => {
    const memoryBusy = memoryBusyId === record.id;
    const editing = memoryEditingId === record.id;
    return (
      <Card key={record.id}>
        {editing ? (
          <div className="memory-edit-form">
            <Field label="Memory" hint="Keep it specific and useful. Maximum 500 characters.">
              <textarea rows={3} maxLength={500} value={memoryEditContent} onChange={(event) => setMemoryEditContent(event.target.value)} />
            </Field>
            <Field label="Category">
              <select value={memoryEditCategory} onChange={(event) => setMemoryEditCategory(event.target.value as MemoryRecord['category'])}>
                {MEMORY_CATEGORIES.map((category) => <option key={category.value} value={category.value}>{category.label}</option>)}
              </select>
            </Field>
            <div className="memory-actions">
              <Button disabled={memoryBusyId !== undefined} onClick={() => void saveMemoryEdit(record)}>{memoryBusy ? 'Saving…' : 'Save changes'}</Button>
              <Button variant="quiet" disabled={memoryBusyId !== undefined} onClick={cancelMemoryEdit}>Cancel</Button>
            </div>
          </div>
        ) : (
          <>
            <div>
              <span className="insight-date">{record.status === 'inferred' ? record.source === 'automatic' ? 'Suggested by quiet memory' : 'Suggested from explicit feedback' : record.category}</span>
              <h3>{record.content}</h3>
              {record.status === 'inferred' ? <p>Confidence {Math.round(record.confidence * 100)}% · This is not used until you approve it.</p> : <p>Updated {new Date(record.updatedAt).toLocaleDateString()} · Used for personalization.</p>}
            </div>
            <div className="memory-actions">
              <Button variant="quiet" disabled={memoryBusyId !== undefined} onClick={() => beginMemoryEdit(record)}>Edit</Button>
              {record.status === 'inferred' ? <><Button disabled={memoryBusyId !== undefined} onClick={() => void setMemoryStatus(record.id, 'confirmed')}>{memoryBusy ? 'Saving…' : 'Confirm'}</Button><Button variant="quiet" disabled={memoryBusyId !== undefined} onClick={() => void deleteMemoryRecord(record.id)}>{memoryBusy ? 'Working…' : 'Dismiss'}</Button></> : <><Button variant="quiet" disabled={memoryBusyId !== undefined} onClick={() => void setMemoryStatus(record.id, 'inferred')}>{memoryBusy ? 'Saving…' : 'Review again'}</Button><Button variant="danger" disabled={memoryBusyId !== undefined} onClick={() => void deleteMemoryRecord(record.id)}>{memoryBusy ? 'Deleting…' : 'Delete'}</Button></>}
            </div>
          </>
        )}
      </Card>
    );
  };

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand"><LogoMark size={36} /><div><strong>Intellect</strong><span>AI productivity</span></div></div>
        <nav aria-label="Settings sections">
          {(['profile', 'intelligence', 'actions', 'privacy', 'memory', 'inbox', 'apps', 'sync'] as Tab[]).map((item) => (
            <button key={item} className={tab === item ? 'active' : ''} onClick={() => setTab(item)}>
              <span aria-hidden="true">{item === 'profile' ? '○' : item === 'intelligence' ? '◇' : item === 'actions' ? '→' : item === 'privacy' ? '□' : item === 'inbox' ? '□' : item === 'apps' ? '+' : item === 'sync' ? '↕' : '⌁'}</span>
              {item === 'inbox' ? 'Next steps' : item[0]?.toUpperCase()}{item === 'inbox' ? '' : item.slice(1)}
            </button>
          ))}
        </nav>
        <div className="sidebar-note"><span className="privacy-dot" />Local-first<br /><small>Your profile stays in this browser.</small></div>
      </aside>

      <main className="main">
        {notice && <div className={`notice ${notice.tone}`} role="status"><span>{notice.text}</span><button onClick={() => setNotice(undefined)} aria-label="Dismiss">×</button></div>}

        {tab === 'profile' && (
          <section>
            <div className="page-heading"><div><p className="eyebrow">Your perspective</p><h1>{isOnboarding ? 'Teach it what matters to you.' : 'Your personal profile'}</h1><p>Only information you review and save becomes confirmed memory.</p></div><Button disabled={profileSaving} onClick={saveProfile}>{profileSaving ? 'Saving…' : 'Save profile'}</Button></div>
            <Card className="onboarding-card">
              <div className="step-number">01</div><div><h2>Start in your own words</h2><p>Describe your work, interests, goals, current projects, and how you prefer information explained.</p></div>
              <textarea className="natural-input" rows={7} value={onboardingText} onChange={(event) => setOnboardingText(event.target.value)} placeholder="I’m studying biology, following new research, and working on a project about…" />
              <div className="card-footer"><span>Parsed locally — no model call</span><Button variant="secondary" onClick={draftProfile}>Draft editable profile</Button></div>
            </Card>
            <div className="section-title"><span>02</span><div><h2>Review what the assistant knows</h2><p>Remove anything incorrect or too personal before saving.</p></div></div>
            <div className="form-grid">
              <Field label="Professional background"><textarea rows={4} value={profile.professionalBackground} onChange={(event) => updateProfile('professionalBackground', event.target.value)} /></Field>
              <ListField label="Expertise and education" value={profile.educationExpertise} onChange={(value) => updateProfile('educationExpertise', value)} />
              <ListField label="Interests" value={profile.interests} onChange={(value) => updateProfile('interests', value)} />
              <ListField label="Current projects" value={profile.currentProjects} onChange={(value) => updateProfile('currentProjects', value)} />
              <ListField label="Short-term goals" value={profile.shortTermGoals} onChange={(value) => updateProfile('shortTermGoals', value)} />
              <ListField label="Long-term ambitions" value={profile.longTermGoals} onChange={(value) => updateProfile('longTermGoals', value)} />
              <ListField label="Career objectives" value={profile.careerObjectives} onChange={(value) => updateProfile('careerObjectives', value)} />
              <ListField label="Business interests" value={profile.businessInterests} onChange={(value) => updateProfile('businessInterests', value)} />
              <ListField label="Learning objectives" value={profile.learningObjectives} onChange={(value) => updateProfile('learningObjectives', value)} />
              <ListField label="What you already know" hint="Helps avoid over-explaining familiar concepts." value={profile.existingKnowledge} onChange={(value) => updateProfile('existingKnowledge', value)} />
              <ListField label="People and organizations" value={profile.peopleOrganizations} onChange={(value) => updateProfile('peopleOrganizations', value)} />
              <ListField label="Current decisions and challenges" value={profile.decisionsChallenges} onChange={(value) => updateProfile('decisionsChallenges', value)} />
              <ListField label="Information preferences" value={profile.informationPreferences} onChange={(value) => updateProfile('informationPreferences', value)} />
              <ListField label="Communication preferences" value={profile.communicationPreferences} onChange={(value) => updateProfile('communicationPreferences', value)} />
            </div>
            <div className="bottom-actions"><Button disabled={profileSaving} onClick={saveProfile}>{profileSaving ? 'Saving…' : 'Save confirmed profile'}</Button></div>
          </section>
        )}

        {tab === 'intelligence' && (
          <section>
            <div className="page-heading"><div><p className="eyebrow">Model routing</p><h1>Connect one model for deeper AI.</h1><p>Local relevance and source highlights work immediately. Chat, jargon explanations, and deeper summaries require a connected model.</p></div><Button disabled={intelligenceSaving} onClick={saveIntelligence}>{intelligenceSaving ? 'Saving…' : 'Save settings'}</Button></div>
            <Card className="instant-card">
              <div className="card-heading"><div><h2>Instant local analysis</h2><p>This is always available and is the default first-run experience.</p></div><span className="status-pill ready">Ready</span></div>
              <p>Intellect extracts the page, compares it with your profile, finds the strongest connections, and grounds every highlight in exact page text—all inside Chrome.</p>
            </Card>
            <Card>
              <div className="card-heading"><div><h2>Connect your AI model</h2><p>Every user supplies their own access. Cloud providers require an API key; Ollama is the keyless local option.</p></div><span className={`status-pill ${activeProvider.enabled && (settings.activeProvider === 'ollama' || keyConfigured) ? 'ready' : ''}`}>{activeProvider.enabled && (settings.activeProvider === 'ollama' || keyConfigured) ? 'Connected' : 'Needs setup'}</span></div>
              <div className="provider-grid">
                {FREE_CHAT_OPTIONS.map((option) => (
                  <button key={option.id} disabled={intelligenceSaving} className={`provider-card ${settings.activeProvider === option.id ? 'selected' : ''}`} onClick={() => selectFreeChatProvider(option.id)}>
                    <span className="provider-icon">{option.id === 'ollama' ? '⌂' : '◇'}</span><strong>{option.title}</strong><small>{option.description}</small>
                  </button>
                ))}
              </div>
              <p className="field-hint">Gemini’s free tier may use submitted content to improve Google products. Choose Ollama when content must remain entirely on the computer.</p>
            </Card>
            <div className="provider-grid">
              {(Object.keys(PROVIDER_LABELS) as ProviderId[]).map((id) => (
                <button key={id} disabled={intelligenceSaving} className={`provider-card ${settings.activeProvider === id ? 'selected' : ''}`} onClick={() => setSettings((current) => ({ ...current, activeProvider: id }))}>
                  <span className="provider-icon">{id === 'ollama' ? '⌂' : '◇'}</span><strong>{PROVIDER_LABELS[id]}</strong><small>{id === 'ollama' ? 'Free · private · on-device' : id === 'gemini' ? 'Free tier · user-owned key' : id === 'openrouter' ? 'Free routes · user-owned key' : 'Optional · bring your own key'}</small>
                </button>
              ))}
            </div>
            <Card>
              <div className="card-heading"><div><h2>{PROVIDER_LABELS[settings.activeProvider]}</h2><p>{settings.activeProvider === 'ollama' ? 'Keyless local explanations. Ollama must be running on this computer.' : `An API key is required. It is ${rememberKey ? 'stored in browser local storage' : 'kept only for this browser session'} when you save it.`}</p></div><span className={`status-pill ${activeProvider.enabled && (settings.activeProvider === 'ollama' || keyConfigured) ? 'ready' : ''}`}>{!activeProvider.enabled ? 'Not enabled' : settings.activeProvider === 'ollama' ? 'Enabled' : keyConfigured ? 'Key configured' : 'Needs key'}</span></div>
              <div className="form-grid compact">
                <Field label="Model"><input value={activeProvider.model} onChange={(event) => updateProvider({ model: event.target.value })} /></Field>
                <Field label="Base URL"><input value={activeProvider.baseUrl} onChange={(event) => updateProvider({ baseUrl: event.target.value })} /></Field>
              </div>
              {settings.activeProvider === 'ollama' ? <div className="command-box"><code>ollama pull {activeProvider.model}</code><span>then keep Ollama running</span></div> : <>
                {settings.activeProvider === 'gemini' && <p className="field-hint"><a href="https://aistudio.google.com/app/apikey" target="_blank" rel="noreferrer">Create a free Gemini API key ↗</a></p>}
                {settings.activeProvider === 'openrouter' && <p className="field-hint"><a href="https://openrouter.ai/settings/keys" target="_blank" rel="noreferrer">Create a free OpenRouter API key ↗</a></p>}
                <Field label={keyConfigured ? 'Replace API key' : 'API key'} hint="The key is never included in exports or logs."><input type="password" autoComplete="off" value={apiKey} onChange={(event) => setApiKey(event.target.value)} placeholder={keyConfigured ? 'A key is already configured' : 'Paste a provider key'} /></Field>
                <Toggle checked={rememberKey} onChange={setRememberKey} label="Remember this key" description="Opt in to browser-local persistence. Leave off to forget it when Chrome closes." />
              </>}
              <Toggle checked={activeProvider.enabled} onChange={(enabled) => updateProvider({ enabled })} label="Use this provider for chat and deeper analysis" description={settings.activeProvider === 'ollama' ? 'Ollama uses no API key. Keep it running when you analyze.' : 'An API key is required before this provider can be enabled.'} />
              <div className="card-footer"><span>Automatic analysis sends content only after local relevance passes. Chat sends page context when you ask.</span><div className="heading-actions">{settings.activeProvider !== 'ollama' && keyConfigured && <Button variant="secondary" disabled={intelligenceSaving} onClick={() => void forgetProviderKey()}>Forget key</Button>}<Button variant="secondary" disabled={intelligenceSaving} onClick={testProvider}>{intelligenceSaving ? 'Saving…' : 'Test connection'}</Button></div></div>
            </Card>
            <Card>
              <h2>Attention and cost controls</h2>
              <div className="segmented" aria-label="Attention mode">
                {(['quiet', 'assist', 'focus'] as const).map((attentionMode) => (
                  <button key={attentionMode} className={settings.attentionMode === attentionMode ? 'active' : ''} onClick={() => setSettings((current) => ({ ...current, attentionMode }))}>
                    {attentionMode === 'quiet' ? 'Quiet recap' : attentionMode === 'assist' ? 'Assist' : 'Focus'}
                  </button>
                ))}
              </div>
              <p className="field-hint">Quiet keeps the page clean, Assist shows one subtle signal, and Focus can highlight more supporting passages.</p>
              <Toggle checked={settings.recapNotificationsEnabled} onChange={(recapNotificationsEnabled) => setSettings((current) => ({ ...current, recapNotificationsEnabled }))} label="Local quiet recap" description="Optionally show a private count of saved signals and open next steps once a day or week." />
              {settings.recapNotificationsEnabled && <div className="segmented recap-cadence" aria-label="Recap cadence"><button className={settings.recapCadence === 'daily' ? 'active' : ''} onClick={() => setSettings((current) => ({ ...current, recapCadence: 'daily' }))}>Daily</button><button className={settings.recapCadence === 'weekly' ? 'active' : ''} onClick={() => setSettings((current) => ({ ...current, recapCadence: 'weekly' }))}>Weekly</button></div>}
              <Toggle checked={settings.dailyDigestEnabled} onChange={(dailyDigestEnabled) => setSettings((current) => ({ ...current, dailyDigestEnabled, ...(dailyDigestEnabled ? { automaticMemoryEnabled: true } : {}) }))} label="Daily reading digest" description="Turns on Quiet memory and creates one local note each day with what stood out, action points, and relevance-based items you may have missed. You choose when to email it." />
              <div className="range-field"><label>Relevance threshold <strong>{settings.relevanceThreshold}</strong></label><input type="range" min="10" max="70" value={settings.relevanceThreshold} onChange={(event) => setSettings((current) => ({ ...current, relevanceThreshold: Number(event.target.value) }))} /><small>Higher means fewer interruptions and model calls.</small></div>
              <div className="form-grid compact"><Field label="Maximum cloud calls per day"><input type="number" min="1" max="500" value={settings.maxModelCallsPerDay} onChange={(event) => setSettings((current) => ({ ...current, maxModelCallsPerDay: Number(event.target.value) }))} /></Field><Field label="Maximum source characters"><input type="number" min="2000" max="50000" step="1000" value={settings.maxSourceCharacters} onChange={(event) => setSettings((current) => ({ ...current, maxSourceCharacters: Number(event.target.value) }))} /></Field></div>
              {usage && <div className="usage-line"><span>Today</span><strong>{usage.calls} cloud calls</strong><span>{usage.inputTokens.toLocaleString()} in · {usage.outputTokens.toLocaleString()} out</span></div>}
            </Card>
          </section>
        )}

        {tab === 'actions' && (
          <section>
            <div className="page-heading"><div><p className="eyebrow">Guarded agency</p><h1>It can act—without taking control.</h1><p>Planning runs locally with no key. Every tool is allowlisted, every account draft requires review, and every attempt is recorded on this device.</p></div><Button variant="secondary" disabled={actionBusy !== undefined} onClick={() => void refreshActionLog()}>{actionBusy === 'refresh' ? 'Refreshing…' : 'Refresh history'}</Button></div>
            <Card>
              <div className="card-heading"><div><h2>Agent actions</h2><p>Available now: open a source, research a topic, prepare an email draft, or prepare a calendar event.</p></div><span className={`status-pill ${settings.agentEnabled ? 'ready' : ''}`}>{settings.agentEnabled ? 'Enabled' : 'Paused'}</span></div>
              <Toggle disabled={actionBusy !== undefined} checked={settings.agentEnabled} onChange={(enabled) => void saveAgentSetting(enabled)} label="Enable guarded actions" description="Actions appear in the webpage insight panel. Drafts always stop for confirmation." />
            </Card>
            <div className="privacy-principles">
              <div><span>01</span><strong>Plan locally</strong><p>The first release uses deterministic planning, so it works before you add any model key.</p></div>
              <div><span>02</span><strong>Review account actions</strong><p>Email and calendar tools only open prefilled drafts after a second click.</p></div>
              <div><span>03</span><strong>No irreversible tools</strong><p>Sending, purchasing, publishing, deleting, and changing account settings are unavailable.</p></div>
            </div>
            <div className="metrics action-metrics"><Card><span>Completed</span><strong>{actionSummary.completed}</strong><small>reviewed actions</small></Card><Card><span>Rejected</span><strong>{actionSummary.rejected}</strong><small>stopped before running</small></Card><Card><span>Failed</span><strong>{actionSummary.failed}</strong><small>needs attention</small></Card></div>
            <div className="section-title"><div><h2>Local action history</h2><p>The latest 100 attempts are kept in this browser.</p></div><span className="section-count">{actionLog.length} {actionLog.length === 1 ? 'attempt' : 'attempts'}</span></div>
            {actionLog.length === 0 ? <Card className="empty-memory compact-empty"><span>→</span><h2>No actions yet</h2><p>Open Intellect on a webpage, choose Plan actions, then select an allowlisted action.</p></Card> : <>
              <div className="memory-toolbar"><input aria-label="Search action history" value={actionQuery} onChange={(event) => setActionQuery(event.target.value)} placeholder="Search action history" /><div className="segmented" aria-label="Action history filter"><button type="button" className={actionFilter === 'all' ? 'active' : ''} onClick={() => setActionFilter('all')}>All ({actionLog.length})</button><button type="button" className={actionFilter === 'completed' ? 'active' : ''} onClick={() => setActionFilter('completed')}>Completed ({actionSummary.completed})</button><button type="button" className={actionFilter === 'rejected' ? 'active' : ''} onClick={() => setActionFilter('rejected')}>Rejected ({actionSummary.rejected})</button><button type="button" className={actionFilter === 'failed' ? 'active' : ''} onClick={() => setActionFilter('failed')}>Failed ({actionSummary.failed})</button></div></div>
              {visibleActionLog.length === 0 ? <Card className="empty-memory compact-empty"><span>⌕</span><h2>No matching actions</h2><p>Try a different search or status filter.</p></Card> : <div className="action-log">{visibleActionLog.map((entry) => <Card key={entry.id}><div><span className="insight-date">{new Date(entry.createdAt).toLocaleString()} · {entry.risk} risk</span><h3>{entry.title}</h3><p>{entry.message}</p></div><div className="action-log-controls"><span className={`status-pill ${entry.status === 'completed' ? 'ready' : ''}`}>{entry.status}</span>{entry.undo?.state === 'available' && <Button variant="quiet" disabled={actionUndoBusyId !== undefined} onClick={() => void undoAgentAction(entry)}>{actionUndoBusyId === entry.id ? 'Undoing…' : 'Undo'}</Button>}</div></Card>)}</div>}
            </>}
            {actionLog.length > 0 && <div className="bottom-actions"><Button variant="quiet" disabled={actionBusy !== undefined} onClick={() => void clearAgentHistory()}>{actionBusy === 'clear' ? 'Clearing…' : 'Clear action history'}</Button></div>}
          </section>
        )}

        {tab === 'privacy' && (
          <section>
            <div className="page-heading"><div><p className="eyebrow">Boundaries</p><h1>You decide where it can look.</h1><p>Private browsing is disabled, and blocked sites are never analyzed.</p></div><Button disabled={intelligenceSaving} onClick={saveIntelligence}>{intelligenceSaving ? 'Saving…' : 'Save settings'}</Button></div>
            <Card className="awareness-settings-card">
              <div className="card-heading"><div><h2>Automatic browser awareness</h2><p>One approval lets Intellect locally filter new pages and changing feeds across ordinary Chrome tabs.</p></div><span className={`status-pill ${browserAwarenessActive ? 'ready' : ''}`}>{browserAwarenessActive ? 'Active' : 'Off'}</span></div>
              <div className="card-footer"><span>Chrome still blocks internal pages, the Web Store, and any host you exclude below.</span><Button disabled={privacyBusy !== undefined} onClick={() => void enableEveryTab()}>{privacyBusy === 'enable' ? 'Waiting for Chrome…' : 'Enable for every tab'}</Button></div>
            </Card>
            <Card>
              <Toggle checked={settings.assistantEnabled} onChange={(assistantEnabled) => setSettings((current) => ({ ...current, assistantEnabled }))} label="Assistant enabled" description="Runs quietly on webpages; the launcher stays available when automatic mode is off." />
              <Toggle checked={settings.autoAnalyze} onChange={(autoAnalyze) => setSettings((current) => ({ ...current, autoAnalyze, autoAnalyzeConfigured: true }))} label="Automatic passive analysis" description="On by default. It filters locally first, then can add one small plain-English explanation beside high-confidence technical passages in Assist or Focus." />
              <Toggle checked={settings.automaticMemoryEnabled} onChange={(automaticMemoryEnabled) => setSettings((current) => ({ ...current, automaticMemoryEnabled }))} label="Quiet memory" description="Save only high-confidence relevant pages as physical notes in Next steps, with a summary, why it matters, possible help or risk, and the source. It never changes your confirmed profile automatically." />
              <Toggle checked={settings.passiveHighlights} onChange={(passiveHighlights) => setSettings((current) => ({ ...current, passiveHighlights }))} label="Inline highlights" description="Adds a subtle highlight to relevant source passages." />
              <Toggle checked={settings.siteAccess.redactSensitiveData} onChange={(redactSensitiveData) => setSettings((current) => ({ ...current, siteAccess: { ...current.siteAccess, redactSensitiveData } }))} label="Redact sensitive fields" description="Removes email, phone, payment, credential, and token patterns before model calls." />
            </Card>
            <Card>
              <h2>Automatic site access</h2><p>Manual analysis always requires a click and still respects the block list.</p>
              <div className="segmented">
                {(['manual', 'allow-list', 'allow-all'] as const).map((mode) => <button key={mode} className={settings.siteAccess.mode === mode ? 'active' : ''} onClick={() => setSettings((current) => ({ ...current, siteAccess: { ...current.siteAccess, mode } }))}>{mode === 'manual' ? 'Manual only' : mode === 'allow-list' ? 'Allowed sites' : 'All except blocked'}</button>)}
              </div>
              <div className="form-grid compact">
                <Field label="Allowed hosts" hint="Used only in Allowed sites mode. One hostname per line."><textarea rows={5} value={settings.siteAccess.allowedHosts.join('\n')} onChange={(event) => setSettings((current) => ({ ...current, siteAccess: { ...current.siteAccess, allowedHosts: event.target.value.split('\n').map((item) => item.trim()).filter(Boolean) } }))} placeholder="example.com\n*.research.org" /></Field>
                <Field label="Blocked hosts" hint="Always wins over every other setting."><textarea rows={5} value={settings.siteAccess.blockedHosts.join('\n')} onChange={(event) => setSettings((current) => ({ ...current, siteAccess: { ...current.siteAccess, blockedHosts: event.target.value.split('\n').map((item) => item.trim()).filter(Boolean) } }))} placeholder="bank.example\nmail.example" /></Field>
              </div>
              <div className="card-footer"><span>Revoking also disconnects model-provider origins until you test or save them again.</span><Button variant="danger" disabled={privacyBusy !== undefined} onClick={revokeSiteAccess}>{privacyBusy === 'revoke' ? 'Revoking…' : 'Revoke optional access'}</Button></div>
            </Card>
            <div className="privacy-principles"><div><span>01</span><strong>Local first</strong><p>Extraction, redaction, memory, and relevance run in your browser.</p></div><div><span>02</span><strong>Visible analysis</strong><p>The panel shows which provider ran and whether content was redacted.</p></div><div><span>03</span><strong>Reviewable memory</strong><p>Quiet notes stay local; inferences never become confirmed profile data without your approval.</p></div></div>
          </section>
        )}

        {tab === 'memory' && (
          <section>
            <div className="page-heading"><div><p className="eyebrow">Ownership</p><h1>Your memory, in plain sight.</h1><p>Inspect, export, or erase the assistant’s local state at any time.</p></div><div className="heading-actions"><Button variant="secondary" disabled={memoryBusyId !== undefined} onClick={exportMemory}>Export JSON</Button><Button variant="danger" disabled={memoryBusyId !== undefined} onClick={deleteMemory}>{memoryBusyId === 'all' ? 'Deleting…' : 'Delete all'}</Button></div></div>
            <div className="metrics"><Card><span>Saved insights</span><strong>{insights.length}</strong></Card><Card><span>Confirmed memories</span><strong>{records.filter((record) => record.status === 'confirmed').length}</strong><small>Used for personalization</small></Card><Card><span>Proposals to review</span><strong>{records.filter((record) => record.status === 'inferred').length}</strong><small>Never used until confirmed</small></Card></div>
            <div className="section-title"><div><h2>Memory proposals</h2><p>Feedback and optional quiet memory can suggest a topic. You decide whether it becomes part of your confirmed context.</p></div></div>
            {records.filter((record) => record.status === 'inferred').length === 0 ? <Card className="empty-memory compact-empty"><span>○</span><h2>No proposals waiting</h2><p>Nothing is silently added to your profile.</p></Card> : <div className="memory-proposals">{records.filter((record) => record.status === 'inferred').map(renderMemoryCard)}</div>}
            {records.some((record) => record.status === 'confirmed') && <><div className="section-title"><div><h2>Confirmed memories</h2><p>Additional context you explicitly approved.</p></div></div><div className="memory-proposals">{records.filter((record) => record.status === 'confirmed').map(renderMemoryCard)}</div></>}
            <div className="section-title"><div><h2>Saved intelligence</h2><p>Source-backed notes, including {automaticInsightCount} quiet {automaticInsightCount === 1 ? 'capture' : 'captures'} kept locally.</p></div><span className="section-count">{insights.length} {insights.length === 1 ? 'item' : 'items'}</span></div>
            {insights.length === 0 ? <Card className="empty-memory"><span>⌁</span><h2>No saved insights yet</h2><p>Save an insight from the webpage panel, or enable quiet memory to capture high-confidence signals locally.</p></Card> : <>
              <div className="memory-toolbar"><input aria-label="Search saved intelligence" value={insightQuery} onChange={(event) => setInsightQuery(event.target.value)} placeholder="Search saved intelligence" /><div className="segmented" aria-label="Saved intelligence filter"><button type="button" className={insightFilter === 'all' ? 'active' : ''} onClick={() => setInsightFilter('all')}>All ({insights.length})</button><button type="button" className={insightFilter === 'useful' ? 'active' : ''} onClick={() => setInsightFilter('useful')}>Useful ({insightCounts.useful})</button><button type="button" className={insightFilter === 'not-useful' ? 'active' : ''} onClick={() => setInsightFilter('not-useful')}>Not useful ({insightCounts.notUseful})</button></div></div>
              {visibleInsights.length === 0 ? <Card className="empty-memory compact-empty"><span>⌕</span><h2>No matching saved intelligence</h2><p>Try a different search or feedback filter.</p></Card> : <>
                {insightThemes.length > 0 && <Card className="insight-themes"><div className="card-heading"><div><h2>Local themes</h2><p>Repeated signals grouped on this device. Nothing was added to memory.</p></div><span className="status-pill ready">Private</span></div><div className="theme-list">{insightThemes.map((theme) => <div className="theme-row" key={theme.id}><div><strong>{theme.label}</strong><small>{theme.insights.length} related {theme.insights.length === 1 ? 'signal' : 'signals'}</small></div><div className="theme-items">{theme.insights.map((item) => <a href={item.url} target="_blank" rel="noreferrer" key={item.id}>{item.title}</a>)}</div></div>)}</div></Card>}
                <div className="insight-list">{visibleInsights.map((insight) => { const insightBusy = Boolean(insightActionId?.startsWith(`${insight.id}:`)); const related = relatedInsights[insight.id] ?? []; return <Card key={insight.id}><div><span className="insight-date">{insight.capture === 'automatic' ? 'Quiet note · ' : ''}{new Date(insight.createdAt).toLocaleDateString()}</span><h3>{insight.title}</h3><p>{insight.whyItMatters}</p><a href={insight.url} target="_blank" rel="noreferrer">Open source ↗</a>{relatedInsightId === insight.id && <div className="related-insights"><span className="related-label">Related saved intelligence</span>{related.length === 0 ? <p className="related-empty">No close matches yet.</p> : related.map((item) => <a className="related-item" key={item.id} href={item.url} target="_blank" rel="noreferrer"><strong>{item.title}</strong><small>{item.whyItMatters}</small></a>)}</div>}</div><div className="memory-actions insight-actions">{insight.feedback && <span className="status-pill">{insight.feedback}</span>}{insight.capture === 'automatic' && <span className="status-pill ready">Quiet note</span>}<Button variant="quiet" disabled={insightBusy || relatedBusyId !== undefined} onClick={() => void findRelatedInsights(insight)}>{relatedBusyId === insight.id ? 'Finding…' : relatedInsightId === insight.id ? 'Hide related' : 'Related'}</Button><Button variant="quiet" disabled={insightBusy} onClick={() => void saveInsightToWorkspace(insight, 'note')}>Note</Button><Button variant="secondary" disabled={insightBusy} onClick={() => void saveInsightToWorkspace(insight, 'task')}>Task</Button><Button variant="quiet" disabled={insightBusy} onClick={() => void deleteSavedInsight(insight.id)}>Delete</Button></div></Card>; })}</div>
              </>}
            </>}
          </section>
        )}

        {tab === 'inbox' && (
          <section>
            <div className="page-heading">
              <div><p className="eyebrow">Agentic workspace</p><h1>Keep the next step.</h1><p>Notes and tasks stay on this device until you choose where to send them.</p></div>
            </div>
            <Card className="workspace-hero">
              <div className="card-heading"><div><h2>A quiet inbox for useful things</h2><p>From any insight, choose Note or Task. With Quiet memory on, Intellect can also write a source-backed note here with the summary, why it matters, possible help or risk, and the exact source passage. Nothing is sent, scheduled, or shared automatically.</p></div><div className="workspace-hero-actions">{workspaceSummary.notes > 0 && <><Button variant="quiet" disabled={workspaceBusyId === 'notes'} onClick={() => void copyWorkspaceNotes()}>Copy notes</Button><Button variant="secondary" disabled={workspaceBusyId === 'notes'} onClick={() => void emailWorkspaceNotes()}>Email notes</Button></>}<span className="status-pill ready">Local</span></div></div>
            </Card>
            <div className="workspace-summary" aria-label="Workspace summary"><div><span>Open</span><strong>{workspaceSummary.open}</strong><small>needs attention</small></div><div><span>Done</span><strong>{workspaceSummary.done}</strong><small>completed tasks</small></div><div><span>Notes</span><strong>{workspaceSummary.notes}</strong><small>kept locally</small></div></div>
            <form className="ui-card workspace-capture" onSubmit={(event) => void saveWorkspaceDraft(event)}>
              <div className="card-heading"><div><h2>Capture something now</h2><p>Add a thought or next step without leaving the inbox.</p></div></div>
              <div className="segmented workspace-kind-toggle" role="group" aria-label="Capture type">
                <button type="button" className={workspaceDraftKind === 'task' ? 'active' : ''} onClick={() => setWorkspaceDraftKind('task')}>Task</button>
                <button type="button" className={workspaceDraftKind === 'note' ? 'active' : ''} onClick={() => setWorkspaceDraftKind('note')}>Note</button>
              </div>
              <div className="form-grid compact">
                <Field label="Title"><input value={workspaceDraftTitle} onChange={(event) => setWorkspaceDraftTitle(event.target.value)} placeholder={workspaceDraftKind === 'task' ? 'Follow up on this idea' : 'A useful thought'} maxLength={240} /></Field>
                <Field label="Details" hint="Optional"><textarea rows={2} value={workspaceDraftContent} onChange={(event) => setWorkspaceDraftContent(event.target.value)} placeholder="Add context or the next action" maxLength={4000} /></Field>
              </div>
              <div className="bottom-actions"><Button type="submit" disabled={workspaceSaving}>{workspaceSaving ? 'Saving…' : `Add ${workspaceDraftKind}`}</Button></div>
            </form>
            {workspaceItems.length === 0 ? <Card className="empty-memory"><span>□</span><h2>No next steps yet</h2><p>Capture one above, or analyze a page and save an insight as a Note or Task.</p></Card> : <>
              <div className="workspace-toolbar"><input aria-label="Search next steps" value={workspaceQuery} onChange={(event) => setWorkspaceQuery(event.target.value)} placeholder="Search notes and tasks" /><div className="segmented" aria-label="Next steps filter"><button className={workspaceView === 'open' ? 'active' : ''} onClick={() => setWorkspaceView('open')}>Open ({workspaceItems.filter((item) => item.status === 'open').length})</button><button className={workspaceView === 'all' ? 'active' : ''} onClick={() => setWorkspaceView('all')}>All ({workspaceItems.length})</button><button className={workspaceView === 'done' ? 'active' : ''} onClick={() => setWorkspaceView('done')}>Done ({workspaceItems.filter((item) => item.status === 'done').length})</button></div></div>
              {visibleWorkspaceItems.length === 0 ? <Card className="empty-memory compact-empty"><span>⌕</span><h2>No matching next steps</h2><p>Try a different search or switch the filter.</p></Card> : <div className="workspace-list">{visibleWorkspaceItems.map((item) => <Card className={`workspace-card ${item.status === 'done' ? 'workspace-done' : ''}`} key={item.id}>
                {workspaceEditingId === item.id ? <div className="workspace-edit-form"><Field label="Title"><input value={workspaceEditTitle} onChange={(event) => setWorkspaceEditTitle(event.target.value)} maxLength={240} /></Field><Field label="Details"><textarea rows={4} value={workspaceEditContent} onChange={(event) => setWorkspaceEditContent(event.target.value)} maxLength={4000} /></Field><div className="workspace-actions"><Button disabled={workspaceEditSaving} onClick={() => void saveWorkspaceEdit(item)}>{workspaceEditSaving ? 'Saving…' : 'Save changes'}</Button><Button variant="quiet" onClick={cancelWorkspaceEdit}>Cancel</Button></div></div> : <><div className="workspace-card-body"><span className={`workspace-kind workspace-kind-${item.kind}`}>{item.capture === 'automatic' ? 'Auto note' : item.kind === 'task' ? 'Task' : 'Note'}</span><h3>{item.title}</h3>{item.kind === 'note' ? <WorkspaceNoteBody item={item} /> : <p>{item.content}</p>}{item.sourceTitle && <span className="workspace-source">From {item.sourceTitle}</span>}{item.sourceUrl && <a href={item.sourceUrl} target="_blank" rel="noreferrer">Open source ↗</a>}</div><div className="workspace-actions"><Button variant="quiet" disabled={workspaceBusyId === item.id} onClick={() => beginWorkspaceEdit(item)}>Edit</Button>{item.kind === 'note' && <><Button variant="quiet" disabled={workspaceBusyId === item.id} onClick={() => void copyWorkspaceItem(item)} aria-label="Copy note as bullet points">Copy bullets</Button><Button variant="quiet" disabled={workspaceBusyId === item.id} onClick={() => void emailWorkspaceItem(item)}>Email draft</Button></>}{item.kind === 'task' && <Button variant={item.status === 'done' ? 'quiet' : 'secondary'} disabled={workspaceBusyId === item.id} onClick={() => void setWorkspaceStatus(item.id, item.status === 'done' ? 'open' : 'done')}>{item.status === 'done' ? 'Reopen' : 'Done'}</Button>}<Button variant="danger" disabled={workspaceBusyId === item.id} onClick={() => void deleteWorkspaceItem(item.id)}>Delete</Button></div></>}
              </Card>)}</div>}
            </>}
          </section>
        )}

        {tab === 'apps' && (
          <section>
            <div className="page-heading">
              <div>
                <p className="eyebrow">Optional connections</p>
                <h1>Connect only what you choose.</h1>
                <p>Intellect is useful without an account. Add a destination when you want a reviewed idea to become something there.</p>
              </div>
            </div>
            <Card className="apps-hero">
              <div className="card-heading"><div><h2>Simple by default</h2><p>Nothing runs in the background and nothing is connected silently. Gmail and Google Calendar use the browser session you already have to open reviewed drafts.</p></div><span className="status-pill ready">Local first</span></div>
            </Card>

            <div className="section-title"><span>01</span><div><h2>Available now</h2><p>These destinations work with the guarded laptop action flow already in Intellect.</p></div></div>
            <div className="connector-grid">
              {CONNECTOR_DEFINITIONS.filter((connector) => connector.availability === 'available').map((connector) => (
                <Card className="connector-card" key={connector.id}>
                  <div className="connector-card-heading"><span className="connector-icon" aria-hidden="true">{connector.name.slice(0, 1)}</span><span className="status-pill ready">Available</span></div>
                  <h3>{connector.name}</h3>
                  <p>{connector.description}</p>
                  <div className="connector-tags">{connector.capabilities.map((capability) => <span className="connector-tag" key={capability}>{capability}</span>)}</div>
                  <div className="connector-card-footer">
                    {connector.homeUrl && <a className="connector-link" href={connector.homeUrl} target="_blank" rel="noreferrer">Open {connector.name} ↗</a>}
                    <button className="connector-action connector-action-button" onClick={() => setTab('actions')}>Review actions</button>
                  </div>
                </Card>
              ))}
            </div>

            <div className="section-title"><span>02</span><div><h2>More connections</h2><p>These are the next destinations, added one at a time behind the same small interface.</p></div></div>
            <div className="connector-grid">
              {CONNECTOR_DEFINITIONS.filter((connector) => connector.availability === 'next').map((connector) => (
                <Card className="connector-card connector-card-next" key={connector.id}>
                  <div className="connector-card-heading"><span className="connector-icon" aria-hidden="true">{connector.name.slice(0, 1)}</span><span className="status-pill">Next</span></div>
                  <h3>{connector.name}</h3>
                  <p>{connector.description}</p>
                  <div className="connector-tags">{connector.capabilities.map((capability) => <span className="connector-tag" key={capability}>{capability}</span>)}</div>
                  <span className="connector-action">Connection not added yet</span>
                </Card>
              ))}
            </div>
          </section>
        )}

        {tab === 'sync' && (
          <section>
            <div className="page-heading">
              <div>
                <p className="eyebrow">Your devices</p>
                <h1>One memory. End-to-end encrypted.</h1>
                <p>Pair another browser without giving the sync server your profile, insights, settings, or encryption key.</p>
              </div>
              {syncConfiguration && <span className={`status-pill ${syncHasCredentials && !syncConfiguration.lastSyncError ? 'ready' : ''}`}>{syncStatus}</span>}
            </div>

            {!syncConfiguration ? (
              <>
                <Card className="sync-hero">
                  <div className="sync-shield" aria-hidden="true">◇</div>
                  <div><h2>Create your private vault</h2><p>The server sees an opaque encrypted blob. Your pairing link contains the only credentials and decryption secret, so treat it like a password.</p></div>
                  <Field label="Sync server" hint="Use the bundled local server for testing or your own HTTPS deployment for multiple devices.">
                    <input value={syncServer} onChange={(event) => setSyncServer(event.target.value)} placeholder="https://sync.example.com" />
                  </Field>
                  <Toggle checked={rememberSync} onChange={setRememberSync} label="Remember pairing credentials" description="Store them in this Chrome profile. Leave off to forget them when Chrome closes." />
                  <div className="card-footer"><span>Nothing is uploaded until the encrypted vault is created.</span><Button disabled={syncBusy || !syncServer.trim()} onClick={() => void runSyncAction(() => createSyncVault(syncServer, rememberSync), 'Private vault created and synchronized.')}>{syncBusy ? 'Working…' : 'Create private vault'}</Button></div>
                </Card>

                <Card>
                  <h2>Pair this browser</h2>
                  <p>Paste a pairing link copied from another Intellect device. It is parsed locally and never sent as a URL.</p>
                  <Field label="Private pairing link" hint="Starts with intellect://pair and includes the vault secret.">
                    <textarea rows={4} value={pairingInput} onChange={(event) => setPairingInput(event.target.value)} placeholder="intellect://pair?..." />
                  </Field>
                  <Toggle checked={rememberSync} onChange={setRememberSync} label="Remember pairing credentials" description="Required for background synchronization after Chrome restarts." />
                  <div className="bottom-actions"><Button disabled={syncBusy || !pairingInput.trim()} onClick={() => void runSyncAction(() => pairSyncVault(pairingInput, rememberSync), 'This browser is paired and synchronized.')}>{syncBusy ? 'Working…' : 'Pair and sync'}</Button></div>
                </Card>
              </>
            ) : (
              <>
                <Card className="sync-status-card">
                  <div className="card-heading"><div><h2>{!syncHasCredentials ? 'Pairing credentials are locked' : syncConfiguration.lastSyncError ? 'Sync needs attention' : 'Encrypted sync is active'}</h2><p>{!syncHasCredentials ? 'Credentials were session-only and Chrome has restarted. Pair this browser again to resume.' : syncConfiguration.lastSyncError ? 'The last background or manual sync failed. Your local memory is still available; retry when the server is reachable.' : 'Changes to saved intelligence and confirmed memory sync automatically.'}</p>{syncConfiguration.lastSyncError && <p className="sync-error" role="alert">{syncConfiguration.lastSyncError}</p>}</div><span className="sync-lock" aria-hidden="true">{syncHasCredentials && !syncConfiguration.lastSyncError ? '●' : '○'}</span></div>
                  <dl className="sync-details">
                    <div><dt>Server</dt><dd>{syncConfiguration.serverUrl}</dd></div>
                    <div><dt>Vault</dt><dd>{syncConfiguration.vaultId}</dd></div>
                    <div><dt>Sync status</dt><dd>{syncStatus}</dd></div>
                    <div><dt>Last sync</dt><dd>{syncConfiguration.lastSyncedAt ? new Date(syncConfiguration.lastSyncedAt).toLocaleString() : 'Not yet'}</dd></div>
                    <div><dt>Credential storage</dt><dd>{syncConfiguration.rememberCredentials ? 'Remembered in Chrome' : 'This session only'}</dd></div>
                  </dl>
                  <div className="card-footer"><span>Cloud AI keys and website permissions never sync.</span><div className="heading-actions"><Button variant="secondary" disabled={syncBusy || !syncHasCredentials} onClick={() => void runSyncAction(syncNow, 'Encrypted memory is up to date.')}>{syncBusy ? 'Syncing…' : 'Sync now'}</Button><Button disabled={syncBusy || !syncHasCredentials} onClick={() => void copyPairingLink()}>Copy pairing link</Button></div></div>
                </Card>
                <Card>
                  <h2>Device and vault controls</h2>
                  <p>Disconnect removes credentials only from this browser. Delete vault permanently removes the encrypted copy from the server for every device.</p>
                  <div className="sync-danger-actions"><Button variant="secondary" disabled={syncBusy} onClick={() => void disconnect()}>Disconnect this browser</Button><Button variant="danger" disabled={syncBusy || !syncConfiguration.accessToken} onClick={() => void deleteRemoteVault()}>Delete remote vault</Button></div>
                </Card>
              </>
            )}

            <div className="privacy-principles">
              <div><span>01</span><strong>Encrypted before upload</strong><p>AES-GCM encryption happens locally with a key the server never receives.</p></div>
              <div><span>02</span><strong>Conflict-safe</strong><p>Revision checks merge changes instead of silently overwriting another device.</p></div>
              <div><span>03</span><strong>Open and portable</strong><p>Run the included server yourself and export your complete local memory at any time.</p></div>
            </div>
          </section>
        )}
      </main>
    </div>
  );
}

createRoot(document.getElementById('root')!).render(<App />);
