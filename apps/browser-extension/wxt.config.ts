import { defineConfig } from 'wxt';

export default defineConfig({
  modules: ['@wxt-dev/module-react'],
  srcDir: '.',
  hooks: {
    'build:manifestGenerated': (_wxt, manifest) => {
      if (_wxt.config.browser === 'firefox') {
        manifest.browser_specific_settings = {
          gecko: {
            id: 'intellect@anthonye4259.github.io',
            strict_min_version: '120.0',
            data_collection_permissions: {
              required: ['none'],
              optional: ['websiteContent'],
            },
          },
        };
      }
      // WXT adds runtime content-script matches to host_permissions. Intellect
      // deliberately grants page access at runtime, so keep those origins
      // optional and avoid a broad install-time warning.
      manifest.host_permissions = manifest.host_permissions?.filter(
        (permission: string) => permission !== '<all_urls>',
      );
      manifest.optional_host_permissions = ['http://*/*', 'https://*/*'];
    },
  },
  manifest: {
    name: 'Intellect — AI Productivity',
    short_name: 'Intellect',
    description: 'A private, local-first AI productivity assistant that highlights what matters and helps with the next step.',
    version: '0.9.12',
    minimum_chrome_version: '120',
    permissions: ['storage', 'contextMenus', 'activeTab', 'scripting'],
    optional_permissions: ['alarms', 'notifications'],
    optional_host_permissions: ['http://*/*', 'https://*/*'],
    icons: {
      16: 'icons/icon-16.png',
      32: 'icons/icon-32.png',
      48: 'icons/icon-48.png',
      128: 'icons/icon-128.png',
    },
    action: {
      default_title: 'Open Intellect',
      default_icon: {
        16: 'icons/icon-16.png',
        32: 'icons/icon-32.png',
      },
    },
    options_ui: {
      page: 'options.html',
      open_in_tab: true,
    },
    commands: {
      'toggle-assistant': {
        suggested_key: {
          default: 'Alt+Shift+I',
          mac: 'Command+Shift+I',
        },
        description: 'Open or close the AI productivity panel',
      },
      'analyze-tab': {
        suggested_key: {
          default: 'Alt+Shift+A',
          mac: 'Command+Shift+A',
        },
        description: 'Analyze the current browser tab with Intellect',
      },
    },
    incognito: 'not_allowed',
  },
});
