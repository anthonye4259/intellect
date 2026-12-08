import type { ExtractedPageContext, ExtractedPassage } from '@intellect/context-extraction';
import { analyzePage, type AnalysisResult, type PersonalizedInsight } from '@intellect/intelligence-engine';
import {
  authorizeAction,
  buildActionDestination,
  createActionLogEntry,
  planAgentActions,
  type ActionLogEntry,
  type AgentActionProposal,
} from '@intellect/action-engine';
import {
  parseNaturalLanguageProfile,
  PersonalMemoryRepository,
  type KeyValueStore,
  type PersonalProfile,
  type SavedInsight,
} from '@intellect/personal-memory';
import {
  createDeviceId,
  createPairingUri,
  createSyncSecret,
  decryptSyncPayload,
  encryptSyncPayload,
  mergeSyncPayloads,
  parsePairingUri,
  type EncryptedSyncEnvelope,
  type SyncPayload,
} from '@intellect/sync-protocol';
import { useEffect, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import './styles.css';

type Tab = 'signal' | 'feed' | 'profile';

interface InstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

interface MobileSyncConfiguration {
  serverUrl: string;
  vaultId: string;
  accessToken: string;
  secret: string;
  deviceId: string;
  revision: number;
  lastSyncedAt?: string;
}

const SYNC_KEY = 'intellect.mobile.sync.v1';
const ACTION_LOG_KEY = 'intellect.mobile.action-log.v1';

class LocalStorageStore implements KeyValueStore {
  async get<T>(key: string): Promise<T | undefined> {
    const value = localStorage.getItem(key);
    if (!value) return undefined;
    try { return JSON.parse(value) as T; } catch { return undefined; }
  }

  async set<T>(key: string, value: T): Promise<void> {
    localStorage.setItem(key, JSON.stringify(value));
  }

  async remove(key: string): Promise<void> {
    localStorage.removeItem(key);
  }
}

const memory = new PersonalMemoryRepository(new LocalStorageStore());

function normalizeServer(value: string): string {
  const url = new URL(value.trim());
  if (!['http:', 'https:'].includes(url.protocol)) throw new Error('Use an HTTP or HTTPS sync server.');
  return url.origin;
}

function syncConfiguration(): MobileSyncConfiguration | undefined {
  const raw = localStorage.getItem(SYNC_KEY);
  if (!raw) return undefined;
  try { return JSON.parse(raw) as MobileSyncConfiguration; } catch { return undefined; }
}

function saveSyncConfiguration(configuration: MobileSyncConfiguration): void {
  localStorage.setItem(SYNC_KEY, JSON.stringify(configuration));
}

async function localSyncPayload(deviceId: string): Promise<SyncPayload> {
  return {
    schemaVersion: 1,
    deviceId,
    updatedAt: new Date().toISOString(),
    memory: await memory.exportAll(),
    settings: {},
    tombstones: [],
  };
}

async function synchronize(configuration: MobileSyncConfiguration): Promise<MobileSyncConfiguration> {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const download = await fetch(`${configuration.serverUrl}/v1/vaults/${configuration.vaultId}`, {
      headers: { authorization: `Bearer ${configuration.accessToken}` },
      cache: 'no-store',
    });
    if (!download.ok && download.status !== 204) throw new Error(`Sync download failed (${download.status}).`);
    const remote = download.status === 204 ? undefined : await download.json() as EncryptedSyncEnvelope;
    const local = await localSyncPayload(configuration.deviceId);
    const merged = remote
      ? mergeSyncPayloads(local, await decryptSyncPayload(remote, configuration.secret))
      : local;
    const revision = remote?.revision ?? configuration.revision;
    const envelope = await encryptSyncPayload(merged, {
      vaultId: configuration.vaultId,
      secret: configuration.secret,
      revision,
    });
    const upload = await fetch(`${configuration.serverUrl}/v1/vaults/${configuration.vaultId}`, {
      method: 'PUT',
      headers: {
        authorization: `Bearer ${configuration.accessToken}`,
        'content-type': 'application/json',
        'if-match': String(revision),
      },
      body: JSON.stringify(envelope),
    });
    if (upload.status === 409) continue;
    if (!upload.ok) throw new Error(`Sync upload failed (${upload.status}).`);
    const saved = await upload.json() as EncryptedSyncEnvelope;
    await memory.replaceAll(merged.memory);
    const next = { ...configuration, revision: saved.revision, lastSyncedAt: new Date().toISOString() };
    saveSyncConfiguration(next);
    return next;
  }
  throw new Error('Another device changed the vault. Try again.');
}

