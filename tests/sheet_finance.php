<?php
require __DIR__.'/../controller/security/bootstrap.php';
$checks=0;
function verifyFinance(bool $ok,string $message): void { global $checks; if (!$ok) throw new RuntimeException($message); $checks++; }
$old=['template'=>'ledger','template_language'=>'es','rows'=>5,'columns'=>10,'invoice_column'=>'G','cells'=>['A1'=>'Fecha','D2'=>'100','H1'=>'Custom','H2'=>'=D2*2'],'cell_styles'=>['I2'=>['bold'=>true]],'invoices'=>['G2'=>['name'=>'Receipt']]];
$sheet=SpreadsheetFinance::normalize($old);
verifyFinance($sheet['finance']['type_column']==='J' && $sheet['finance']['project_column']==='K','Skip columns with content or styles');
verifyFinance($sheet['columns']===11 && $sheet['cells']['H2']==='=D2*2' && $sheet['invoices']===$old['invoices'] && $sheet['cell_styles']===$old['cell_styles'],'Keep all existing values, invoices and styles');
verifyFinance(count($sheet['finance']['expense_types'])===7 && $sheet['finance']['expense_types'][1]==='Gastos variables necesarios','Seven Spanish defaults');
verifyFinance(SpreadsheetFinance::normalize($sheet)===$sheet,'Normalization is idempotent');
verifyFinance(SpreadsheetFinance::normalize(['template'=>'budget'])===['template'=>'budget'],'Other templates are unchanged');
$sheet['finance']['categories']=['Estudio'];$sheet['finance']['expense_types'][]='Mascotas';
$sheet['finance']['projects']=[['name'=>'Casa','description'=>'Renovación','start'=>'2026-01-01','end'=>'2026-04-01']];
verifyFinance(SpreadsheetFinance::validate($sheet['finance'],$sheet['finance'])===$sheet['finance'],'Custom lists and project dates round trip');
foreach ([array_replace($sheet['finance'],['projects'=>[['name'=>'A','start'=>[]]]]),null,array_replace($sheet['finance'],['type_column'=>'D']),array_replace($sheet['finance'],['categories'=>['A','a']]),array_replace($sheet['finance'],['expense_types'=>[123]]),array_replace($sheet['finance'],['projects'=>[['name'=>'A','start'=>'2026-03-01','end'=>'2026-02-01']]]),array_replace($sheet['finance'],['categories'=>array_fill(0,201,'a')])] as $bad) {
 try { SpreadsheetFinance::validate($bad,$sheet['finance']); throw new RuntimeException('Invalid finance data accepted'); }
 catch (AppError $error) { verifyFinance(true,'Invalid data rejected'); }
}
$model=(new ReflectionClass(MindSpacesModel::class))->newInstanceWithoutConstructor();
$method=new ReflectionMethod(MindSpacesModel::class,'content');
$sheet['cells']['J2']='Mascotas';$sheet['cells']['K2']='Casa';
$saved=$method->invoke($model,'spreadsheet',array_replace($sheet,['cells'=>array_replace($sheet['cells'],['J1'=>'Corrupt','K1'=>'Corrupt'])]),$sheet);
verifyFinance($saved['cells']->J1==='Tipo de gasto' && $saved['cells']->K1==='Proyecto','New headers protected by server');
verifyFinance($saved['cells']->F2==='=SUM(D2:D2)-SUM(E2:E2)' && $saved['cells']->J2==='Mascotas','Balance and classifications preserved');
$moved=SpreadsheetRows::move($sheet,2,3);
verifyFinance($moved['cells']['J3']==='Mascotas' && $moved['cells']['K3']==='Casa' && $moved['finance']===$sheet['finance'],'Classifications follow moved rows');
echo "$checks finance schema checks passed.\n";
