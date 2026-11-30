'use strict';

// Calculations for comparisons only. Original event scales and ratings never change.
class LifeAnalysisData {
  static scale(record) {
    const min = record?.scale_min, max = record?.scale_max;
    return Number.isFinite(min) && Number.isFinite(max) && min < max ? [min, max] : null;
  }

  static scaleKey(record) {
    const bounds = this.scale(record);
    return bounds ? bounds.join(':') : null;
  }

  static parseScale(key) {
    if (typeof key !== 'string' || !/^-?\d+(?:\.\d+)?:-?\d+(?:\.\d+)?$/.test(key)) return null;
    const [min, max] = key.split(':').map(Number);
    return this.scale({scale_min: min, scale_max: max});
  }

  static scales(profiles) {
    const keys = new Set();
    for (const profile of profiles || []) {
      for (const record of [profile, ...(profile.events || [])]) {
        const key = this.scaleKey(record);
        if (key) keys.add(key);
      }
    }
    return [...keys];
  }

  static aspects(profiles) {
    const nodes = new Map();
    const add = (node, parentId = null) => {
      if (!node || typeof node.id !== 'string' || !node.id || nodes.has(node.id)) return;
      nodes.set(node.id, {
        id: node.id,
        name: node.name || '',
        ...(node.name_en ? {name_en: node.name_en} : {}),
        color: node.color || '#8e78b8',
        parent_id: node.parent_id === undefined ? parentId : node.parent_id,
        archived: Boolean(node.archived)
      });
    };
    // Current names are preferred, but snapshots keep removed historical aspects selectable.
    for (const profile of profiles || []) for (const node of profile.catalog?.aspects || []) add(node);
    for (const profile of profiles || []) for (const event of profile.events || []) {
      for (const rating of event.ratings || []) {
        let parent = null;
        for (const node of rating.path || []) { add(node, parent); parent = node.id; }
      }
    }
    return [...nodes.values()];
  }

  static relative(value, min, max) {
    if (!Number.isFinite(value) || !this.scale({scale_min: min, scale_max: max}) || value < min || value > max) return null;
    if (value === 0) return 0;
    const denominator = value < 0 ? Math.abs(min) : max;
    return denominator > 0 ? value / denominator * 100 : null;
  }

  static average(values) {
    if (!values.length) return null;
    const mean = values.reduce((sum, value) => sum + value / values.length, 0);
    const min = values.reduce((lowest, value) => Math.min(lowest, value), Infinity);
    const max = values.reduce((highest, value) => Math.max(highest, value), -Infinity);
    // Floating-point sums of identical maxima must not push a valid event off its scale.
    return Math.max(min, Math.min(max, mean));
  }

  static validDate(value) {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
    const timestamp = Date.parse(value + 'T00:00:00Z');
    return Number.isFinite(timestamp) && new Date(timestamp).toISOString().slice(0, 10) === value ? value : null;
  }

  static dateBucket(value, granularity = 'event') {
    const date = this.validDate(value);
    if (!date) return null;
    if (granularity === 'month') return date.slice(0, 7) + '-01';
    if (granularity === 'week') {
      const day = new Date(date + 'T00:00:00Z');
      day.setUTCDate(day.getUTCDate() - (day.getUTCDay() + 6) % 7);
      return day.toISOString().slice(0, 10);
    }
    return date;
  }

  static build(profiles, config = {}) {
    const ids = Array.isArray(config.profile_ids) ? new Set(config.profile_ids.map(Number)) : null;
    const seenProfiles = new Set();
    const selected = (profiles || []).filter(profile => {
      if ((ids && !ids.has(Number(profile.item_id))) || seenProfiles.has(profile.item_id)) return false;
      seenProfiles.add(profile.item_id);
      return true;
    });
    const granularity = ['event', 'day', 'week', 'month'].includes(config.granularity) ? config.granularity : 'event';
    const mode = config.scale_mode === 'original' ? 'original' : 'relative';
    const originalBounds = this.parseScale(config.scale_key) || this.parseScale(this.scales(selected)[0]) || [0, 10];
    const originalKey = originalBounds.join(':');
    const from = this.validDate(config.date_from), to = this.validDate(config.date_to);
    const reversedRange = from && to && from > to;
    const dateCandidates = [];
    if (!reversedRange) {
      if (from) dateCandidates.push(this.dateBucket(from, granularity));
      if (to) dateCandidates.push(this.dateBucket(to, granularity));
    }
    let observations = 0, totalEvents = 0, excludedScaleCount = 0;
    let negativeScale = selected.some(profile => (this.scale(profile)?.[0] ?? 0) < 0);
    const series = selected.map(profile => {
      const buckets = new Map(), seenEvents = new Set();
      for (const event of profile.events || []) {
        if (seenEvents.has(event.id)) continue;
        seenEvents.add(event.id);
        const date = this.validDate(event.occurred_on);
        // Approximate dates retain their stored anchor and precision. They are not spread
        // into invented daily observations; filters apply to that same stored anchor.
        if (!date || reversedRange || (from && date < from) || (to && date > to)) continue;
        totalEvents++;
        const bucketDate = this.dateBucket(date, granularity);
        dateCandidates.push(bucketDate);
        const bounds = this.scale(event);
        if (!bounds) continue;
        if (bounds[0] < 0) negativeScale = true;
        const values = (event.ratings || [])
          .filter(rating => Number.isFinite(rating.value) && rating.value >= bounds[0] && rating.value <= bounds[1]
            && Array.isArray(rating.path) && rating.path.some(node => node?.id === config.aspect_id))
          .map(rating => rating.value);
        if (!values.length) continue;
        if (mode === 'original' && bounds.join(':') !== originalKey) { excludedScaleCount++; continue; }
        const originalValue = this.average(values);
        const relativeValue = this.relative(originalValue, ...bounds);
        if (relativeValue === null) continue;
        const value = mode === 'original' ? originalValue : relativeValue;
        const key = granularity === 'event' ? `event:${event.id}` : `${granularity}:${bucketDate}`;
        if (!buckets.has(key)) buckets.set(key, {key, date: bucketDate, values: [], events: []});
        const bucket = buckets.get(key);
        bucket.values.push(value);
        bucket.events.push({...event, originalValue, relativeValue});
        observations++;
      }
      const points = [...buckets.values()].map(bucket => ({
        key: bucket.key,
        date: bucket.date,
        value: this.average(bucket.values),
        events: bucket.events.sort((a, b) => a.occurred_on.localeCompare(b.occurred_on) || Number(a.id) - Number(b.id)),
        count: bucket.events.length
      })).sort((a, b) => a.date.localeCompare(b.date) || Number(a.events[0]?.id) - Number(b.events[0]?.id));
      return {profileId: profile.item_id, name: profile.name, points};
    });
    dateCandidates.sort();
    return {
      series,
      domain: mode === 'original' ? originalBounds : [negativeScale ? -100 : 0, 100],
      dateDomain: dateCandidates.length ? [dateCandidates[0], dateCandidates.at(-1)] : [null, null],
      observations,
      totalEvents,
      excludedScaleCount
    };
  }
}