async function createVault(server: string): Promise<MobileSyncConfiguration> {
  const serverUrl = normalizeServer(server);
  const response = await fetch(`${serverUrl}/v1/vaults`, { method: 'POST' });
  if (!response.ok) throw new Error(`Could not create vault (${response.status}).`);
  const created = await response.json() as { vaultId: string; accessToken: string; revision: number };
  const configuration: MobileSyncConfiguration = {
    serverUrl,
    vaultId: created.vaultId,
    accessToken: created.accessToken,
    secret: createSyncSecret(),
    deviceId: createDeviceId(),
    revision: created.revision,
  };
  saveSyncConfiguration(configuration);
  return synchronize(configuration);
}

async function pairVault(link: string): Promise<MobileSyncConfiguration> {
  const paired = parsePairingUri(link.trim());
  const configuration: MobileSyncConfiguration = {
    serverUrl: normalizeServer(paired.serverUrl),
    vaultId: paired.vaultId,
    accessToken: paired.accessToken,
    secret: paired.secret,
    deviceId: createDeviceId(),
    revision: 0,
  };
  saveSyncConfiguration(configuration);
  return synchronize(configuration);
}

function pairingLink(configuration: MobileSyncConfiguration): string {
  return createPairingUri(configuration);
}

function chunks(value: string): string[] {
  const normalized = value.replace(/\r/g, '').trim();
  const candidates = normalized.split(/\n{2,}|(?<=[.!?])\s+(?=[A-Z0-9])/).map((item) => item.trim()).filter(Boolean);
  const output: string[] = [];
  let current = '';
  for (const candidate of candidates) {
    if (current && current.length + candidate.length > 1_200) {
      output.push(current);
      current = candidate;
    } else {
      current = current ? `${current} ${candidate}` : candidate;
    }
  }
  if (current) output.push(current);
  return output.length > 0 ? output.slice(0, 30) : [normalized];
}

function sharedContext(text: string, urlValue: string, sharedTitle: string): ExtractedPageContext {
  let url = urlValue.trim();
  try { url = new URL(url).toString(); } catch { url = 'https://shared.local/'; }
  const passages: ExtractedPassage[] = chunks(text).map((passage, index) => ({
    id: `shared-${index + 1}`,
    text: passage,
    selector: '#shared-content',
    tagName: 'p',
    kind: /(?:x|twitter|instagram|tiktok|threads)\.com/i.test(url) ? 'social-post' : 'text',
    position: index,
  }));
  return {
    url,
    title: sharedTitle.trim() || (url !== 'https://shared.local/' ? new URL(url).hostname : 'Shared from another app'),
    description: passages[0]?.text.slice(0, 240) ?? '',
    siteName: url !== 'https://shared.local/' ? new URL(url).hostname : 'Shared content',
    pageType: /(?:x|twitter|instagram|tiktok|threads)\.com/i.test(url) ? 'social' : 'generic',
    language: navigator.language,
    headings: [],
    passages,
    extractedAt: new Date().toISOString(),
  };
}

function formatDate(value: string): string {
  return new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }).format(new Date(value));
}

