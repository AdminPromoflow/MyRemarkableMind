"""Timeframes, private folders and persistent goal ordering."""


def run(owner, other, guest, check):
    guest.request('saveGoalFolder', {'name': 'Private'}, 401)
    owner.request('saveGoalFolder', {'name': 'Private'}, 419, csrf=False)
    owner.request('saveGoalFolder', {'name': ' '}, 422)
    folder = owner.request('saveGoalFolder', {'name': 'Health'})['id']
    foreign = other.request('saveGoalFolder', {'name': 'Private folder'})['id']
    check(all(f['id'] != foreign for f in owner.data()['goals']['folders']), 'Goal folders are private and require login, CSRF and a name')
    other.request('saveGoalFolder', {'id': folder, 'name': 'Stolen'}, 404)
    other.request('deleteGoalFolder', {'id': folder}, 404)
    owner.request('saveGoalFolder', {'id': folder, 'name': 'Wellbeing'})
    check(next(f for f in owner.data()['goals']['folders'] if f['id'] == folder)['name'] == 'Wellbeing', 'Owners can rename their folders')
    second_folder = owner.request('saveGoalFolder', {'name': 'Learning'})['id']
    third_folder = owner.request('saveGoalFolder', {'name': 'Projects'})['id']
    def folder_order():
        return [f['id'] for f in owner.data()['goals']['folders']]
    original_order = folder_order()
    guest.request('moveGoalFolder', {'id': folder}, 401)
    owner.request('moveGoalFolder', {'id': folder}, 419, csrf=False)
    other.request('moveGoalFolder', {'id': folder}, 404)
    owner.request('moveGoalFolder', {'id': foreign}, 404)
    owner.request('moveGoalFolder', {'id': folder, 'before_id': foreign}, 404)
    owner.request('moveGoalFolder', {'id': folder, 'before_id': folder}, 422)
    owner.request('moveGoalFolder', {'before_id': folder}, 422)
    check(folder_order() == original_order, 'Unauthorized folder reorders and invalid anchors leave order intact')
    owner.request('moveGoalFolder', {'id': third_folder, 'before_id': folder}, module='goals')
    expected = original_order.copy(); expected.remove(third_folder); expected.insert(expected.index(folder), third_folder)
    check(folder_order() == expected, 'A folder can move before the first folder and persist on a fresh read')
    owner.request('moveGoalFolder', {'id': third_folder})
    check(folder_order() == original_order, 'A folder can move to the end')
    owner.request('moveGoalFolder', {'id': third_folder, 'before_id': second_folder})
    owner.request('saveGoalFolder', {'id': third_folder, 'name': 'Personal projects'})
    reordered = folder_order()
    fourth_folder = owner.request('saveGoalFolder', {'name': 'New folder'})['id']
    check(folder_order() == reordered + [fourth_folder], 'Renaming keeps manual order and new folders append without resetting it')
    owner.request('moveGoalFolder', {'id': folder, 'before_id': second_folder})
    check(folder_order().index(third_folder) < folder_order().index(folder) < folder_order().index(second_folder) and fourth_folder in folder_order(), 'Anchor-based moves retain folders added after a client last loaded the list')
    ids = []
    for timeframe in ['daily', 'weekly', 'monthly', 'yearly', 'decade', 'custom']:
        data = dict(name='Goal '+timeframe, timeframe=timeframe, folder_id=folder)
        if timeframe == 'custom': data.update(duration_amount=18, duration_unit='months')
        saved = owner.request('saveGoal', data)
        ids.append(saved['id'])
        check(saved['timeframe'] == timeframe and saved['folder_id'] == folder, 'Goal timeframe persists: '+timeframe)
    custom = ids[-1]
    owner.request('saveGoal', {'id': custom, 'name': 'Legacy edit'})
    saved = next(g for g in owner.data()['goals']['items'] if g['id'] == custom)
    check(saved['duration_amount'] == 18 and saved['duration_unit'] == 'months' and saved['folder_id'] == folder, 'Omitted timeframe, custom duration and folder survive older clients')
    for invalid in [dict(timeframe='forever'), dict(timeframe='custom', duration_amount=0, duration_unit='days'), dict(timeframe='custom', duration_amount=1.5, duration_unit='months'), dict(timeframe='custom', duration_amount=1, duration_unit='hours')]:
        owner.request('saveGoal', dict(name='Invalid', **invalid), 422)
    owner.request('saveGoal', dict(name='Private', folder_id=foreign), 404)
    check(not any(g['name'] == 'Invalid' for g in owner.data()['goals']['items']), 'Invalid timeframes and foreign folders cannot create partial goals')

    def order(fid):
        return [g['id'] for g in owner.data()['goals']['items'] if g['folder_id'] == fid]

    owner.request('moveGoal', dict(id=ids[-1], folder_id=folder, before_id=ids[0]))
    expected = [ids[-1], *ids[:-1]]
    check(order(folder) == expected, 'A goal can move before the first card and its order survives a fresh read')
    owner.request('moveGoal', dict(id=ids[-1], folder_id=folder))
    check(order(folder) == ids, 'A goal can move to the end of its folder')
    owner.request('moveGoal', dict(id=ids[2], folder_id=None))
    check(ids[2] in order(None) and ids[2] not in order(folder), 'Dragging a goal out of a folder persists')
    owner.request('moveGoal', dict(id=ids[2], folder_id=folder, before_id=ids[3]))
    check(order(folder) == ids, 'Dragging back to a specific position restores the intended order')
    foreign_goal = other.request('saveGoal', {'name': 'Foreign goal', 'folder_id': foreign})['id']
    other.request('moveGoal', dict(id=ids[0], folder_id=foreign), 404)
    owner.request('moveGoal', dict(id=ids[0], folder_id=foreign), 404)
    owner.request('moveGoal', dict(id=ids[0], folder_id=folder, before_id=foreign_goal), 404)
    owner.request('moveGoal', dict(id=ids[0], folder_id=None, before_id=ids[1]), 422)
    check(order(folder) == ids, 'Unauthorized moves and anchors from another folder leave order unchanged')
    today = owner.data()['today']
    task = owner.request('saveCalendarEntry', dict(kind='task', name='Linked goal activity', recurrence='once', start_date=today, goal_ids=[ids[0]]))['id']
    owner.request('deleteGoalFolder', {'id': folder})
    data = owner.data()
    check(not any(f['id'] == folder for f in data['goals']['folders']) and all(id in order(None) for id in ids), 'Deleting a folder preserves its goals in No folder')
    check(any(l['goal_id'] == ids[0] and l['kind'] == 'task' and l['id'] == task for l in data['goals']['links']), 'Folder removal preserves activity associations and progress')
    owner.request('saveGoal', {'id': custom, 'name': 'Weekly now', 'timeframe': 'weekly'})
    saved = next(g for g in owner.data()['goals']['items'] if g['id'] == custom)
    check(saved['duration_amount'] is None and saved['duration_unit'] is None, 'Switching from custom to a preset clears only custom duration fields')
