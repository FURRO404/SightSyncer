// Every sight setting the game saves, one category per tab.
// rows:   [setup key, label, kind, default]
// colors: [label, [day, backlight, NV, thermal keys], default colors, has opacity]
const SIZES = [['20', 'Small'], ['30', 'Medium'], ['40', 'Large']];
const FONT = { digital: 'Digital', hud: 'HUD', tiny_text_hud: 'Tiny HUD', ils31: 'ILS31', ussr_ils: 'USSR', usa_ils: 'US', mirage_ils: 'Mirage HUD', ah64: 'AH-64', f14_ils: 'F-14' };
const fonts = (list) => list.map((f) => [`"${f}"`, FONT[f]]);
const BLACK = '0, 0, 0, 255', RED = '255, 0, 0, 255', WHITE = '255, 255, 255, 255', CLEAR = '0, 0, 0, 0';

const show = (b) => [`${b}/visible:b`, 'Visible', 'bool', 'yes'];
const plain = (b) => [['Color', ['color', 'lightColor', 'nvColor', 'thermalColor'].map((k) => `${b}/${k}:c`), [BLACK, RED, RED, RED]]];
const boxed = (b) => [
  ['Text', ['textColor', 'lightTextColor', 'nightVisionTextColor', 'thermalTextColor'].map((k) => `${b}/${k}:c`), [BLACK, RED, RED, RED]],
  ['Background', ['bgColor', 'lightBgColor', 'nightVisionBgColor', 'thermalBgColor'].map((k) => `${b}/${k}:c`), [CLEAR, CLEAR, CLEAR, CLEAR], true],
];

export const MODES = [['day', 'Day'], ['light', 'Backlight'], ['nv', 'Night vision'], ['thermal', 'Thermal']];
export const SECTIONS = [
  { title: 'Reticle', about: 'The sight itself.', colors: [
    ['Color', ['crosshairColor:c', 'crosshairLightColor:c', 'crosshairNvColor:c', 'crosshairThermalColor:c'], [BLACK, WHITE, WHITE, WHITE]],
  ], rows: [
    ['reticle/overridden:b', 'Use the line width and text size below', 'bool', 'no'],
    ['reticle/lineWidth:r', 'Line width', [['0', 'Default'], ...['1', '1.5', '2', '2.5', '3', '3.5', '4'].map((v) => [v, v])], '0'],
    ['reticle/fontSize:r', 'Text size', [['0.7', 'Small'], ['1', 'Medium'], ['1.3', 'Large']], '1'],
    ['shotDistScaleOffset:i', 'Range scale offset', 'int', '0'],
  ] },
  { title: 'Rangefinder', about: 'The measured distance and its progress bar.', colors: boxed('rangefinder'), rows: [
    show('rangefinder'),
    ['rangefinder/progressColor:c', 'Progress bar', 'color', '0, 255, 0, 64'],
    ['rangefinder/progressBackgroundColor:c', 'Progress bar background', 'color', '255, 255, 255, 64'],
    ['rangefinder/textSize:i', 'Text size', SIZES, '30'],
    ['rangefinder/font:t', 'Font', fonts(Object.keys(FONT)), '"digital"'],
    ['rangefinder/position:p2', 'Position', 'point', '984, 202'],
  ] },
  { title: 'Turret', about: 'The small picture of the turret direction.', colors: plain('turret'), rows: [
    show('turret'), ['turret/position:p2', 'Position', 'point', '576, 440'],
  ] },
  { title: 'Field of view', about: 'The field of view in the turret picture.', colors: plain('fov'), rows: [show('fov')] },
  { title: 'Gun ready', about: 'The reload status of the gun.', colors: plain('gunReady'), rows: [
    show('gunReady'),
    ['gunReady/gunReadyMarkVisible:b', 'Ready mark', 'bool', 'yes'],
    ['gunReady/gunReadyReloadCountdownVisible:b', 'Reload countdown', 'bool', 'yes'],
    ['gunReady/textSize:i', 'Text size', SIZES, '30'],
    ['gunReady/font:t', 'Font', fonts(Object.keys(FONT)), '"digital"'],
    ['gunReady/position:p2', 'Position', 'point', '576, 202'],
  ] },
  { title: 'Bullet type', about: 'The loaded shell.', colors: boxed('bulletType'), rows: [
    show('bulletType'),
    ['bulletType/isShortName:b', 'Text shows', [['no', 'Bullet type'], ['yes', 'Bullet name']], 'no'],
    ['bulletType/textSize:i', 'Text size', SIZES, '30'],
    ['bulletType/font:t', 'Font', fonts(['hud', 'tiny_text_hud']), '"hud"'],
    ['bulletType/position:p2', 'Position', 'point', '700, 202'],
  ] },
];
export const keysOf = (s) => [...s.colors.flatMap(([, k]) => k), ...s.rows.map(([k]) => k)];
export const DEFAULTS = new Map(SECTIONS.flatMap((s) => [...s.colors.flatMap(([, k, d]) => k.map((x, i) => [x, d[i]])), ...s.rows.map(([k, , , d]) => [k, d])]));
