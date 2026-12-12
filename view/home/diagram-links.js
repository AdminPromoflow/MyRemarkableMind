'use strict';

class DiagramLinks {
  constructor(home) {
    this.home = home;
    this.busy = false;
    this.arrival = null;
    this.navigation = new DiagramLinkNavigation(home);
    const show = event => {
      if (this.tooltip?.contains(event.target)) { clearTimeout(this.tooltipTimer); return; }
      const button = event.target.closest?.('[data-topic-link-details]');
      if (button) this.showTooltip(button);
    };
    const leave = event => {
      if (!this.tooltip) return;
      if (this.tooltip?.contains(event.relatedTarget) || this.tooltipButton?.contains(event.relatedTarget)) return;
      clearTimeout(this.tooltipTimer);
      this.tooltipTimer = setTimeout(() => this.hideTooltip(), 150);
    };
    document.addEventListener('pointerover', show);
    document.addEventListener('focusin', show);
    document.addEventListener('pointerout', leave);
    document.addEventListener('focusout', leave);
    document.addEventListener('pointerdown', () => this.hideTooltip());
    document.addEventListener('click', () => this.hideTooltip());
    document.addEventListener('keydown', event => { if (event.key === 'Escape') this.hideTooltip(); });
    window.addEventListener('resize', () => this.positionTooltip());
    window.addEventListener('scroll', event => { if (!this.tooltip?.contains(event.target)) this.positionTooltip(); }, true);
  }

  badge(node) {
    const returns = this.navigation.incoming(node);
    const forward = node.link ? this.arrowButton('open-diagram-link', this.navigation.direction(node.link),
      t('diagram_link_open'), [this.targetDetails(node.link)]) : '';
    const task = this.taskFor(node);
    const date = task ? fmt(task.start_date, {dateStyle:'long'}) : '';
    const calendar = task ? this.arrowButton('open-diagram-task', 'forward', t('diagram_task_open', {date}),
      [{kindLabel:t('calendar'), diagram:date, partLabel:t('planner_task'), topic:task.name}], `data-task-id="${Number(task.id)}"`) : '';
    const details = returns.map(edge => ({ diagram: edge.diagram_name, topic: edge.text || t('diagram_link_untitled') }));
    const back = returns.length === 1 ? this.arrowButton('open-diagram-return', 'back', this.returnLabel(returns[0]), details,
      `data-return-diagram="${returns[0].diagram_id}" data-return-node="${esc(returns[0].node_id)}"`)
      : returns.length ? this.arrowButton('choose-diagram-return', 'back', t('diagram_link_returns'), details) : '';
    return forward || calendar || back ? `<div class="diagram-topic-links">${forward}${calendar}${back}</div>` : '';
  }

  taskFor(node, tasks = S.data.calendar?.tasks || [], id = null) {
    if (S.sharedWorkspace || !this.home.active?.id || !node) return null;
    return tasks.find(task => Number(task.source_diagram_id) === Number(this.home.active.id) &&
      task.source_node_key === node.id && task.recurrence !== 'pending' && task.start_date &&
      (id === null || Number(task.id) === id)) || null;
  }

  async followTask(node, id) {
    const home = this.home, generation = home.generation;
    if (this.busy || S.sharedWorkspace || !this.taskFor(node, undefined, id)) return;
    this.busy = true;
    try {
      let data;
      do {
        if (!await home.finishBeforeSwitch() || generation !== home.generation) return;
        data = await home.makeRequest('data');
        if (generation !== home.generation) return;
      } while (home.saving || home.hasChanges());
      const task = this.taskFor(node, data.calendar?.tasks || [], id);
      if (!task) throw new Error(t('error_diagram_task_missing'));
      S.data = data;
      await navigate('calendar', {taskId:Number(task.id)});
    } catch (error) {
      if (generation === home.generation) home.showStatus(error.message, true);
    } finally { this.busy = false; }
  }

