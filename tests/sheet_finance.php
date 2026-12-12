<?php
require __DIR__.'/../controller/security/bootstrap.php';
$checks=0;
function verifyFinance(bool $ok,string $message): void { global $checks; if (!$ok) throw new RuntimeException($message); $checks++; }
$old=['template'=>'ledger','template_language'=>'es','rows'=>5,'columns'=>10,'invoice_column'=>'G','cells'=>['A1'=>'Fecha','D2'=>'100','H1'=>'Custom','H2'=>'=D2*2'],'cell_styles'=>['I2'=>['bold'=>true]],'invoices'=>['G2'=>['name'=>'Receipt']]];
$sheet=SpreadsheetFinance::normalize($old);
verifyFinance($sheet['finance']['type_column']==='J' && $sheet['finance']['project_column']==='K','Skip columns with content or styles');
verifyFinance($sheet['columns']===11 && $sheet['cells']['H2']==='=D2*2' && $sheet['invoices']===$old['invoices'] && $sheet['cell_styles']===$old['cell_styles'],'Keep all existing values, invoices and styles');
verifyFinance($sheet['finance']['income_types']===['Fijo','Variable'] && $sheet['finance']['expense_types']===['Indispensable','Necesario','Innecesario'],'Separate Spanish income and expense defaults');
verifyFinance(SpreadsheetFinance::normalize($sheet)===$sheet,'Normalization is idempotent');
verifyFinance(SpreadsheetFinance::normalize(['template'=>'budget'])===['template'=>'budget'],'Other templates are unchanged');
$sheet['finance']['categories']=['Estudio'];$sheet['finance']['expense_types'][]='Mascotas';
$sheet['finance']['income_types'][]='Regalías';
$sheet['finance']['projects']=[['name'=>'Casa','description'=>'Renovación','start'=>'2026-01-01','end'=>'2026-04-01']];
verifyFinance(SpreadsheetFinance::validate($sheet['finance'],$sheet['finance'])===$sheet['finance'],'Custom lists and project dates round trip');
foreach ([array_replace($sheet['finance'],['projects'=>[['name'=>'A','start'=>[]]]]),null,array_replace($sheet['finance'],['type_column'=>'D']),array_replace($sheet['finance'],['categories'=>['A','a']]),array_replace($sheet['finance'],['income_types'=>null]),array_replace($sheet['finance'],['income_types'=>['Fijo','fijo']]),array_replace($sheet['finance'],['expense_types'=>[123]]),array_replace($sheet['finance'],['projects'=>[['name'=>'A','start'=>'2026-03-01','end'=>'2026-02-01']]]),array_replace($sheet['finance'],['categories'=>array_fill(0,201,'a')])] as $bad) {
 try { SpreadsheetFinance::validate($bad,$sheet['finance']); throw new RuntimeException('Invalid finance data accepted'); }
 catch (AppError $error) { verifyFinance(true,'Invalid data rejected'); }
}
$model=(new ReflectionClass(MindSpacesModel::class))->newInstanceWithoutConstructor();
$method=new ReflectionMethod(MindSpacesModel::class,'content');
$sheet['cells']['J2']='Mascotas';$sheet['cells']['K2']='Casa';
$saved=$method->invoke($model,'spreadsheet',array_replace($sheet,['cells'=>array_replace($sheet['cells'],['J1'=>'Corrupt','K1'=>'Corrupt'])]),$sheet);
verifyFinance($saved['cells']->J1==='Tipo de movimiento' && $saved['cells']->K1==='Proyecto','New headers protected by server');
verifyFinance($saved['cells']->F2==='=SUM(D2:D2)-SUM(E2:E2)' && $saved['cells']->J2==='Mascotas','Balance and classifications preserved');
$moved=SpreadsheetRows::move($sheet,2,3);
verifyFinance($moved['cells']['J3']==='Mascotas' && $moved['cells']['K3']==='Casa' && $moved['finance']===$sheet['finance'],'Classifications follow moved rows');
$legacy=$sheet;
unset($legacy['finance']['income_types']);
$legacy['finance']['expense_types']=['Gastos fijos','Gastos variables necesarios','Gastos discrecionales','Deudas','Ahorros','Inversiones','Donaciones','Mascotas'];
$legacy['cells']['J1']='Tipo de gasto';$legacy['cells']['J3']='Gastos fijos';
$upgraded=SpreadsheetFinance::normalize($legacy);
verifyFinance($upgraded['finance']['expense_types']===['Indispensable','Necesario','Innecesario','Mascotas'] && $upgraded['finance']['income_types']===['Fijo','Variable'],'Existing lists replace defaults and retain custom types');
verifyFinance($upgraded['cells']['J3']==='Gastos fijos' && $upgraded['invoices']===$legacy['invoices'] && $upgraded['cell_styles']===$legacy['cell_styles'],'Historical classifications, receipts and styles survive upgrade');
verifyFinance(SpreadsheetFinance::normalize($upgraded)===$upgraded,'List upgrade is idempotent');
$oldClient=SpreadsheetFinance::validate($legacy['finance'],$upgraded['finance']);
verifyFinance($oldClient['income_types']===$upgraded['finance']['income_types'] && $oldClient['expense_types']===$upgraded['finance']['expense_types'],'Old clients cannot restore obsolete defaults or erase income types');
$english=SpreadsheetFinance::normalize(array_replace($old,['template_language'=>'en']));
verifyFinance($english['finance']['income_types']===['Fixed','Variable'] && $english['finance']['expense_types']===['Essential','Necessary','Unnecessary'] && $english['cells']['J1']==='Transaction type','English lists and header');
$personal=SpreadsheetFinance::normalize($old,SpreadsheetFinance::banksForOwner('aleinarossui@gmail.com'));
verifyFinance(array_column($personal['finance']['banks'],'name')===['Bancolombia','Nequi'],'Only the requested owner receives initial bank tabs');
verifyFinance(SpreadsheetFinance::banksForOwner('another@example.test')===[] && $sheet['finance']['banks']===[],'Other owners start without banks');
$personal['finance']['banks'][]=['id'=>'custom-bank','name'=>'Mi banco','url'=>'https://example.com'];
$withoutBanks=$personal['finance'];unset($withoutBanks['banks']);
verifyFinance(SpreadsheetFinance::validate($withoutBanks,$personal['finance'])['banks']===$personal['finance']['banks'],'Older clients preserve bank metadata');
$personal['finance']['banks']=[];
verifyFinance(SpreadsheetFinance::normalize($personal,SpreadsheetFinance::banksForOwner('aleinarossui@gmail.com'))['finance']['banks']===[],'An explicitly empty bank list is not reseeded');
foreach ([null,[['id'=>'bad','name'=>'Unsafe','url'=>'javascript:alert(1)']],[['id'=>'bad','name'=>'Unsafe','url'=>'https://user:secret@example.com']],[['id'=>'bad"','name'=>'Unsafe','url'=>'']],[['id'=>'one','name'=>'Same','url'=>''],['id'=>'two','name'=>'same','url'=>'']]] as $banks) {
 try { SpreadsheetFinance::validate(array_replace($sheet['finance'],['banks'=>$banks]),$sheet['finance']); throw new RuntimeException('Invalid banks accepted'); }
 catch (AppError $error) { verifyFinance(true,'Invalid bank metadata rejected'); }
}
echo "$checks finance schema checks passed.\n";
