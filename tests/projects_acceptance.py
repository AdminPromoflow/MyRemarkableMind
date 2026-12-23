"""Private projects reference existing resources and own only the order of their links."""
import uuid


def run(owner, other, guest, check):
    def projects():
        return {p['id']: p for p in owner.data()['projects']}

    guest.request('saveProject', {'name': 'Private'}, 401, module='projects')
    owner.request('saveProject', {'name': 'Private'}, 419, csrf=False, module='projects')
    owner.request('saveProject', {'name': 'Private'}, 404, module='goals')
    owner.request('saveProject', {'name': ' '}, 422)
    owner.request('saveProject', {'name': 'a' * 191}, 422)
    folder = owner.request('saveGoalFolder', {'name': 'Project folder'})['id']
    first, second, third = [
        owner.request('saveGoal', {'name': name, 'folder_id': folder})['id']
        for name in ['Outline', 'First draft', 'Final edits']
    ]
    foreign = other.request('saveGoal', {'name': 'Unrelated'})['id']
    owner.request('saveProject', {'name': 'Invalid', 'goal_ids': [first, foreign]}, 404)
    owner.request('saveProject', {'name': 'Invalid', 'goal_ids': [str(first)]}, 422)
    check(not projects(), 'Invalid projects and foreign goals roll back the whole creation')
    original = owner.data()['goals']
    pid = owner.request('saveProject', {'name': 'Book', 'goal_ids': [second, first, first]}, module='projects')['id']
    empty = owner.request('saveProject', {'name': 'Blog'})['id']
    check(projects()[empty]['goal_ids'] == [] and projects()[pid]['goal_ids'] == [second, first],
          'Empty projects persist and goal selection order survives without duplicates')
    for action, values in [
        ('saveProject', {'name': 'Other'}),
        ('deleteProject', {}),
        ('changeProjectGoals', {'add_ids': [foreign]}),
        ('moveProjectGoal', {'goal_id': first, 'direction': 'up'}),
    ]:
        other.request(action, dict(id=pid, **values), 404)
    owner.request('changeProjectGoals', {'id': pid, 'remove_ids': [second], 'add_ids': [foreign]}, 404)
    owner.request('changeProjectGoals', {'id': pid, 'remove_ids': [first], 'add_ids': [first]}, 422)
    owner.request('moveProjectGoal', {'id': pid, 'goal_id': third, 'direction': 'up'}, 404)
    owner.request('moveProjectGoal', {'id': pid, 'goal_id': first, 'direction': 'sideways'}, 422)
    check(not other.data()['projects'] and projects()[pid]['goal_ids'] == [second, first],
          'Projects are private and invalid link or order changes leave existing links intact')
    owner.request('changeProjectGoals', {'id': empty, 'add_ids': [first, second]})
    owner.request('changeProjectGoals', {'id': pid, 'add_ids': [third, first]})
    owner.request('moveProjectGoal', {'id': pid, 'goal_id': first, 'direction': 'up'})
    owner.request('moveProjectGoal', {'id': pid, 'goal_id': second, 'direction': 'down'})
    owner.request('saveProject', {'id': pid, 'name': 'Book <draft>'})
    check(projects()[pid]['name'] == 'Book <draft>' and projects()[pid]['goal_ids'] == [first, third, second]
          and projects()[empty]['goal_ids'] == [first, second], 'Each project has an independent order, retained on rename')
    owner.request('changeProjectGoals', {'id': pid, 'remove_ids': [first]})
    owner.request('deleteProject', {'id': empty})
    check(empty not in projects() and projects()[pid]['goal_ids'] == [third, second] and owner.data()['goals'] == original,
          'Removing a goal or deleting a project preserves goals, folder order and activity links')
    owner.request('deleteGoal', {'id': third})
    check(projects()[pid]['goal_ids'] == [second], 'Deleting an original goal cleans up only its own project links')
    def entries():
        return [(row['type'], row['id']) for row in projects()[pid]['entries']]

    new_note = dict(kind='notes', name='Editorial notes', initial_text='Private draft', client_key=str(uuid.uuid4()))
    payload = dict(id=pid, type='item', create=new_note)
    guest.request('addProjectResource', payload, 401)
    owner.request('addProjectResource', payload, 419, csrf=False)
    other.request('addProjectResource', payload, 404)
    owner.request('addProjectResource', dict(payload, create=dict(new_note, kind='goal')), 422)
    owner.request('addProjectResource', dict(payload, create=dict(new_note, id=second)), 422)
    note = owner.request('addProjectResource', payload, module='projects')['id']
    assert owner.request('addProjectResource', payload)['id'] == note
    category = owner.request('saveCategory', {'name': 'Project activities'})['id']
    habit_data = dict(name='Read', category_id=category, recurrence='daily', start_date=owner.data()['today'])
    habit = owner.request('addProjectResource', dict(id=pid, type='habit', create=habit_data))['id']
    other_project = other.request('saveProject', {'name': 'Unrelated'})['id']
    for kind, ref in [('item', note), ('habit', habit)]:
        link = dict(id=pid, type=kind, ref=ref)
        other.request('addProjectResource', dict(link, id=other_project), 404)
        other.request('removeProjectResource', link, 404)
        other.request('moveProjectEntry', dict(link, direction='up'), 404)
        owner.request('addProjectResource', link)
    check(entries() == [('goal', second), ('item', note), ('habit', habit)] and not other.data()['projects'][0]['entries'],
          'Creating and linking project resources is private, retries never duplicate a link')
    owner.request('moveProjectEntry', dict(id=pid, type='habit', ref=habit, direction='up'))
    owner.request('moveProjectGoal', dict(id=pid, goal_id=second, direction='down'))
    owner.request('changeProjectGoals', dict(id=pid, add_ids=[first]))
    check(entries() == [('habit', habit), ('goal', second), ('item', note), ('goal', first)],
          'Resources, individual habits and goals share one persistent order')
    owner.request('removeProjectResource', dict(id=pid, type='item', ref=note))
    original_note = next(row for row in owner.data()['mindspace']['items'] if row['id'] == note)
    check(original_note['content']['text'] == 'Private draft' and ('item', note) not in entries(),
          'Removing a project link leaves the original note and contents intact')
    owner.request('addProjectResource', dict(id=pid, type='item', ref=note))
    owner.request('deleteHabit', dict(id=habit))
    check(('habit', habit) not in entries(), 'Deleting the original habit cleans up the project link')
    other.request('deleteProject', dict(id=other_project))
    owner.request('deleteProject', {'id': pid})
    owner.request('deleteMindSpaceItem', dict(id=note, version=original_note['version']))
    for gid in [first, second]:
        owner.request('deleteGoal', {'id': gid})
    other.request('deleteGoal', {'id': foreign})
    owner.request('deleteGoalFolder', {'id': folder})