function recordMobileAction(entry: ActionLogEntry): void {
  let current: ActionLogEntry[] = [];
  try { current = JSON.parse(localStorage.getItem(ACTION_LOG_KEY) ?? '[]') as ActionLogEntry[]; } catch { current = []; }
  localStorage.setItem(ACTION_LOG_KEY, JSON.stringify([entry, ...current].slice(0, 100)));
}

function AgentActions({ insight, sourceUrl, sourceTitle }: { insight: PersonalizedInsight; sourceUrl: string; sourceTitle: string }) {
  const [actions, setActions] = useState<AgentActionProposal[]>();

  const plan = () => {
    setActions(planAgentActions({
      insightId: insight.id,
      category: insight.category,
      title: insight.title,
      whyItMatters: insight.whyItMatters,
      potentialEffect: insight.potentialEffect,
      ...(insight.suggestedAction ? { suggestedAction: insight.suggestedAction } : {}),
      sourceUrl: sourceUrl || 'https://shared.local/',
      sourceTitle: sourceTitle || 'Shared content',
      sourceQuote: insight.sourceQuote,
      urgency: insight.urgency,
    }));
  };

  const execute = (action: AgentActionProposal) => {
    const confirmed = !action.requiresConfirmation || window.confirm(
      `${action.description}\n\nIntellect will only open a draft. Nothing will be sent or saved automatically.`,
    );
    const permission = authorizeAction(action, confirmed);
    if (!permission.ok) {
      recordMobileAction(createActionLogEntry(action, 'rejected', permission.error ?? 'Action rejected.'));
      return;
    }
    try {
      const destination = buildActionDestination(action);
      window.open(destination, '_blank', 'noopener,noreferrer');
      recordMobileAction(createActionLogEntry(
        action,
        'completed',
        action.requiresConfirmation ? 'Opened a reviewable draft.' : 'Opened the requested page.',
        destination,
      ));
    } catch (error) {
      recordMobileAction(createActionLogEntry(action, 'failed', error instanceof Error ? error.message : 'Action failed.'));
    }
  };

  return <div className="agent-actions">
    {!actions ? <button className="agent-plan" onClick={plan}>✦ Plan actions</button> : <>
      <div className="agent-label"><span>Agent plan</span><small>Local · no key</small></div>
      {actions.map((action) => <button key={action.id} className="agent-action" onClick={() => execute(action)}><span><strong>{action.title}</strong><small>{action.description}</small></span><b>{action.requiresConfirmation ? 'Review' : 'Do it'} →</b></button>)}
    </>}
  </div>;
}

