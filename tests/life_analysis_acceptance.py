"""Private saved comparisons and fresh, permission-filtered My Life observations."""
import copy
import uuid


def run(owner, other, guest, check):
    def call(action, body=None, client=owner, expected=200, params=None):
        return client.request(action, body, expected, params=params)

    def key():
        return str(uuid.uuid4())

    def batch(ids, client=owner):
        return call('lifeAnalysis', client=client, params={'ids': ','.join(map(str, ids))})

    space = call('createMindSpace', {'name': 'Life analysis acceptance', 'client_key': key()})

    def make_profile(name, category, client=owner, minimum=-10, maximum=10):
        payload = {'kind': 'life', 'name': name, 'client_key': key(), 'category_key': category,
                   'scale_min': minimum, 'scale_max': maximum, 'description': 'Private profile description'}
        if client is owner:
            payload['mindspace_id'] = space['id']
        return call('createMindSpaceItem', payload, client=client)['id']

    relationship = make_profile('Nuestra relación', 'relationship')
    area = make_profile('Trabajo', 'area', minimum=0, maximum=1000)
    other_profile = make_profile('Perfil de otra persona', 'situation', client=other)

    def save_event(profile_id, title, value, *, shared=False, date='2026-11-29', precision='day', aspect='emotion-happy-5-0'):
        result = call('saveLifeEvent', {'profile_id': profile_id, 'client_key': key(), 'title': title,
                      'occurred_on': date, 'date_precision': precision, 'kind': 'experience',
                      'description': 'Private details are not part of comparison payloads',
                      'is_shared': shared, 'ratings': [{'aspect_id': aspect, 'value': value}]})
        return next(event for event in result['events'] if event['id'] == result['saved_event_id'])

    private_event = save_event(relationship, 'Private reflection', -7)
    shared_event = save_event(relationship, 'Shared reflection', 0, shared=True, date='2026-11-30')
    area_event = save_event(area, 'Work reflection', 750, date='2026-04-17', precision='month')
    requested = [area, relationship, other_profile, 999999999]
    result = batch(requested)
    assert [p['item_id'] for p in result['profiles']] == [area, relationship]
    assert result['unavailable_ids'] == [other_profile, 999999999]
    relation = result['profiles'][1]
    assert [e['ratings'][0]['value'] for e in relation['events']] == [-7, 0]
    assert result['profiles'][0]['events'][0]['occurred_on'] == '2026-04-01'
    assert result['profiles'][0]['events'][0]['date_precision'] == 'month'
    assert 'description' not in relation and 'resources' not in relation and 'shares' not in relation
    assert all('description' not in e and 'client_key' not in e for e in relation['events'])
    check(True, 'Analysis batches combine accessible profile types, preserve dates and signed ratings, and omit unrelated private fields')

    assert batch([]) == {'profiles': [], 'unavailable_ids': []}
    assert batch([relationship], other) == {'profiles': [], 'unavailable_ids': [relationship]}
    call('lifeAnalysis', client=guest, params={'ids': str(relationship)}, expected=401)
    call('lifeAnalysisViews', client=guest, expected=401)
    call('lifeAnalysis', {}, expected=405)
    call('saveLifeAnalysisView', params={'name': 'Not a GET mutation'}, expected=405)
    check(True, 'Analysis endpoints require authentication and enforce read/write methods')

    for malformed in ['0', '-1', '1.5', '1e2', 'true', '1,,2', '01', f'{relationship},{relationship}', '9007199254740992', ','.join(map(str, range(1, 502)))]:
        call('lifeAnalysis', params={'ids': malformed}, expected=422)
    check(True, 'Analysis IDs reject malformed, duplicate, unsafe and oversized selections')

    config = {'profile_ids': [relationship, area], 'aspect_id': 'emotion-happy',
              'scale_mode': 'relative', 'scale_key': '', 'date_from': '2026-01-01',
              'date_to': '2026-12-31', 'granularity': 'event'}
    created = call('saveLifeAnalysisView', {'name': 'Mi comparación', 'config': config})['view']
    assert created['name'] == 'Mi comparación' and created['config'] == config and created['version'] == 1
    assert any(view == created for view in call('lifeAnalysisViews')['views'])
    assert all(view['id'] != created['id'] for view in call('lifeAnalysisViews', client=other)['views'])
    call('saveLifeAnalysisView', {'id': created['id'], 'version': created['version'], 'name': 'Intrusion', 'config': config}, client=other, expected=404)
    call('deleteLifeAnalysisView', {'id': created['id'], 'version': created['version']}, client=other, expected=404)
    check(True, 'Named analysis views persist privately and cannot be listed, changed or deleted by another user')

    owner.request('saveLifeAnalysisView', {'name': 'CSRF test', 'config': config}, 419, csrf=False)
    invalid = [
        {'profile_ids': []}, {'profile_ids': [relationship, relationship]}, {'profile_ids': [str(relationship)]},
        {'profile_ids': [True]}, {'profile_ids': list(range(1, 502))}, {'aspect_id': ''}, {'aspect_id': 'x' * 65},
        {'aspect_id': '../private'}, {'scale_mode': 'automatic'}, {'scale_key': '-10:10.5'},
        {'scale_key': '10:0'}, {'scale_key': '-1000001:10'}, {'scale_key': '0:1000001'},
        {'scale_key': None}, {'date_from': '2026-02-30'}, {'date_from': '2027-01-01'},
        {'date_from': None}, {'granularity': 'minute'}, {'surprise': True},
    ]
    for change in invalid:
        call('saveLifeAnalysisView', {'name': 'Invalid', 'config': {**config, **change}}, expected=422)
    missing = copy.deepcopy(config)
    del missing['aspect_id']
    call('saveLifeAnalysisView', {'name': 'Missing config key', 'config': missing}, expected=422)
    call('saveLifeAnalysisView', {'name': 'Too long' * 20, 'config': config}, expected=422)
    call('saveLifeAnalysisView', {'name': 'Wrong version', 'version': 1, 'config': config}, expected=422)
    call('saveLifeAnalysisView', {'name': 'Unavailable profile', 'config': {**config, 'profile_ids': [other_profile]}}, expected=404)
    check(True, 'Saved view configuration is strictly validated, bounded and CSRF protected')

    updated_config = {**config, 'scale_mode': 'original', 'scale_key': '-10:10', 'granularity': 'month'}
    updated = call('saveLifeAnalysisView', {'id': created['id'], 'version': created['version'], 'name': 'Comparación mensual', 'config': updated_config})['view']
    assert updated['id'] == created['id'] and updated['version'] == 2 and updated['config'] == updated_config
    call('saveLifeAnalysisView', {'id': created['id'], 'version': created['version'], 'name': 'Stale', 'config': config}, expected=409)
    call('deleteLifeAnalysisView', {'id': created['id'], 'version': created['version']}, expected=409)
    assert next(v for v in call('lifeAnalysisViews')['views'] if v['id'] == updated['id']) == updated
    check(True, 'Named views use optimistic versions for edits and deletion without overwriting newer settings')

    # The latest reading must change even though the life profile version stays unchanged.
    before = call('lifeProfile', params={'id': relationship})
    call('saveLifeEvent', {**shared_event, 'id': shared_event['id'], 'version': shared_event['version'],
                         'ratings': [{'aspect_id': 'emotion-happy-5-0', 'value': 8}]})
    after = call('lifeProfile', params={'id': relationship})
    assert before['version'] == after['version']
    fresh = batch([relationship])['profiles'][0]
    assert next(e for e in fresh['events'] if e['id'] == shared_event['id'])['ratings'][0]['value'] == 8
    call('saveLifeProfile', {'id': relationship, 'version': after['version'], 'scale_min': -1000, 'scale_max': 1000})
    fresh = batch([relationship])['profiles'][0]
    assert fresh['scale_min'] == -1000 and fresh['scale_max'] == 1000
    assert all((e['scale_min'], e['scale_max']) == (-10, 10) for e in fresh['events'])
    check(True, 'Polling analysis reads fresh event changes and preserves their original scales')

    catalog = owner.data()['life']['catalog']
    custom_id = key()
    call('saveLifeCatalog', {'entity': 'aspects', 'version': catalog['version'],
                            'entry': {'id': custom_id, 'name': 'Aspecto secreto '+custom_id[:8], 'parent_id': None, 'color': '#447788', 'archived': False}})
    save_event(relationship, 'Secret custom feeling', -500, aspect=custom_id)
    email = other.boot()['user']['email']
    invitation_profile = call('shareLifeProfile', {'profile_id': relationship, 'email': email})
    invitation = next(s for s in invitation_profile['shares'] if s['recipient_email'] == email)
    call('respondLifeShare', {'id': invitation['id'], 'status': 'accepted'}, client=other)
    mixed = batch([relationship, other_profile, area], other)
    assert [p['permission'] for p in mixed['profiles']] == ['viewer', 'owner']
    assert mixed['unavailable_ids'] == [area]
    visible = mixed['profiles'][0]
    assert [e['id'] for e in visible['events']] == [shared_event['id']]
    assert all(node['id'] != custom_id for node in visible['catalog']['aspects'])
    assert [kind['id'] for kind in visible['catalog']['types']] == ['relationship']
    assert set(visible['catalog']) == {'types', 'aspects'}
    check(True, 'Mixed own/shared analysis includes only shared events and their visible classification nodes')

    shared_view = call('saveLifeAnalysisView', {'name': 'Con permiso', 'config': {**config, 'profile_ids': [relationship, other_profile]}}, client=other)['view']
    call('shareLifeProfile', {'profile_id': relationship, 'id': invitation['id']})
    revoked = batch([relationship, other_profile], other)
    assert revoked['unavailable_ids'] == [relationship]
    assert [p['item_id'] for p in revoked['profiles']] == [other_profile]
    retained = next(v for v in call('lifeAnalysisViews', client=other)['views'] if v['id'] == shared_view['id'])
    assert retained['config']['profile_ids'] == [relationship, other_profile]
    call('saveLifeAnalysisView', {'id': shared_view['id'], 'version': shared_view['version'], 'name': 'No new access', 'config': retained['config']}, client=other, expected=404)
    check(True, 'Saved comparison membership never grants access after a profile share is revoked')

    area_item = next(item for item in owner.data()['mindspace']['items'] if item['id'] == area)
    call('deleteMindSpaceItem', {'id': area, 'version': area_item['version']})
    deleted = batch([relationship, area])
    assert deleted['unavailable_ids'] == [area] and [p['item_id'] for p in deleted['profiles']] == [relationship]
    assert next(v for v in call('lifeAnalysisViews')['views'] if v['id'] == updated['id'])['config']['profile_ids'] == [relationship, area]
    remaining = call('deleteLifeAnalysisView', {'id': updated['id'], 'version': updated['version']})
    assert all(v['id'] != updated['id'] for v in remaining['views'])
    assert batch([relationship])['profiles'][0]['item_id'] == relationship
    call('deleteLifeAnalysisView', {'id': updated['id'], 'version': updated['version']}, expected=404)
    check(True, 'Removed profile IDs are reported unavailable and deleting a view preserves the original profiles')
