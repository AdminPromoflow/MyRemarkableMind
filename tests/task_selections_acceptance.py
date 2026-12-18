import uuid


def run(owner, other, check):
    def create(client, kind, name, **options):
        return client.request('createMindSpaceItem', dict(kind=kind, name=name, client_key=str(uuid.uuid4()), **options))['id']

    parent = create(owner, 'folder', 'People')
    folder = create(owner, 'folder', 'Family', parent_id=parent)
    people = [create(owner, 'life', name, category_key='relationship', parent_id=folder) for name in ['Ana', 'Luis']]
    area = create(owner, 'life', 'An area', category_key='area')
    foreign = create(other, 'life', 'Private', category_key='relationship')
    group = create(owner, 'life', 'Group', category_key='relationship', profile_kind='group', members=[dict(profile_id=people[0])])
    custom = owner.request('saveCategory', dict(name='Extra'))['id']
    other_category = other.request('saveCategory', dict(name='Private'))['id']
    catalog = owner.data()['category_catalog'][0]['id']
    goals = [owner.request('saveGoal', dict(name=name))['id'] for name in ['Connect', 'Learn']]
    choices = [f'folder:{folder}', f'category:{custom}', f'category:{catalog}', f'category:{custom}']
    task = dict(name='Call family', kind='task', recurrence='once', start_date=owner.data()['today'])
    task['id'] = owner.request('saveCalendarEntry', dict(task, category_choices=choices, relationship_ids=people+people, goal_ids=goals))['id']

    def read():
        return next(entry for entry in owner.data()['calendar']['tasks'] if entry['id'] == task['id'])

    def usage(client=owner):
        return {key: {row['id']: row['count'] for row in values}
                for key, values in client.data()['calendar']['picker_usage'].items()}

    saved = read()
    primary = next(c['id'] for c in owner.data()['categories'] if c['source_folder_id'] == folder)
    check(saved['category_ids'] == [primary, custom, catalog] and saved['category_id'] == primary and saved['relationship_ids'] == people,
          'Folder, private and catalog categories and multiple My Life people persist once in a task')
    check({l['goal_id'] for l in owner.data()['goals']['links'] if l['kind'] == 'task' and l['id'] == task['id']} == set(goals),
          'Multiple goals coexist with categories and people')
    stats = usage()
    check(stats['category'][primary] == stats['category'][custom] == stats['goal'][goals[0]] == stats['relationship'][people[0]] == 1,
          'A successful save counts each category, goal and person only once')
    owner.request('saveCalendarEntry', dict(task, category_choices=choices, relationship_ids=people, goal_ids=goals))
    check(usage() == stats, 'Editing without new links does not increase frequency')
    owner.request('deleteCategory', dict(id=custom), 422)
    owner.request('leaveCategory', dict(id=catalog), 422)
    for bad, status in [([foreign], 404), ([area], 404), ([group], 404), ([folder], 404), (['1'], 422), (None, 422)]:
        owner.request('saveCalendarEntry', dict(task, name='Invalid', relationship_ids=bad, category_choices=[]), status)
    owner.request('saveCalendarEntry', dict(task, category_choices=[choices[0], f'category:{other_category}']), 404)
    for invalid in ['new', [False], ['none', 'default'], [None]]:
        owner.request('saveCalendarEntry', dict(task, category_choices=invalid), 422)
    check(read() == saved, 'Invalid selections roll back changes, and secondary categories remain protected')
    owner.request('saveCalendarEntry', dict(task, category_choices=[f'category:{custom}', 'new'], new_category_name='Never persisted', goal_ids=[goals[1]], relationship_ids=[foreign]),404)
    check(usage() == stats, 'Failed saves leave picker history unchanged')
    owner.request('saveCalendarEntry', dict(task, name='Legacy edit', category_choice=choices[0]))
    check(read()['category_ids'] == saved['category_ids'] and read()['relationship_ids'] == people,
          'Older clients preserve extra categories and people on unrelated edits')
    profile = owner.request('lifeProfile', params={'id': people[0]})
    owner.request('saveLifeProfile', dict(id=people[0], version=profile['version'], archived=True))
    owner.request('saveCalendarEntry', dict(task, relationship_ids=people, category_choices=choices[1:3]))
    check(read()['category_ids'] == [custom, catalog] and read()['relationship_ids'] == people, 'An archived relationship can remain on an existing task')
    owner.request('saveCalendarEntry', dict(task, category_choices=[], relationship_ids=[], goal_ids=[]))
    owner.request('saveCalendarEntry', dict(task, relationship_ids=people), 404)
    cleared = read()
    check(cleared['category_id'] is None and not cleared['category_ids'] and not cleared['relationship_ids'], 'Clearing selections persists and archived people cannot be newly assigned')
    owner.request('saveCalendarEntry', dict(task, relationship_ids=people[1:], category_choices=choices))
    owner.request('saveCalendarEntry', dict(task, goal_ids=goals[:1]))
    stats = usage()
    check(stats['category'][custom] == stats['goal'][goals[0]] == stats['relationship'][people[1]] == 2 and
          stats['relationship'][people[0]] == 1 and people[1] not in usage(other).get('relationship',{}),
          'Repeated assignments update all three personal lists without leaking across accounts')
    same = create(owner,'folder','Family')
    owner.request('saveCalendarEntry',dict(task,category_choices=[f'folder:{folder}', f'folder:{same}']))
    check(len(set(read()['category_ids'])) == 2 and owner.data()['calendar']['picker_usage']['category'][0]['id'] == read()['category_ids'][1],
          'Different folders with the same name remain distinct, and adding to an older task updates recency')
    owner.request('deleteCalendarTask', dict(id=task['id']))
    check(owner.request('lifeProfile', params={'id': people[1]})['parent_id'] == folder, 'Deleting a task keeps its nested My Life profiles')

    board = owner.request('createMindSpaceItem', dict(kind='kanban', name='Call list', client_key=str(uuid.uuid4())))
    card = dict(id=str(uuid.uuid4()), title='Call', description='', status='backlog', points=1, goal_ids=goals)
    owner.request('saveMindSpaceItem',dict(id=board['id'], version=board['version'], content=dict(board['content'],cards=[card])))
    before = usage()['goal']
    owner.request('saveCalendarEntry',dict(kind='habit',name='Weekly call',recurrence='pending',category_id=custom,
                                         source_item_id=board['id'],source_card_key=card['id'],goal_ids=goals))
    check(usage()['goal'] == before, 'Scheduling a card as a habit counts the same goal selection once')
