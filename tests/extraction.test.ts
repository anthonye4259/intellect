import { detectComplexJargon, extractPageContext } from '@intellect/context-extraction';
import { describe, expect, it } from 'vitest';

describe('page extraction', () => {
  it('detects jargon-heavy sentences locally without flagging ordinary prose', () => {
    const candidate = detectComplexJargon('The platform uses vectorized embeddings and probabilistic inference to improve interoperability across distributed systems. This lets different tools work together more reliably.');
    expect(candidate?.text).toContain('vectorized embeddings');
    expect(candidate?.reasons).toContain('specialized terms');
    expect(detectComplexJargon('The team published a short update about the new office and its opening date.')).toBeUndefined();
  });

  it('extracts main content and recognizes job pages', () => {
    document.documentElement.innerHTML = `
      <head><title>Robotics Engineer</title><meta name="description" content="Join our autonomy team"></head>
      <body>
        <nav><p>This navigation sentence is deliberately long enough to look like content but should be excluded.</p></nav>
        <main><h1>Robotics Engineer</h1><p id="role">Build tactile manipulation systems with our research team. Qualifications include Python and ROS experience.</p></main>
      </body>`;

    const result = extractPageContext(document, 'https://company.example/jobs/robotics-engineer');
    expect(result.pageType).toBe('job');
    expect(result.passages.some((passage) => passage.text.includes('tactile manipulation'))).toBe(true);
    expect(result.passages.some((passage) => passage.text.includes('navigation sentence'))).toBe(false);
  });

  it('keeps explicit article author metadata and its verified link', () => {
    document.documentElement.innerHTML = `
      <head>
        <title>Warehouse automation research</title>
        <meta name="author" content="Alex Rivera">
      </head>
      <body>
        <main>
          <a rel="author" href="/authors/alex-rivera">Alex Rivera</a>
          <article><p>The study describes practical warehouse automation for logistics operators.</p></article>
        </main>
      </body>`;

    const result = extractPageContext(document, 'https://research.example/warehouse-automation');
    expect(result.author).toBe('Alex Rivera');
    expect(result.authorUrl).toBe('https://research.example/authors/alex-rivera');
  });

  it('carries an explicit LinkedIn profile heading into page identity', () => {
    document.documentElement.innerHTML = `
      <head><title>Alex Rivera | LinkedIn</title></head>
      <body>
        <main>
          <h1>Alex Rivera</h1>
          <p>Researcher building practical warehouse robotics systems for logistics teams.</p>
        </main>
      </body>`;

    const result = extractPageContext(document, 'https://www.linkedin.com/in/alex-rivera/');
    expect(result.author).toBe('Alex Rivera');
    expect(result.authorUrl).toBe('https://www.linkedin.com/in/alex-rivera/');
  });

  it('extracts visible PDF text layers as page passages', () => {
    document.documentElement.innerHTML = `
      <head><title>Robotics Research</title></head>
      <body>
        <div class="page" data-page-number="1">
          <div class="textLayer"><span>We present a tactile manipulation system </span><span>that improves warehouse robot learning with fewer demonstrations.</span></div>
        </div>
      </body>`;

    const result = extractPageContext(document, 'https://research.example/paper.pdf');
    expect(result.pageType).toBe('document');
    expect(result.passages[0]?.heading).toBe('Page 1');
    expect(result.passages[0]?.text).toContain('tactile manipulation');
  });

  it('extracts stable, highlightable passages from an X feed', () => {
    document.documentElement.innerHTML = `
      <head><title>Home / X</title></head>
      <body><main>
        <article data-testid="tweet">
          <div data-testid="User-Name">Riley Chen @riley</div>
          <div data-testid="tweetText">We raised funding to launch warehouse robotics tools for logistics teams this month.</div>
          <a href="/riley/status/123"><time datetime="2026-11-30T12:00:00Z">1h</time></a>
        </article>
      </main></body>`;

    const first = extractPageContext(document, 'https://x.com/home');
    const second = extractPageContext(document, 'https://x.com/home');
    expect(first.pageType).toBe('social');
    expect(first.passages).toHaveLength(1);
    expect(first.passages[0]?.kind).toBe('social-post');
    expect(first.passages[0]?.author).toContain('Riley Chen');
    expect(first.passages[0]?.authorUrl).toBeUndefined();
    expect(first.passages[0]?.permalink).toBe('https://x.com/riley/status/123');
    expect(first.passages[0]?.id).toBe(second.passages[0]?.id);
    expect(first.passages[0]?.selector).toContain('div');
  });
});
