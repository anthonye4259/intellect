import { hasProfileContext, parseNaturalLanguageProfile, PersonalMemoryRepository } from '@intellect/personal-memory';
import { LogoMark } from '@intellect/shared-ui';
import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import type { ContentCommand } from '../../lib/messages';
import {
  activateExistingWebTabs,
  browserAwarenessSettings,
  deactivateExistingWebTabs,
  enableBrowserAwareness,
  ensureContentScript,
  hasBrowserAwarenessAccess,
  requestRequiredOrigins,
  setExistingWebTabsEnabled,
  syncPassiveContentRegistration,
} from '../../lib/permissions';
import { sendRuntimeMessage } from '../../lib/messages';
import { ChromeStorageStore, getDailyUsage, getSettings, hasProviderKey, saveSettings, type AppSettings, type DailyUsage } from '../../lib/storage';
import './style.css';

const memory = new PersonalMemoryRepository(new ChromeStorageStore());
const INSTALL_GUIDE_URL = 'https://github.com/anthonye4259/intellect/blob/main/docs/INSTALL_LAPTOP.md';

const FIRST_RUN_STEPS = [
  {
    title: 'Tell Intellect what matters',
    detail: 'Add your interests, work, or studies once. They stay in this browser and guide relevance.',
    skip: 'Skip it: summaries stay generic until you add a perspective.',
  },
  {
    title: 'Connect your own AI model',
    detail: 'Add an API key so Intellect can explain, summarize, and find useful signals.',
    skip: 'Skip it: no AI highlights or automatic awareness can run.',
  },
  {
    title: 'Approve ordinary website access',
    detail: 'Chrome asks once so Intellect can notice pages as you move between tabs.',
    skip: 'Skip it: use “Analyze this tab” manually; private and restricted pages stay excluded.',
  },
  {
    title: 'Read normally',
    detail: 'Intellect stays quiet and adds blue highlights, notes, or next steps only when relevant.',
    skip: 'Nothing relevant? Nothing is added to the page.',
  },
] as const;

