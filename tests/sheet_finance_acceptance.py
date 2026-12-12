"""Finance workbook persistence and authorization, in the isolated test database."""
import copy
import uuid


def run(owner, stranger, guest, check, personal_owner):
    sheet = owner.request('createMindSpaceItem', dict(kind='spreadsheet', template='ledger', language='es', name='Finance workbook', client_key=str(uuid.uuid4())))
    data = copy.deepcopy(sheet['content'])
    assert data['columns'] == 9 and data['cells']['G1'] == 'Comprobante'
    assert data['cells']['H1'] == 'Tipo de movimiento' and data['cells']['I1'] == 'Proyecto'
    assert data['finance']['income_types'] == ['Fijo', 'Variable']
    assert data['finance']['expense_types'] == ['Indispensable', 'Necesario', 'Innecesario']
    assert data['finance']['banks'] == []
    personal_book = personal_owner.request('createMindSpaceItem', dict(kind='spreadsheet', template='ledger', language='es', name='Personal banks', client_key=str(uuid.uuid4())))
    assert [bank['name'] for bank in personal_book['content']['finance']['banks']] == ['Bancolombia', 'Nequi']
    other_book = stranger.request('createMindSpaceItem', dict(kind='spreadsheet', template='ledger', language='es', name='Other owner banks', client_key=str(uuid.uuid4())))
    assert other_book['content']['finance']['banks'] == []
    check(True, 'Personal bank defaults are scoped to Aleina; other owners start with an empty bank list')
    data['finance']['banks'].append(dict(id='custom-bank', name='Mi banco', url='https://example.com'))
    data['finance']['categories'] = ['Hogar', 'Trabajo']
    data['finance']['expense_types'].append('Mascotas')
    data['finance']['income_types'].append('Regalías')
    data['finance']['projects'] = [dict(name='Estudio', description='Proyecto de prueba', start='2026-01-01', end='2026-12-31')]
    data['cells'].update(A2='2026-01-01', B2='Materiales', C2='Trabajo', D2='100', E2='12.50', H2='Mascotas', I2='Estudio', H1='Wrong', I1='Wrong')
    payload = dict(id=sheet['id'], version=sheet['version'], content=data)
    guest.request('saveMindSpaceItem', payload, 401)
    stranger.request('saveMindSpaceItem', payload, 404)
    owner.request('saveMindSpaceItem', payload, 419, csrf=False)
    sheet = owner.request('saveMindSpaceItem', payload)
    owner.request('saveMindSpaceItem', payload, 409)
    assert sheet['content']['cells']['H1'] == 'Tipo de movimiento' and sheet['content']['cells']['I1'] == 'Proyecto'
    assert next(item for item in owner.data()['mindspace']['items'] if item['id'] == sheet['id']) == sheet
    check(True, 'Finance lists, project dates and movement classifications persist with version, CSRF and owner protection')
    for bad in [None, dict(data['finance'], type_column='D'), dict(data['finance'], categories=['A', 'a']), dict(data['finance'], income_types=None), dict(data['finance'], income_types=['Fijo', 'fijo']), dict(data['finance'], banks=[dict(id='x', name='Bad link', url='javascript:alert(1)')]), dict(data['finance'], projects=[dict(name='Invalid', start='2026-12-01', end='2026-01-01')])]:
        owner.request('saveMindSpaceItem', dict(id=sheet['id'], version=sheet['version'], content=dict(sheet['content'], finance=bad)), 422)
    # Older clients omit the new lists and columns. Existing classifications must survive.
    legacy = dict(rows=31, columns=7, cells={key: value for key, value in sheet['content']['cells'].items() if key[0] not in 'HI'})
    legacy['cells']['B2'] = 'Materiales actualizados'
    sheet = owner.request('saveMindSpaceItem', dict(id=sheet['id'], version=sheet['version'], content=legacy))
    assert sheet['content']['finance'] == data['finance']
    assert sheet['content']['cells']['H2'] == 'Mascotas' and sheet['content']['cells']['I2'] == 'Estudio'
    sheet = owner.request('moveSpreadsheetRow', dict(id=sheet['id'], version=sheet['version'], **{'from': 2, 'to': 3}))
    assert sheet['content']['cells']['H3'] == 'Mascotas' and sheet['content']['cells']['I3'] == 'Estudio'
    assert sheet['content']['cells']['B3'] == 'Materiales actualizados'
    check(True, 'Invalid metadata is rejected and old-client saves and row reordering preserve finance data')
