import { Pipe, PipeTransform } from '@angular/core';

/** Marked options aligned with CommonMark + GitHub Flavored Markdown (tables, tasks, strikethrough). */
export const BATTLEPLAN_MARKED_OPTIONS = {
  gfm: true,
  breaks: true,
} as const;

/**
 * Constructs {@link prepareMarkdown} is designed to preserve — mirrors GFM on top of CommonMark.
 * Used by unit tests to assert preprocessor output still parses for each category.
 */
export const MARKDOWN_SYNTAX_FEATURES = [
  'atx_headings',
  'setext_headings',
  'paragraphs',
  'hard_line_breaks',
  'emphasis',
  'strong',
  'strikethrough',
  'link_reference',
  'link_inline',
  'images',
  'autolink',
  'block_quote',
  'ordered_list',
  'unordered_list',
  'task_list',
  'fenced_code',
  'indented_code',
  'code_span',
  'table',
  'horizontal_rule',
  'html_inline',
] as const;

export type MarkdownSyntaxFeature = (typeof MARKDOWN_SYNTAX_FEATURES)[number];

export function isMarkdownPath(path: string): boolean {
  return /\.(md|markdown|mdx)$/i.test(path);
}

const FENCED_BLOCK_RE = /```[^\n`]*\n[\s\S]*?```/g;
const QUADRANT_CHART_RE = /\bquadrantChart\b/;
const UNFENCED_QUADRANT_RE = /(^|\n)(quadrantChart\b[\s\S]*?)(?=\n{2,}[^\s]|\n#|\s*$)/g;
const SEQUENCE_DIAGRAM_RE = /^\s*sequenceDiagram\b/i;
const SEQUENCE_LINE_START_RE = /^\s*(?:sequenceDiagram|participant|actor|autonumber|loop|alt|opt|par|and|else|end|rect|critical|break|note|activate|deactivate|%%|[\w-]+->>|[\w-]+-->>)/i;
const QUADRANT_DIRECTIVE_RE = /^\s*(quadrantChart|title\b|x-axis\b|y-axis\b|quadrant-\d)/i;
const QUADRANT_POINT_RE = /^\s*"[^"]+"/;
const SEQUENCE_ARROW_IN_LINE_RE = /\S->>\S/;

function normalizeMarkdownInput(value: string): string {
  return value
    .replace(/^\uFEFF/, '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n')
    .map((line) => {
      // CommonMark hard line break: two or more spaces before end of line.
      if (/ {2,}$/.test(line)) return line;
      return line.replace(/[ \t]+$/, '');
    })
    .join('\n')
    .replace(/\n{4,}/g, '\n\n\n');
}

/** Keep only quadrant-chart lines; stop before prose or sequence-diagram syntax. */
export function extractQuadrantChartOnly(body: string): string | null {
  const lines = body.trim().split('\n');
  const out: string[] = [];
  for (const line of lines) {
    const trimmed = line.trim();
    if (out.length === 0) {
      if (!trimmed.startsWith('quadrantChart')) return null;
      out.push(line);
      continue;
    }
    if (!trimmed) break;
    if (SEQUENCE_DIAGRAM_RE.test(trimmed) || SEQUENCE_ARROW_IN_LINE_RE.test(trimmed)) break;
    if (
      QUADRANT_DIRECTIVE_RE.test(trimmed)
      || QUADRANT_POINT_RE.test(trimmed)
      || /^\s*[\w-]+\s*:\s*\[[\d.,\s]+\]/.test(trimmed)
    ) {
      out.push(line);
      continue;
    }
    break;
  }
  return out.length > 0 ? out.join('\n').trim() : null;
}

/** Join soft-wrapped sequence-diagram lines (common in agent plans). */
export function repairSequenceDiagramLines(body: string): string {
  if (!SEQUENCE_DIAGRAM_RE.test(body)) return body;
  const lines = body.split('\n');
  const out: string[] = [];
  for (const line of lines) {
    const trimmed = line.trim();
    if (out.length === 0) {
      out.push(line);
      continue;
    }
    const prev = out[out.length - 1] ?? '';
    const prevTrim = prev.trim();
    if (
      /^participant\b/i.test(prevTrim)
      && !SEQUENCE_LINE_START_RE.test(trimmed)
      && !SEQUENCE_ARROW_IN_LINE_RE.test(trimmed)
    ) {
      out[out.length - 1] = `${prevTrim} ${trimmed}`;
      continue;
    }
    if (/->>|-->>/.test(prevTrim) && !/->>.*:|-->>.*:/.test(prevTrim)) {
      out[out.length - 1] = `${prevTrim} ${trimmed}`;
      continue;
    }
    const prevLooksComplete = SEQUENCE_LINE_START_RE.test(prevTrim)
      && (!/->>|-->>/.test(prevTrim) || /->>.*:|-->>.*:/.test(prevTrim) || /^note\b/i.test(prevTrim));
    if (prevLooksComplete || SEQUENCE_LINE_START_RE.test(trimmed)) {
      out.push(line);
    } else {
      out[out.length - 1] = `${prevTrim} ${trimmed}`;
    }
  }
  return out.join('\n');
}

function normalizeMermaidFenceBody(body: string): string {
  const trimmed = body.trim();
  if (SEQUENCE_DIAGRAM_RE.test(trimmed)) {
    return repairSequenceDiagramLines(trimmed);
  }
  if (QUADRANT_CHART_RE.test(trimmed)) {
    return extractQuadrantChartOnly(trimmed) ?? trimmed;
  }
  return trimmed;
}

function wrapQuadrantChartInMermaidFence(language: string, body: string, original: string): string {
  const lang = language.trim().toLowerCase();
  if (lang === 'mermaid') {
    const normalized = normalizeMermaidFenceBody(body);
    if (normalized === body.trim()) return original;
    return `\`\`\`mermaid\n${normalized}\n\`\`\``;
  }
  if (!QUADRANT_CHART_RE.test(body)) return original;
  const chart = extractQuadrantChartOnly(body);
  if (!chart) return original;
  return `\`\`\`mermaid\n${chart}\n\`\`\``;
}

