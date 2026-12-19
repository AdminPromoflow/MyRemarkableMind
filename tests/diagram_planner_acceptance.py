"""Planner/diagram synchronization through transactional HTTP endpoints."""
import copy
import datetime
import uuid


def run(owner, other, guest, check):
    today = owner.data()['today']
    habit_key, manual_key = str(uuid.uuid4()), str(uuid.uuid4())
    diagram = owner.request('saveDiagram', dict(name='Planner checkboxes', client_key=str(uuid.uuid4()), nodes=[
        dict(id='root', parent_id=None, text='Task'),
        dict(id=habit_key, parent_id='root', text='Habit', checkbox=True),
        dict(id=manual_key, parent_id='root', text='Task', checkbox=True),
    ]))

    def current():
        return next(d for d in owner.data()['diagrams'] if d['id'] == diagram['id'])

    def state(key):
        key = {'habit':habit_key, 'manual':manual_key}.get(key, key)
        return next(n['checkbox'] for n in current()['nodes'] if n['id'] == key)

    task = dict(kind='task', name='Task', recurrence='once', start_date=today,
                source_diagram_id=diagram['id'], source_node_key='root')
    task_id = owner.request('saveCalendarEntry', task)['id']
    created = current()
    check(state('root') is False and state('manual') is True and created['version'] == diagram['version'] + 1,
          'Scheduling a diagram task adds an unchecked box, preserving other nodes and advancing its version')
    complete = dict(id=task_id, date=today, completed=True)
    guest.request('completeCalendarTask', complete, 401)
    owner.request('completeCalendarTask', complete, 419, csrf=False)
    other.request('completeCalendarTask', complete, 404)
    future = (datetime.date.fromisoformat(today) + datetime.timedelta(days=1)).isoformat()
    owner.request('completeCalendarTask', dict(complete, date=future), 422)
    owner.request('completeCalendarTask', dict(complete, completed='true'), 422)
    check(current() == created, 'Rejected completions cannot modify diagram checkboxes')
    owner.request('completeCalendarTask', complete, module='calendar')
    completed = current()
    expected = copy.deepcopy(created['nodes'])
    expected[0]['checkbox'] = True
    check(completed['nodes'] == expected and completed['version'] == created['version'] + 1,
          'Completing a task updates only its linked checkbox and persists it through reload')
    owner.request('completeCalendarTask', complete)
    owner.request('saveCalendarEntry', dict(task, id=task_id, name='Renamed task'))
    check(current() == completed, 'Duplicate completion and activity edits preserve the checked box without version churn')
    owner.request('saveDiagram', dict(id=diagram['id'], version=created['version'], name=created['name'], nodes=created['nodes']), 409)
    check(state('root') is True, 'A stale diagram save cannot overwrite activity completion')
    owner.request('completeCalendarTask', dict(complete, completed=False))
    check(state('root') is False and state('manual') is True, 'Undoing completion unchecks only its linked node')

    unrelated = owner.request('saveCalendarEntry', {k:v for k,v in task.items() if not k.startswith('source_')})['id']
    baseline = current()
    owner.request('completeCalendarTask', dict(complete, id=unrelated))
    check(current() == baseline, 'Matching activity names do not affect diagram nodes without a source link')

    habit_data = dict(task, kind='habit', recurrence='daily', source_node_key=habit_key, goal=3)
    habit_id = owner.request('saveCalendarEntry', habit_data)['id']
    check(state('habit') is False, 'Scheduling a habit initializes an unchecked box even on a previously checked node')
    owner.request('complete', dict(habit_id=habit_id, date=today, amount=1))
    check(state('habit') is False, 'Partial habit progress leaves its diagram checkbox unchecked')
    owner.request('share', dict(email=other.boot()['user']['email'], habit_ids=[habit_id], permission='participant'))
    invitation = next(i for i in other.data()['incoming'] if i['habit_id'] == habit_id)
    other.request('respond', dict(id=invitation['id'], status='accepted'))
    baseline = current()
    other.request('complete', dict(habit_id=habit_id, date=today, amount=3))
    check(current() == baseline, 'A shared participant’s progress never changes the owner’s diagram')
    owner.request('saveCalendarEntry', dict(habit_data, id=habit_id, goal=10))
    owner.request('complete', dict(habit_id=habit_id, date=today, amount=3))
    check(state('habit') is True, 'Habit completion uses the recorded goal for that date after later goal edits')
    owner.request('complete', dict(habit_id=habit_id, date=today, amount=2))
    check(state('habit') is False, 'Reducing habit progress below its recorded goal clears the checkbox')
    owner.request('complete', dict(habit_id=habit_id, date=today, amount=3))
    owner.request('complete', dict(habit_id=habit_id, date=today, amount=0))
    check(state('habit') is False, 'Removing habit completion also unchecks the diagram')

    latest = current()
    remaining = [n for n in latest['nodes'] if n['id'] != habit_key]
    owner.request('saveDiagram', dict(id=diagram['id'], version=latest['version'], name=latest['name'], nodes=remaining))
    baseline = current()
    owner.request('complete', dict(habit_id=habit_id, date=today, amount=10))
    check(current() == baseline, 'Deleted diagram nodes do not prevent completion or get recreated')
    owner.request('deleteDiagram', dict(id=diagram['id'], version=baseline['version']))
    owner.request('completeCalendarTask', complete)
    owner.request('complete', dict(habit_id=habit_id, date=today, amount=0))
    check(not any(d['id'] == diagram['id'] for d in owner.data()['diagrams']), 'Deleted diagrams do not block linked task or habit progress')
    for entry_id in [task_id, unrelated]:
        owner.request('deleteCalendarTask', dict(id=entry_id))
    owner.request('deleteHabit', dict(id=habit_id))
    reverse_sync(owner, other, guest, check)


