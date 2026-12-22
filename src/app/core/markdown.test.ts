import { marked } from 'marked';
import { describe, expect, it } from 'vitest';
import {
  BATTLEPLAN_MARKED_OPTIONS,
  extractQuadrantChartOnly,
  MARKDOWN_SYNTAX_FEATURES,
  prepareMarkdown,
  repairSequenceDiagramLines,
} from './markdown';

function renderPrepared(source: string): string {
  return marked.parse(prepareMarkdown(source), { ...BATTLEPLAN_MARKED_OPTIONS }) as string;
}

describe('prepareMarkdown', () => {
  it('documents GFM feature coverage categories', () => {
    expect(MARKDOWN_SYNTAX_FEATURES.length).toBeGreaterThanOrEqual(18);
    expect(MARKDOWN_SYNTAX_FEATURES).toContain('table');
    expect(MARKDOWN_SYNTAX_FEATURES).toContain('task_list');
  });

  it('does not wrap sequence-diagram prose after an unfenced quadrantChart', () => {
    const source = [
      'quadrantChart',
      'title Release',
      'x-axis Low --> High',
      'y-axis Few --> Many',
      'semver on cursor branch',
      'BumpAgent->>GitHub: push version bump',
    ].join('\n');
    const prepared = prepareMarkdown(source);
    const mermaidBody = prepared.match(/```mermaid\n([\s\S]*?)```/)?.[1] ?? '';
    expect(mermaidBody).toContain('x-axis Low --> High');
    expect(mermaidBody).not.toContain('BumpAgent->>');
    expect(prepared).toContain('semver on cursor branch');
    expect(prepared).toContain('BumpAgent->>GitHub: push version bump');
  });

  it('repairs soft-wrapped sequence diagram participant aliases', () => {
    const broken = [
      'sequenceDiagram',
      'participant BumpAgent as bump semver on cursor',
      'branch',
      'Battleplan->>BumpAgent: start',
    ].join('\n');
    const fixed = repairSequenceDiagramLines(broken);
    expect(fixed).toContain('participant BumpAgent as bump semver on cursor branch');
    expect(extractQuadrantChartOnly('quadrantChart\nx-axis A --> B')).toBe('quadrantChart\nx-axis A --> B');
  });

  it('turns an unfenced quadrantChart into a mermaid block', () => {
    const source = [
      '# Landscape',
      '',
      'quadrantChart',
      'title Competitive positioning',
      'x-axis Low --> High',
      'y-axis Free --> Paid',
      'quadrant-1 Premium',
      '',
      'Done.',
    ].join('\n');
    const prepared = prepareMarkdown(source);
    expect(prepared).toContain('```mermaid');
    expect(prepared).toContain('quadrantChart');
    expect(prepared).toContain('Done.');
  });

  it('leaves unrelated fenced code blocks unchanged', () => {
    const source = '```js\nconst ok = true;\n```\n\nAfter.';
    expect(prepareMarkdown(source)).toBe(source);
  });

  it('keeps markdown tables intact for the renderer', () => {
    const source = ['| Event | What happened |', '| --- | --- |', '| Surfshark | Acquired Optery |'].join('\n');
    expect(prepareMarkdown(source)).toBe(source);
    expect(renderPrepared(source)).toContain('<table>');
  });

  it('preserves CommonMark hard line breaks (two trailing spaces)', () => {
    const source = 'Line one  \nLine two';
    expect(prepareMarkdown(source)).toBe(source);
    expect(renderPrepared(source)).toMatch(/Line one<br>\s*Line two/);
  });

  it('parses GFM constructs after preparation', () => {
    const samples: Array<{ feature: string; source: string; htmlPattern: RegExp }> = [
      { feature: 'atx_headings', source: '# Title', htmlPattern: /<h1[^>]*>Title<\/h1>/ },
      { feature: 'emphasis', source: '*em*', htmlPattern: /<em>em<\/em>/ },
      { feature: 'strong', source: '**bold**', htmlPattern: /<strong>bold<\/strong>/ },
      { feature: 'strikethrough', source: '~~gone~~', htmlPattern: /<(del|s)>gone<\/(del|s)>/ },
      { feature: 'link_inline', source: '[x](https://example.test)', htmlPattern: /<a[^>]+href="https:\/\/example\.test"/ },
      { feature: 'images', source: '![alt](https://example.test/a.png)', htmlPattern: /<img[^>]+alt="alt"/ },
      { feature: 'block_quote', source: '> quote', htmlPattern: /<blockquote>\s*<p>quote<\/p>/ },
      { feature: 'unordered_list', source: '- one\n- two', htmlPattern: /<ul>[\s\S]*<li>one<\/li>/ },
      { feature: 'ordered_list', source: '1. first\n2. second', htmlPattern: /<ol>[\s\S]*<li>first<\/li>/ },
      { feature: 'task_list', source: '- [ ] todo\n- [x] done', htmlPattern: /<input[^>]+type="checkbox"/ },
      { feature: 'fenced_code', source: '```js\nconst x = 1;\n```', htmlPattern: /<code[^>]*>[\s\S]*const x = 1/ },
      { feature: 'code_span', source: 'Use `code` here', htmlPattern: /<code>code<\/code>/ },
      { feature: 'horizontal_rule', source: '---', htmlPattern: /<hr\b/ },
      {
        feature: 'autolink',
        source: 'See https://example.test/path',
        htmlPattern: /<a[^>]+href="https:\/\/example\.test\/path"/,
      },
    ];
    for (const sample of samples) {
      expect(renderPrepared(sample.source), sample.feature).toMatch(sample.htmlPattern);
    }
  });

  it('parses setext headings and indented code blocks', () => {
    const setext = 'Heading\n=======\n\nBody';
    expect(renderPrepared(setext)).toMatch(/<h1[^>]*>Heading<\/h1>/);
    const indented = '    const y = 2;\n';
    expect(renderPrepared(indented)).toMatch(/<pre>[\s\S]*const y = 2/);
  });
});