'use strict';

// Pure helpers shared by the timeline, chart and form. Missing is never zero.
class LifeData {
  static label(node, language = S.language) { return language === 'en' && node?.name_en ? node.name_en : node?.name || ''; }
  static scaleKey(event) { return `${Number(event.scale_min)}:${Number(event.scale_max)}`; }
  static scaleLabel(key) { const [min,max] = key.split(':').map(Number); return `${min} … ${max}`; }
  static scales(profile) { return [...new Set([this.scaleKey(profile),...profile.events.map(event=>this.scaleKey(event))])]; }
  static date(event, language = S.language) {
    const options = event.date_precision === 'year' ? {year:'numeric'} : event.date_precision === 'month' ? {year:'numeric',month:'long'} : {year:'numeric',month:'short',day:'numeric'};
    return new Intl.DateTimeFormat(language === 'es' ? 'es-CO' : 'en-US',{...options,timeZone:'UTC'}).format(new Date(event.occurred_on+'T12:00:00Z'));
  }
  static series(events, path = []) {
    const series = new Map();
    for (const event of events) {
      const buckets = new Map();
      for (const rating of event.ratings || []) {
        if (!Number.isFinite(rating.value) || !path.every((id,i)=>rating.path[i]?.id===id)) continue;
        const node = rating.path[path.length];
        if (!node) continue;
        if (!buckets.has(node.id)) buckets.set(node.id,{node,values:[],child:false});
        const bucket = buckets.get(node.id); bucket.values.push(rating.value);
        bucket.child ||= rating.path.length > path.length+1;
      }
      for (const [id,bucket] of buckets) {
        if (!series.has(id)) series.set(id,{...bucket.node,hasChildren:false,values:{}});
        const line = series.get(id); line.hasChildren ||= bucket.child;
        line.values[event.id]=bucket.values.reduce((sum,value)=>sum+value,0)/bucket.values.length;
      }
    }
    return [...series.values()];
  }
  static path(nodes, id) {
    const result=[],seen=new Set(),map=new Map(nodes.map(node=>[node.id,node]));
    while (id && map.has(id) && !seen.has(id)) { seen.add(id); const node=map.get(id); result.unshift(node); id=node.parent_id; }
    return result;
  }
  static descendants(nodes,id) {
    const ids = new Set([id]); let count;
    do { count=ids.size; for(const node of nodes) if(ids.has(node.parent_id)) ids.add(node.id); } while(count!==ids.size);
    return ids;
  }
  static active(nodes,node) { return this.path(nodes,node.id).every(parent=>!parent.archived); }
  static aspectsForKind(nodes, kind = 'experience') { return nodes.filter(node => (node.event_kind || 'experience') === kind); }
  static profileCategory(profile) { return profile.profile_kind==='group'?'__groups':profile.category_key; }
  static groupSeries(events,aspectId) {
    const colors=['#8E78B8','#47957D','#C96883','#727D91','#B19A29','#B06835'],lines=new Map();
    for(const event of events)for(const member of event.participants||[]) {
      const values=member.ratings.filter(rating=>Number.isFinite(rating.value)&&rating.path.some(node=>node.id===aspectId)).map(rating=>rating.value);
      if(!values.length)continue;
      if(!lines.has(member.member_id))lines.set(member.member_id,{id:`member-${member.member_id}`,name:member.name,color:colors[lines.size%colors.length],hasChildren:false,values:{}});
      lines.get(member.member_id).values[event.id]=values.reduce((sum,value)=>sum+value,0)/values.length;
    }
    return [...lines.values()];
  }
  static number(value) { return Number.isInteger(value) ? String(value) : value.toFixed(1); }
}