def reverse_sync(owner, other, guest, check):
    today = owner.data()['today']
    yesterday = (datetime.date.fromisoformat(today) - datetime.timedelta(days=1)).isoformat()
    tomorrow = (datetime.date.fromisoformat(today) + datetime.timedelta(days=1)).isoformat()
    habit_key, future_key = str(uuid.uuid4()), str(uuid.uuid4())
    diagram = owner.request('saveDiagram', dict(name='Two-way checkboxes', client_key=str(uuid.uuid4()), nodes=[
        dict(id='root', parent_id=None, text='Past task'),
        dict(id=habit_key, parent_id='root', text='Daily habit'),
        dict(id=future_key, parent_id='root', text='Future task'),
    ]))
    base = dict(kind='task', name='Linked task', recurrence='once', source_diagram_id=diagram['id'])
    task = owner.request('saveCalendarEntry', dict(base, start_date=yesterday, source_node_key='root'))['id']
    future = owner.request('saveCalendarEntry', dict(base, start_date=tomorrow, source_node_key=future_key))['id']
    habit_data = dict(base, kind='habit', name='Daily habit', recurrence='daily', start_date=yesterday, source_node_key=habit_key, goal=3)
    habit = owner.request('saveCalendarEntry', habit_data)['id']

    def current():
        return next(d for d in owner.data()['diagrams'] if d['id'] == diagram['id'])

    def payload(changes):
        saved = current()
        nodes = copy.deepcopy(saved['nodes'])
        for node in nodes:
            if node['id'] in changes:
                node['checkbox'] = changes[node['id']]
        return dict(id=saved['id'], version=saved['version'], name=saved['name'], nodes=nodes, checkbox_changes=list(changes))

    change = payload({'root': True})
    guest.request('saveDiagram', change, 401)
    owner.request('saveDiagram', change, 419, csrf=False)
    other.request('saveDiagram', change, 404)
    saved = owner.request('saveDiagram', change)
    check(saved['planner_updates'] == [dict(kind='task', id=task, date=yesterday, completed=True)]
          and any(c['task_id'] == task and c['completed_on'] == yesterday for c in owner.data()['calendar']['completions']),
          'Checking a diagram task records its original scheduled date and returns confirmed progress atomically')
    owner.request('saveDiagram', change, 409)
    owner.request('saveDiagram', payload({'root': False}))
    check(not any(c['task_id'] == task for c in owner.data()['calendar']['completions']), 'Unchecking the diagram removes the task completion from My day to day')

    before = current()
    owner.request('saveDiagram', payload({'root': True, future_key: True}), 422)
    check(current() == before and not any(c['task_id'] in [task, future] for c in owner.data()['calendar']['completions']),
          'A future activity rejects an entire branch checkbox edit without partial diagram or calendar writes')
    owner.request('saveCalendarEntry', dict(base, id=future, recurrence='pending', source_node_key=future_key))
    saved = owner.request('saveDiagram', payload({future_key: True}))
    check(saved['planner_updates'] == [dict(kind='task', id=future, pending_completed_on=today)]
          and next(n for n in current()['nodes'] if n['id'] == future_key)['checkbox'] is True
          and not any(c['task_id'] == future for c in owner.data()['calendar']['completions']),
          'A pending task checked from a diagram stays undated and has no scheduled occurrence')
    owner.request('completeCalendarTask', dict(id=future, pending=True, completed=False))
    check(next(n for n in current()['nodes'] if n['id'] == future_key)['checkbox'] is False,
          'Unchecking in Pendings also unchecks the linked diagram')
    owner.request('completeCalendarTask', dict(id=future, pending=True, completed=True))
    saved = owner.request('saveDiagram', payload({future_key: False}))
    check(saved['planner_updates'] == [dict(kind='task', id=future, pending_completed_on=None)]
          and next(e for e in owner.data()['calendar']['tasks'] if e['id'] == future)['pending_completed_on'] is None,
          'Unchecking in the diagram also reopens the pending task')

    owner.request('complete', dict(habit_id=habit, date=yesterday, amount=3, note='Yesterday'))
    check(next(n for n in current()['nodes'] if n['id'] == habit_key)['checkbox'] is False,
          'A recurring diagram checkbox represents today, independently of historical completion')
    stale = payload({})
    next(n for n in stale['nodes'] if n['id'] == habit_key)['checkbox'] = True
    stale['nodes'][0]['text'] = 'Text edited after a day change'
    owner.request('saveDiagram', stale)
    check(not any(c['habit_id'] == habit and c['completed_on'] == today for c in owner.data()['completions']),
          'Saving unrelated text with a stale checkbox never fabricates today’s habit progress')
    owner.request('complete', dict(habit_id=habit, date=today, amount=1, note='Keep this note'))
    owner.request('saveCalendarEntry', dict(habit_data, id=habit, goal=10))
    saved = owner.request('saveDiagram', payload({habit_key: True}))
    record = saved['planner_updates'][0]['record']
    check(float(record['amount']) == 3 and float(record['goal_at_time']) == 3 and record['note'] == 'Keep this note',
          'Checking a diagram habit reaches its recorded goal while preserving its note')
    owner.request('saveDiagram', payload({habit_key: False}))
    logs = [c for c in owner.data()['completions'] if c['habit_id'] == habit]
    check(len(logs) == 1 and logs[0]['completed_on'] == yesterday, 'Unchecking a diagram habit removes only today’s completion and keeps its history')

    item_id = current()['mindspace_item_id']
    owner.request('shareMindSpace', dict(target='item', id=item_id, email=other.boot()['user']['email'], permissions=dict(edit=True)))
    share = next(s for s in other.data()['mindspace_shares']['incoming'] if s['item_id'] == item_id)
    other.request('respondMindSpaceShare', dict(id=share['id'], status='accepted'))
    other.request('sharedMindSpaceAction', dict(share_id=share['id'], action='saveDiagram', data=payload({'root': True})))
    check(not any(c['task_id'] == task for c in owner.data()['calendar']['completions'])
          and next(n for n in current()['nodes'] if n['id'] == 'root')['checkbox'] is False,
          'A shared diagram editor cannot mark the owner’s private task as completed')
    owner.request('revokeMindSpaceShare', dict(id=share['id']))
    for task_id in [task, future]:
        owner.request('deleteCalendarTask', dict(id=task_id))
    owner.request('deleteHabit', dict(id=habit))
    owner.request('deleteDiagram', dict(id=diagram['id'], version=current()['version']))