  targetDetails(link) {
    if (link.space_id) {
      const space = this.home.mindspace.spaces().find(entry => entry.id === link.space_id);
      return {diagram:space?.name || t('diagram_link_unavailable'), topic:t('ms_link_whole_space'),
        kindLabel:t('ms_kind_space'), partLabel:t('ms_link_destination')};
    }
    if (link.item_id) {
      const item = this.home.mindspace.allItems().find(entry => entry.id === link.item_id);
      return {diagram:item?.name || t('diagram_link_unavailable'), topic:item ? MindSpaceLinkTargets.label(item, link.target) : t('diagram_link_unavailable'),
        kindLabel:item ? t(`ms_kind_${item.kind}`) : t('ms_link_element'), partLabel:t(`ms_link_${link.target?.type || 'destination'}`)};
    }
    const diagram = this.navigation.catalog().find(item => item.id === link.diagram_id);
    if (link.node_id === null) return { diagram: diagram?.name || t('diagram_link_unavailable'), topic: null };
    const node = diagram?.nodes?.find(item => item.id === link.node_id);
    return { diagram: diagram?.name || t('diagram_link_unavailable'),
      topic: node ? node.text || t('diagram_link_untitled') : t('diagram_link_unavailable') };
  }

  arrowButton(action, direction, label, details, attributes = '') {
    const description = details.map(item => `${item.kindLabel || t('diagram_link_diagram')}: ${item.diagram}. ${item.topic === null ? t('diagram_link_whole') : `${item.partLabel || t('diagram_link_topic_name')}: ${item.topic}`}`).join('\n');
    return `<button type="button" class="diagram-topic-link" data-action="${action}" ${attributes}
      data-topic-link-details="${esc(JSON.stringify(details))}" aria-label="${esc(label)}" aria-description="${esc(description)}">
      <span class="diagram-link-direction" aria-hidden="true">${direction === 'back' ? '←' : '→'}</span></button>`;
  }

  detailsHtml(details) {
    return details.map(item => `<span class="diagram-link-detail"><span class="diagram-link-detail-label">${esc(item.kindLabel || t('diagram_link_diagram'))}</span>
      <strong>${esc(item.diagram)}</strong>${item.topic === null ? `<span>${esc(t('diagram_link_whole'))}</span>`
        : `<span class="diagram-link-detail-label">${esc(item.partLabel || t('diagram_link_topic_name'))}</span>
          <span class="diagram-link-detail-topic">${esc(item.topic)}</span>`}</span>`).join('');
  }

  showTooltip(button) {
    clearTimeout(this.tooltipTimer);
    if (this.tooltipButton === button) return;
    this.hideTooltip();
    const details = JSON.parse(button.dataset.topicLinkDetails);
    const tooltip = document.createElement('div');
    tooltip.id = 'diagram-topic-tooltip';
    tooltip.className = 'diagram-link-tooltip';
    tooltip.setAttribute('role', 'tooltip');
    tooltip.innerHTML = this.detailsHtml(details);
    document.body.append(tooltip);
    button.setAttribute('aria-describedby', tooltip.id);
    this.tooltip = tooltip;
    this.tooltipButton = button;
    this.positionTooltip();
  }

  positionTooltip() {
    const tooltip = this.tooltip, button = this.tooltipButton;
    if (!tooltip || !button) return;
    if (!button.isConnected) { this.hideTooltip(); return; }
    const anchor = button.getBoundingClientRect(), box = tooltip.getBoundingClientRect();
    const left = Math.max(8, Math.min(anchor.right - box.width, window.innerWidth - box.width - 8));
    const top = anchor.bottom + 8 + box.height <= window.innerHeight ? anchor.bottom + 8 : Math.max(8, anchor.top - box.height - 8);
    tooltip.style.left = `${left}px`;
    tooltip.style.top = `${top}px`;
  }

  hideTooltip() {
    clearTimeout(this.tooltipTimer);
    this.tooltipButton?.removeAttribute('aria-describedby');
    this.tooltip?.remove();
    this.tooltip = null;
    this.tooltipButton = null;
  }

  returnLabel(edge) {
    return t('diagram_link_return_to', { name: `${edge.diagram_name} · ${edge.text || t('diagram_link_untitled')}` });
  }

  chooseReturn(node) {
    if (!node) return;
    const returns = this.navigation.incoming(node);
    openModal('diagram_link_returns', `<div class="diagram-return-list">${returns.map(edge =>
      `<button type="button" class="btn secondary" data-action="open-diagram-return" data-return-diagram="${edge.diagram_id}"
        data-return-node="${esc(edge.node_id)}" aria-label="${esc(this.returnLabel(edge))}"><span aria-hidden="true">←</span>
        ${this.detailsHtml([{ diagram: edge.diagram_name, topic: edge.text || t('diagram_link_untitled') }])}</button>`).join('')}</div>`);
  }

