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
  requestMacBridgeAccess,
  setExistingWebTabsEnabled,
  syncPassiveContentRegistration,
} from '../../lib/permissions';
import { sendRuntimeMessage } from '../../lib/messages';
import { ChromeStorageStore, getDailyUsage, getSettings, saveSettings, type AppSettings, type DailyUsage } from '../../lib/storage';
import './style.css';

const memory = new PersonalMemoryRepository(new ChromeStorageStore());
const INSTALL_GUIDE_URL = 'https://github.com/anthonye4259/intellect/blob/main/docs/INSTALL_LAPTOP.md';

function App() {
  const [settings, setSettings] = useState<AppSettings>();
  const [profileReady, setProfileReady] = useState(false);
  const [usage, setUsage] = useState<DailyUsage>();
  const [status, setStatus] = useState('Ready when something matters.');
  const [quickProfile, setQuickProfile] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);
  const [awarenessActive, setAwarenessActive] = useState(false);
  const [macConnected, setMacConnected] = useState(false);
  const [pendingMemoryCount, setPendingMemoryCount] = useState(0);
  const [openWorkspaceCount, setOpenWorkspaceCount] = useState(0);
  const [busyAction, setBusyAction] = useState<'toggle' | 'mac' | 'awareness' | 'analyze' | undefined>();

  useEffect(() => {
    void Promise.all([getSettings(), memory.getProfile(), getDailyUsage(), memory.listRecords(), memory.listWorkspaceItems()]).then(([loadedSettings, profile, loadedUsage, records, workspaceItems]) => {
      setSettings(loadedSettings);
      setProfileReady(hasProfileContext(profile));
      setUsage(loadedUsage);
      setPendingMemoryCount(records.filter((record) => record.status === 'inferred').length);
      setOpenWorkspaceCount(workspaceItems.filter((item) => item.status === 'open').length);
      void hasBrowserAwarenessAccess(loadedSettings).then(setAwarenessActive);
      void sendRuntimeMessage({ type: 'CHECK_MAC_BRIDGE' }).then((response) => {
        if (response.ok && 'connected' in response) setMacConnected(response.connected);
      });
    });
  }, []);

  const connectMac = async () => {
    if (busyAction) return;
    setBusyAction('mac');
    try {
      setStatus('Checking for the Mac intelligence desk…');
      const permissionGranted = await requestMacBridgeAccess();
      if (!permissionGranted) {
        setStatus('Local Mac access was not granted. Chrome can still run independently.');
        return;
      }
      const response = await sendRuntimeMessage({ type: 'SEND_ACTIVE_TAB_TO_MAC' });
      if (response.ok && 'sent' in response && response.sent) {
        setMacConnected(true);
        setStatus('Connected. This tab is now open in the Mac intelligence desk.');
      } else {
        setMacConnected(false);
        setStatus(response.ok && 'message' in response ? response.message : 'Start Intellect on the Mac first.');
      }
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'The Mac desk could not be reached.');
    } finally {
      setBusyAction(undefined);
    }
  };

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
      const requestedSettings = browserAwarenessSettings(currentSettings);
      const permissionGranted = await requestRequiredOrigins(requestedSettings);
      const current = await memory.getProfile();
      await memory.saveProfile(parseNaturalLanguageProfile(text, { ...current, onboardingText: text }));
      setProfileReady(true);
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
      <section className="hero"><p className="eyebrow">{settings.providerSettings[settings.activeProvider].enabled ? settings.activeProvider : 'Instant local'}</p><h1>{profileReady ? 'Find the signal.' : 'What matters to you?'}</h1><p role="status" aria-live="polite">{profileReady ? status : 'One sentence is enough. It stays in this browser and you can edit it anytime.'}</p></section>
      {profileReady ? awarenessActive ? <div className="awareness-card"><div><span className="live-dot" /><p><strong>Browser awareness active</strong><small>New pages and changing feeds are analyzed automatically.</small></p></div><button className="secondary" disabled={busyAction !== undefined} onClick={() => void analyze()}>{busyAction === 'analyze' ? 'Analyzing…' : 'Analyze this tab now'}</button></div> : <div className="awareness-start"><button className="primary" disabled={busyAction !== undefined} onClick={() => void turnOnAwareness()}>{busyAction === 'awareness' ? 'Waiting for Chrome…' : 'Enable automatic awareness'} <span>{busyAction === 'awareness' ? '' : 'One-time approval'}</span></button><button className="details-link" disabled={busyAction !== undefined} onClick={() => void analyze()}>Analyze only this tab</button></div> : <div className="quick-start"><textarea autoFocus rows={3} value={quickProfile} onChange={(event) => setQuickProfile(event.target.value)} placeholder="I care about learning, useful ideas, and the projects I’m working on." /><p className="permission-note">Next, Chrome asks once for access to ordinary websites so Intellect can work automatically in every tab.</p><button className="primary" disabled={savingProfile || busyAction !== undefined} onClick={quickStart}>{savingProfile ? 'Starting…' : 'Save & enable awareness'} <span>→</span></button><button className="details-link" disabled={savingProfile || busyAction !== undefined} onClick={() => chrome.runtime.openOptionsPage()}>Use detailed setup instead</button></div>}
      {profileReady && <div className="mac-card"><div><span className={macConnected ? 'live-dot' : 'mac-dot'} /><p><strong>{macConnected ? 'Mac intelligence desk connected' : 'Use Intellect beside Chrome'}</strong><small>{macConnected ? 'The current tab is shared locally with your Mac app.' : 'Optional · keeps Chrome context and the native Mac desk together.'}</small></p></div><button className="secondary" disabled={busyAction !== undefined} onClick={() => void connectMac()}>{busyAction === 'mac' ? 'Connecting…' : macConnected ? 'Send this tab to Mac' : 'Connect Mac desk'}</button></div>}
      {profileReady && pendingMemoryCount > 0 && <div className="memory-card"><div><span className="memory-dot">⌁</span><p><strong>{pendingMemoryCount} memory {pendingMemoryCount === 1 ? 'proposal' : 'proposals'} to review</strong><small>Nothing becomes confirmed until you approve it.</small></p></div><button className="secondary" onClick={reviewMemory}>Review memory</button></div>}
      {profileReady && openWorkspaceCount > 0 && <div className="next-steps-card"><div><span className="next-steps-dot">→</span><p><strong>{openWorkspaceCount} open {openWorkspaceCount === 1 ? 'next step' : 'next steps'}</strong><small>Local notes and tasks waiting for you.</small></p></div><button className="secondary" onClick={reviewNextSteps}>Open inbox</button></div>}
      <div className="facts"><div><span className="dot" /><p><strong>{awarenessActive ? `${settings.attentionMode[0]?.toUpperCase()}${settings.attentionMode.slice(1)} awareness` : 'Manual until approved'}</strong><small>{awarenessActive ? 'All ordinary web tabs · blocked sites excluded' : 'Chrome requires one site-access approval'}</small></p></div><div><span>◇</span><p><strong>{settings.providerSettings[settings.activeProvider].enabled ? settings.providerSettings[settings.activeProvider].model : 'Private local analysis'}</strong><small>{usage?.calls ?? 0} cloud calls today</small></p></div></div>
      <footer><div className="footer-actions"><button onClick={() => chrome.runtime.openOptionsPage()}>Profile & settings</button><button onClick={openIntelligenceSettings}>Model & API key</button><button onClick={() => void chrome.tabs.create({ url: INSTALL_GUIDE_URL })}>Install guide ↗</button></div><span>Memory stays local</span></footer>
    </main>
  );
}

createRoot(document.getElementById('root')!).render(<App />);
