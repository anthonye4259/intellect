export type PageType =
  | 'article'
  | 'job'
  | 'research'
  | 'company'
  | 'social'
  | 'document'
  | 'generic';

export type PassageKind = 'text' | 'social-post' | 'image-caption' | 'video-caption';

export interface ExtractedPassage {
  id: string;
  text: string;
  selector: string;
  tagName: string;
  heading?: string;
  position: number;
  kind?: PassageKind;
  containerSelector?: string;
  author?: string;
  authorUrl?: string;
  permalink?: string;
  publishedAt?: string;
}

export interface ExtractedPageContext {
  url: string;
  title: string;
  description: string;
  siteName: string;
  pageType: PageType;
  language: string;
  headings: string[];
  passages: ExtractedPassage[];
  author?: string;
  authorUrl?: string;
  selectedText?: string;
  extractedAt: string;
}

export interface JargonCandidate {
  text: string;
  score: number;
  reasons: string[];
}

const JARGON_PATTERNS = /(?:ability|ality|asymptot|backprop|bandwidth|causal|concurren|counterfactual|cryptograph|differentiab|econometr|embedding|epigenet|heterogen|immuno|inference|interoperab|latency|metabol|multimod|normaliz|observabil|ontology|orchestrat|phenotyp|probabil|protocol|quantum|regression|regulariz|scalab|spectroscop|stochast|telemetr|throughput|tokeniz|transformer|vectoriz)/i;

/**
 * Finds one likely jargon-heavy sentence without sending page content anywhere.
 * This is intentionally conservative: it is an affordance for plain-English
 * help, not a claim that ordinary prose is difficult.
 */
export function detectComplexJargon(text: string): JargonCandidate | undefined {
  const sentences = text
    .replace(/\s+/g, ' ')
    .split(/(?<=[.!?])\s+/)
    .map((sentence) => sentence.trim())
    .filter((sentence) => sentence.length >= 80 && sentence.length <= 1_000);
  let best: JargonCandidate | undefined;
  for (const sentence of sentences) {
    const words = sentence.match(/[\p{L}][\p{L}'’-]*/gu) ?? [];
    if (words.length < 12) continue;
    const longWords = words.filter((word) => word.length >= 11).length;
    const jargonWords = words.filter((word) => JARGON_PATTERNS.test(word)).length;
    const acronyms = sentence.match(/\b[A-Z][A-Z0-9-]{2,}\b/g)?.length ?? 0;
    const parenthetical = /\([^)]{4,}\)/.test(sentence) ? 1 : 0;
    const reasons: string[] = [];
    if (jargonWords >= 2) reasons.push('specialized terms');
    if (acronyms > 0) reasons.push('acronyms');
    if (longWords >= 3) reasons.push('dense wording');
    if (parenthetical > 0) reasons.push('technical detail');
    const score = (jargonWords * 2) + (acronyms * 2) + Math.min(longWords, 3) + parenthetical;
    if (score < 6 || reasons.length === 0 || (jargonWords < 2 && acronyms === 0)) continue;
    if (!best || score > best.score) {
      best = { text: sentence, score, reasons };
    }
  }
  return best;
}

const CONTENT_SELECTORS = [
  'article p',
  'main p',
  '[role="main"] p',
  'article li',
  'main li',
  'section p',
  'p',
  'h1',
  'h2',
  'h3',
];

const EXCLUDED_ANCESTORS = [
  'nav',
  'footer',
  'header',
  'aside',
  '[role="navigation"]',
  '[role="banner"]',
  '[aria-hidden="true"]',
  '[data-intellect-root]',
];

interface SocialAdapter {
  hosts: RegExp;
  containers: string[];
  text: string[];
  author: string[];
  permalink: string[];
}

const SOCIAL_ADAPTERS: SocialAdapter[] = [
  {
    hosts: /(^|\.)((twitter|x)\.com)$/i,
    containers: ['article[data-testid="tweet"]'],
    text: ['[data-testid="tweetText"]'],
    author: ['[data-testid="User-Name"]', '[data-testid="User-Name"] a[href]'],
    permalink: ['a[href*="/status/"]'],
  },
  {
    hosts: /(^|\.)linkedin\.com$/i,
    containers: ['.feed-shared-update-v2', '[data-urn*="activity"]', 'main article'],
    text: ['.update-components-text', '.feed-shared-inline-show-more-text', '[data-test-id="main-feed-activity-card"]'],
    author: ['.update-components-actor__name', '.update-components-actor__title', 'a[href*="/in/"]', 'a[href*="/company/"]'],
    permalink: ['a[href*="/feed/update/"]', 'a[href*="/posts/"]'],
  },
  {
    hosts: /(^|\.)reddit\.com$/i,
    containers: ['shreddit-post', '[data-testid="post-container"]', 'main article'],
    text: ['[slot="text-body"]', '[data-post-click-location="text-body"]', '[data-testid="post-content"]', 'h1', 'h2'],
    author: ['[slot="authorName"]', 'a[href^="/user/"]'],
    permalink: ['a[slot="full-post-link"]', 'a[href*="/comments/"]'],
  },
  {
    hosts: /(^|\.)instagram\.com$/i,
    containers: ['main article'],
    text: ['h1', 'span[dir="auto"]'],
    author: ['header a[role="link"]', 'a[href^="/"]'],
    permalink: ['a[href^="/p/"]', 'a[href^="/reel/"]'],
  },
  {
    hosts: /(^|\.)tiktok\.com$/i,
    containers: ['[data-e2e="recommend-list-item-container"]', '[data-e2e="search-card-container"]', 'main article'],
    text: ['[data-e2e="browse-video-desc"]', '[data-e2e="video-desc"]', '[data-e2e="search-card-desc"]'],
    author: ['[data-e2e="browse-username"]', '[data-e2e="video-author-uniqueid"]'],
    permalink: ['a[href*="/video/"]'],
  },
  {
    hosts: /(^|\.)threads\.(net|com)$/i,
    containers: ['[data-pressable-container="true"]', 'main article'],
    text: ['[dir="auto"]'],
    author: ['a[href^="/@"]'],
    permalink: ['a[href*="/post/"]'],
  },
];

function normalizeText(value: string | null | undefined): string {
  return (value ?? '').replace(/\s+/g, ' ').trim();
}

function stableHash(value: string): string {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36);
}