  async open() {
    const home = this.home, generation = home.generation, key = home.selectedKey;
    if (this.busy) return;
    this.busy = true;
    try {
      if (!await home.finishBeforeSwitch() || generation !== home.generation) return;
      const node = home.ensureTree().find(item => item.id === key);
      if (!node) return;
      home.menuOpen = false;
      home.syncNodeState();
      const diagrams = await home.makeRequest('diagrams');
      if (generation !== home.generation) return;
      const mindspace = home.mindspace.enabled() ? await home.makeRequest('mindspace') : null;
      if (generation !== home.generation) return;
      if (mindspace) S.data.mindspace = mindspace;
      // Use the current editor snapshot for targets in this same diagram.
      const current = { ...home.active, nodes: home.snapshot(), connections: home.connections,
        hidden_connections: home.hiddenConnections, connection_styles: home.connectionStyles };
      const items = diagrams.map(item => item.id === current.id ? current : item);
      this.showPicker(node, items, generation, mindspace?.items || []);
    } catch (error) {
      if (generation === home.generation) home.showStatus(error.message, true);
    } finally { this.busy = false; }
  }

  static destinationTree(documents, items, spaces) {
    const roots = [], groups = new Map(spaces.map(space => [space.id, {...space, kind:'space', key:`space:${space.id}`, children:[]}]));
    const entries = new Map(items.map(item => [item.kind === 'diagram' ? `diagram:${item.diagram_id}` : `item:${item.id}`, item]));
    const folders = new Map(), nodes = documents.filter(document => document.kind !== 'space').map(document => {
      const entry = entries.get(document.key), node = {...document, entry, children:[]};
      if (entry?.kind === 'folder') folders.set(entry.id, node);
      return node;
    });
    for (const node of nodes) {
      let parent = folders.get(node.entry?.parent_id);
      if (parent?.entry.mindspace_id !== node.entry?.mindspace_id) parent = null;
      // An unavailable ancestor or malformed cycle must not hide a valid destination.
      const seen = new Set([node.key]);
      for (let ancestor = parent; ancestor; ancestor = folders.get(ancestor.entry.parent_id)) {
        if (seen.has(ancestor.key)) { parent = null; break; }
        seen.add(ancestor.key);
      }
      if (parent) parent.children.push(node);
      else if (groups.has(node.entry?.mindspace_id)) groups.get(node.entry.mindspace_id).children.push(node);
      else roots.push(node);
    }
    const sort = branch => branch.sort((a,b) => Number(['space','folder'].includes(b.kind)) - Number(['space','folder'].includes(a.kind)) || a.name.localeCompare(b.name))
      .map(node => ({...node, children:sort(node.children)}));
    return sort([...groups.values()].filter(group => group.children.length || group.linkable !== false).concat(roots));
  }

  destinationTreeHtml(branch, selected, label) {
    return `<ul>${branch.map(item => {
      const name = `${this.home.mindspace.kindIcon(item.kind === 'space' ? 'folder' : item.kind)}<span>${esc(item.name)}</span>`;
      const choice = item.kind === 'space' && item.linkable === false ? `<span class="diagram-link-tree-space">${name}</span>`
        : `<button type="button" class="diagram-link-tree-choice" data-link-document="${esc(item.documentKey || item.key)}"${item.part ? ` data-link-part="${esc(item.part.id)}" data-link-type="${item.part.type}"` : ''} aria-pressed="${item.key === selected}" title="${esc(item.part ? item.name : label(item))}">${name}<small>${esc(t(item.part ? item.part.type === 'topic' ? 'diagram_link_topic' : `ms_link_${item.part.type}` : `ms_kind_${item.kind}`))}</small></button>`;
      return `<li>${item.children.length ? `<details data-link-branch><summary><span class="diagram-link-tree-arrow" aria-hidden="true">›</span>${choice}</summary>${this.destinationTreeHtml(item.children,selected,label)}</details>` : `<div class="diagram-link-tree-leaf">${choice}</div>`}</li>`;
    }).join('')}</ul>`;
  }

