// Shared hover labels for charts. Point and drill-down actions remain in each page.
class ChartHover {
  constructor() {
    for (const type of ['pointerover', 'pointermove']) document.addEventListener(type, event => this.show(event));
    document.addEventListener('pointerout', event => {
      if (this.series && !this.series.contains(event.relatedTarget)) this.clear();
    });
    for (const type of ['scroll', 'pointerdown', 'pointercancel']) document.addEventListener(type, () => this.clear(), true);
    document.addEventListener('keydown', event => { if (event.key === 'Escape') this.clear(); });
    for (const type of ['resize', 'blur']) window.addEventListener(type, () => this.clear());
    // Charts are replaced when filters, dates or live data change.
    this.observer = new MutationObserver(() => {
      if (!this.series?.isConnected) this.clear();
    });
  }

  clear() {
    this.observer.disconnect();
    this.series?.classList.remove('is-chart-hovered');
    this.tooltip?.remove();
    this.series = null;
    this.tooltip = null;
  }

  show(event) {
    const series = event.pointerType !== 'touch' ? event.target.closest?.('[data-chart-label]') : null;
    if (!series) { this.clear(); return; }
    if (series !== this.series) {
      this.clear();
      this.series = series;
      series.classList.add('is-chart-hovered');
      const tooltip = document.createElement('div');
      tooltip.className = 'chart-hover-tooltip';
      tooltip.setAttribute('role', 'tooltip');
      tooltip.setAttribute('popover', 'manual');
      tooltip.textContent = series.dataset.chartLabel;
      tooltip.style.setProperty('--series-color', getComputedStyle(series).getPropertyValue('--series-color'));
      // The top layer keeps the label visible inside dialogs and scrolling charts.
      (series.closest('dialog') || document.body).append(tooltip);
      tooltip.showPopover?.();
      this.tooltip = tooltip;
      this.observer.observe(document.body, { childList: true, subtree: true });
    }
    const bounds = this.tooltip.getBoundingClientRect(), viewport = document.documentElement;
    const left = Math.max(8, Math.min(event.clientX + 14, viewport.clientWidth - bounds.width - 8));
    const above = event.clientY - bounds.height - 14;
    const top = Math.max(8, Math.min(above >= 8 ? above : event.clientY + 18, viewport.clientHeight - bounds.height - 8));
    this.tooltip.style.left = `${left}px`;
    this.tooltip.style.top = `${top}px`;
  }
}

new ChartHover();
