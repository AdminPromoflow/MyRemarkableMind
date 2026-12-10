"""Daily habit skips persist without penalizing progress or changing another user."""
import datetime


def run(owner, other, guest, check):
    today = owner.data()['today']
    yesterday = (datetime.date.fromisoformat(today) - datetime.timedelta(days=1)).isoformat()
    tomorrow = (datetime.date.fromisoformat(today) + datetime.timedelta(days=1)).isoformat()
    entry = dict(kind='habit', name='Skip habit acceptance', recurrence='daily', start_date=yesterday, goal=2)
    habit = owner.request('saveCalendarEntry', entry)['id']
    payload = dict(habit_id=habit, date=today, skipped=True)
    records = lambda client: [c for c in client.boot()['data']['completions'] if c['habit_id'] == habit]
    group = lambda: owner.request('group', params=dict(habit_id=habit, start=yesterday, end=today))
    guest.request('skipHabit', payload, 401, module='habits')
    owner.request('skipHabit', payload, 419, csrf=False, module='habits')
    other.request('skipHabit', payload, 404)
    owner.request('skipHabit', dict(payload, user_id=other.boot()['user']['id']), 403)
    for value in ['true', 1, None, [], {}]:
        owner.request('skipHabit', dict(payload, skipped=value), 422)
    owner.request('skipHabit', dict(payload, date=tomorrow), 422)
    owner.request('skipHabit', dict(payload, date='2024-02-30'), 422)
    owner.request('complete', dict(habit_id=habit, date=yesterday, amount=2))
    owner.request('skipHabit', payload, module='habits')
    owner.request('skipHabit', payload)
    logs = records(owner)
    check(len(logs) == 2 and next(c for c in logs if c['completed_on'] == today)['skipped'] == 1,
          'Daily skip persists through bootstrap and retries do not duplicate the occurrence')
    member = group()['members'][0]
    check(member['completed'] == 1 and member['expected'] == 1 and member['percent'] == 100,
          'A skipped day is excluded from both expected and completed shared progress')
    owner.request('skipHabit', dict(payload, date=yesterday))
    check(group()['average'] is None and group()['members'][0]['expected'] == 0,
          'An entirely skipped period contributes no negative group average')
    owner.request('skipHabit', dict(payload, date=yesterday, skipped=False))
    owner.request('skipHabit', dict(payload, skipped=False))
    owner.request('skipHabit', dict(payload, skipped=False))
    check(len(records(owner)) == 1 and group()['members'][0]['percent'] == 50,
          'Undo is idempotent and restores the original denominator and previous completion')
    owner.request('complete', dict(habit_id=habit, date=today, amount=1, note='Keep this private note'))
    owner.request('skipHabit', payload)
    owner.request('skipHabit', dict(payload, skipped=False))
    log = next(c for c in records(owner) if c['completed_on'] == today)
    check(log['amount'] == '1.00' and log['goal_at_time'] == '2.00' and log['note'] == 'Keep this private note' and not log['skipped'],
          'Undo preserves partial progress, its recorded goal and its private note')
    owner.request('skipHabit', payload)
    owner.request('complete', dict(habit_id=habit, date=today, amount=2))
    check(group()['members'][0]['percent'] == 100 and not any(c['skipped'] for c in records(owner)),
          'Completing a skipped habit includes it again without changing other dates')
    owner.request('skipHabit', payload)
    owner.request('complete', dict(habit_id=habit, date=today, amount=0))
    check(not any(c['completed_on'] == today for c in records(owner)), 'Clearing a skipped habit returns it to unrecorded')

    owner.request('share', dict(email=other.boot()['user']['email'], habit_ids=[habit], permission='viewer'))
    invitation = next(i for i in other.data()['incoming'] if i['habit_id'] == habit)
    other.request('respond', dict(id=invitation['id'], status='accepted'))
    other.request('skipHabit', payload, 403)
    receipt = next(i for i in owner.data()['outgoing'] if i['habit_id'] == habit)
    owner.request('changeShare', dict(id=receipt['id'], permission='participant', progress_visibility='detailed'))
    other.request('skipHabit', dict(payload, date=yesterday), 422)
    other.request('skipHabit', payload)
    check(not any(c['completed_on'] == today for c in records(owner)) and records(other)[0]['skipped'] == 1,
          'Participants skip only their own occurrence after joining; viewers cannot skip')
    hidden = next(m for m in group()['members'] if m['user_id'] == other.boot()['user']['id'])
    check(hidden['visibility'] == 'none' and 'history' not in hidden and 'expected' not in hidden,
          'Skip state respects progress privacy until the participant consents')
    owner.request('changeShare', dict(id=receipt['id'], status='revoked'))
    other.request('skipHabit', dict(payload, skipped=False), 404)
    owner.request('archiveHabit', dict(id=habit))
    owner.request('skipHabit', payload, 422)
    owner.request('archiveHabit', dict(id=habit, status='active'))
    owner.request('saveCalendarEntry', dict(entry, id=habit, recurrence='weekly', schedule_days=[datetime.date.fromisoformat(today).isoweekday()]))
    owner.request('skipHabit', dict(payload, date=yesterday), 422)
    owner.request('saveCalendarEntry', dict(entry, id=habit, recurrence='pending'))
    owner.request('skipHabit', payload, 422)
    owner.request('deleteHabit', dict(id=habit))
    check(not records(owner) and not records(other), 'Deleting a habit removes skipped records too')
    task = owner.request('saveCalendarEntry', dict(kind='task', name='Task cannot be skipped', recurrence='once', start_date=today))['id']
    owner.request('skipHabit', dict(id=task, date=today, skipped=True), 404)
    owner.request('deleteCalendarTask', dict(id=task))
    check(True, 'Archived, unscheduled, pending, future and task-only requests cannot skip a habit')
