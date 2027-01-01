import { Component, inject, input, OnInit, signal } from '@angular/core';
import { PanelSectionPrefsService } from '../../core/panel-section-prefs.service';

@Component({
  selector: 'app-collapsible-section',
  standalone: true,
  templateUrl: './collapsible-section.component.html',
  styleUrl: './collapsible-section.component.scss',
})
export class CollapsibleSectionComponent implements OnInit {
  private readonly sectionPrefs = inject(PanelSectionPrefsService);

  readonly prefsKey = input.required<string>();
  readonly title = input.required<string>();
  /** Shown in the header when collapsed. */
  readonly summary = input<string>('');
  readonly headingLevel = input<'h3' | 'h4'>('h3');

  readonly collapsed = signal(false);
  readonly panelId = `collapsible-panel-${crypto.randomUUID()}`;

  async ngOnInit(): Promise<void> {
    await this.sectionPrefs.ensureLoaded();
    this.collapsed.set(this.sectionPrefs.isCollapsed(this.prefsKey()));
  }

  toggle(): void {
    const next = !this.collapsed();
    this.collapsed.set(next);
    void this.sectionPrefs.setCollapsed(this.prefsKey(), next);
  }

  onHeaderKeydown(event: KeyboardEvent): void {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      this.toggle();
    }
  }
}