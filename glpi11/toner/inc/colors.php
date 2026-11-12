<?php
final class TonerColors {
 public static function initial(string $name, int $position=0): string {
  $colors=['Xerox'=>'#ddd9c4','HP'=>'#c5d9f1','Kyocera'=>'#f2dcdb','Pantum'=>'#dce6f1','Катюша'=>'#f7b7f1','Canon'=>'#ebf1de','Epson'=>'#e4dfec','Остальные'=>'#fde9d9','Нет на балансе'=>'#b1a0c7'];
  return $colors[$name]??array_values($colors)[abs($position)%count($colors)];
 }
}
