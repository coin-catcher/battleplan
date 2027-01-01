import {
  Directive,
  ElementRef,
  HostListener,
  OnDestroy,
  OnInit,
  Renderer2,
  inject,
} from '@angular/core';
import { electronBridge, isElectronApp } from '../data/electron-bridge';
import { isAllowedExternalUrl } from './external-url';

/** In Electron, open chat/markdown/app anchor clicks in the default browser; decorate links with URL tooltips. */
@Directive({ selector: '[battleplanExternalLinks]', standalone: true })
export class ExternalLinksClickDirective implements OnInit, OnDestroy {
  private readonly host = inject(ElementRef<HTMLElement>);
  private readonly renderer = inject(Renderer2);
  private observer?: MutationObserver;
  private contextMenuEl: HTMLElement | null = null;
  private contextHref = '';

  ngOnInit(): void {
    this.decorateLinks();
    this.observer = new MutationObserver(() => this.decorateLinks());
    this.observer.observe(this.host.nativeElement, { childList: true, subtree: true, attributes: true, attributeFilter: ['href'] });
  }

  ngOnDestroy(): void {
    this.observer?.disconnect();
    this.removeContextMenu();
  }

  @HostListener('document:click')
  onDocumentClick(): void {
    this.removeContextMenu();
  }

  @HostListener('click', ['$event'])
  onClick(event: MouseEvent): void {
    if (!isElectronApp()) return;
    const anchor = this.anchorFromEvent(event);
    if (!anchor) return;
    const href = anchor.href;
    if (!isAllowedExternalUrl(href)) return;
    event.preventDefault();
    event.stopPropagation();
    this.removeContextMenu();
    void electronBridge()?.invoke('shell:openExternal', href);
  }

  @HostListener('contextmenu', ['$event'])
  onContextMenu(event: MouseEvent): void {
    const anchor = this.anchorFromEvent(event);
    if (!anchor) return;
    const href = anchor.href;
    if (!isAllowedExternalUrl(href)) return;
    event.preventDefault();
    event.stopPropagation();
    this.showCopyLinkMenu(event.clientX, event.clientY, href);
  }

  private anchorFromEvent(event: MouseEvent): HTMLAnchorElement | null {
    const target = event.target;
    if (!(target instanceof Element)) return null;
    const anchor = target.closest('a[href]');
    return anchor instanceof HTMLAnchorElement ? anchor : null;
  }

  private decorateLinks(): void {
    const root = this.host.nativeElement;
    for (const node of root.querySelectorAll('a[href]')) {
      if (!(node instanceof HTMLAnchorElement)) continue;
      const href = node.href;
      if (!isAllowedExternalUrl(href)) continue;
      node.setAttribute('title', href);
      node.setAttribute('rel', 'noopener noreferrer');
    }
  }

  private showCopyLinkMenu(x: number, y: number, href: string): void {
    this.removeContextMenu();
    this.contextHref = href;
    const menu = this.renderer.createElement('div');
    this.renderer.addClass(menu, 'bp-link-context-menu');
    this.renderer.setAttribute(menu, 'role', 'menu');
    const button = this.renderer.createElement('button');
    this.renderer.setAttribute(button, 'type', 'button');
    this.renderer.setProperty(button, 'textContent', 'Copy link');
    this.renderer.listen(button, 'click', (event: Event) => {
      event.stopPropagation();
      void navigator.clipboard.writeText(this.contextHref);
      this.removeContextMenu();
    });
    this.renderer.appendChild(menu, button);
    this.renderer.appendChild(document.body, menu);
    this.renderer.setStyle(menu, 'left', `${x}px`);
    this.renderer.setStyle(menu, 'top', `${y}px`);
    this.contextMenuEl = menu;
  }

  private removeContextMenu(): void {
    if (this.contextMenuEl?.parentNode) {
      this.contextMenuEl.parentNode.removeChild(this.contextMenuEl);
    }
    this.contextMenuEl = null;
    this.contextHref = '';
  }
}