  static destinationParts(document) {
    const choice = (type, id, name, kind = document.kind) => ({key:`part:${document.key}:${type}:${id}`, documentKey:document.key, part:{type,id:String(id)}, name, kind, children:[]});
    if (document.kind === 'diagram') return (document.nodes || []).map(node => choice('topic', node.id, node.text || t('diagram_link_untitled')));
    if (document.kind === 'files') {
      const nodes = new Map((document.link_targets || []).map(entry => [entry.id, choice('file',entry.id,entry.name,entry.kind === 'folder' ? 'folder' : 'files')]));
      const roots = [];
      for (const entry of document.link_targets || []) {
        const node = nodes.get(entry.id), parent = nodes.get(entry.parent_id), seen = new Set([entry.id]);
        let cyclic = false;
        for (let ancestor = entry.parent_id; ancestor;) {
          if (seen.has(ancestor)) { cyclic = true; break; }
          seen.add(ancestor); ancestor = document.link_targets.find(item => item.id === ancestor)?.parent_id;
        }
        if (parent && !cyclic) parent.children.push(node); else roots.push(node);
      }
      return roots;
    }
    if (MindSpaceLinkTargets.statuses(document).length) return MindSpaceLinkTargets.choices(document,undefined,'column').map(column => ({...choice('column',column.id,column.label),
      children:(document.content.cards || []).filter(card => MindSpaceLinkTargets.status(card) === column.id).map(card => choice('card',card.id,card.title))}));
    return MindSpaceLinkTargets.choices(document).map(part => choice(MindSpaceLinkTargets.type(document),part.id,part.label));
  }

