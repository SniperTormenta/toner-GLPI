<?php
function plugin_init_toner() {
    global $PLUGIN_HOOKS;
    $PLUGIN_HOOKS['csrf_compliant']['toner'] = true;
    require_once __DIR__ . '/inc/menu.class.php';
    if (Session::haveRight('cartridge', READ)) {
        $PLUGIN_HOOKS['menu_toadd']['toner'] = ['assets' => 'PluginTonerMenu'];
    }
}
function plugin_version_toner() {
    return ['name' => 'Учет картриджей', 'version' => '0.4.1', 'author' => 'GLPI Toner',
        'license' => 'GPL-3.0-or-later', 'homepage' => '',
        'requirements' => ['glpi' => ['min' => '11.0.8', 'max' => '11.0.99']]];
}
function plugin_toner_check_prerequisites() { return version_compare(GLPI_VERSION, '11.0.8', '>=') && version_compare(GLPI_VERSION, '11.1.0', '<'); }
function plugin_toner_check_config($verbose = false) { return true; }

