"""Inspect only the messages created by one isolated HTTP request."""
import json
import re
import uuid
from pathlib import Path


def messages_during(request):
    mailbox = Path(__file__).resolve().parent / '.runtime' / 'mail'
    before = set(mailbox.glob('*.json'))
    result = request()
    messages = [json.loads(path.read_text()) for path in set(mailbox.glob('*.json')) - before]
    return result, messages


def run(sender, recipient, guest, other, check, base):
    email = 'recovery@example.test'
    me = sender.boot()['user']
    sender.request('language', {'language': 'es'})
    space = sender.request('createMindSpace', {'name': 'Private space', 'client_key': str(uuid.uuid4())})
    life = sender.request('createMindSpaceItem', {
        'kind': 'life', 'name': 'Private profile', 'mindspace_id': space['id'],
        'category_key': 'relationship', 'client_key': str(uuid.uuid4()),
    })
    category = sender.request('saveCategory', {'name': 'Private category', 'color': '#B8A4D4'})['id']

    def habit(name):
        return sender.request('saveHabit', {
            'name': name, 'category_id': category, 'goal': 1, 'schedule_days': [1, 2, 3, 4, 5, 6, 7],
            'start_date': sender.data()['today'],
        })['id']

    def request(action, payload, kind, to=email):
        result, messages = messages_during(lambda: sender.request(action, payload))
        assert len(messages) == 1 and messages[0]['to'] == to
        body = messages[0]['body']
        assert 'Private' not in body and 'Private' not in messages[0]['subject']
        assert 'MyRemarkable Mind' in messages[0]['subject']
        link = re.search(re.escape(base + '/#invitation=' + kind + '-') + r'([a-f0-9]+)\s*$', body)
        assert link
        if to == email:
            assert len(link[1]) == 64 and '7 días' in body
            assert link[1] not in json.dumps(sender.data())
        return result, link[1]

    first, second = habit('Private one'), habit('Private two')
    selection = {'email': email, 'habit_ids': [first, second], 'invitation_message': 'Private message'}
    _, batch = request('share', selection, 'habit')
    assert not messages_during(lambda: sender.request('share', selection))[1]
    _, snapshot = request('share', {'email': email, 'category_id': category}, 'habit')
    future = habit('Private future')
    ms = {'email': email, 'target': 'space', 'id': space['id']}
    _, old_link = request('shareMindSpace', ms, 'mindspace')
    share = next(s for s in sender.data()['mindspace_shares']['outgoing'] if s['space_id'] == space['id'])
    resend = {'kind': 'mindspace', 'id': share['id']}
    other.request('resendInvitation', resend, 404)
    _, current_link = request('resendInvitation', resend, 'mindspace')
    assert current_link != old_link
    profile = {'email': email, 'profile_id': life['id']}
    result, life_link = request('shareLifeProfile', profile, 'life')
    life_id = result['shares'][0]['id']
    assert not messages_during(lambda: sender.request('shareLifeProfile', profile))[1]
    check(True, 'Each new invitation or authorized resend creates one localized email without private content, including multi-habit selections')

    _, direct = request('shareMindSpace', dict(ms, email=other.boot()['user']['email']), 'mindspace', other.boot()['user']['email'])
    assert int(direct) in {row['id'] for row in other.data()['mindspace_shares']['incoming']}
    for address in [me['email'], 'bob@example.test']:  # Bob was suspended.
        assert not messages_during(lambda: sender.request('shareMindSpace', dict(ms, email=address)))[1]
    check(True, 'A registered recipient gets a direct link, while self-invitations and suspended accounts receive no mail')

    recipient.register(email, 'Recovery')
    data = recipient.data()
    assert not data['incoming'] and not data['mindspace_shares']['incoming'] and not data['life']['incoming']
    recipient.request('respondLifeShare', {'id': life_id, 'status': 'accepted'}, 404)
    body = {'kind': 'mindspace', 'token': current_link}
    guest.request('claimInvitation', body, 401)
    other.request('claimInvitation', body, 404)
    recipient.request('claimInvitation', body, 419, csrf=False)
    recipient.request('claimInvitation', dict(body, token=old_link), 404)
    recipient.request('claimInvitation', dict(body, token='0' * 64), 404)
    assert recipient.request('claimInvitation', body) == share['id']
    recipient.request('claimInvitation', body, 404)
    recipient.request('sharedMindSpace', params={'id': share['id']}, expected=404)
    recipient.request('respondMindSpaceShare', {'id': share['id'], 'status': 'accepted'})
    assert recipient.request('sharedMindSpace', params={'id': share['id']})['name'] == 'Private space'
    sender.request('resendInvitation', resend, 404)
    check(True, 'Registration alone never claims an invitation. Links require the original mailbox, CSRF and explicit acceptance, and cannot be replayed')

    recipient.request('claimInvitation', {'kind': 'habit', 'token': batch})
    assert {r['habit_id'] for r in recipient.data()['incoming']} == {first, second} and not recipient.ids()
    cat_id = recipient.request('claimInvitation', {'kind': 'habit', 'token': snapshot})
    recipient.request('respond', {'id': cat_id, 'status': 'accepted'})
    assert {first, second} <= recipient.ids() and future not in recipient.ids()
    assert recipient.request('claimInvitation', {'kind': 'life', 'token': life_link}) == life_id
    assert recipient.data()['life']['incoming'][0]['status'] == 'pending'
    recipient.request('lifeProfile', params={'id': life['id']}, expected=404)
    assert not messages_during(lambda: sender.request('shareLifeProfile', {'profile_id': life['id'], 'id': life_id}))[1]
    check(True, 'Email verification preserves the original category snapshot and keeps My Life profiles private until acceptance')
    sender.request('language', {'language': me['language']})
