"""Generalized diagram links through real HTTP and MySQL persistence."""
import copy
import uuid


def run(owner, other, guest, check):
    def create(kind, client=owner):
        return client.request('createMindSpaceItem', dict(kind=kind, name='Link QA ' + kind,
            client_key=str(uuid.uuid4())), module='mindspaces')

    def content(item, value):
        return owner.request('saveMindSpaceItem', dict(id=item['id'], version=item['version'],
            content=value), module='mindspaces')

    source = create('diagram')

    def current():
        return next(d for d in owner.request('diagrams', module='diagrams') if d['id'] == source['diagram_id'])

    def save(link, expected=200):
        fresh = current()
        nodes = copy.deepcopy(fresh['nodes'])
        nodes[0]['link'] = link
        return owner.request('saveDiagram', dict(id=fresh['id'], version=fresh['version'],
            name=fresh['name'], nodes=nodes), expected, module='diagrams')

    def link(item, type=None, key=None):
        return dict(item_id=item['id'], target=dict(type=type, id=key) if type else None)

    targets = {kind: create(kind) for kind in ['folder', 'notes', 'spreadsheet', 'kanban', 'scrum', 'habits', 'life', 'files']}
    for item in targets.values():
        saved = save(link(item))
        assert saved['nodes'][0]['link'] == current()['nodes'][0]['link'] == link(item)
    check(True, 'Diagram links to every non-diagram item type persist and reload')

    nested_folder = owner.request('createMindSpaceItem', dict(kind='folder', name='Nested link destination',
        parent_id=targets['folder']['id'], mindspace_id=targets['folder']['mindspace_id'], client_key=str(uuid.uuid4())), module='mindspaces')
    assert save(link(nested_folder))['nodes'][0]['link'] == current()['nodes'][0]['link'] == link(nested_folder)
    owner.request('saveMindSpaceItem', dict(id=nested_folder['id'], version=nested_folder['version'], name='Renamed destination'), module='mindspaces')
    assert current()['nodes'][0]['link'] == link(nested_folder)
    destination = owner.request('createMindSpace', dict(name='Empty linked space', client_key=str(uuid.uuid4())), module='mindspaces')
    space_link = dict(space_id=destination['id'])
    assert save(space_link)['nodes'][0]['link'] == current()['nodes'][0]['link'] == space_link
    owner.request('renameMindSpace', dict(id=destination['id'], name='Renamed linked space'), module='mindspaces')
    assert current()['nodes'][0]['link'] == space_link
    fresh = current()
    legacy = copy.deepcopy(fresh['nodes']); legacy[0].pop('link')
    retained = owner.request('saveDiagram', dict(id=fresh['id'], version=fresh['version'], name=fresh['name'], nodes=legacy), module='diagrams')
    assert retained['nodes'][0]['link'] == space_link
    check(True, 'Nested folders and empty main spaces persist as destinations across renames, reloads and older-client saves')

    private_space = other.request('createMindSpace', dict(name='Private space', client_key=str(uuid.uuid4())), module='mindspaces')
    before = current()
    for invalid in [dict(space_id=private_space['id']), dict(space_id=987654321), dict(space_id=True), dict(space_id=0),
                    dict(space_id=str(destination['id'])), dict(space_id=None), dict(space_id=destination['id'], target=None),
                    dict(space_id=destination['id'], item_id=nested_folder['id']), dict(space_id=destination['id'], diagram_id=source['diagram_id'])]:
        save(invalid,422)
        assert current() == before
    check(True, 'Foreign, missing, malformed and mixed space destinations are rejected without changing the diagram')
    owner.request('deleteMindSpace', dict(id=destination['id']), module='mindspaces')
    assert save(space_link)['nodes'][0]['link'] == space_link
    save(None)
    save(space_link,422)
    check(True, 'Deleting a linked space preserves existing source edits but prevents new links to the missing destination')

    sheet = targets['spreadsheet'] = content(targets['spreadsheet'], dict(rows=200, columns=52,
        cells={'A1': '2', 'B3': '=A1*3'}))
    for address in ['A1', 'B3', 'AA100', 'AZ200']:
        target = link(sheet, 'cell', address)
        assert save(target)['nodes'][0]['link'] == current()['nodes'][0]['link'] == target
    check(True, 'Cell links persist formulas, empty cells and the AZ200 sheet boundary')

    profile = owner.request('saveLifeEvent', dict(profile_id=targets['life']['id'],
        client_key=str(uuid.uuid4()), title='Linked life event', occurred_on='2026-12-11',
        date_precision='day', kind='experience', description='Private event body', ratings=[]))
    event_id = str(profile['saved_event_id'])
    folder = owner.request('createLibraryFolder', dict(id=targets['files']['id'], name='Linked folder', client_key=str(uuid.uuid4())))
    nested = owner.request('createLibraryFolder', dict(id=targets['files']['id'], name='Nested folder', parent_id=folder['id'], client_key=str(uuid.uuid4())))
    for target in [link(targets['life'], 'event', event_id), link(targets['files'], 'file', str(folder['id'])), link(targets['files'], 'file', str(nested['id']))]:
        assert save(target)['nodes'][0]['link'] == current()['nodes'][0]['link'] == target
    check(True, 'Life events and nested library entries persist as precise link targets')
    catalog = owner.request('mindspace', module='mindspaces')['items']
    life_targets = next(item for item in catalog if item['id'] == targets['life']['id'])['link_targets']
    file_targets = next(item for item in catalog if item['id'] == targets['files']['id'])['link_targets']
    assert life_targets == [dict(id=int(event_id), name='Linked life event', occurred_on='2026-12-11')]
    assert next(row for row in file_targets if row['id'] == nested['id'])['parent_id'] == folder['id']
    assert all('bytes' not in row for row in file_targets)
    assert not any(item['id'] in [targets['life']['id'], targets['files']['id']] for item in other.request('mindspace', module='mindspaces')['items'])
    check(True, 'Destination metadata contains owned names and ancestry, without event bodies or file bytes')
    other_profile = create('life', other)
    other_event = other.request('saveLifeEvent', dict(profile_id=other_profile['id'], client_key=str(uuid.uuid4()), title='Private event', occurred_on='2026-12-11', date_precision='day', kind='experience', ratings=[]))
    other_library = create('files', other)
    other_folder = other.request('createLibraryFolder', dict(id=other_library['id'], name='Private file folder', client_key=str(uuid.uuid4())))
    before = current()
    for target in [link(targets['life'],'event',str(other_event['saved_event_id'])), link(other_profile,'event',str(other_event['saved_event_id'])),
                   link(targets['files'],'file',str(other_folder['id'])), link(other_library,'file',str(other_folder['id'])),
                   link(targets['files'],'event',event_id), link(targets['notes'],'event',event_id), link(targets['life'],'file',str(folder['id'])),
                   link(targets['life'],'event','0'), link(targets['files'],'file','01')]:
        save(target,422)
        assert current() == before
    check(True, 'Foreign, cross-document, wrong-kind and malformed event/file destinations are rejected atomically')
    save(link(targets['life'],'event',event_id))
    event = next(row for row in profile['events'] if row['id'] == int(event_id))
    owner.request('deleteLifeEvent', dict(id=event['id'], version=event['version']))
    save(None)
    save(link(targets['life'],'event',event_id),422)
    save(link(targets['files'],'file',str(nested['id'])))
    owner.request('deleteLibraryEntry',dict(id=targets['files']['id'],entry_id=folder['id']))
    save(None)
    save(link(targets['files'],'file',str(nested['id'])),422)
    check(True, 'Deleted events and files cannot receive new links, including removed folder descendants')

    for kind in ['kanban', 'scrum']:
        card_id = str(uuid.uuid4())
        board = targets[kind] = content(targets[kind], dict(cards=[dict(id=card_id,
            title='Specific card', description='', status='todo', points=2)]))
        target = link(board, 'card', card_id)
        assert save(target)['nodes'][0]['link'] == current()['nodes'][0]['link'] == target
    check(True, 'Kanban and Scrum links keep the selected card ID')

    for kind, statuses in [('kanban', ['backlog', 'todo', 'doing', 'done']), ('scrum', ['backlog', 'todo', 'doing', 'done'])]:
        for status in statuses:
            target = link(targets[kind], 'column', status)
            assert save(target)['nodes'][0]['link'] == current()['nodes'][0]['link'] == target
    check(True, 'All Scrum and Kanban columns persist as link targets, including empty columns')
    target = link(targets['scrum'], 'column', 'todo')
    save(target)
    updated = copy.deepcopy(targets['scrum']['content'])
    updated['cards'][0]['status'] = 'doing'
    targets['scrum'] = content(targets['scrum'], updated)
    assert current()['nodes'][0]['link'] == target
    assert save(target)['nodes'][0]['link'] == target
    check(True, 'Moving cards between columns does not change a saved column destination')
    custom_id = str(uuid.uuid4())
    updated['columns'].append(dict(id=custom_id, name='Review'))
    updated['cards'][0]['status'] = custom_id
    targets['scrum'] = content(targets['scrum'], updated)
    target = link(targets['scrum'], 'column', custom_id)
    assert save(target)['nodes'][0]['link'] == current()['nodes'][0]['link'] == target
    check(True, 'Links to custom board columns persist by stable ID alongside their cards')

    habits = targets['habits'] = owner.request('addMindSpaceHabit', dict(id=targets['habits']['id'],
        version=targets['habits']['version'], habit=dict(name='Link target habit', category_id=0,
        goal=1, unit='session')), module='mindspaces')
    habit_id = str(habits['content']['habit_ids'][0])
    target = link(habits, 'habit', habit_id)
    assert save(target)['nodes'][0]['link'] == current()['nodes'][0]['link'] == target
    check(True, 'A link selects a real owned habit within its habit document')

    private = create('spreadsheet', other)
    private_board = create('scrum', other)
    before = current()
    invalid = [link(private), link(source), dict(item_id=987654321, target=None),
        dict(item_id=True, target=None), dict(item_id=str(sheet['id']), target=None),
        dict(item_id=sheet['id']), dict(item_id=sheet['id'], diagram_id=before['id'], target=None),
        dict(item_id=sheet['id'], target=[]), link(sheet, 'cell', 3),
        link(sheet, 'card', str(uuid.uuid4())), link(targets['notes'], 'cell', 'A1'),
        link(targets['kanban'], 'card', str(uuid.uuid4())), link(habits, 'habit', '987654321'),
        link(targets['folder'], 'unknown', 'anything'), link(private_board, 'column', 'todo'),
        link(sheet, 'column', 'todo'), link(targets['notes'], 'column', 'todo'),
        link(targets['kanban'], 'column', custom_id), link(targets['scrum'], 'column', 'archived'),
        link(targets['scrum'], 'column', 'In progress'), link(targets['scrum'], 'column', 'todo<script>')]
    invalid += [link(sheet, 'cell', address) for address in ['A0', 'A01', 'a1', 'BA1', 'A201', 'A1:B3', 'A1<script>']]
    for value in invalid:
        save(value, 422)
        assert current() == before
    check(True, 'Foreign, missing, wrong-kind, out-of-bounds and malformed targets fail atomically')

    payload = dict(id=before['id'], version=before['version'], name=before['name'], nodes=before['nodes'])
    other.request('saveDiagram', payload, 404, module='diagrams')
    guest.request('saveDiagram', payload, 401, module='diagrams')
    owner.request('saveDiagram', payload, 419, csrf=False, module='diagrams')
    owner.request('saveDiagram', dict(payload, version=before['version']-1), 409, module='diagrams')
    check(current() == before, 'Item link edits retain authentication, ownership, CSRF and version protection')

    saved = save(link(sheet, 'cell', 'B3'))
    legacy = copy.deepcopy(saved['nodes'])
    legacy[0].pop('link')
    retained = owner.request('saveDiagram', dict(id=saved['id'], version=saved['version'],
        name=saved['name'], nodes=legacy), module='diagrams')
    check(retained['nodes'][0]['link'] == link(sheet, 'cell', 'B3'), 'Older clients preserve generalized links when omitting link')

    owner.request('deleteMindSpaceItem', dict(id=sheet['id'], version=sheet['version']), module='mindspaces')
    saved = save(link(sheet, 'cell', 'B3'))
    check(saved['nodes'][0]['link'] == link(sheet, 'cell', 'B3'), 'An unchanged link to a deleted document does not block saving the source')
    save(link(sheet, 'cell', 'A1'), 422)
    card_id = targets['kanban']['content']['cards'][0]['id']
    save(link(targets['kanban'], 'card', card_id))
    targets['kanban'] = content(targets['kanban'], dict(cards=[]))
    save(link(targets['kanban'], 'card', card_id))
    save(None)
    save(link(targets['kanban'], 'card', card_id), 422)
    save(link(habits, 'habit', habit_id))
    content(habits, dict(habit_ids=[]))
    save(None)
    save(link(habits, 'habit', habit_id), 422)
    check(current()['nodes'][0].get('link') is None, 'Removed cards or detached habits cannot receive new links, and existing links can be removed')