  showPicker(node, diagrams, generation, items = []) {
    this.disposePreview?.();
    const home = this.home;
    const spaces = home.mindspace.spaces().map(space => ({...space, kind:'space', key:`space:${space.id}`, linkable:!S.sharedWorkspace?.root_id}));
    const documents = [...spaces.filter(space => space.linkable), ...diagrams.map(item => ({...item, kind:'diagram', key:`diagram:${item.id}`})),
      ...items.filter(item => item.kind !== 'diagram').map(item => ({...item, key:`item:${item.id}`}))];
    const savedKey = node.link?.space_id ? `space:${node.link.space_id}` : node.link?.item_id ? `item:${node.link.item_id}` : `diagram:${node.link?.diagram_id}`;
    let target = documents.find(item => item.key === savedKey) || documents.find(item => item.key === `diagram:${home.active.id}`) || documents[0];
    if (!target) return;
    let key = target.key === savedKey ? (target.kind === 'diagram' ? node.link.node_id : node.link.target?.id) : null;
    let scope = key ? (node.link?.target?.type === 'column' ? 'column' : 'part') : 'whole', plan;
    const targetType = () => target.kind === 'diagram' ? 'topic' : scope === 'column' ? 'column' : MindSpaceLinkTargets.type(target);
    const choices = () => target.kind === 'diagram' ? target.nodes.map((item, index) => ({id:item.id, label:item.text || `${t('diagram_link_untitled')} ${index + 1}`})) : MindSpaceLinkTargets.choices(target, undefined, targetType());
    const linkValue = () => target.kind === 'space' ? {space_id:target.id} : target.kind === 'diagram' ? {diagram_id:target.id, node_id:scope === 'part' ? key : null}
      : {item_id:target.id, target:scope !== 'whole' ? {type:targetType(), id:key} : null};
    const validTarget = () => scope === 'whole' || (target.kind === 'diagram' ? choices().some(item => item.id === key) : MindSpaceLinkTargets.valid(target, linkValue().target));
    const optionLabel = item => {
      const entry = item.kind === 'space' ? null : item.kind === 'diagram' ? items.find(file => file.diagram_id === item.id) : item;
      const path = entry && home.mindspace.enabled() ? [home.mindspace.spaceName(entry.mindspace_id), ...home.mindspace.pathTo(entry.parent_id, entry.mindspace_id).map(folder => folder.name)].join(' / ') : '';
      return [path, t(`ms_kind_${item.kind}`), item.name].filter(Boolean).join(' · ');
    };
    const addParts = branch => branch.map(item => ({...item,children:[...addParts(item.children),...DiagramLinks.destinationParts(item)]}));
    const tree = addParts(DiagramLinks.destinationTree(documents,items,spaces));
    const selectionKey = () => scope === 'whole' || targetType() === 'cell' ? target.key : `part:${target.key}:${targetType()}:${key}`;
    openModal('diagram_option_link', `<form id="diagram-link-form">
      <div class="field diagram-link-destination"><span id="diagram-link-element-label">${esc(t('ms_link_element'))}</span>
        <button type="button" id="diagram-link-diagram" class="diagram-link-destination-trigger" aria-labelledby="diagram-link-element-label diagram-link-element-value" aria-expanded="false" aria-controls="diagram-link-tree-panel"><span id="diagram-link-element-value"></span>${icon('chevronDown')}</button>
        <div id="diagram-link-tree-panel" hidden>
          <div class="diagram-link-tree-actions"><button type="button" class="text-btn" data-link-expand="true">${esc(t('ms_link_expand_all'))}</button><button type="button" class="text-btn" data-link-expand="false">${esc(t('ms_link_collapse_all'))}</button></div>
          <nav class="diagram-link-tree" aria-label="${esc(t('ms_link_element'))}">${this.destinationTreeHtml(tree,selectionKey(),optionLabel)}</nav>
        </div>
      </div>
      <fieldset class="diagram-link-scope"><legend>${esc(t('diagram_link_destination'))}</legend>
        <label><input type="radio" name="link-scope" value="whole"><span id="diagram-link-whole-label"></span></label>
        <label id="diagram-link-column-option" hidden><input type="radio" name="link-scope" value="column"><span>${esc(t('ms_link_column'))}</span></label>
        <label id="diagram-link-part-option"><input type="radio" name="link-scope" value="part"><span id="diagram-link-part-label"></span></label>
      </fieldset>
      <p class="muted" id="diagram-link-hint">${esc(t('ms_link_hint'))}</p>
      <div class="diagram-link-preview-tools">
        <span>${esc(t('ms_link_preview'))}</span><div id="diagram-link-zoom-tools">
        <button type="button" class="btn ghost" data-preview-zoom="out" aria-label="${esc(t('diagram_link_zoom_out'))}">−</button>
        <button type="button" class="btn ghost" data-preview-zoom="in" aria-label="${esc(t('diagram_link_zoom_in'))}">+</button>
        <button type="button" class="btn ghost" data-preview-zoom="fit">${esc(t('diagram_link_fit'))}</button></div>
      </div>
      <div class="diagram-link-preview" tabindex="0" aria-label="${esc(t('ms_link_preview'))}"></div>
      <label class="field diagram-link-topic-field"><span id="diagram-link-part-field-label"></span><select id="diagram-link-node"></select></label>
      <label class="field diagram-link-cell-field"><span>${esc(t('ms_link_cell'))}</span><input id="diagram-link-cell" placeholder="B3" maxlength="5" autocomplete="off" spellcheck="false"><small>${esc(t('ms_link_cell_hint'))}</small></label>
      <p class="diagram-link-selection" role="status"></p>
      ${formFooter('save', node.link ? `<button type="button" class="btn danger" id="diagram-link-remove">${esc(t('diagram_link_remove'))}</button>` : '')}
    </form>`, true);
    const form = document.getElementById('diagram-link-form'), trigger = form.querySelector('#diagram-link-diagram');
    const treePanel = form.querySelector('#diagram-link-tree-panel');
    const topic = form.querySelector('#diagram-link-node'), cell = form.querySelector('#diagram-link-cell'), preview = form.querySelector('.diagram-link-preview');
    const valid = () => generation === home.generation && home.nodes.includes(node) && form.isConnected;
    const camera = new DiagramViewport({canInteract: () => valid() && target.kind === 'diagram',
      canPanFrom: element => !element.closest?.('[data-link-target]')});
    this.previewCamera = camera;
    const modal = form.closest('dialog');
    const resize = new ResizeObserver(() => camera.render());
    const removal = new MutationObserver(() => { if (!form.isConnected) dispose(); });
    const dispose = () => {
      camera.detach(); resize.disconnect(); removal.disconnect();
      modal?.removeEventListener('close', dispose);
      if (this.previewCamera === camera) { this.previewCamera = null; this.disposePreview = null; }
    };
    this.disposePreview = dispose;
    modal?.addEventListener('close', dispose, {once:true});
    if (modal) removal.observe(modal, {childList:true});
    resize.observe(preview);
    const update = () => {
      form.querySelector('#diagram-link-element-value').textContent = optionLabel(target);
      treePanel.querySelectorAll('[data-link-document]').forEach(button => {
        const buttonKey = button.dataset.linkPart ? `part:${button.dataset.linkDocument}:${button.dataset.linkType}:${button.dataset.linkPart}` : button.dataset.linkDocument;
        button.setAttribute('aria-pressed',String(buttonKey === selectionKey()));
      });
      const type = targetType(), selected = choices().find(item => item.id === key);
      if (!type) scope = 'whole';
      form.querySelectorAll('[name="link-scope"]').forEach(radio => { radio.checked = radio.value === scope; });
      const wholeLabel = target.kind === 'diagram' ? t('diagram_link_whole') : MindSpaceLinkTargets.label(target, null);
      form.querySelector('#diagram-link-whole-label').textContent = wholeLabel;
      form.querySelector('#diagram-link-column-option').hidden = !MindSpaceLinkTargets.statuses(target).length;
      form.querySelector('#diagram-link-part-option').hidden = !type;
      form.querySelector('#diagram-link-part-label').textContent = t(type === 'topic' ? 'diagram_link_topic' : `ms_link_${MindSpaceLinkTargets.type(target)}`);
      form.querySelector('#diagram-link-part-field-label').textContent = t(type === 'topic' ? 'diagram_link_topic' : `ms_link_${type}`);
      form.querySelector('.diagram-link-topic-field').hidden = scope === 'whole' || type === 'cell';
      form.querySelector('.diagram-link-cell-field').hidden = scope !== 'part' || type !== 'cell';
      form.querySelector('#diagram-link-zoom-tools').hidden = target.kind !== 'diagram';
      topic.innerHTML = `<option value="">${esc(t('ms_link_choose_part'))}</option>` + choices().map(item => `<option value="${esc(item.id)}">${esc(item.label)}</option>`).join('');
      topic.value = key || ''; cell.value = type === 'cell' ? key || '' : '';
      preview.querySelectorAll('[data-link-target]').forEach(item => item.setAttribute('aria-pressed', String(scope !== 'whole' && item.dataset.linkTarget === key && (!item.dataset.linkType || item.dataset.linkType === type))));
      form.querySelector('.diagram-link-selection').textContent = scope === 'whole'
        ? `${wholeLabel}: ${target.name}`
        : validTarget() ? `${target.name} → ${type === 'cell' ? key : selected.label}` : t(type === 'cell' ? 'ms_link_cell_invalid' : 'ms_link_choose_part');
      form.querySelector('[type="submit"]').disabled = !validTarget();
    };
    const fit = () => {
      if (!plan) return;
      camera.cancelInteraction();
      camera.scale = Math.min(1, Math.max(1, preview.clientWidth - 24) / plan.width,
        Math.max(1, preview.clientHeight - 24) / plan.height);
      camera.x = camera.y = 0;
      camera.render();
    };
    const draw = () => {
      camera.reset();
      const result = target.kind === 'diagram' ? this.preview(target) : {html:MindSpaceLinkTargets.preview(target), plan:null};
      plan = result.plan; preview.innerHTML = result.html;
      preview.classList.toggle('is-sheet-preview', target.kind === 'spreadsheet');
      preview.classList.toggle('is-diagram-preview', !!plan);
      if (plan) {
        const svg = preview.querySelector('svg');
        svg.style.width = `${plan.width}px`; svg.style.height = `${plan.height}px`;
        camera.mount(preview, svg, {anchorX:plan.width/2, anchorY:plan.height/2, bounds:plan.nodes});
      }
      fit(); update(); preview.scrollLeft = 0; preview.scrollTop = 0;
    };
    const toggleTree = (open, focus = false) => {
      treePanel.hidden = !open;
      trigger.setAttribute('aria-expanded',String(open));
      if (open) {
        const selected = treePanel.querySelector('[data-link-document][aria-pressed="true"]');
        for (let parent = selected?.parentElement; parent && parent !== treePanel; parent = parent.parentElement) {
          if (parent.matches('details')) parent.open = true;
        }
        selected?.scrollIntoView({block:'nearest'});
      } else if (focus) trigger.focus();
    };
    trigger.addEventListener('click', () => toggleTree(treePanel.hidden));
    treePanel.addEventListener('click', event => {
      const expand = event.target.closest('[data-link-expand]');
      if (expand) treePanel.querySelectorAll('details').forEach(branch => { branch.open = expand.dataset.linkExpand === 'true'; });
      const choice = event.target.closest('[data-link-document]');
      if (!choice) return;
      event.preventDefault();
      target = documents.find(item => item.key === choice.dataset.linkDocument);
      key = choice.dataset.linkPart || null; scope = key ? choice.dataset.linkType === 'column' ? 'column' : 'part' : 'whole';
      toggleTree(false,true); draw();
    });
    form.addEventListener('keydown', event => {
      if (event.key === 'Escape' && !treePanel.hidden) { event.preventDefault(); event.stopPropagation(); toggleTree(false,true); }
    });
    form.addEventListener('click', event => {
      if (!treePanel.hidden && !event.target.closest('.diagram-link-destination')) toggleTree(false);
    });
    form.querySelectorAll('[name="link-scope"]').forEach(radio => radio.addEventListener('change', () => { scope = radio.value; update(); }));
    topic.addEventListener('change', () => { key = topic.value || null; update(); });
    cell.addEventListener('input', () => { key = cell.value.trim().toUpperCase(); update(); });
    const choose = event => {
      const item = event.target.closest('[data-link-target]');
      if (!item || (event.type === 'keydown' && !['Enter',' '].includes(event.key))) return;
      event.preventDefault(); key = item.dataset.linkTarget; scope = item.dataset.linkType === 'column' ? 'column' : 'part'; update();
    };
    preview.addEventListener('click', choose); preview.addEventListener('keydown', choose);
    preview.addEventListener('focusin', event => {
      if (plan && event.target.matches('[data-link-target]')) camera.reveal(event.target);
    });
    form.querySelectorAll('[data-preview-zoom]').forEach(button => button.addEventListener('click', () => {
      const action = button.dataset.previewZoom;
      if (action === 'fit') fit();
      else if (plan) camera.zoomAt(camera.scale * (action === 'in' ? 1.5 : 1 / 1.5),
        {x:preview.clientWidth/2,y:preview.clientHeight/2});
    }));
    const apply = async link => {
      if (!valid()) { closeModal(); return; }
      node.link = link; closeModal(); home.selectedKey = node.id; home.name = node.text; home.selected = true; home.drawStage(); await home.save();
    };
    form.addEventListener('submit', event => { event.preventDefault(); if (validTarget()) void apply(linkValue()); });
    form.querySelector('#diagram-link-remove')?.addEventListener('click', () => void apply(null));
    draw();
  }

