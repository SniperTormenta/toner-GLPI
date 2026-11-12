<?php
require_once __DIR__.'/colors.php';
final class TonerInstall {
 public static function run(): void {
  global $DB;
  $tables = [
   'meta'=>'entities_id int unsigned NOT NULL, version int NOT NULL DEFAULT 0, PRIMARY KEY(entities_id)',
   'brands'=>'id int unsigned NOT NULL AUTO_INCREMENT, entities_id int unsigned NOT NULL, name varchar(255) NOT NULL, position int NOT NULL DEFAULT 0, archived tinyint NOT NULL DEFAULT 0, PRIMARY KEY(id), KEY entity(entities_id)',
   'sites'=>'id int unsigned NOT NULL AUTO_INCREMENT, entities_id int unsigned NOT NULL, name varchar(255) NOT NULL, position int NOT NULL DEFAULT 0, archived tinyint NOT NULL DEFAULT 0, PRIMARY KEY(id), KEY entity(entities_id)',
   'models'=>'id int unsigned NOT NULL AUTO_INCREMENT, entities_id int unsigned NOT NULL, brand_id int unsigned NOT NULL, name text NOT NULL, cartridge_refs text NOT NULL, drum_refs text NOT NULL, position int NOT NULL DEFAULT 0, archived tinyint NOT NULL DEFAULT 0, PRIMARY KEY(id), KEY entity(entities_id)',
   'balances'=>'id int unsigned NOT NULL AUTO_INCREMENT, entities_id int unsigned NOT NULL, model_id int unsigned NOT NULL, site_id int unsigned NOT NULL, kind varchar(16) NOT NULL, quantity int unsigned NOT NULL DEFAULT 0, PRIMARY KEY(id), UNIQUE KEY cell(entities_id,model_id,site_id,kind)',
   'audit'=>'id int unsigned NOT NULL AUTO_INCREMENT, entities_id int unsigned NOT NULL, users_id int unsigned NOT NULL, object_type varchar(20) NOT NULL, object_id int unsigned NOT NULL, before_json longtext NOT NULL, after_json longtext NOT NULL, created_at timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY(id), KEY entity(entities_id,id)',
   'events'=>'id int unsigned NOT NULL AUTO_INCREMENT, stock_id int unsigned NOT NULL, users_id int unsigned NOT NULL, operation varchar(20) NOT NULL, quantity int unsigned NOT NULL, recipient varchar(255) NOT NULL, comment text NOT NULL, created_at timestamp NOT NULL DEFAULT CURRENT_TIMESTAMP, request_id varchar(64) NOT NULL, PRIMARY KEY(id), UNIQUE KEY request_id(request_id), KEY stock_id(stock_id)',
  ];
  foreach($tables as $name=>$definition) $DB->doQuery("CREATE TABLE IF NOT EXISTS glpi_plugin_toner_$name ($definition) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4");
  if(!$DB->fieldExists('glpi_plugin_toner_brands','color')) $DB->doQuery('ALTER TABLE glpi_plugin_toner_brands ADD color varchar(7) NULL');
  foreach($DB->request(['FROM'=>'glpi_plugin_toner_brands','WHERE'=>['color'=>null]]) as $brand) {
   $DB->update('glpi_plugin_toner_brands',['color'=>TonerColors::initial($brand['name'],(int)$brand['position'])],['id'=>$brand['id']]);
  }
  foreach(['snapshot'=>'text NULL','entities_id'=>'int unsigned NULL','before_qty'=>'int unsigned NULL','after_qty'=>'int unsigned NULL','fingerprint'=>'varchar(64) NULL'] as $field=>$type) {
   if(!$DB->fieldExists('glpi_plugin_toner_events',$field)) $DB->doQuery("ALTER TABLE glpi_plugin_toner_events ADD `$field` $type");
  }
  if(!$DB->fetchAssoc($DB->doQuery("SHOW INDEX FROM glpi_plugin_toner_events WHERE Key_name = 'analytics_period'"))) {
   $DB->doQuery('ALTER TABLE glpi_plugin_toner_events ADD INDEX analytics_period (entities_id, created_at)');
  }
  if($DB->tableExists('glpi_plugin_toner_stock')) {
   $entities=[]; foreach($DB->request(['FROM'=>'glpi_plugin_toner_stock']) as $cell) $entities[(int)$cell['entities_id']]=true;
   foreach(array_keys($entities) as $entity) self::seed($entity,true);
  }
 }
 public static function seed(int $entity,bool $legacy=false): void {
  global $DB;
  $DB->doQuery('INSERT INTO glpi_plugin_toner_meta (entities_id,version) VALUES ('.$entity.',0) ON DUPLICATE KEY UPDATE entities_id=VALUES(entities_id)');
  $DB->beginTransaction();
  try {
   $meta=$DB->fetchAssoc($DB->doQuery('SELECT * FROM glpi_plugin_toner_meta WHERE entities_id='.$entity.' FOR UPDATE'));
   if((int)$meta['version']>=3) { $DB->commit(); return; }
   if(count($DB->request(['FROM'=>'glpi_plugin_toner_models','WHERE'=>['entities_id'=>$entity]]))) throw new RuntimeException('Каталог уже заполнен. Импорт Excel недоступен.');
   $models=json_decode(file_get_contents(__DIR__.'/../data/initial.json'),true,512,JSON_THROW_ON_ERROR);
   $sites=[]; $names=['Пластунка','Чайковского','Политех'];
   foreach($names as $i=>$name) { $DB->insert('glpi_plugin_toner_sites',['entities_id'=>$entity,'name'=>$name,'position'=>$i]); $sites[]=$DB->insertId(); }
   $brands=[];
   foreach($models as $i=>$model) {
    if(!isset($brands[$model['brand']])) { $DB->insert('glpi_plugin_toner_brands',['entities_id'=>$entity,'name'=>$model['brand'],'position'=>count($brands),'color'=>TonerColors::initial($model['brand'],count($brands))]); $brands[$model['brand']]=$DB->insertId(); }
    $refs=static fn($text)=>json_encode(array_values(array_filter(array_map('trim',explode(',',str_replace(["\u{00a0}","\r","\n"],' ',$text))),static fn($s)=>$s!==''&&$s!=='-')),JSON_UNESCAPED_UNICODE);
    $DB->insert('glpi_plugin_toner_models',['entities_id'=>$entity,'brand_id'=>$brands[$model['brand']],'name'=>$model['name'],'cartridge_refs'=>$refs($model['refs']),'drum_refs'=>$refs($model['drum']),'position'=>$i]); $mid=$DB->insertId();
    $old=[];
    if($legacy) foreach($DB->request(['FROM'=>'glpi_plugin_toner_stock','WHERE'=>['entities_id'=>$entity,'model_id'=>$model['id']]]) as $cell) $old[$cell['slot']]=$cell;
    foreach($model['stock'] as $slot=>$quantity) {
     $kind=$slot<3?'cartridge':'drum';
     $balance=['entities_id'=>$entity,'model_id'=>$mid,'site_id'=>$sites[$slot%3],'kind'=>$kind,'quantity'=>$legacy?(int)($old[$slot]['quantity']??0):$quantity];
     if(isset($old[$slot])) $balance['id']=(int)$old[$slot]['id'];
     $DB->insert('glpi_plugin_toner_balances',$balance); $id=$DB->insertId();
     $snapshot=json_encode(['model'=>$model['name'],'site'=>$names[$slot%3],'kind'=>$kind,'refs'=>json_decode($refs($kind==='cartridge'?$model['refs']:$model['drum']),true)],JSON_UNESCAPED_UNICODE);
     if($legacy) $DB->update('glpi_plugin_toner_events',['entities_id'=>$entity,'snapshot'=>$snapshot],['stock_id'=>$id]);
     else $DB->insert('glpi_plugin_toner_events',['stock_id'=>$id,'users_id'=>Session::getLoginUserID(),'operation'=>'initial','quantity'=>$quantity,'recipient'=>'','comment'=>'Начальный остаток из МФУ.xlsx','request_id'=>bin2hex(random_bytes(16)),'entities_id'=>$entity,'snapshot'=>$snapshot,'before_qty'=>0,'after_qty'=>$quantity]);
    }
   }
   $DB->update('glpi_plugin_toner_meta',['version'=>3],['entities_id'=>$entity]); $DB->commit();
  } catch(Throwable $e) { $DB->rollBack(); throw $e; }
 }
}
