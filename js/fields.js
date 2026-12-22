// Every sight setting the game saves, one category per tab. The labels are keys of text/*.json.
// rows:   [setup key, label, kind, default]
// colors: [label, [day, backlight, NV, thermal keys], default colors, has opacity]
const SIZES = [['20', 'small'], ['30', 'medium'], ['40', 'large']];
const FONT = { digital: 'Digital', hud: 'HUD', tiny_text_hud: 'Tiny HUD', ils31: 'ILS31', ussr_ils: 'USSR', usa_ils: 'US', mirage_ils: 'Mirage HUD', ah64: 'AH-64', f14_ils: 'F-14' };
const fonts = (list) => list.map((f) => [`"${f}"`, FONT[f]]);
const BLACK = '0, 0, 0, 255', RED = '255, 0, 0, 255', WHITE = '255, 255, 255, 255', CLEAR = '0, 0, 0, 0';

const show = (b) => [`${b}/visible:b`, 'visible', 'bool', 'yes'];
const plain = (b) => [['color', ['color', 'lightColor', 'nvColor', 'thermalColor'].map((k) => `${b}/${k}:c`), [BLACK, RED, RED, RED]]];
const boxed = (b) => [
  ['text', ['textColor', 'lightTextColor', 'nightVisionTextColor', 'thermalTextColor'].map((k) => `${b}/${k}:c`), [BLACK, RED, RED, RED]],
  ['background', ['bgColor', 'lightBgColor', 'nightVisionBgColor', 'thermalBgColor'].map((k) => `${b}/${k}:c`), [CLEAR, CLEAR, CLEAR, CLEAR], true],
];

export const MODES = ['day', 'light', 'nv', 'thermal'];
export const SECTIONS = [
  { title: 'reticle', about: 'reticleAbout', colors: [
    ['color', ['crosshairColor:c', 'crosshairLightColor:c', 'crosshairNvColor:c', 'crosshairThermalColor:c'], [BLACK, WHITE, WHITE, WHITE]],
  ], rows: [
    ['reticle/overridden:b', 'override', 'bool', 'no'],
    ['reticle/lineWidth:r', 'lineWidth', [['0', 'standard'], ...['1', '1.5', '2', '2.5', '3', '3.5', '4'].map((v) => [v, v])], '0'],
    ['reticle/fontSize:r', 'textSize', [['0.7', 'small'], ['1', 'medium'], ['1.3', 'large']], '1'],
    ['shotDistScaleOffset:i', 'rangeOffset', 'int', '0'],
  ] },
  { title: 'rangefinder', about: 'rangefinderAbout', colors: boxed('rangefinder'), rows: [
    show('rangefinder'),
    ['rangefinder/progressColor:c', 'progress', 'color', '0, 255, 0, 64'],
    ['rangefinder/progressBackgroundColor:c', 'progressBg', 'color', '255, 255, 255, 64'],
    ['rangefinder/textSize:i', 'textSize', SIZES, '30'],
    ['rangefinder/font:t', 'font', fonts(Object.keys(FONT)), '"digital"'],
    ['rangefinder/position:p2', 'position', 'point', '984, 202'],
  ] },
  { title: 'turret', about: 'turretAbout', colors: plain('turret'), rows: [
    show('turret'), ['turret/position:p2', 'position', 'point', '576, 440'],
  ] },
  { title: 'fov', about: 'fovAbout', colors: plain('fov'), rows: [show('fov')] },
  { title: 'gunReady', about: 'gunReadyAbout', colors: plain('gunReady'), rows: [
    show('gunReady'),
    ['gunReady/gunReadyMarkVisible:b', 'readyMark', 'bool', 'yes'],
    ['gunReady/gunReadyReloadCountdownVisible:b', 'countdown', 'bool', 'yes'],
    ['gunReady/textSize:i', 'textSize', SIZES, '30'],
    ['gunReady/font:t', 'font', fonts(Object.keys(FONT)), '"digital"'],
    ['gunReady/position:p2', 'position', 'point', '576, 202'],
  ] },
  { title: 'bulletType', about: 'bulletTypeAbout', colors: boxed('bulletType'), rows: [
    show('bulletType'),
    ['bulletType/isShortName:b', 'shows', [['no', 'bulletType'], ['yes', 'bulletName']], 'no'],
    ['bulletType/textSize:i', 'textSize', SIZES, '30'],
    ['bulletType/font:t', 'font', fonts(['hud', 'tiny_text_hud']), '"hud"'],
    ['bulletType/position:p2', 'position', 'point', '700, 202'],
  ] },
];
export const keysOf = (s) => [...s.colors.flatMap(([, k]) => k), ...s.rows.map(([k]) => k)];
export const DEFAULTS = new Map(SECTIONS.flatMap((s) => [...s.colors.flatMap(([, k, d]) => k.map((x, i) => [x, d[i]])), ...s.rows.map(([k, , , d]) => [k, d])]));
