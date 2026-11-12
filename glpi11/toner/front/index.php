<?php
Session::checkRight('cartridge', READ);
require_once __DIR__.'/../inc/service.php';
$_SESSION['toner_token']??=bin2hex(random_bytes(32));
$entity=TonerService::entity();
global $CFG_GLPI;
$base=($CFG_GLPI['root_doc']??'').Plugin::getPhpDir('toner',false);
Html::header('Учет картриджей',$_SERVER['PHP_SELF'],'assets','PluginTonerMenu');
echo '<link rel="stylesheet" href="'.htmlspecialchars($base.'/css/app.css?v=0.4.1',ENT_QUOTES).'">';
?>
<main id="toner-app" class="toner-app">
 <div class="toner-heading"><div><h1>Учет картриджей</h1><p>Модели, расходники и остатки по площадкам</p></div><div class="toner-actions" id="main-actions"></div></div>
 <div id="notice" role="status" aria-live="polite"></div>
 <section class="toner-analytics" aria-labelledby="analytics-title">
  <div class="analytics-heading"><div><h2 id="analytics-title">Статистика</h2><p>Остатки и движение расходников по корпусам</p></div><button type="button" id="analytics-toggle" aria-expanded="true" aria-controls="analytics-content">Скрыть статистику ↑</button></div>
  <div id="analytics-content">
   <div class="toner-stats" id="stats"></div>
   <div class="analytics-grid">
    <article class="analytics-card"><h3>Остатки по корпусам</h3><p>Текущее наличие · активные модели и площадки</p><div id="analytics-sites"></div></article>
    <article class="analytics-card"><h3>Движение за 30 дней</h3><p id="analytics-dates">Загружаем данные…</p><div id="analytics-movement" aria-live="polite"></div></article>
    <article class="analytics-card"><h3>Где нужны картриджи</h3><p>Общий остаток модели по всем корпусам</p><div id="analytics-attention"></div></article>
    <article class="analytics-card"><h3>Выдачи по корпусам</h3><p>Картриджи и барабаны · последние 30 дней</p><div id="analytics-issues"></div></article>
   </div>
   <p class="toner-help">Сводка по текущей организации, независимо от фильтров таблицы. Движения учитывают и архивные позиции; начальная загрузка Excel в них не входит.</p>
  </div>
 </section>
 <nav class="toner-tabs" aria-label="Раздел учета"><button data-tab="stock" class="active">Остатки</button><button data-tab="history">Журнал операций</button><button data-tab="audit">Изменения каталога</button></nav>
 <section id="stock-view">
  <div class="toner-toolbar"><label class="toner-search">Поиск<input id="search" type="search" placeholder="Модель или артикул…"></label><label>Производитель<select id="brand-filter"></select></label><label>Наличие<select id="availability"><option value="all">Все остатки</option><option value="positive">Есть в наличии</option><option value="zero">Нет в наличии</option><option value="low">Мало: 1–5</option></select></label><label>Объекты<select id="archive-filter"><option value="active">Активные</option><option value="archived">Архив</option></select></label></div>
  <div id="stock-table" class="toner-table-scroll"></div>
  <p class="toner-help">Количество общее для совместимых артикулов строки. Изменение остатков — через операции. <span class="toner-legend zero">0 — нет</span> <span class="toner-legend low">1–5 — мало</span> <span class="toner-legend good">6+ — в наличии</span></p>
 </section>
 <section id="history-view" hidden><div class="toner-toolbar"><label class="toner-search">Поиск<input id="history-search" type="search" placeholder="Модель, площадка, получатель или комментарий…"></label><label id="operation-filter-label">Операция<select id="operation-filter"><option value="">Все операции</option><option value="receipt">Пополнение</option><option value="issue">Выдача</option><option value="writeoff">Списание</option><option value="initial">Начальный остаток</option></select></label></div><div id="history-table" class="toner-table-scroll"></div><div class="toner-pagination"><button id="previous">← Назад</button><span id="page-label"></span><button id="next">Далее →</button></div></section>
 <dialog id="toner-dialog" class="toner-dialog" aria-labelledby="dialog-title"><div class="toner-dialog-heading"><h2 id="dialog-title"></h2><button type="button" id="close-dialog" aria-label="Закрыть">×</button></div><div id="dialog-content"></div></dialog>
</main>
<?php
$config=['api'=>$base.'/front/api.php','csrf'=>Session::getNewCSRFToken(),'token'=>$_SESSION['toner_token'],'editable'=>Session::haveRight('cartridge',UPDATE),'canImport'=>Session::haveRight('config',UPDATE)&&Session::haveRight('cartridge',UPDATE),'entity'=>$entity,'user'=>(int)Session::getLoginUserID(),'state'=>TonerService::revisions(TonerService::state($entity))];
echo '<script id="toner-config" type="application/json">'.json_encode($config,JSON_UNESCAPED_UNICODE|JSON_HEX_TAG|JSON_HEX_AMP|JSON_HEX_APOS|JSON_HEX_QUOT|JSON_THROW_ON_ERROR).'</script>';
echo '<script src="'.htmlspecialchars($base.'/js/app.js?v=0.4.1',ENT_QUOTES).'" defer></script>';
echo '<script src="'.htmlspecialchars($base.'/js/analytics.js?v=0.4.1',ENT_QUOTES).'" defer></script>';
Html::footer();
