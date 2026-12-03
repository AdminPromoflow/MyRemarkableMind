'use strict';

// Derive the wheel from the user's catalog so edits and archived branches are respected.
class LifeEmotionWheel {
  static enabled(nodes, path, id) {
    const branch = LifeData.path(nodes, id);
    return branch.length > 0 && branch.slice(0, -1).every((node, index) => path[index]?.id === node.id);
  }

  static sectors(nodes) {
    const order = ['anger', 'disgust', 'sad', 'happy', 'surprise', 'fear'].map(id => `emotion-${id}`);
    const roots = nodes.filter(node => !node.parent_id).sort((a, b) => {
      const rank = node => order.includes(node.id) ? order.indexOf(node.id) : order.length;
      return rank(a) - rank(b);
    });
    const children = node => {
      const result = nodes.filter(child => child.parent_id === node.id);
      const root = LifeData.path(nodes, node.id)[0];
      return ['emotion-happy', 'emotion-surprise'].includes(root.id) ? result.reverse() : result;
    };
    const weight = (node, depth) => depth === 2 ? 1 : Math.max(depth === 0 ? 8 : 1, children(node).reduce((sum, child) => sum + weight(child, depth + 1), 0));
    const total = roots.reduce((sum, root) => sum + weight(root, 0), 0);
    const sectors = [];
    const walk = (siblings, start, span, depth) => {
      const sum = siblings.reduce((value, node) => value + weight(node, depth), 0);
      for (const node of siblings) {
        const angle = span * weight(node, depth) / sum;
        sectors.push({ node, depth, start, end: start + angle });
        if (depth < 2) walk(children(node), start, angle, depth + 1);
        start += angle;
      }
    };
    if (total) walk(roots, -130, 360, 0);
    return sectors;
  }

  static point(radius, angle) {
    const radians = angle * Math.PI / 180;
    return [500 + radius * Math.cos(radians), 500 + radius * Math.sin(radians)];
  }

  static arc(inner, outer, start, end) {
    // Two arcs also handle a catalog with a single root occupying a full circle.
    const middle = (start + end) / 2;
    const p = (r, a) => this.point(r, a).map(n => n.toFixed(3)).join(' ');
    const outside = `M ${p(outer, start)} A ${outer} ${outer} 0 0 1 ${p(outer, middle)} A ${outer} ${outer} 0 0 1 ${p(outer, end)}`;
    return inner ? `${outside} L ${p(inner, end)} A ${inner} ${inner} 0 0 0 ${p(inner, middle)} A ${inner} ${inner} 0 0 0 ${p(inner, start)} Z` : `${outside} L 500 500 Z`;
  }

  static render(nodes, path) {
    const radii = [0, 145, 325, 480];
    const sectors = this.sectors(nodes);
    if (!sectors.length) return `<p>${esc(t('life_no_ratings'))}</p>`;
    return `<svg class="life-emotion-wheel" viewBox="0 0 1000 1000" role="group" aria-label="${esc(t('life_emotion_wheel'))}">${sectors.map(({ node, depth, start, end }) => {
      const enabled = this.enabled(nodes, path, node.id), selected = path.some(entry => entry.id === node.id);
      const angle = (start + end) / 2, normalized = (angle + 360) % 360;
      const rotation = angle + (normalized > 90 && normalized <= 270 ? 180 : 0);
      const [x, y] = this.point(depth ? (radii[depth] + radii[depth + 1]) / 2 : 92, angle);
      const label = LifeData.label(node), fontSize = depth === 0 ? 21 : 17;
      const available = depth === 0 ? 100 : radii[depth + 1] - radii[depth] - 22;
      const fit = label.length * fontSize * .56 > available ? ` textLength="${available}" lengthAdjust="spacingAndGlyphs"` : '';
      const color = /^#[\da-f]{6}$/i.test(node.color || '') ? node.color : '#8e78b8';
      const emptyRings = depth < 2 && !nodes.some(child => child.parent_id === node.id)
        ? `<path class="life-wheel-unassigned" style="--aspect-color:${color}" d="${this.arc(radii[depth + 1], radii[3], start, end)}" aria-hidden="true"/>` : '';
      return `${emptyRings}<g class="life-wheel-sector${selected ? ' is-selected' : ''}" style="--aspect-color:${color};--series-color:${color}" data-chart-label="${esc(label)}" data-picker-node="${esc(node.id)}" data-wheel-level="${depth + 1}" role="button" tabindex="${enabled ? 0 : -1}" aria-disabled="${!enabled}" aria-pressed="${selected}" aria-label="${esc(LifeData.path(nodes, node.id).map(entry => LifeData.label(entry)).join(' › '))}"><title>${esc(label)}</title><path class="chart-hover-fill" d="${this.arc(radii[depth], radii[depth + 1], start, end)}"/><text x="${x}" y="${y}" transform="rotate(${rotation} ${x} ${y})" font-size="${fontSize}"${fit} aria-hidden="true">${esc(label)}</text></g>`;
    }).join('')}</svg>`;
  }
}
