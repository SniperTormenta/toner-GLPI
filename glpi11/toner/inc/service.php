<?php
require_once __DIR__.'/colors.php';
class TonerValidation extends RuntimeException {
 public function __construct(public array $errors) { parent::__construct(implode(' ', $errors)); }
}
final class TonerService {
 const PREFIX='glpi_plugin_toner_';
 public static function json($v): string { return json_encode($v,JSON_UNESCAPED_UNICODE|JSON_THROW_ON_ERROR); }
 public static function entity(): int {
  $entity=(int)($_SESSION['glpiactive_entity']??-1);
  if(!in_array($entity,array_map('intval',$_SESSION['glpiactiveentities']??[]),true)) throw new TonerValidation(['form'=>'Выберите доступную организацию.']);
  return $entity;
 }
 public static function rows(string $table,int $entity): array {
  global $DB;
  return iterator_to_array($DB->request(['FROM'=>self::PREFIX.$table,'WHERE'=>['entities_id'=>$entity],'ORDER'=>['position','id']]),false);
 }
 public static function object(string $type,int $id,int $entity): array {
  global $DB;
  if(!in_array($type,['models','brands','sites','balances'],true)) throw new TonerValidation(['form'=>'Неизвестный объект.']);
  foreach($DB->request(['FROM'=>self::PREFIX.$type,'WHERE'=>['id'=>$id,'entities_id'=>$entity]]) as $row) return $row;
  throw new TonerValidation(['form'=>'Объект не найден в текущей организации.']);
 }
 public static function locked(int $entity,callable $action) {
  global $DB;
  $DB->doQuery('INSERT INTO glpi_plugin_toner_meta (entities_id,version) VALUES ('.$entity.',0) ON DUPLICATE KEY UPDATE entities_id=VALUES(entities_id)');
  $DB->beginTransaction();
  try {
   $DB->doQuery('SELECT * FROM glpi_plugin_toner_meta WHERE entities_id='.$entity.' FOR UPDATE');
   $result=$action(); $DB->commit(); return $result;
  } catch(Throwable $e) { $DB->rollBack(); throw $e; }
 }
 public static function state(int $entity): array {
  global $DB;
  $models=self::rows('models',$entity);
  foreach($models as &$m) foreach(['cartridge_refs','drum_refs'] as $f) $m[$f]=json_decode($m[$f],true);
  return ['models'=>$models,'brands'=>self::rows('brands',$entity),'sites'=>self::rows('sites',$entity),'balances'=>iterator_to_array($DB->request(['FROM'=>self::PREFIX.'balances','WHERE'=>['entities_id'=>$entity]]),false)];
 }
 public static function save(int $entity,array $input): int {
  global $DB;
  return self::locked($entity,function() use($DB,$entity,$input) {
   $type=$input['type']??'';
   if(!in_array($type,['models','brands','sites'],true)) throw new TonerValidation(['form'=>'Неизвестный справочник.']);
   $id=(int)($input['id']??0); $old=$id?self::object($type,$id,$entity):[];
   if($old && !isset($input['revision'])) throw new TonerValidation(['form'=>'Обновите форму.']);
   if($old && !hash_equals(hash('sha256',self::json($old)),(string)$input['revision'])) throw new TonerValidation(['form'=>'Объект изменен другим пользователем. Закройте форму и откройте заново.']);
   if(($input['action']??'')==='archive' || ($input['action']??'')==='restore') {
    $archived=$input['action']==='archive'?1:0;
    if($archived) {
     if($type==='brands') {
      foreach(self::rows('models',$entity) as $m) if((int)$m['brand_id']===$id && !$m['archived']) throw new TonerValidation(['form'=>'Сначала перенесите или архивируйте активные модели производителя.']);
     } else {
      $key=$type==='models'?'model_id':'site_id'; $blocked=[];
      foreach($DB->request(['FROM'=>self::PREFIX.'balances','WHERE'=>['entities_id'=>$entity,$key=>$id,'quantity'=>['>',0]]]) as $b) {
       $m=self::object('models',(int)$b['model_id'],$entity);$s=self::object('sites',(int)$b['site_id'],$entity);
       $blocked[]=$m['name'].' / '.$s['name'].' / '.($b['kind']==='drum'?'Барабан':'Картридж').': '.$b['quantity'];
      }
      if($blocked) throw new TonerValidation(['form'=>"Сначала выполните выдачу или списание:\n".implode("\n",$blocked)]);
     }
    } elseif($type==='models' && self::object('brands',(int)$old['brand_id'],$entity)['archived']) throw new TonerValidation(['form'=>'Сначала восстановите производителя.']);
    $values=['archived'=>$archived];
   } else {
    $name=trim((string)($input['name']??'')); $limit=$type==='models'?1000:255;
    if($name==='' || mb_strlen($name)>$limit) throw new TonerValidation(['name'=>'Укажите название, не более '.$limit.' символов.']);
    $position=filter_var($input['position']??0,FILTER_VALIDATE_INT);
    if($position===false||abs($position)>100000) throw new TonerValidation(['position'=>'Укажите целое число от −100000 до 100000.']);
    foreach(self::rows($type,$entity) as $other) if((int)$other['id']!==$id && mb_strtolower(trim($other['name']))===mb_strtolower($name)) throw new TonerValidation(['name'=>'Объект с таким названием уже существует, включая архив.']);
    $values=['name'=>$name,'position'=>$position];
    if($type==='brands') {
     $color=$input['color']??($old['color']??TonerColors::initial($name,$position));
     if(!is_string($color)||!preg_match('/^#[0-9a-fA-F]{6}$/D',$color)) throw new TonerValidation(['color'=>'Укажите цвет в формате #RRGGBB.']);
     $values['color']=strtolower($color);
    }
    if($type==='models') {
     $brand=self::object('brands',(int)($input['brand_id']??0),$entity);
     if($brand['archived']) throw new TonerValidation(['brand_id'=>'Выберите активного производителя.']);
     $values['brand_id']=(int)$brand['id'];
     foreach(['cartridge_refs','drum_refs'] as $field) {
      $refs=$input[$field]??[];
      if(!is_array($refs)||count($refs)>100) throw new TonerValidation([$field=>'Не более 100 артикулов.']);
      $clean=[];
      foreach($refs as $ref) {
       if(!is_string($ref)||mb_strlen($ref)>255) throw new TonerValidation([$field=>'Артикул должен быть текстом до 255 символов.']);
       $ref=trim($ref); if($ref!=='') $clean[]=$ref;
      }
      $values[$field]=self::json(array_values(array_unique($clean)));
     }
    }
   }
   if($id) $DB->update(self::PREFIX.$type,$values,['id'=>$id,'entities_id'=>$entity]);
   else { $DB->insert(self::PREFIX.$type,$values+['entities_id'=>$entity]); $id=$DB->insertId(); }
   // Store each possible model/site/type combination once, including archived objects.
   if(!$old && $type!=='brands') {
    $models=$type==='models'?[self::object('models',$id,$entity)]:self::rows('models',$entity);
    $sites=$type==='sites'?[self::object('sites',$id,$entity)]:self::rows('sites',$entity);
    foreach($models as $m) foreach($sites as $s) foreach(['cartridge','drum'] as $kind) $DB->insert(self::PREFIX.'balances',['entities_id'=>$entity,'model_id'=>$m['id'],'site_id'=>$s['id'],'kind'=>$kind,'quantity'=>0]);
   }
   $DB->insert(self::PREFIX.'audit',['entities_id'=>$entity,'users_id'=>Session::getLoginUserID(),'object_type'=>$type,'object_id'=>$id,'before_json'=>self::json($old),'after_json'=>self::json(self::object($type,$id,$entity))]);
   return $id;
  });
 }
 public static function revisions(array $state): array {
  foreach(['models','brands','sites'] as $type) foreach($state[$type] as &$object) {
   $raw=$object;
   if($type==='models') foreach(['cartridge_refs','drum_refs'] as $f) $raw[$f]=self::json($raw[$f]);
   $object['revision']=hash('sha256',self::json($raw));
  }
  return $state;
 }
 public static function reorder(int $entity,array $input): void {
  global $DB;
  self::locked($entity,function() use($DB,$entity,$input) {
   $type=$input['type']??'';
   if(!in_array($type,['brands','sites','models'],true)) throw new TonerValidation(['form'=>'Неизвестный справочник.']);
   $archived=($input['archived']??false)===true;
   $rows=array_values(array_filter(self::rows($type,$entity),static fn($o)=>(bool)$o['archived']===$archived));
   $order=$input['order']??null;
   if(!is_array($order)||count($order)!==count($rows)) throw new TonerValidation(['form'=>'Состав справочника изменился. Закройте окно и откройте заново.']);
   $byId=[];foreach($rows as $row) $byId[(int)$row['id']]=$row;
   $seen=[];
   foreach($order as $item) {
    $id=is_array($item)?(int)($item['id']??0):0;
    if(!isset($byId[$id])||isset($seen[$id])||!hash_equals(hash('sha256',self::json($byId[$id])),(string)($item['revision']??''))) throw new TonerValidation(['form'=>'Справочник изменен другим пользователем. Закройте окно и откройте заново.']);
    $seen[$id]=true;
   }
   $positions=[];
   foreach($order as $i=>$item) {
    $old=$byId[(int)$item['id']];
    $group=$type==='models'?(int)$old['brand_id']:0;
    $position=$positions[$group]??0; $positions[$group]=$position+1;
    if((int)$old['position']===$position) continue;
    $DB->update(self::PREFIX.$type,['position'=>$position],['id'=>$old['id'],'entities_id'=>$entity]);
    $after=$old;$after['position']=$position;
    $DB->insert(self::PREFIX.'audit',['entities_id'=>$entity,'users_id'=>Session::getLoginUserID(),'object_type'=>$type,'object_id'=>$old['id'],'before_json'=>self::json($old),'after_json'=>self::json($after)]);
   }
  });
 }
 public static function move(int $entity,array $input): void {
  global $DB;
  $op=$input['operation']??''; $qty=filter_var($input['quantity']??null,FILTER_VALIDATE_INT);
  $errors=[];
  if(!in_array($op,['receipt','issue','writeoff'],true)) $errors['operation']='Выберите операцию.';
  if($qty===false||$qty<1||$qty>100000) $errors['quantity']='Введите целое количество от 1 до 100000.';
  $recipient=trim((string)($input['recipient']??'')); $comment=trim((string)($input['comment']??''));
  if(($op==='issue'&&$recipient==='')||mb_strlen($recipient)>255) $errors['recipient']='Укажите получателя, до 255 символов.';
  if(($op==='writeoff'&&$comment==='')||mb_strlen($comment)>1000) $errors['comment']='Укажите причину, до 1000 символов.';
  $request=(string)($input['request_id']??'');
  if(!preg_match('/^[a-f0-9]{32}$/D',$request)) $errors['form']='Обновите форму операции.';
  if($errors) throw new TonerValidation($errors);
  self::locked($entity,function() use($DB,$entity,$input,$op,$qty,$recipient,$comment,$request) {
   $id=(int)($input['stock_id']??0);
   $fingerprint=hash('sha256',self::json([$entity,$id,$op,$qty,$recipient,$comment,(int)Session::getLoginUserID()]));
   foreach($DB->request(['FROM'=>self::PREFIX.'events','WHERE'=>['request_id'=>$request]]) as $previous) {
    if($previous['fingerprint']!==$fingerprint) throw new TonerValidation(['form'=>'Этот запрос уже использован. Откройте новую форму.']);
    return;
   }
   $b=self::object('balances',$id,$entity); $m=self::object('models',(int)$b['model_id'],$entity);$s=self::object('sites',(int)$b['site_id'],$entity);$brand=self::object('brands',(int)$m['brand_id'],$entity);
   if($m['archived']||$s['archived']||$brand['archived']) throw new TonerValidation(['form'=>'Позиция архивирована. Обновите каталог.']);
   $next=(int)$b['quantity']+($op==='receipt'?$qty:-$qty);
   if($next<0) throw new TonerValidation(['quantity'=>'Недостаточно на складе. Доступно: '.$b['quantity']]);
   if($next>4294967295) throw new TonerValidation(['quantity'=>'Превышен предел остатка.']);
   $DB->update(self::PREFIX.'balances',['quantity'=>$next],['id'=>$id]);
   $DB->insert(self::PREFIX.'events',['stock_id'=>$id,'users_id'=>Session::getLoginUserID(),'operation'=>$op,'quantity'=>$qty,'recipient'=>$recipient,'comment'=>$comment,'request_id'=>$request,'entities_id'=>$entity,'before_qty'=>$b['quantity'],'after_qty'=>$next,'fingerprint'=>$fingerprint,'snapshot'=>self::json(['model'=>$m['name'],'site'=>$s['name'],'kind'=>$b['kind'],'refs'=>json_decode($m[$b['kind'].'_refs'],true)])]);
  });
 }
 public static function analytics(int $entity): array {
  global $DB;
  $today=new DateTimeImmutable('today');
  $start=$today->modify('-29 days');$end=$today->modify('+1 day');
  $from=$start->format('Y-m-d');$until=$end->format('Y-m-d');
  $daily=[];for($i=0;$i<30;$i++) $daily[$start->modify('+'.$i.' days')->format('Y-m-d')]=['receipt'=>0,'issue'=>0,'writeoff'=>0];
  $balances=[];foreach($DB->request(['FROM'=>self::PREFIX.'balances','WHERE'=>['entities_id'=>$entity]]) as $b) $balances[(int)$b['id']]=$b;
  $sites=[];foreach(self::rows('sites',$entity) as $site) $sites[(int)$site['id']]=['id'=>(int)$site['id'],'name'=>$site['name'],'archived'=>(bool)$site['archived'],'receipt'=>0,'issue'=>0,'writeoff'=>0];
  $totals=['receipt'=>0,'issue'=>0,'writeoff'=>0];
  // Aggregate in SQL; history pagination must never truncate the dashboard.
  $result=$DB->doQuery("SELECT stock_id, operation, DATE(created_at) AS day, SUM(quantity) AS quantity FROM glpi_plugin_toner_events WHERE entities_id=$entity AND created_at >= '$from 00:00:00' AND created_at < '$until 00:00:00' AND operation IN ('receipt','issue','writeoff') GROUP BY stock_id, operation, DATE(created_at)");
  while($row=$DB->fetchAssoc($result)) {
   $op=$row['operation'];$qty=(int)$row['quantity'];$totals[$op]+=$qty;
   $daily[$row['day']][$op]+=$qty;
   $siteId=(int)($balances[(int)$row['stock_id']]['site_id']??0);
   if(isset($sites[$siteId])) $sites[$siteId][$op]+=$qty;
  }
  return ['from'=>$from,'to'=>$today->format('Y-m-d'),'totals'=>$totals,'daily'=>$daily,'sites'=>array_values($sites)];
 }
 public static function history(int $entity,array $input): array {
  global $DB;
  $audit=($input['tab']??'')==='audit';$table=self::PREFIX.($audit?'audit':'events');
  $where=['entities_id'=>$entity];
  if(!$audit && in_array($input['operation']??'',['receipt','issue','writeoff','initial'],true)) $where['operation']=$input['operation'];
  $q=trim((string)($input['q']??''));
  if($q!=='') {
   // Escape LIKE wildcards: user input is a literal search string.
   $like='%'.str_replace(['\\','%','_'],['\\\\','\\%','\\_'],mb_substr($q,0,200)).'%';
   $where['OR']= $audit?['before_json'=>['LIKE',$like],'after_json'=>['LIKE',$like]]:['snapshot'=>['LIKE',$like],'recipient'=>['LIKE',$like],'comment'=>['LIKE',$like]];
  }
  $page=max(1,(int)($input['page']??1));$size=25;
  $total=0;foreach($DB->request(['SELECT'=>['COUNT'=>'id AS total'],'FROM'=>$table,'WHERE'=>$where]) as $r) $total=(int)$r['total'];
  $page=min($page,max(1,(int)ceil($total/$size)));
  $rows=iterator_to_array($DB->request(['FROM'=>$table,'WHERE'=>$where,'ORDER'=>'id DESC','START'=>($page-1)*$size,'LIMIT'=>$size]),false);
  foreach($rows as &$row) $row['author']=getUserName((int)$row['users_id']);
  return ['rows'=>$rows,'total'=>$total,'page'=>$page,'pages'=>max(1,(int)ceil($total/$size))];
 }
}
