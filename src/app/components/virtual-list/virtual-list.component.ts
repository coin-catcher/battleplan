import {
  Component,
  ContentChild,
  ElementRef,
  TemplateRef,
  input,
  signal,
  viewChild,
  afterNextRender,
} from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';

/** Fixed-row-height virtual list (H13) for large ledger surfaces. */
@Component({
  selector: 'app-virtual-list',
  standalone: true,
  imports: [NgTemplateOutlet],
  template: `
    <div class="virtual-list-viewport" #viewport (scroll)="onScroll()">
      <div class="virtual-list-spacer" [style.height.px]="totalHeight()"></div>
      <div class="virtual-list-window" [style.transform]="windowTransform()">
        @for (item of windowItems(); track trackKey()(item, $index)) {
          <div class="virtual-list-row" [style.height.px]="rowHeight()">
            @if (rowTemplate) {
              <ng-container *ngTemplateOutlet="rowTemplate; context: { $implicit: item, index: $index }" />
            }
          </div>
        }
      </div>
    </div>
  `,
  styles: `
    .virtual-list-viewport {
      position: relative;
      overflow: auto;
      min-height: 8rem;
      max-height: min(70vh, 640px);
      contain: strict;
    }
    .virtual-list-spacer {
      width: 1px;
      pointer-events: none;
    }
    .virtual-list-window {
      position: absolute;
      top: 0;
      left: 0;
      right: 0;
    }
    .virtual-list-row {
      box-sizing: border-box;
    }
  `,
})
export class VirtualListComponent<T> {
  readonly items = input.required<T[]>();
  readonly rowHeight = input(72);
  readonly trackKey = input<(item: T, index: number) => unknown>((_item, index) => index);
  @ContentChild('row', { read: TemplateRef }) rowTemplate?: TemplateRef<{ $implicit: T; index: number }>;

  private readonly viewport = viewChild<ElementRef<HTMLElement>>('viewport');
  readonly scrollTop = signal(0);
  readonly viewportHeight = signal(480);

  readonly totalHeight = () => this.items().length * this.rowHeight();

  readonly windowItems = () => {
    const items = this.items();
    const rowH = this.rowHeight();
    const top = this.scrollTop();
    const height = this.viewportHeight();
    const start = Math.max(0, Math.floor(top / rowH) - 2);
    const visibleCount = Math.ceil(height / rowH) + 4;
    const end = Math.min(items.length, start + visibleCount);
    return items.slice(start, end);
  };

  windowTransform(): string {
    const rowH = this.rowHeight();
    const start = Math.max(0, Math.floor(this.scrollTop() / rowH) - 2);
    return `translateY(${start * rowH}px)`;
  }

  constructor() {
    afterNextRender(() => {
      const el = this.viewport()?.nativeElement;
      if (!el) return;
      this.viewportHeight.set(el.clientHeight || 480);
      const observer = new ResizeObserver(() => {
        this.viewportHeight.set(el.clientHeight || 480);
      });
      observer.observe(el);
    });
  }

  onScroll(): void {
    const el = this.viewport()?.nativeElement;
    if (!el) return;
    this.scrollTop.set(el.scrollTop);
  }
}