  preview(diagram) {
    const nodes = diagram.nodes;
    const sizes = Object.fromEntries(nodes.map(node => {
      const width = this.home.nodeWidth(node);
      const lines = this.lines(node.text || '', width);
      return [node.id, { width, height: Math.max(48, lines.length * 24 + 24) + (node.image ? 100 : 0) }];
    }));
    const plan = DiagramLayout.arrange(nodes, sizes, diagram.connections || []);
    const hidden = diagram.hidden_connections || [];
    const paths = plan.edges.filter(edge => !hidden.some(item => this.home.connectionTool.same(item, edge)))
      .map(edge => `<path d="${esc(edge.path)}"/>`).join('');
    const topics = plan.nodes.map(box => {
      const node = nodes.find(item => item.id === box.id);
      const lines = this.lines(node.text || '', box.width);
      return `<g data-link-target="${esc(node.id)}" tabindex="0" role="button" aria-pressed="false"
        aria-label="${esc(node.text || t('diagram_link_untitled'))}" transform="translate(${box.x} ${box.y})">
        <title>${esc(node.text || t('diagram_link_untitled'))}</title><rect width="${box.width}" height="${box.height}" rx="16"/>
        ${node.image ? `<image href="${esc(node.image)}" x="10" y="10" width="${box.width - 20}" height="90"/>` : ''}
        <text x="${box.width / 2}" y="${node.image ? 128 : 28}" text-anchor="middle">${lines.map((line, i) => `<tspan x="${box.width / 2}" dy="${i ? 24 : 0}">${esc(line)}</tspan>`).join('')}</text>
      </g>`;
    }).join('');
    return { plan, html: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${plan.width} ${plan.height}" aria-label="${esc(diagram.name)}">
      <g class="diagram-link-preview-edges">${paths}</g>${topics}</svg>` };
  }

  lines(text, width) {
    const length = Math.max(5, Math.floor((width - 24) / 9));
    return text.split('\n').flatMap(line => {
      const chars = Array.from(line), result = [];
      while (chars.length > length) {
        const space = chars.slice(0, length + 1).lastIndexOf(' ');
        result.push(chars.splice(0, space > 0 ? space : length).join(''));
        if (chars[0] === ' ') chars.shift();
      }
      result.push(chars.join(''));
      return result;
    });
  }

  async follow(link, navigation = {}) {
    const home = this.home, generation = home.generation;
    const sourceKey = home.selectedKey;
    if (!link || this.busy || home.switching) return;
    if (link.item_id || link.space_id) return this.followItem(link);
    this.busy = true;
    try {
      let diagrams;
      do {
        if (!await home.finishBeforeSwitch() || generation !== home.generation) return;
        diagrams = await home.makeRequest('diagrams');
        if (generation !== home.generation) return;
      } while (home.saving || home.hasChanges());
      const target = diagrams.find(item => item.id === link.diagram_id);
      if (!target || (link.node_id !== null && !target.nodes.some(node => node.id === link.node_id))) throw new Error(t('error_diagram_link_missing'));
      S.data.diagrams = diagrams;
      this.navigation.prepare(link, sourceKey, navigation);
      if (target.id === home.active.id) {
        // Refresh a clean snapshot so removed/moved targets from another tab
        // cannot direct the camera to stale coordinates.
        home.active = target;
        home.nodes = home.treeFor(target);
        home.connections = home.connectionsFor(target);
        home.hiddenConnections = home.connectionsFor(target, 'hidden_connections');
        home.connectionStyles = home.stylesFor(target);
        home.diagramTitle = target.name;
        home.colorTheme = target.color_theme || null;
        home.diagramColor = target.diagram_color || null;
        home.canvasColor = target.canvas_color || null;
        home.selectedKey = link.node_id || 'root';
        home.name = home.nodes.find(node => node.id === home.selectedKey)?.text || '';
        home.editing = false; home.menuOpen = false;
        home.drawStage();
        this.focus(link.node_id);
      } else {
        await home.openDiagram(target.id, link.node_id);
      }
    } catch (error) {
      if (generation === home.generation) home.showStatus(error.message, true);
    } finally { this.busy = false; }
  }

  async followItem(link) {
    const home = this.home, generation = home.generation;
    this.busy = true;
    try {
      let mindspace, habits;
      do {
        if (!await home.finishBeforeSwitch() || generation !== home.generation) return;
        // Document navigation only needs the authorized document catalog. Do not
        // make opening a sheet depend on refreshing the entire dashboard.
        if (link.target?.type === 'habit') {
          const data = await home.makeRequest('data');
          mindspace = data.mindspace; habits = data.habits || [];
        } else {
          mindspace = await home.makeRequest('mindspace');
        }
        if (generation !== home.generation) return;
      } while (home.saving || home.hasChanges());
      if (link.space_id) {
        const space = mindspace?.spaces?.find(entry => entry.id === link.space_id);
        if (!space || S.sharedWorkspace?.root_id) throw new Error(t('error_diagram_link_missing'));
        S.data.mindspace = mindspace;
        await home.mindspace.go(null, space.id);
        return;
      }
      const item = mindspace?.items.find(entry => entry.id === link.item_id);
      if (!MindSpaceLinkTargets.valid(item, link.target, habits)) throw new Error(t('error_diagram_link_missing'));
      S.data.mindspace = mindspace;
      if (habits) S.data.habits = habits;
      await home.mindspace.go(item, item.mindspace_id, link.target);
    } catch (error) {
      if (generation === home.generation) home.showStatus(error.message, true);
    } finally { this.busy = false; }
  }

  focus(nodeId) {
    const home = this.home;
    if (nodeId !== null) {
      if (!home.ensureTree().some(node => node.id === nodeId)) {
        home.showStatus(t('error_diagram_link_missing'), true); return false;
      }
      home.selectNode(nodeId);
      const element = home.element('node', nodeId);
      home.viewport.focusElement(element);
      element?.focus({ preventScroll: true });
      this.refocusAfterImages(nodeId);
      return true;
    }
    home.selected = false; home.menuOpen = false; home.syncNodeState();
    const focused = home.viewport.focusElement(document.getElementById('diagram-scene') || home.element('node', 'root'), { overview: true });
    this.refocusAfterImages(nodeId);
    return focused;
  }

  refocusAfterImages(nodeId) {
    const home = this.home, generation = home.generation;
    const images = [...(document.getElementById('mindmap-stage')?.querySelectorAll?.('img') || [])].filter(image => !image.complete);
    if (!images.length) return;
    const camera = [home.viewport.x, home.viewport.y, home.viewport.scale];
    const selected = home.selectedKey;
    Promise.all(images.map(image => image.decode().catch(() => {}))).then(() => {
      if (generation !== home.generation || selected !== home.selectedKey ||
          camera.some((value, index) => value !== [home.viewport.x, home.viewport.y, home.viewport.scale][index])) return;
      home.positionTree();
      const element = nodeId === null ? document.getElementById('diagram-scene') || home.element('node', 'root') : home.element('node', nodeId);
      home.viewport.focusElement(element, { overview: nodeId === null });
    });
  }

  arrive() {
    const url = new URL(location.href);
    const target = url.searchParams.get('topic');
    if (!target || String(this.home.active?.id) !== url.searchParams.get('diagram') || this.arrival === url.href) return;
    this.arrival = url.href;
    this.focus(target === 'overview' ? null : target);
    // The target is a one-time arrival instruction. Subsequent reloads retain
    // the user's own pan and zoom rather than jumping back to the link target.
    url.searchParams.delete('topic');
    history.replaceState(null, '', url.href);
  }
}
