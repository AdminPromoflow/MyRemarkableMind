"""Private projects reference existing goals and own only the order of their links."""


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
    check(projects()[pid] == {'id': pid, 'name': 'Book <draft>', 'goal_ids': [first, third, second]}
          and projects()[empty]['goal_ids'] == [first, second], 'Each project has an independent order, retained on rename')
    owner.request('changeProjectGoals', {'id': pid, 'remove_ids': [first]})
    owner.request('deleteProject', {'id': empty})
    check(empty not in projects() and projects()[pid]['goal_ids'] == [third, second] and owner.data()['goals'] == original,
          'Removing a goal or deleting a project preserves goals, folder order and activity links')
    owner.request('deleteGoal', {'id': third})
    check(projects()[pid]['goal_ids'] == [second], 'Deleting an original goal cleans up only its own project links')
    owner.request('deleteProject', {'id': pid})
    for gid in [first, second]:
        owner.request('deleteGoal', {'id': gid})
    other.request('deleteGoal', {'id': foreign})
    owner.request('deleteGoalFolder', {'id': folder})
