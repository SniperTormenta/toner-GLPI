<?php
class PluginTonerMenu extends CommonGLPI {
    public static function getMenuName($nb = 0) { return 'Учет картриджей'; }
    public static function getMenuContent() {
        if (!Session::haveRight('cartridge', READ)) { return []; }
        return ['title' => self::getMenuName(), 'page' => '/plugins/toner/front/index.php', 'icon' => 'ti ti-droplet'];
    }
}
