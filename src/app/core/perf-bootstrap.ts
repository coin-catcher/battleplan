import { installInteractionTracer, perfOverlayEnabled } from './interaction-tracer';
import { LONG_TASK_FAIL_MS, longTaskSeverity } from './perf-longtask-policy';

export function bootstrapPerfInstrumentation(): void {
  if (typeof window === 'undefined') return;
  const tracer = installInteractionTracer();
  if (typeof PerformanceObserver !== 'undefined') {
    try {
      const observer = new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          const severity = longTaskSeverity(entry.duration);
          if (severity === 'fail' && typeof console !== 'undefined') {
            console.warn('[battleplan perf] long task', entry.duration.toFixed(1), 'ms', `(>${LONG_TASK_FAIL_MS}ms)`);
          }
        }
      });
      observer.observe({ entryTypes: ['longtask'] });
    } catch {
      // longtask not supported in all environments
    }
  }
  if (perfOverlayEnabled()) {
    mountPerfOverlay(tracer);
  }
}

function mountPerfOverlay(tracer: ReturnType<typeof installInteractionTracer>): void {
  const panel = document.createElement('div');
  panel.setAttribute('data-testid', 'perf-overlay');
  panel.setAttribute('aria-live', 'polite');
  Object.assign(panel.style, {
    position: 'fixed',
    right: '8px',
    bottom: '8px',
    zIndex: '2147483647',
    maxWidth: '320px',
    maxHeight: '40vh',
    overflow: 'auto',
    padding: '8px 10px',
    font: '12px/1.4 monospace',
    background: 'rgba(10, 14, 22, 0.92)',
    color: '#9cdcff',
    border: '1px solid rgba(120, 180, 255, 0.45)',
    borderRadius: '6px',
    pointerEvents: 'none',
  });
  const title = document.createElement('div');
  title.textContent = 'Battleplan perf';
  title.style.fontWeight = '600';
  title.style.marginBottom = '6px';
  const list = document.createElement('pre');
  list.style.margin = '0';
  list.style.whiteSpace = 'pre-wrap';
  panel.append(title, list);
  document.body.append(panel);

  const render = (): void => {
    const rows = tracer.exportLog().entries.slice(-12).map((row) => {
      const ms = row.duration_ms ?? '…';
      return `${row.action_id}: ${ms}ms`;
    });
    list.textContent = rows.length ? rows.join('\n') : '(no actions yet)';
  };
  render();
  window.setInterval(render, 400);
}