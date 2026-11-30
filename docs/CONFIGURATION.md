# Configuration examples

## Private local default

```json
{
  "activeProvider": "ollama",
  "autoAnalyze": false,
  "relevanceThreshold": 28,
  "siteAccess": {
    "mode": "manual",
    "allowedHosts": [],
    "blockedHosts": ["mail.example", "bank.example"],
    "redactSensitiveData": true
  }
}
```

## Passive research allow-list

```json
{
  "activeProvider": "ollama",
  "autoAnalyze": true,
  "relevanceThreshold": 35,
  "siteAccess": {
    "mode": "allow-list",
    "allowedHosts": ["arxiv.org", "*.nature.com", "*.acm.org"],
    "blockedHosts": [],
    "redactSensitiveData": true
  }
}
```

## Cost-capped cloud reasoning

Choose a cloud provider in the extension UI, leave **Remember this key** off, and configure:

- relevance threshold: `40` or higher;
- daily cloud calls: `10`;
- maximum source characters: `12000`;
- automatic site mode: **Allowed sites**.

Keys are intentionally omitted from exportable configuration.
