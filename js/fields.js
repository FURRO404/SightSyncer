// Every sight setting the game saves, grouped like the menu in game.
// [setup key, label, kind, default]
const c = (key, label, def = '0, 0, 0, 255') => [key + ':c', label, 'color', def];
const on = (key, label, def = 'yes') => [key + ':b', label, 'bool', def];
const SIZES = [['20', 'Small'], ['30', 'Medium'], ['40', 'Large']];
const FONTS = ['digital', 'hud', 'tiny_text_hud', 'ils31', 'ussr_ils', 'usa_ils', 'mirage_ils', 'ah64', 'f14_ils'];
const FONT_NAMES = { digital: 'Digital', hud: 'HUD', tiny_text_hud: 'Tiny HUD', ils31: 'ILS31', ussr_ils: 'USSR', usa_ils: 'US', mirage_ils: 'Mirage HUD', ah64: 'AH-64', f14_ils: 'F-14' };
const fonts = (list) => list.map((f) => [`"${f}"`, FONT_NAMES[f]]);
const RED = '255, 0, 0, 255', CLEAR = '0, 0, 0, 0';

export const SECTIONS = [
  ['Reticle colors', [
    c('crosshairColor', 'Reticle color'),
    c('crosshairLightColor', 'With backlight', '255, 255, 255, 255'),
    c('crosshairNvColor', 'Color in NV', '255, 255, 255, 255'),
    c('crosshairThermalColor', 'Color in thermal sight', '255, 255, 255, 255'),
  ]],
  ['Reticle parameters', [
    on('reticle/overridden', 'Use these parameters'),
    ['reticle/lineWidth:r', 'Line width', [['0', 'Default'], ...['1', '1.5', '2', '2.5', '3', '3.5', '4'].map((v) => [v, v])], '0'],
    ['reticle/fontSize:r', 'Text size', [['0.7', 'Small'], ['1', 'Medium'], ['1.3', 'Large']], '1'],
    ['shotDistScaleOffset:i', 'Range scale offset', 'int', '0'],
  ]],
  ['Rangefinder', [
    on('rangefinder/visible', 'Show'),
    c('rangefinder/textColor', 'Text'), c('rangefinder/bgColor', 'Background', CLEAR),
    c('rangefinder/lightTextColor', 'Text with backlight', RED), c('rangefinder/lightBgColor', 'Background with backlight', CLEAR),
    c('rangefinder/nightVisionTextColor', 'Text in NV', RED), c('rangefinder/nightVisionBgColor', 'Background in NV', CLEAR),
    c('rangefinder/thermalTextColor', 'Text in thermal sight', RED), c('rangefinder/thermalBgColor', 'Background in thermal sight', CLEAR),
    c('rangefinder/progressColor', 'Progress', '0, 255, 0, 64'), c('rangefinder/progressBackgroundColor', 'Progress background', '255, 255, 255, 64'),
    ['rangefinder/textSize:i', 'Text size', SIZES, '30'],
    ['rangefinder/font:t', 'Font', fonts(FONTS), '"digital"'],
    ['rangefinder/position:p2', 'Position', 'point', '984, 202'],
  ]],
  ['Turret', [
    on('turret/visible', 'Show'),
    c('turret/color', 'Color'), c('turret/lightColor', 'With backlight', RED), c('turret/nvColor', 'Color in NV', RED), c('turret/thermalColor', 'Color in thermal sight', RED),
    ['turret/position:p2', 'Position', 'point', '576, 440'],
  ]],
  ['Field of view', [
    on('fov/visible', 'Show'),
    c('fov/color', 'Color'), c('fov/lightColor', 'With backlight', RED), c('fov/nvColor', 'Color in NV', RED), c('fov/thermalColor', 'Color in thermal sight', RED),
  ]],
  ['Gun ready', [
    on('gunReady/visible', 'Show'),
    on('gunReady/gunReadyMarkVisible', 'Ready indicator'),
    on('gunReady/gunReadyReloadCountdownVisible', 'Reload countdown'),
    c('gunReady/color', 'Color'), c('gunReady/lightColor', 'With backlight', RED), c('gunReady/nvColor', 'Color in NV', RED), c('gunReady/thermalColor', 'Color in thermal sight', RED),
    ['gunReady/textSize:i', 'Text size', SIZES, '30'],
    ['gunReady/font:t', 'Font', fonts(FONTS), '"digital"'],
    ['gunReady/position:p2', 'Position', 'point', '576, 202'],
  ]],
  ['Bullet type', [
    on('bulletType/visible', 'Show'),
    ['bulletType/isShortName:b', 'Text', [['no', 'Bullet type'], ['yes', 'Bullet name']], 'no'],
    c('bulletType/textColor', 'Text color'), c('bulletType/bgColor', 'Background', CLEAR),
    c('bulletType/lightTextColor', 'Text with backlight', RED), c('bulletType/lightBgColor', 'Background with backlight', CLEAR),
    c('bulletType/nightVisionTextColor', 'Text in NV', RED), c('bulletType/nightVisionBgColor', 'Background in NV', CLEAR),
    c('bulletType/thermalTextColor', 'Text in thermal sight', RED), c('bulletType/thermalBgColor', 'Background in thermal sight', CLEAR),
    ['bulletType/textSize:i', 'Text size', SIZES, '30'],
    ['bulletType/font:t', 'Font', fonts(['hud', 'tiny_text_hud']), '"hud"'],
    ['bulletType/position:p2', 'Position', 'point', '700, 202'],
  ]],
];
export const FIELD_KEYS = new Set(SECTIONS.flatMap(([, f]) => f.map(([k]) => k)));