function socialAdapterForUrl(url: string): SocialAdapter | undefined {
  try {
    const hostname = new URL(url).hostname;
    return SOCIAL_ADAPTERS.find((adapter) => adapter.hosts.test(hostname));
  } catch {
    return undefined;
  }
}

export function isSocialFeedUrl(url: string): boolean {
  return Boolean(socialAdapterForUrl(url));
}

export function getSocialPostSelectors(url: string): string[] {
  return socialAdapterForUrl(url)?.containers ?? [];
}

function meta(document: Document, ...selectors: string[]): string {
  for (const selector of selectors) {
    const value = document.querySelector<HTMLMetaElement>(selector)?.content;
    if (value) return normalizeText(value);
  }
  return '';
}

function cssEscape(value: string): string {
  if (typeof CSS !== 'undefined' && typeof CSS.escape === 'function') return CSS.escape(value);
  return value.replace(/[^a-zA-Z0-9_-]/g, (character) => `\\${character}`);
}

export function createElementSelector(element: Element): string {
  if (element.id) return `#${cssEscape(element.id)}`;

  const path: string[] = [];
  let current: Element | null = element;
  while (current && current.tagName.toLowerCase() !== 'html' && path.length < 6) {
    const tag = current.tagName.toLowerCase();
    const parent: Element | null = current.parentElement;
    if (!parent) {
      path.unshift(tag);
      break;
    }
    const siblings = [...parent.children].filter((sibling) => sibling.tagName === current?.tagName);
    const suffix = siblings.length > 1 ? `:nth-of-type(${siblings.indexOf(current) + 1})` : '';
    path.unshift(`${tag}${suffix}`);
    current = parent;
  }
  return path.join(' > ');
}

