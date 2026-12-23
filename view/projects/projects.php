<?php if (!defined('PROJECT_ROOT')) {
    http_response_code(404);
    exit();
} ?>
<template id="view-projects-empty">
  <section class="card projects-empty">
    <div class="projects-example" aria-hidden="true">
      <span>{{branch}}</span>
      <div><i>{{check}}</i><i></i><i></i></div>
    </div>
    <h2>{{title}}</h2>
    <p>{{hint}}</p>
    {{create}}
  </section>
</template>

<template id="view-project">
  <article class="card project-diagram" data-project="{{id}}" aria-labelledby="project-title-{{id}}">
    <header class="project-root">
      <div class="project-heading">
        <h2 id="project-title-{{id}}">{{name}}</h2>
        <button class="icon-btn" data-action="project-edit" data-id="{{id}}" aria-label="{{edit}}" title="{{edit}}">{{pencil}}</button>
      </div>
      <p>{{summary}}</p>
      {{progress}}
      <button class="btn secondary" data-action="project-choose" data-id="{{id}}">{{chooseIcon}}{{choose}}</button>
    </header>
    {{branches}}
  </article>
</template>

<template id="view-project-goal">
  <li class="project-branch" data-project-goal="{{id}}">
    <div class="project-row {{state}}">
      <button class="project-goal" data-action="goal-edit" data-id="{{id}}" title="{{edit}}">
        <span class="project-symbol">{{symbol}}</span>
        <span class="project-label"><strong>{{name}}</strong>{{date}}</span>
        <span class="project-status">{{status}}</span>
      </button>
      <div class="project-actions">{{controls}}</div>
    </div>
  </li>
</template>