function SetupGuide({ profileReady, modelConfigured, awarenessActive }: { profileReady: boolean; modelConfigured: boolean; awarenessActive: boolean }) {
  const completed = [profileReady, profileReady && modelConfigured, profileReady && modelConfigured && awarenessActive, awarenessActive];
  const firstIncomplete = completed.findIndex((step) => !step);

  return (
    <section className="setup-guide" aria-labelledby="setup-guide-title">
      <div className="setup-guide-heading">
        <strong id="setup-guide-title">Before you begin</strong>
        <span>{completed.filter(Boolean).length}/4 complete</span>
      </div>
      <ol>
        {FIRST_RUN_STEPS.map((step, index) => {
          const isDone = completed[index];
          const isCurrent = !isDone && index === firstIncomplete;
          const state = isDone ? 'done' : isCurrent ? 'current' : 'upcoming';
          return (
            <li className={`setup-step setup-step-${state}`} key={step.title} aria-current={isCurrent ? 'step' : undefined}>
              <span className="setup-number" aria-hidden="true">{isDone ? '✓' : index + 1}</span>
              <div>
                <strong>{step.title}</strong>
                <p>{step.detail}</p>
                <small>{step.skip}</small>
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

function App() {
  const [settings, setSettings] = useState<AppSettings>();
  const [profileReady, setProfileReady] = useState(false);
  const [usage, setUsage] = useState<DailyUsage>();
  const [status, setStatus] = useState('Ready when something matters.');
  const [quickProfile, setQuickProfile] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);
  const [awarenessActive, setAwarenessActive] = useState(false);
  const [modelConfigured, setModelConfigured] = useState(false);
  const [pendingMemoryCount, setPendingMemoryCount] = useState(0);
  const [openWorkspaceCount, setOpenWorkspaceCount] = useState(0);
  const [busyAction, setBusyAction] = useState<'toggle' | 'awareness' | 'analyze' | undefined>();

  useEffect(() => {
    void Promise.all([getSettings(), memory.getProfile(), getDailyUsage(), memory.listRecords(), memory.listWorkspaceItems()]).then(([loadedSettings, profile, loadedUsage, records, workspaceItems]) => {
      setSettings(loadedSettings);
      void hasProviderKey(loadedSettings.activeProvider).then((hasKey) => {
        const configured = loadedSettings.providerSettings[loadedSettings.activeProvider].enabled && hasKey;
        setModelConfigured(configured);
        void hasBrowserAwarenessAccess(loadedSettings).then((hasAccess) => setAwarenessActive(configured && hasAccess));
      });
      setProfileReady(hasProfileContext(profile));
      setUsage(loadedUsage);
      setPendingMemoryCount(records.filter((record) => record.status === 'inferred').length);
      setOpenWorkspaceCount(workspaceItems.filter((item) => item.status === 'open').length);
    });
  }, []);

  const toggleEnabled = async () => {
    if (!settings || busyAction) return;
    setBusyAction('toggle');
    try {
      const next = { ...settings, assistantEnabled: !settings.assistantEnabled };
      await saveSettings(next);
      await syncPassiveContentRegistration(next);
      if (next.assistantEnabled) {
        await activateExistingWebTabs(next);
        await setExistingWebTabsEnabled(true);
      }
      else await deactivateExistingWebTabs();
      setSettings(next);
      setAwarenessActive(await hasBrowserAwarenessAccess(next));
      setStatus(next.assistantEnabled ? 'Assistant resumed.' : 'Assistant paused.');
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'The assistant setting could not be updated.');
    } finally {
      setBusyAction(undefined);
    }
  };

  const turnOnAwareness = async () => {
    if (!settings || busyAction) return;
    if (!modelConfigured) {
      setStatus('Connect an AI model before enabling automatic awareness.');
      openIntelligenceSettings();
      return;
    }
    setBusyAction('awareness');
    try {
      setStatus('Waiting for Chrome’s one-time site approval…');
      const next = await enableBrowserAwareness(settings);
      if (!next) {
        setStatus('Chrome site access was not granted. You can still analyze tabs manually.');
        return;
      }
      setSettings(next);
      setAwarenessActive(true);
      setStatus('Browser awareness is active across ordinary web tabs.');
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Automatic awareness could not be enabled.');
    } finally {
      setBusyAction(undefined);
    }
  };

  const analyze = async () => {
    if (busyAction) return;
    setBusyAction('analyze');
    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (!tab?.id) {
        setStatus('No active tab is available.');
        return;
      }
      await ensureContentScript(tab.id);
      await chrome.tabs.sendMessage(tab.id, { type: 'INTELLECT_TRIGGER_ANALYSIS' } satisfies ContentCommand);
      window.close();
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'This tab could not be analyzed.');
    } finally {
      setBusyAction(undefined);
    }
  };

  const reviewMemory = () => {
    void chrome.tabs.create({ url: chrome.runtime.getURL('options.html?tab=memory') });
    window.close();
  };

  const openIntelligenceSettings = () => {
    void chrome.tabs.create({ url: chrome.runtime.getURL('options.html?tab=intelligence') });
    window.close();
  };

  const reviewNextSteps = () => {
    void chrome.tabs.create({ url: chrome.runtime.getURL('options.html?tab=inbox') });
    window.close();
  };

  const quickStart = async () => {
    if (!settings) return;
    const currentSettings = settings;
    const text = quickProfile.trim();
    if (!text) {
      setStatus('Tell Intellect one thing you care about first.');
      return;
    }
    setSavingProfile(true);
    try {
      const current = await memory.getProfile();
      await memory.saveProfile(parseNaturalLanguageProfile(text, { ...current, onboardingText: text }));
      setProfileReady(true);
      if (!modelConfigured) {
        setStatus('Profile saved. Connect an AI model before automatic awareness can start.');
        openIntelligenceSettings();
        return;
      }
      const requestedSettings = browserAwarenessSettings(currentSettings);
      const permissionGranted = await requestRequiredOrigins(requestedSettings);
      if (permissionGranted) {
        const next = await enableBrowserAwareness(currentSettings);
        if (next) {
          setSettings(next);
          setAwarenessActive(true);
          setStatus('Profile saved. Browser awareness is now automatic.');
        }
      } else {
        setStatus('Profile saved. Chrome site access was not granted, so automatic awareness remains off.');
      }
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'The profile could not be saved.');
    } finally {
      setSavingProfile(false);
    }
  };

  if (!settings) return <div className="loading">Opening…</div>;

  return (
    <main>
      <header><div className="brand"><LogoMark size={31} /><div><strong>Intellect</strong><span>AI productivity</span></div></div><button className={`power ${settings.assistantEnabled ? 'on' : ''}`} disabled={busyAction !== undefined} onClick={toggleEnabled} aria-label={settings.assistantEnabled ? 'Pause assistant' : 'Enable assistant'}><span /></button></header>
      <section className="hero"><p className="eyebrow">{modelConfigured ? settings.activeProvider : profileReady ? 'Model setup needed' : 'Instant local'}</p><h1>{profileReady ? 'Find the signal.' : 'What matters to you?'}</h1><p role="status" aria-live="polite">{profileReady ? status : 'One sentence is enough. It stays in this browser and you can edit it anytime.'}</p></section>
      {profileReady && !modelConfigured && <div className="awareness-card"><div><span className="live-dot" /><p><strong>Connect your AI model</strong><small>Add your API key before automatic awareness can start.</small></p></div><button className="secondary" onClick={openIntelligenceSettings}>Open model setup</button></div>}
      {!awarenessActive && <SetupGuide profileReady={profileReady} modelConfigured={modelConfigured} awarenessActive={awarenessActive} />}
      {profileReady ? awarenessActive ? <div className="awareness-card"><div><span className="live-dot" /><p><strong>Browser awareness active</strong><small>New pages and changing feeds are analyzed automatically.</small></p></div><button className="secondary" disabled={busyAction !== undefined} onClick={() => void analyze()}>{busyAction === 'analyze' ? 'Analyzing…' : 'Analyze this tab now'}</button></div> : <div className="awareness-start"><button className="primary" disabled={busyAction !== undefined || !modelConfigured} onClick={() => void turnOnAwareness()}>{busyAction === 'awareness' ? 'Waiting for Chrome…' : modelConfigured ? 'Enable automatic awareness' : 'Connect a model first'} <span>{busyAction === 'awareness' || !modelConfigured ? '' : 'One-time approval'}</span></button><button className="details-link" disabled={busyAction !== undefined || !modelConfigured} onClick={() => void analyze()}>Analyze only this tab</button></div> : <div className="quick-start"><textarea autoFocus rows={3} value={quickProfile} onChange={(event) => setQuickProfile(event.target.value)} placeholder="I care about learning, useful ideas, and the projects I’m working on." /><p className="permission-note">Start with one sentence. You can edit your perspective, model, and access anytime in settings.</p><button className="primary" disabled={savingProfile || busyAction !== undefined} onClick={quickStart}>{savingProfile ? 'Saving…' : modelConfigured ? 'Save profile & start' : 'Save profile & set up model'} <span>→</span></button><button className="details-link" disabled={savingProfile || busyAction !== undefined} onClick={() => chrome.runtime.openOptionsPage()}>Use detailed setup instead</button></div>}
      {profileReady && pendingMemoryCount > 0 && <div className="memory-card"><div><span className="memory-dot">⌁</span><p><strong>{pendingMemoryCount} memory {pendingMemoryCount === 1 ? 'proposal' : 'proposals'} to review</strong><small>Nothing becomes confirmed until you approve it.</small></p></div><button className="secondary" onClick={reviewMemory}>Review memory</button></div>}
      {profileReady && openWorkspaceCount > 0 && <div className="next-steps-card"><div><span className="next-steps-dot">→</span><p><strong>{openWorkspaceCount} open {openWorkspaceCount === 1 ? 'next step' : 'next steps'}</strong><small>Local notes and tasks waiting for you.</small></p></div><button className="secondary" onClick={reviewNextSteps}>Open inbox</button></div>}
      <div className="facts"><div><span className="dot" /><p><strong>{awarenessActive ? `${settings.attentionMode[0]?.toUpperCase()}${settings.attentionMode.slice(1)} awareness` : 'Manual until approved'}</strong><small>{awarenessActive ? 'All ordinary web tabs · blocked sites excluded' : modelConfigured ? 'Chrome requires one site-access approval' : 'Add an API key before automatic awareness'}</small></p></div><div><span>◇</span><p><strong>{settings.providerSettings[settings.activeProvider].enabled ? settings.providerSettings[settings.activeProvider].model : 'Model setup needed'}</strong><small>{usage?.calls ?? 0} cloud calls today</small></p></div></div>
      <footer><div className="footer-actions"><button onClick={() => chrome.runtime.openOptionsPage()}>Profile & settings</button><button onClick={openIntelligenceSettings}>Model & API key</button><button onClick={() => void chrome.tabs.create({ url: INSTALL_GUIDE_URL })}>Install guide ↗</button></div><span>Memory stays local</span></footer>
    </main>
  );
}

createRoot(document.getElementById('root')!).render(<App />);
