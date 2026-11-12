<?php
function plugin_toner_install() {
 require_once __DIR__.'/inc/install.php';
 TonerInstall::run();
 return true;
}
function plugin_toner_uninstall() { return true; }
