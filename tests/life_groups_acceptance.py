"""Groups have their own events; member observations never expose private profiles."""
import uuid


def run(owner, other, guest, check):
    key = lambda: str(uuid.uuid4())

    def call(action, body=None, client=owner, expected=200, params=None):
        return client.request(action, body, expected, params=params)

    space = call('createMindSpace', {'name': 'Life groups acceptance', 'client_key': key()})
    individual = call('createMindSpaceItem', {'kind': 'life', 'name': 'Ana', 'category_key': 'relationship',
        'mindspace_id': space['id'], 'client_key': key(), 'scale_min': 0, 'scale_max': 100})
    foreign = call('createMindSpaceItem', {'kind': 'life', 'name': 'Private person', 'category_key': 'relationship',
        'client_key': key()}, client=other)
    members = [{'profile_id': individual['id']}] + [{'name': name, 'category_key': category, 'client_key': key()}
        for name, category in [('Trabajo', 'area'), ('Reuniones', 'situation'), ('Interrupciones', 'trigger'), ('Mis límites', 'personal')]]
    payload = {'kind': 'life', 'profile_kind': 'group', 'name': 'Nuestro equipo', 'category_key': 'personal',
        'mindspace_id': space['id'], 'client_key': key(), 'scale_min': -10, 'scale_max': 10, 'members': members}
    group = call('createMindSpaceItem', payload)
    assert call('createMindSpaceItem', payload)['id'] == group['id']

    def profile(client=owner):
        return call('lifeProfile', client=client, params={'id': group['id']})

    p = profile()
    assert p['profile_kind'] == 'group' and len(p['members']) == 5
    assert [m['category_key'] for m in p['members']] == ['relationship', 'area', 'situation', 'trigger', 'personal']
    assert p['members'][0]['item_id'] == individual['id']
    assert next(x for x in owner.data()['life']['profiles'] if x['item_id'] == group['id'])['profile_kind'] == 'group'
    check(True, 'Named groups persist mixed existing/new members from all five categories without retry duplicates')

    count = len(owner.data()['mindspace']['items'])
    for invalid in [[], [{'profile_id': foreign['id']}], [{'profile_id': group['id']}],
                    [{'profile_id': individual['id']}, {'profile_id': individual['id']}]]:
        call('createMindSpaceItem', {**payload, 'client_key': key(), 'members': invalid},
             expected=404 if invalid == [{'profile_id': foreign['id']}] else 409 if len(invalid) == 2 else 422)
        assert len(owner.data()['mindspace']['items']) == count
    call('createMindSpaceItem', {**payload, 'client_key': key(), 'members': [
        {'name': 'Must roll back', 'category_key': 'relationship', 'client_key': key()}, {'profile_id': foreign['id']}]}, expected=404)
    assert len(owner.data()['mindspace']['items']) == count
    call('lifeProfile', client=guest, params={'id': group['id']}, expected=401)
    call('lifeProfile', client=other, params={'id': group['id']}, expected=404)
    check(True, 'Group creation is atomic, rejects empty/duplicate/nested/foreign members, and remains private')

    ids = [m['item_id'] for m in p['members']]
    entries = [{'member_id': ident, 'description': f'Observación de {index}',
                'ratings': [{'aspect_id': 'emotion-happy-5-0', 'value': value}]}
               for index, (ident, value) in enumerate(zip(ids, [0, -3, 7, 1, 5]))]
    event_payload = {'profile_id': group['id'], 'client_key': key(), 'title': 'La reunión del equipo',
        'occurred_on': '2026-11-30', 'kind': 'experience', 'description': 'Contexto común',
        'ratings': [{'aspect_id': 'emotion-fear-1-0', 'value': 2}], 'participants': entries}
    result = call('saveLifeEvent', event_payload)
    event = next(e for e in result['events'] if e['id'] == result['saved_event_id'])
    assert len(event['participants']) == 5 and [e['ratings'][0]['value'] for e in event['participants']] == [0, -3, 7, 1, 5]
    assert all(len(e['ratings'][0]['path']) == 3 for e in event['participants'])
    assert len(call('saveLifeEvent', event_payload)['events']) == 1
    assert call('lifeProfile', params={'id': individual['id']})['events'] == []
    call('saveLifeEvent', {**event_payload, 'client_key': key(), 'participants': entries + [entries[0]]}, expected=422)
    call('saveLifeEvent', {**event_payload, 'client_key': key(), 'participants': [{'member_id': foreign['id'], 'description': 'No'}]}, expected=422)
    call('saveLifeEvent', {**event_payload, 'client_key': key(), 'profile_id': individual['id']}, expected=422)
    call('saveLifeEvent', {**event_payload, 'id': event['id'], 'version': 0}, expected=409)
    call('saveLifeEvent', {**event_payload, 'id': event['id'], 'version': event['version']}, client=other, expected=404)
    check(True, 'One group event saves separate signed ratings and notes per member without altering individual histories')

    call('saveMindSpaceItem', {'id': individual['id'], 'version': individual['version'], 'name': 'Ana actualizada'})
    updated = call('saveLifeProfile', {'id': group['id'], 'version': p['version'], 'scale_min': -100, 'scale_max': 100,
        'members': [{'profile_id': ident} for ident in ids[1:]]})
    assert len(updated['members']) == 4 and updated['events'][0]['participants'][0]['name'] == 'Ana'
    assert call('lifeProfile', params={'id': individual['id']})['name'] == 'Ana actualizada'
    old_saved = call('saveLifeEvent', {**event_payload, 'id': event['id'], 'version': event['version']})
    old_event = next(e for e in old_saved['events'] if e['id'] == event['id'])
    assert old_event['scale_min'] == -10 and old_event['participants'][0]['name'] == 'Ana'
    call('saveLifeEvent', {**event_payload, 'client_key': key()}, expected=422)
    call('saveLifeProfile', {'id': group['id'], 'version': p['version'], 'members': members}, expected=409)
    check(True, 'Removing or renaming members preserves old event snapshots, scales and profiles; stale edits fail')

    catalog = owner.data()['life']['catalog']
    reflection = {'id': key(), 'name': 'Aprendizaje de cada integrante', 'name_en': 'Member learning',
                  'parent_id': None, 'color': '#8877aa', 'archived': False, 'event_kind': 'reflection'}
    catalog = call('saveLifeCatalog', {'entity': 'aspects', 'version': catalog['version'], 'entry': reflection})
    mixed_entries = [dict(entries[1], kind='experience'), dict(entries[2], kind='reflection',
        ratings=[{'aspect_id': reflection['id'], 'value': 4}]),
        dict(entries[3], kind='plan', ratings=[], description='Plan personal')]
    mixed_payload = {**event_payload, 'client_key': key(), 'ratings': [], 'participants': mixed_entries}
    mixed = call('saveLifeEvent', mixed_payload)
    mixed_event = next(e for e in mixed['events'] if e['id'] == mixed['saved_event_id'])
    assert [m['kind'] for m in mixed_event['participants']] == ['experience', 'reflection', 'plan']
    assert mixed_event['participants'][1]['ratings'][0]['value'] == 4
    for invalid in ['unknown', 'experience']:
        bad_entries = [dict(mixed_entries[1], kind=invalid)]
        call('saveLifeEvent', {**mixed_payload, 'client_key': key(), 'participants': bad_entries}, expected=422)
    catalog = call('saveLifeCatalog', {'entity': 'aspects', 'version': catalog['version'],
        'entry': dict(reflection, archived=True)})
    mixed = call('saveLifeEvent', {**mixed_payload, 'id': mixed_event['id'], 'version': mixed_event['version'], 'kind': 'plan'})
    edited = next(e for e in mixed['events'] if e['id'] == mixed_event['id'])
    assert edited['participants'][1]['ratings'][0]['path'] == mixed_event['participants'][1]['ratings'][0]['path']
    check(True, 'Member event types and charts persist independently, reject wrong catalogs and preserve historical ratings')

    shared_payload = {**event_payload, 'client_key': key(), 'title': 'Solo esta experiencia', 'is_shared': True,
        'participants': [entries[1]], 'ratings': []}
    shared_result = call('saveLifeEvent', shared_payload)
    shared_id = shared_result['saved_event_id']
    invitation = call('shareLifeProfile', {'profile_id': group['id'], 'email': other.boot()['user']['email']})['shares'][0]
    call('respondLifeShare', {'id': invitation['id'], 'status': 'accepted'}, client=other)
    visible = profile(other)
    assert visible['profile_kind'] == 'group' and visible['members'] == []
    assert [e['id'] for e in visible['events']] == [shared_id]
    assert [e['member_id'] for e in visible['events'][0]['participants']] == [ids[1]]
    assert any(n['id'] == 'emotion-happy-5-0' for n in visible['catalog']['aspects'])
    assert all(n['id'] != 'emotion-fear-1-0' for n in visible['catalog']['aspects'])
    call('lifeProfile', client=other, params={'id': ids[1]}, expected=404)
    assert next(x for x in other.data()['life']['profiles'] if x['item_id'] == group['id'])['profile_kind'] == 'group'
    call('saveLifeProfile', {'id': group['id'], 'version': updated['version'], 'members': [{'profile_id': foreign['id']}]}, client=other, expected=404)
    call('shareLifeProfile', {'profile_id': group['id'], 'id': invitation['id']})
    call('lifeProfile', client=other, params={'id': group['id']}, expected=404)
    check(True, 'Shared groups expose only shared event observations and never grant access to member profiles')