function App() {
  const query = useMemo(() => new URLSearchParams(location.search), []);
  const [tab, setTab] = useState<Tab>(query.get('tab') === 'feed' ? 'feed' : 'signal');
  const [profile, setProfile] = useState<PersonalProfile>();
  const [profileText, setProfileText] = useState('');
  const [sourceText, setSourceText] = useState(query.get('text') ?? '');
  const [sourceUrl, setSourceUrl] = useState(query.get('url') ?? '');
  const [sourceTitle, setSourceTitle] = useState(query.get('title') ?? '');
  const [analysis, setAnalysis] = useState<AnalysisResult>();
  const [insights, setInsights] = useState<SavedInsight[]>([]);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [installPrompt, setInstallPrompt] = useState<InstallPromptEvent>();
  const [sync, setSync] = useState<MobileSyncConfiguration>();
  const [syncServer, setSyncServer] = useState('http://127.0.0.1:8787');
  const [pairingInput, setPairingInput] = useState('');

  const reload = async () => {
    const snapshot = await memory.exportAll();
    setProfile(snapshot.profile);
    setProfileText(snapshot.profile.onboardingText);
    setInsights(snapshot.insights);
  };

  useEffect(() => {
    void reload();
    setSync(syncConfiguration());
    const handleInstall = (event: Event) => {
      event.preventDefault();
      setInstallPrompt(event as InstallPromptEvent);
    };
    window.addEventListener('beforeinstallprompt', handleInstall);
    if ('serviceWorker' in navigator) void navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`);
    return () => window.removeEventListener('beforeinstallprompt', handleInstall);
  }, []);

  useEffect(() => {
    if (!syncConfiguration()) return;
    void synchronize(syncConfiguration()!).then(async (configuration) => {
      setSync(configuration);
      await reload();
    }).catch(() => undefined);
  }, []);

  const analyze = async () => {
    if (!profile?.onboardingText.trim()) {
      setNotice('Add one sentence about what matters to you first.');
      setTab('profile');
      return;
    }
    if (sourceText.trim().length < 20) {
      setNotice('Share or paste a little more text to analyze.');
      return;
    }
    setBusy(true);
    setNotice('');
    try {
      setAnalysis(await analyzePage(sharedContext(sourceText, sourceUrl, sourceTitle), profile, {
        relevanceThreshold: 12,
        maxInsights: 3,
        redactSensitive: true,
        personalMemory: insights.slice(0, 5).map((insight) => insight.whyItMatters),
      }));
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Analysis failed.');
    } finally {
      setBusy(false);
    }
  };

  const saveProfile = async () => {
    const text = profileText.trim();
    if (!text) return;
    const current = profile ?? await memory.getProfile();
    const next = parseNaturalLanguageProfile(text, { ...current, onboardingText: text });
    await memory.saveProfile(next);
    setProfile(next);
    setNotice('Profile saved on this device.');
    if (sync) void synchronize(sync).then(setSync).catch(() => undefined);
  };

  const saveInsight = async (insight: PersonalizedInsight) => {
    const saved: SavedInsight = {
      id: insight.id,
      url: sourceUrl || 'https://shared.local/',
      title: insight.title,
      summary: insight.explanation,
      whyItMatters: insight.whyItMatters,
      potentialEffect: insight.potentialEffect,
      affectedAreas: insight.affectedAreas,
      urgency: insight.urgency,
      sourceQuote: insight.sourceQuote,
      createdAt: new Date().toISOString(),
    };
    await memory.saveInsight(saved);
    setInsights(await memory.listInsights());
    setNotice('Saved to your intelligence feed.');
    if (sync) void synchronize(sync).then(setSync).catch(() => undefined);
  };

  const deleteInsight = async (id: string) => {
    await memory.deleteInsight(id);
    setInsights(await memory.listInsights());
  };

  const runSync = async (work: () => Promise<MobileSyncConfiguration>) => {
    setBusy(true);
    setNotice('Synchronizing encrypted memory…');
    try {
      const configuration = await work();
      setSync(configuration);
      setSyncServer(configuration.serverUrl);
      await reload();
      setNotice('Encrypted memory is up to date.');
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Sync failed.');
    } finally {
      setBusy(false);
    }
  };

  const install = async () => {
    if (!installPrompt) return;
    await installPrompt.prompt();
    await installPrompt.userChoice;
    setInstallPrompt(undefined);
  };

  const profileReady = Boolean(profile?.onboardingText.trim());

  return (
    <div className="app">
      <header className="topbar">
        <button className="brand" onClick={() => setTab('signal')} aria-label="Open Intellect signal"><span className="mark">◇</span><span><strong>Intellect</strong><small>AI productivity</small></span></button>
        <div className="top-actions">
          {installPrompt && <button className="install" onClick={() => void install()}>Install</button>}
          <span className="privacy-light" title="Local first" />
        </div>
      </header>

      {notice && <button className="notice" onClick={() => setNotice('')}><span>{notice}</span><b>×</b></button>}

      <main>
        {tab === 'signal' && (
          <section className="screen signal-screen">
            <div className="hero">
              <p className="eyebrow">Share from anywhere</p>
              <h1>{analysis?.status === 'relevant' ? 'Here’s what affects you.' : analysis?.status === 'summary' ? 'Quick read.' : analysis?.status === 'quiet' ? 'Nothing needs you here.' : 'What should you notice?'}</h1>
              <p>{analysis?.summary ?? 'Send a post, message, article, or screenshot text here. The important part is separated from the noise.'}</p>
            </div>

            {!analysis && <div className="composer-card">
              <textarea id="shared-content" rows={8} value={sourceText} onChange={(event) => setSourceText(event.target.value)} placeholder="Paste text, or use Share → Intellect from another app…" />
              <div className="source-fields"><input value={sourceTitle} onChange={(event) => setSourceTitle(event.target.value)} placeholder="Title (optional)" /><input inputMode="url" value={sourceUrl} onChange={(event) => setSourceUrl(event.target.value)} placeholder="Source link (optional)" /></div>
              <button className="primary" disabled={busy} onClick={() => void analyze()}><span>{busy ? 'Analyzing locally…' : 'Find my signal'}</span><b>→</b></button>
              <p className="local-note"><span>●</span> Runs locally by default. No account or AI bill.</p>
            </div>}

            {analysis?.status === 'quiet' && <div className="quiet-card"><span>✓</span><h2>Attention protected</h2><p>{analysis.strongestReason}</p><button className="secondary" onClick={() => setAnalysis(undefined)}>Analyze something else</button></div>}

            {analysis?.status === 'summary' && <div className="results">
              <div className="result-meta"><span>Long post summary</span><span>{analysis.provider.used ? analysis.provider.id : 'Private local'}</span></div>
              {analysis.quickTakeaways?.map((takeaway, index) => <article className="insight-card" key={`${index}-${takeaway}`}><div className="insight-top"><span>{index + 1}</span></div><p>{takeaway}</p></article>)}
              <button className="new-analysis" onClick={() => setAnalysis(undefined)}>＋ Analyze something else</button>
            </div>}

            {analysis?.status === 'relevant' && <div className="results">
              <div className="result-meta"><span>Relevance {analysis.relevanceScore}/100</span><span>{analysis.provider.used ? analysis.provider.id : 'Private local'}</span></div>
              {analysis.insights.map((insight, index) => <article className={`insight-card urgency-${insight.urgency}`} key={insight.id}>
                <div className="insight-top"><span>{index + 1}</span><em>{insight.urgency}</em></div>
                <h2>{insight.title}</h2>
                <blockquote>“{insight.sourceQuote}”</blockquote>
                <div className="impact"><small>Why it noticed this</small><p>{insight.whyItMatters}</p></div>
                <div className="impact effect"><small>How this could affect you</small><p>{insight.potentialEffect}</p></div>
                {insight.suggestedAction && <div className="next-step"><small>Possible next step</small><p>{insight.suggestedAction}</p></div>}
                <AgentActions insight={insight} sourceUrl={sourceUrl} sourceTitle={sourceTitle} />
                <div className="insight-actions"><button className="secondary" disabled={insights.some((saved) => saved.id === insight.id)} onClick={() => void saveInsight(insight)}>{insights.some((saved) => saved.id === insight.id) ? 'Saved' : 'Save signal'}</button>{sourceUrl && <a href={sourceUrl} target="_blank" rel="noreferrer">Open source ↗</a>}</div>
              </article>)}
              <button className="new-analysis" onClick={() => setAnalysis(undefined)}>＋ Analyze something else</button>
            </div>}
          </section>
        )}

        {tab === 'feed' && (
          <section className="screen">
            <div className="hero compact"><p className="eyebrow">AI productivity</p><h1>Your signal, over time.</h1><p>Only things you explicitly save appear here.</p></div>
            {insights.length === 0 ? <div className="empty"><span>⌁</span><h2>No saved signals yet</h2><p>Analyze something and save the parts that change a decision.</p><button className="primary" onClick={() => setTab('signal')}><span>Analyze something</span><b>→</b></button></div> : <div className="feed-list">{insights.map((insight) => <article className="feed-card" key={insight.id}><div><span className={`urgency-tag ${insight.urgency ?? 'watch'}`}>{insight.urgency ?? 'saved'}</span><time>{formatDate(insight.createdAt)}</time></div><h2>{insight.title}</h2><p>{insight.potentialEffect ?? insight.whyItMatters}</p>{insight.sourceQuote && <blockquote>“{insight.sourceQuote}”</blockquote>}<footer>{insight.url !== 'https://shared.local/' ? <a href={insight.url} target="_blank" rel="noreferrer">Open source ↗</a> : <span /> }<button onClick={() => void deleteInsight(insight.id)}>Delete</button></footer></article>)}</div>}
          </section>
        )}

        {tab === 'profile' && (
          <section className="screen">
            <div className="hero compact"><p className="eyebrow">Your perspective</p><h1>Teach it once.</h1><p>Describe what you do, care about, and are trying to accomplish. You can change this anytime.</p></div>
            <div className="settings-card"><label><span>What matters to you</span><textarea rows={7} value={profileText} onChange={(event) => setProfileText(event.target.value)} placeholder="I run a small business and care about AI, new customers, and practical opportunities…" /></label><button className="primary" onClick={() => void saveProfile()}><span>{profileReady ? 'Save profile' : 'Start personalizing'}</span><b>→</b></button><p className="local-note"><span>●</span> Saved on this device unless you enable encrypted sync.</p></div>

            <div className="section-heading"><p className="eyebrow">Across devices</p><h2>Encrypted sync</h2></div>
            {!sync ? <div className="settings-card sync-card"><p>The server stores only ciphertext. Pairing links contain the secret, so treat them like a password.</p><label><span>Sync server</span><input value={syncServer} onChange={(event) => setSyncServer(event.target.value)} /></label><button className="secondary wide" disabled={busy} onClick={() => void runSync(() => createVault(syncServer))}>Create private vault</button><div className="or"><span>or</span></div><label><span>Pairing link from laptop</span><textarea rows={4} value={pairingInput} onChange={(event) => setPairingInput(event.target.value)} placeholder="intellect://pair?..." /></label><button className="primary" disabled={busy || !pairingInput.trim()} onClick={() => void runSync(() => pairVault(pairingInput))}><span>Pair this phone</span><b>↕</b></button></div> : <div className="settings-card sync-card"><div className="sync-state"><span>●</span><div><strong>Encrypted sync active</strong><small>{sync.lastSyncedAt ? `Last sync ${formatDate(sync.lastSyncedAt)}` : 'Ready'}</small></div></div><button className="primary" disabled={busy} onClick={() => void runSync(() => synchronize(sync))}><span>Sync now</span><b>↕</b></button><button className="secondary wide" onClick={() => void navigator.clipboard.writeText(pairingLink(sync)).then(() => setNotice('Private pairing link copied.'))}>Copy pairing link</button><button className="text-danger" onClick={() => { localStorage.removeItem(SYNC_KEY); setSync(undefined); setNotice('This phone was disconnected.'); }}>Disconnect this phone</button></div>}

            <div className="privacy-grid"><div><span>01</span><strong>Local first</strong><p>Relevance and impact work without a model.</p></div><div><span>02</span><strong>No monitoring</strong><p>Nothing is read until you share or paste it.</p></div><div><span>03</span><strong>Your memory</strong><p>Saved signals stay inspectable and deletable.</p></div></div>
          </section>
        )}
      </main>

      <nav className="tabbar" aria-label="Main navigation">
        <button className={tab === 'signal' ? 'active' : ''} onClick={() => setTab('signal')}><span>◇</span><small>Signal</small></button>
        <button className={tab === 'feed' ? 'active' : ''} onClick={() => setTab('feed')}><span>⌁</span><small>Saved</small></button>
        <button className={tab === 'profile' ? 'active' : ''} onClick={() => setTab('profile')}><span>○</span><small>You</small></button>
      </nav>
    </div>
  );
}

createRoot(document.getElementById('root')!).render(<App />);
