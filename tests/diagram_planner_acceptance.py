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
