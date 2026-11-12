<?php
Session::checkRight('cartridge', READ);
require_once __DIR__.'/../inc/service.php';
header('Content-Type: application/json; charset=utf-8');
try {
 $entity=TonerService::entity();
 if(isset($_GET['entity']) && (int)$_GET['entity']!==$entity) throw new TonerValidation(['form'=>'Организация изменена в другой вкладке. Обновите страницу.']);
 if($_SERVER['REQUEST_METHOD']==='POST') {
  Session::checkRight('cartridge', UPDATE);
  $input=json_decode(file_get_contents('php://input'),true,512,JSON_THROW_ON_ERROR);
  if(!is_array($input)||!isset($_SESSION['toner_token'])||!hash_equals($_SESSION['toner_token'],(string)($input['token']??''))) { http_response_code(403); echo TonerService::json(['errors'=>['form'=>'Обновите страницу.']]); return; }
  switch($input['action']??'') {
   case 'move': TonerService::move($entity,$input); break;
   case 'reorder': TonerService::reorder($entity,$input); break;
   case 'save': case 'archive': case 'restore': TonerService::save($entity,$input); break;
   case 'import':
    Session::checkRight('config',UPDATE);require_once __DIR__.'/../inc/install.php';TonerInstall::seed($entity);break;
   default: throw new TonerValidation(['form'=>'Неизвестное действие.']);
  }
  $result=['state'=>TonerService::revisions(TonerService::state($entity))];
 } else {
  $result=match($_GET['action']??'') {
   'history'=>TonerService::history($entity,$_GET),
   'analytics'=>TonerService::analytics($entity),
   default=>['state'=>TonerService::revisions(TonerService::state($entity))],
  };
 }
 echo TonerService::json($result);
} catch(TonerValidation $e) { http_response_code(422);echo TonerService::json(['errors'=>$e->errors]); }
catch(Throwable $e) { http_response_code(500);error_log((string)$e);echo json_encode(['errors'=>['form'=>'Не удалось выполнить запрос. Обновите страницу или проверьте журнал GLPI.']],JSON_UNESCAPED_UNICODE); }
