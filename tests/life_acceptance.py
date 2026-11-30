import uuid

def run(owner, other, guest, check):
    def call(action, body=None, client=owner, expected=200, params=None):
        return client.request(action, body, expected, params=params)

    def key():
        return str(uuid.uuid4())

    space = call('createMindSpace', {'name': 'Life acceptance', 'client_key': key()})
    payload = {
        'kind': 'life', 'name': 'Mi historia de prueba', 'mindspace_id': space['id'],
        'parent_id': None, 'client_key': key(), 'category_key': 'relationship',
        'description': 'Descripción privada', 'scale_min': -10, 'scale_max': 10
    }
    item = call('createMindSpaceItem', payload)
    assert call('createMindSpaceItem', payload)['id'] == item['id']

    def profile():
        return call('lifeProfile', params={'id': item['id']})

    p = profile()
    assert p['content_folder_id']
    assert any(x['item_id'] == item['id'] for x in owner.data()['life']['profiles'])
    assert any(x['id'] == item['id'] for x in owner.data()['mindspace']['items'])
    call('lifeProfile', client=other, expected=404, params={'id': item['id']})
    call('lifeProfile', client=guest, expected=401, params={'id': item['id']})
    check(True, 'Life profiles have one identity in both indexes and remain private')
    event_data = {
        'profile_id': item['id'], 'client_key': key(),
        'title': 'Una conversación', 'occurred_on': '2026-05-17',
        'date_precision': 'month', 'kind': 'experience',
        'description': 'Mi reflexión', 'is_shared': False,
        'ratings': [{'aspect_id': 'emotion-happy-5-0', 'value': -7}]
    }
    saved = call('saveLifeEvent', event_data)
    event = saved['events'][0]
    assert saved['saved_event_id'] == event['id']
    assert event['occurred_on'] == '2026-05-01'
    assert event['ratings'][0]['value'] == -7
    assert len(event['ratings'][0]['path']) == 3
    assert len(call('saveLifeEvent', event_data)['events']) == 1
    call('saveLifeEvent', event_data, client=other, expected=404)
    call('saveLifeProfile', {'id': item['id'], 'version': p['version'], 'scale_min': -1000, 'scale_max': 1000})
    old = profile()['events'][0]
    assert (old['scale_min'], old['scale_max']) == (-10, 10)
    call('saveLifeEvent', {**event_data, 'id': old['id'], 'version': 0}, expected=409)
    call('saveLifeEvent', {**event_data, 'id': old['id'], 'version': old['version'], 'ratings': [{'aspect_id': 'emotion-happy-5-0', 'value': -100}]}, expected=422)
    new_data = {**event_data, 'client_key': key(), 'title': 'Otro momento', 'is_shared': True, 'ratings': [{'aspect_id': 'emotion-happy-5-0', 'value': 0}]}
    newer = call('saveLifeEvent', new_data)
    public_event = next(e for e in newer['events'] if e['id'] == newer['saved_event_id'])
    assert public_event['scale_min'] == -1000
    assert public_event['ratings'][0]['value'] == 0
    check(True, 'Ratings retain historical scales, zero and negative values')
    catalog = owner.data()['life']['catalog']
    custom = {'id': key(), 'name': 'Claridad', 'parent_id': None, 'color': '#558877', 'archived': False}
    updated = call('saveLifeCatalog', {'entity': 'aspects', 'version': catalog['version'], 'entry': custom})
    call('saveLifeCatalog', {'entity': 'aspects', 'version': updated['version'], 'entry': {**custom, 'parent_id': custom['id']}}, expected=422)
    assert all(n['id'] != custom['id'] for n in other.data()['life']['catalog']['aspects'])

    # Each event type owns an independent editable graph; legacy nodes are Experience.
    scoped = {}
    for kind in ['reflection', 'achievement', 'plan']:
        entry = {**custom, 'id': key(), 'event_kind': kind}
        updated = call('saveLifeCatalog', {'entity': 'aspects', 'version': updated['version'], 'entry': entry})
        scoped[kind] = entry
        assert next(n for n in updated['aspects'] if n['id'] == entry['id'])['event_kind'] == kind
    call('saveLifeCatalog', {'entity': 'aspects', 'version': updated['version'],
         'entry': {**scoped['reflection'], 'parent_id': custom['id']}}, expected=422)
    call('saveLifeCatalog', {'entity': 'aspects', 'version': updated['version'],
         'entry': {**scoped['reflection'], 'event_kind': 'plan'}}, expected=422)
    call('saveLifeCatalog', {'entity': 'aspects', 'version': updated['version'],
         'entry': {**custom, 'id': key(), 'event_kind': 'invalid'}}, expected=422)
    for kind, entry in scoped.items():
        scoped_event = {**event_data, 'client_key': key(), 'kind': kind,
                        'ratings': [{'aspect_id': entry['id'], 'value': 3}]}
        saved = call('saveLifeEvent', scoped_event)
        saved_event = next(e for e in saved['events'] if e['id'] == saved['saved_event_id'])
        assert saved_event['kind'] == kind and saved_event['ratings'][0]['aspect_id'] == entry['id']
        call('saveLifeEvent', {**scoped_event, 'client_key': key(),
             'ratings': [{'aspect_id': 'emotion-fear-0-0', 'value': 3}]}, expected=422)
        call('saveLifeEvent', {**scoped_event, 'id': saved_event['id'], 'version': saved_event['version'],
             'kind': 'experience'}, expected=422)
    removed = {**scoped['reflection'], 'archived': True}
    updated = call('saveLifeCatalog', {'entity': 'aspects', 'version': updated['version'], 'entry': removed})
    call('saveLifeEvent', {**event_data, 'client_key': key(), 'kind': 'reflection',
         'ratings': [{'aspect_id': removed['id'], 'value': 2}]}, expected=422)
    updated = call('saveLifeCatalog', {'entity': 'aspects', 'version': updated['version'],
                   'entry': {**removed, 'archived': False}})
    assert not next(n for n in updated['aspects'] if n['id'] == removed['id'])['archived']
    check(True, 'Editable event graphs remain separate, reject cross-type ratings and support removal/restoration')
    check(True, 'Custom feelings are private and cannot form a cycle')
    resources = {}
    for kind in ['notes', 'kanban', 'spreadsheet', 'diagram', 'habits', 'files', 'goal']:
        request = {'profile_id': item['id'], 'event_id': public_event['id'], 'client_key': key(), 'kind': kind, 'name': 'Life ' + kind}
        result = call('createLifeResource', request)
        resources[kind] = result
        assert result['item']['parent_id'] == p['content_folder_id']
        assert call('createLifeResource', request)['resource_id'] == result['resource_id']
        preview = call('lifeResource', params={'id': result['resource_id']})
        assert preview['item']['kind'] == kind
        call('lifeResource', client=other, expected=404, params={'id': result['resource_id']})
    goal_id = resources['goal']['item']['content']['goal_id']
    assert any(g['id'] == goal_id for g in owner.data()['goals']['items'])
    note = resources['notes']['item']
    call('saveMindSpaceItem', {'id': note['id'], 'version': note['version'], 'content': {'text': 'Texto actualizado'}})
    preview = call('lifeResource', params={'id': resources['notes']['resource_id']})
    assert preview['item']['content']['text'] == 'Texto actualizado'
    check(True, 'Every content type opens its canonical item; goals also appear in My Goals')
    email = other.boot()['user']['email']
    shared = call('shareLifeProfile', {'profile_id': item['id'], 'email': email})
    invitation = shared['shares'][0]
    call('respondLifeShare', {'id': invitation['id'], 'status': 'accepted'}, client=other)
    call('updateLifeResource', {'id': resources['notes']['resource_id'], 'is_shared': True})
    visible = call('lifeProfile', client=other, params={'id': item['id']})
    assert [e['id'] for e in visible['events']] == [public_event['id']]
    assert [r['id'] for r in visible['resources']] == [resources['notes']['resource_id']]
    assert 'content_folder_id' not in visible
    call('lifeResource', client=other, params={'id': resources['notes']['resource_id']})
    call('lifeResource', client=other, expected=404, params={'id': resources['kanban']['resource_id']})
    call('saveLifeComment', {'event_id': public_event['id'], 'body': 'Comentario compartido'}, client=other)
    call('saveLifeComment', {'event_id': old['id'], 'body': 'No permitido'}, client=other, expected=404)
    call('saveLifeEvent', {**new_data, 'id': public_event['id'], 'version': public_event['version']}, client=other, expected=404)
    check(True, 'Recipients can comment on shared events but cannot edit reflections')
    call('shareMindSpace', {'target': 'space', 'id': space['id'], 'email': email, 'permissions': {'edit': True, 'delete': True}})
    folder_share = next(s for s in owner.data()['mindspace_shares']['outgoing'] if s['space_id'] == space['id'])
    call('respondMindSpaceShare', {'id': folder_share['id'], 'status': 'accepted'}, client=other)
    workspace = call('sharedMindSpace', client=other, params={'id': folder_share['id']})
    visible_ids = {x['id'] for x in workspace['workspace']['mindspace']['items']}
    assert item['id'] not in visible_ids
    assert note['id'] not in visible_ids
    call('sharedMindSpaceAction', {'share_id': folder_share['id'], 'action': 'deleteMindSpace', 'data': {'id': space['id']}}, client=other, expected=403)
    check(True, 'Sharing a folder cannot expose or delete protected Life contents')
    call('shareLifeProfile', {'profile_id': item['id'], 'id': invitation['id']})
    call('lifeProfile', client=other, expected=404, params={'id': item['id']})
    call('lifeResource', client=other, expected=404, params={'id': resources['notes']['resource_id']})
    check(True, 'Revoking access immediately blocks profile and content reads')
    goal_item = resources['goal']['item']
    renamed = call('saveMindSpaceItem', {'id': goal_item['id'], 'version': goal_item['version'], 'name': 'Meta renombrada desde su archivo'})
    goal = next(g for g in owner.data()['goals']['items'] if g['id'] == goal_id)
    assert goal['name'] == renamed['name']
    call('saveGoal', {**goal, 'name': 'Meta renombrada desde Mis metas'})
    current = call('lifeResource', params={'id': resources['goal']['resource_id']})
    assert current['item']['name'] == 'Meta renombrada desde Mis metas'
    call('saveMindSpaceItem', {'id': renamed['id'], 'version': renamed['version'], 'name': 'Versión antigua'}, expected=409)
    check(True, 'Goal names synchronize in both directions and reject stale edits')
    attached = call('createLifeResource', {'profile_id': item['id'], 'event_id': old['id'], 'client_key': key(), 'kind': 'notes', 'name': 'Nota conservada', 'is_shared': True})
    after = call('deleteLifeEvent', {'id': old['id'], 'version': old['version']})
    kept = next(r for r in after['resources'] if r['id'] == attached['resource_id'])
    assert kept['event_id'] is None and kept['is_shared'] == 0
    assert call('lifeResource', params={'id': kept['id']})['item']['id'] == attached['item']['id']
    check(True, 'Deleting an event preserves its files without making them shared')
