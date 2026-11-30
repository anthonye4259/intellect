import { parseNaturalLanguageProfile, PersonalMemoryRepository } from '@intellect/personal-memory';
import { LogoMark } from '@intellect/shared-ui';
import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import type { ContentCommand } from '../../lib/messages';
import { ensureContentScript } from '../../lib/permissions';
import { ChromeStorageStore, getDailyUsage, getSettings, saveSettings, type AppSettings, type DailyUsage } from '../../lib/storage';
import './style.css';

const memory = new PersonalMemoryRepository(new ChromeStorageStore());

function App() {
  const [settings, setSettings] = useState<AppSettings>();
  const [profileReady, setProfileReady] = useState(false);
  const [usage, setUsage] = useState<DailyUsage>();
  const [status, setStatus] = useState('Ready when something matters.');
  const [quickProfile, setQuickProfile] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);

  useEffect(() => {
    void Promise.all([getSettings(), memory.getProfile(), getDailyUsage()]).then(([loadedSettings, profile, loadedUsage]) => {
      setSettings(loadedSettings);
      setProfileReady(Boolean(profile.onboardingText));
      setUsage(loadedUsage);
    });
  }, []);

  const toggleEnabled = async () => {
    if (!settings) return;
    const next = { ...settings, assistantEnabled: !settings.assistantEnabled };
    setSettings(next);
    await saveSettings(next);
    setStatus(next.assistantEnabled ? 'Assistant resumed.' : 'Assistant paused.');
  };

  const analyze = async () => {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab?.id) return;
    await ensureContentScript(tab.id).catch(() => {
      setStatus('This page does not allow extensions.');
    });
    await chrome.tabs.sendMessage(tab.id, { type: 'INTELLECT_TRIGGER_ANALYSIS' } satisfies ContentCommand).catch(() => {
      setStatus('This page does not allow extensions.');
    });
    window.close();
  };

  const quickStart = async () => {
    const text = quickProfile.trim();
    if (!text) {
      setStatus('Tell Intellect one thing you care about first.');
      return;
    }
    setSavingProfile(true);
    const current = await memory.getProfile();
    await memory.saveProfile(parseNaturalLanguageProfile(text, { ...current, onboardingText: text }));
    setProfileReady(true);
    setStatus('Profile saved locally. Analyzing this page…');
    await analyze();
  };

  if (!settings) return <div className="loading">Opening…</div>;

  return (
    <main>
      <header><div className="brand"><LogoMark size={31} /><div><strong>Intellect</strong><span>Personal AI</span></div></div><button className={`power ${settings.assistantEnabled ? 'on' : ''}`} onClick={toggleEnabled} aria-label={settings.assistantEnabled ? 'Pause assistant' : 'Enable assistant'}><span /></button></header>
      <section className="hero"><p className="eyebrow">{settings.providerSettings[settings.activeProvider].enabled ? settings.activeProvider : 'Instant local'}</p><h1>{profileReady ? 'Find the signal.' : 'What matters to you?'}</h1><p>{profileReady ? status : 'One sentence is enough. It stays in this browser and you can edit it anytime.'}</p></section>
      {profileReady ? <button className="primary" onClick={analyze}>Analyze this page <span>⌘⇧I</span></button> : <div className="quick-start"><textarea autoFocus rows={3} value={quickProfile} onChange={(event) => setQuickProfile(event.target.value)} placeholder="I run a small business and care about AI, new customers, and practical opportunities." /><button className="primary" disabled={savingProfile} onClick={quickStart}>{savingProfile ? 'Saving…' : 'Save & analyze'} <span>→</span></button><button className="details-link" onClick={() => chrome.runtime.openOptionsPage()}>Use detailed setup instead</button></div>}
      <div className="facts"><div><span className="dot" /><p><strong>{settings.autoAnalyze ? `${settings.attentionMode[0]?.toUpperCase()}${settings.attentionMode.slice(1)} mode` : 'Ready on click'}</strong><small>{settings.autoAnalyze ? settings.siteAccess.mode.replace('-', ' ') : 'No setup or model download'}</small></p></div><div><span>◇</span><p><strong>{settings.providerSettings[settings.activeProvider].enabled ? settings.providerSettings[settings.activeProvider].model : 'Private local analysis'}</strong><small>{usage?.calls ?? 0} cloud calls today</small></p></div></div>
      <footer><button onClick={() => chrome.runtime.openOptionsPage()}>Profile & settings</button><span>Memory stays local</span></footer>
    </main>
  );
}

createRoot(document.getElementById('root')!).render(<App />);