function wrapUnfencedQuadrantCharts(segment: string): string {
  return segment.replace(UNFENCED_QUADRANT_RE, (match, lead: string, body: string) => {
    if (match.includes('```')) return match;
    const chart = extractQuadrantChartOnly(body);
    if (!chart) return match;
    const start = body.indexOf(chart);
    const rest = start >= 0 ? body.slice(start + chart.length).trimStart() : '';
    const wrapped = `${lead}\`\`\`mermaid\n${chart}\n\`\`\`\n`;
    return rest ? `${wrapped}${rest}` : wrapped;
  });
}

/** Apply transforms only outside ``` fenced code blocks (inline spans and indented code stay intact). */
function mapOutsideFencedBlocks(markdown: string, mapSegment: (segment: string) => string): string {
  const parts: string[] = [];
  let lastIndex = 0;
  FENCED_BLOCK_RE.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = FENCED_BLOCK_RE.exec(markdown)) !== null) {
    if (match.index > lastIndex) {
      parts.push(mapSegment(markdown.slice(lastIndex, match.index)));
    }
    parts.push(match[0]);
    lastIndex = match.index + match[0].length;
  }
  if (lastIndex < markdown.length) {
    parts.push(mapSegment(markdown.slice(lastIndex)));
  }
  return parts.join('');
}

/**
 * Normalize agent/Cursor markdown before ngx-markdown (Marked GFM).
 * Does not parse HTML; avoids mutating fenced code, preserves hard line breaks.
 */
export function prepareMarkdown(value: string): string {
  const normalized = normalizeMarkdownInput(value);
  const fenced = normalized.replace(FENCED_BLOCK_RE, (block, _offset, _input) => {
    const inner = block.match(/^```([^\n`]*)\n([\s\S]*?)```$/);
    if (!inner) return block;
    return wrapQuadrantChartInMermaidFence(inner[1], inner[2], block);
  });
  return mapOutsideFencedBlocks(fenced, wrapUnfencedQuadrantCharts);
}

@Pipe({ name: 'planMarkdown', standalone: true })
export class PlanMarkdownPipe implements PipeTransform {
  transform(value: string | undefined): string {
    return prepareMarkdown(value ?? '');
  }
}