export function detectPageType(document: Document, url: string): PageType {
  const lowerUrl = url.toLowerCase();
  const title = normalizeText(document.title).toLowerCase();
  const type = meta(document, 'meta[property="og:type"]', 'meta[name="type"]').toLowerCase();
  const bodySample = normalizeText(document.body?.innerText).slice(0, 5000).toLowerCase();

  if (
    /\.pdf(?:$|[?#])/.test(lowerUrl) ||
    /[?&](?:file|url)=[^&]*\.pdf(?:&|$)/.test(lowerUrl) ||
    type.includes('document') ||
    Boolean(document.querySelector('.textLayer, .text-layer, embed[type="application/pdf"]'))
  ) {
    return 'document';
  }

  if (
    /\/jobs?\b|\/careers?\b|greenhouse\.io|lever\.co/.test(lowerUrl) ||
    /\b(apply now|job description|qualifications|salary range)\b/.test(`${title} ${bodySample}`)
  ) {
    return 'job';
  }
  if (
    /arxiv\.org|doi\.org|pubmed/.test(lowerUrl) ||
    /\b(abstract|methodology|references|research paper)\b/.test(`${title} ${bodySample}`)
  ) {
    return 'research';
  }
  if (isSocialFeedUrl(url) || /mastodon/.test(lowerUrl)) return 'social';
  if (type.includes('article') || document.querySelector('article')) return 'article';
  if (
    /\b(pricing|customers|about us|our company|product|solutions)\b/.test(bodySample) &&
    document.querySelector('main')
  ) {
    return 'company';
  }
  return 'generic';
}

function firstText(container: Element, selectors: string[]): { element: HTMLElement; text: string } | undefined {
  for (const selector of selectors) {
    const candidates = [...container.querySelectorAll<HTMLElement>(selector)];
    const candidate = candidates
      .map((element) => ({ element, text: normalizeText(element.innerText || element.textContent) }))
      .filter(({ text }) => text.length >= 8)
      .sort((left, right) => right.text.length - left.text.length)[0];
    if (candidate) return candidate;
  }
  const fallback = container as HTMLElement;
  const text = normalizeText(fallback.innerText || fallback.textContent);
  return text.length >= 8 ? { element: fallback, text } : undefined;
}

function firstAttribute(container: Element, selectors: string[], attribute: string): string {
  for (const selector of selectors) {
    const element = container.querySelector<HTMLElement>(selector);
    const value = attribute === 'text'
      ? normalizeText(element?.innerText || element?.textContent)
      : element?.getAttribute(attribute) ?? '';
    if (value) return value;
  }
  return '';
}

function nearViewport(element: Element): boolean {
  const rect = element.getBoundingClientRect();
  // JSDOM and some prerendered documents report an all-zero rectangle.
  if (rect.top === 0 && rect.bottom === 0 && rect.height === 0) return true;
  const height = globalThis.innerHeight || 900;
  return rect.bottom >= -height && rect.top <= height * 2.5;
}

function extractSocialPassages(
  document: Document,
  url: string,
  maxPassages: number,
  maxCharacters: number,
): ExtractedPassage[] {
  const adapter = socialAdapterForUrl(url);
  if (!adapter) return [];
  const containers = [...document.querySelectorAll<HTMLElement>(adapter.containers.join(','))]
    .filter((container, index, all) => nearViewport(container) && !all.some(
      (candidate, candidateIndex) => candidateIndex < index && candidate.contains(container),
    ));
  const passages: ExtractedPassage[] = [];
    const seen = new Set<string>();
  let characters = 0;

  for (const container of containers) {
    const extracted = firstText(container, adapter.text);
    if (!extracted) continue;
    const text = extracted.text.slice(0, 4_000);
    const href = firstAttribute(container, adapter.permalink, 'href');
    let permalink = '';
    try {
      permalink = href ? new URL(href, url).toString() : '';
    } catch {
      permalink = href;
    }
    const fingerprint = `${permalink}|${text.toLowerCase().slice(0, 800)}`;
    if (seen.has(fingerprint) || characters + text.length > maxCharacters) continue;
    seen.add(fingerprint);
    const author = firstAttribute(container, adapter.author, 'text');
    const authorHref = firstAttribute(container, adapter.author, 'href');
    let authorUrl = '';
    try {
      authorUrl = authorHref ? new URL(authorHref, url).toString() : '';
    } catch {
      authorUrl = '';
    }
    const time = container.querySelector<HTMLTimeElement>('time[datetime]')?.dateTime ?? '';
    passages.push({
      id: `social-${stableHash(fingerprint)}`,
      text,
      selector: createElementSelector(extracted.element),
      containerSelector: createElementSelector(container),
      tagName: extracted.element.tagName.toLowerCase(),
      kind: /video|reel/i.test(permalink) ? 'video-caption' : 'social-post',
      ...(author ? { author } : {}),
      ...(authorUrl ? { authorUrl } : {}),
      ...(permalink ? { permalink } : {}),
      ...(time ? { publishedAt: time } : {}),
      ...(author ? { heading: author } : {}),
      position: passages.length,
    });
    characters += text.length;
    if (passages.length >= maxPassages) break;
  }
  return passages;
}

function chunkText(value: string, maximum = 1400): string[] {
  const words = normalizeText(value).split(' ').filter(Boolean);
  const chunks: string[] = [];
  let current = '';
  for (const word of words) {
    if (current && current.length + word.length + 1 > maximum) {
      chunks.push(current);
      current = word;
    } else {
      current = current ? `${current} ${word}` : word;
    }
  }
  if (current) chunks.push(current);
  return chunks;
}

function extractPdfTextLayerPassages(
  document: Document,
  maxPassages: number,
  maxCharacters: number,
): ExtractedPassage[] {
  const layers = [
    ...document.querySelectorAll<HTMLElement>(
      '.textLayer, .text-layer, [data-testid="pdf-text-layer"], [aria-label^="Page "] .textLayer',
    ),
  ].filter((layer, index, all) => !all.some((candidate, candidateIndex) => candidateIndex < index && candidate.contains(layer)));
  if (layers.length === 0) return [];

  const passages: ExtractedPassage[] = [];
  let characters = 0;
  for (const [pageIndex, layer] of layers.entries()) {
    const text = normalizeText(
      [...layer.querySelectorAll('span')].map((span) => span.textContent).join(' ') || layer.textContent,
    );
    for (const chunk of chunkText(text)) {
      if (chunk.length < 35 || characters + chunk.length > maxCharacters) continue;
      passages.push({
        id: `pdf-page-${pageIndex + 1}-passage-${passages.length + 1}`,
        text: chunk,
        selector: createElementSelector(layer),
        tagName: 'pdf-text-layer',
        heading: `Page ${pageIndex + 1}`,
        position: passages.length,
      });
      characters += chunk.length;
      if (passages.length >= maxPassages) return passages;
    }
  }
  return passages;
}

function isUsefulElement(element: HTMLElement): boolean {
  if (EXCLUDED_ANCESTORS.some((selector) => element.closest(selector))) return false;
  const style = globalThis.getComputedStyle?.(element);
  if (style?.display === 'none' || style?.visibility === 'hidden') return false;
  const text = normalizeText(element.innerText || element.textContent);
  if (text.length < 35 || text.length > 1800) return false;
  const linkText = [...element.querySelectorAll('a')].reduce(
    (length, link) => length + normalizeText(link.textContent).length,
    0,
  );
  return linkText / text.length < 0.72;
}

function nearestHeading(element: Element): string | undefined {
  let sibling = element.previousElementSibling;
  while (sibling) {
    if (/^H[1-4]$/.test(sibling.tagName)) return normalizeText(sibling.textContent);
    sibling = sibling.previousElementSibling;
  }
  const section = element.closest('section, article');
  const heading = section?.querySelector('h1, h2, h3, h4');
  const text = normalizeText(heading?.textContent);
  return text || undefined;
}

function socialProfileIdentity(document: Document, url: string): { author?: string; authorUrl?: string } {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return {};
  }
  const host = parsed.hostname.toLowerCase();
  const path = parsed.pathname.replace(/\/+$/, '');
  const isProfile = (
    (host === 'linkedin.com' || host.endsWith('.linkedin.com')) && /^\/(?:in|company)\/[^/]+/i.test(path)
  ) || (
    (host === 'x.com' || host === 'twitter.com' || host.endsWith('.x.com') || host.endsWith('.twitter.com')) &&
    /^\/[^/]+$/i.test(path) && !/^(?:home|explore|search|notifications|messages|i)$/i.test(path.slice(1))
  ) || (
    host === 'reddit.com' || host.endsWith('.reddit.com')
  ) && /^\/user\/[^/]+/i.test(path) || (
    host === 'instagram.com' || host.endsWith('.instagram.com')
  ) && /^\/[^/]+$/i.test(path) && !/^(?:explore|accounts|direct|reels|about)$/i.test(path.slice(1)) || (
    host === 'tiktok.com' || host.endsWith('.tiktok.com')
  ) && /^\/@[^/]+/i.test(path) || (
    host === 'threads.net' || host === 'threads.com' || host.endsWith('.threads.net') || host.endsWith('.threads.com')
  ) && /^\/@[^/]+/i.test(path);
  if (!isProfile) return {};

  const selectors = host.includes('linkedin')
    ? ['main h1', 'h1']
    : host.includes('reddit')
      ? ['main h1', 'h1']
      : host.includes('instagram')
        ? ['header h1', 'header h2', 'main h1', 'main h2', 'h1']
        : ['[data-testid="UserName"]', 'main h1', 'h1'];
  let author = '';
  for (const selector of selectors) {
    const candidate = document.querySelector<HTMLElement>(selector);
    const value = normalizeText(candidate?.innerText || candidate?.textContent);
    if (value.length >= 2) {
      // X's profile heading often includes the handle; the display name is
      // the explicit person identity we want to carry into grounding.
      author = value.split(/\s+@/)[0]?.trim() ?? value;
      if (author.length >= 2) break;
    }
  }
  return author ? { author, authorUrl: parsed.toString() } : {};
}

export function extractPageContext(
  document: Document,
  url: string,
  options: { maxPassages?: number; maxCharacters?: number } = {},
): ExtractedPageContext {
  const maxPassages = options.maxPassages ?? 80;
  const maxCharacters = options.maxCharacters ?? 40_000;
  const pageType = detectPageType(document, url);
  const elements = [...document.querySelectorAll<HTMLElement>(CONTENT_SELECTORS.join(','))];
  const seen = new Set<string>();
  const passages: ExtractedPassage[] = [];
  let totalCharacters = 0;

  const pdfPassages = extractPdfTextLayerPassages(document, maxPassages, maxCharacters);
  const socialPassages = pageType === 'social'
    ? extractSocialPassages(document, url, maxPassages, maxCharacters)
    : [];
  for (const element of pdfPassages.length > 0 || socialPassages.length > 0 ? [] : elements) {
    if (!isUsefulElement(element)) continue;
    const text = normalizeText(element.innerText || element.textContent);
    const fingerprint = text.toLowerCase().slice(0, 240);
    if (seen.has(fingerprint)) continue;
    if (totalCharacters + text.length > maxCharacters) break;
    seen.add(fingerprint);
    const heading = nearestHeading(element);
    passages.push({
      id: `passage-${passages.length + 1}`,
      text,
      selector: createElementSelector(element),
      tagName: element.tagName.toLowerCase(),
      ...(heading ? { heading } : {}),
      position: passages.length,
    });
    totalCharacters += text.length;
    if (passages.length >= maxPassages) break;
  }

  if (pdfPassages.length > 0) passages.push(...pdfPassages);
  if (socialPassages.length > 0) passages.push(...socialPassages);

  const selectedText = normalizeText(document.getSelection?.()?.toString());
  const authorElement = document.querySelector<HTMLElement>('a[rel="author"], [itemprop="author"], [class*="byline"]');
  const pageAuthor = meta(
    document,
    'meta[name="author"]',
    'meta[property="article:author"]',
    'meta[name="byl"]',
  ) || normalizeText(authorElement?.innerText || authorElement?.textContent) || socialProfileIdentity(document, url).author;
  let pageAuthorUrl = '';
  try {
    pageAuthorUrl = authorElement?.getAttribute('href')
      ? new URL(authorElement.getAttribute('href') ?? '', url).toString()
      : '';
  } catch {
    pageAuthorUrl = '';
  }
  if (!pageAuthorUrl) pageAuthorUrl = socialProfileIdentity(document, url).authorUrl ?? '';
  return {
    url,
    title: normalizeText(document.title || document.querySelector('h1')?.textContent),
    description: meta(
      document,
      'meta[name="description"]',
      'meta[property="og:description"]',
      'meta[name="twitter:description"]',
    ),
    siteName: meta(document, 'meta[property="og:site_name"]') || new URL(url).hostname,
    pageType,
    language: document.documentElement.lang || 'und',
    headings: [...document.querySelectorAll('h1, h2, h3')]
      .map((heading) => normalizeText(heading.textContent))
      .filter(Boolean)
      .slice(0, 30),
    passages,
    ...(pageAuthor ? { author: pageAuthor } : {}),
    ...(pageAuthorUrl ? { authorUrl: pageAuthorUrl } : {}),
    ...(selectedText ? { selectedText } : {}),
    extractedAt: new Date().toISOString(),
  };
}
