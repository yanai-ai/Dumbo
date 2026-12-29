// Finishes and colour pairs offered in Appearance. No 3D code here, so the
// settings panel can list them even when WebGL is unavailable.

/** Selected and last-move squares: reads on every board, whatever the interface theme. */
export const HIGHLIGHT = '#e6b53c';

export const FINISHES = {
  wood: 'Wood', metal: 'Polished metal', brushed: 'Brushed metal', plastic: 'Plastic', gloss: 'Gloss lacquer',
  glass: 'Clear glass', frosted: 'Frosted glass', marble: 'Marble', ceramic: 'Ceramic',
};

/** finish → [name, white, black] */
export const PIECE_PRESETS = {
  wood: [['Boxwood and ebony', '#e3c08a', '#3a2015'], ['Maple and rosewood', '#e6c48d', '#6b2418'], ['Ash and walnut', '#d8c3a0', '#54331f']],
  metal: [['Brass and bronze', '#e0b252', '#6b3f22'], ['Silver and gunmetal', '#d9dce0', '#3c4148'], ['Gold and black nickel', '#f0bd45', '#26231f'], ['Copper and steel', '#d07c4f', '#6f7a86']],
  brushed: [['Brass and iron', '#c9a24f', '#4a4540'], ['Aluminium and bronze', '#c7cacd', '#74492a'], ['Champagne and graphite', '#d8c19a', '#33343a']],
  plastic: [['Ivory and black', '#efe3c4', '#1b1a19'], ['White and red', '#f2efe9', '#a3231d'], ['Cream and green', '#efe5c8', '#1f4a37']],
  gloss: [['Cream and black', '#f0e2c0', '#0c0b0b'], ['Pearl and oxblood', '#f3ede3', '#5a0f14'], ['Butter and navy', '#f1d58d', '#12203d']],
  glass: [['Clear and smoke', '#f7fbff', '#3f3f46'], ['Champagne and amber', '#ffe9bd', '#a4530c'], ['Ice and emerald', '#e2f6ff', '#0a6b49']],
  frosted: [['Ice and smoke', '#eef6fb', '#4b4a50'], ['Honey and rust', '#ffdd9a', '#9a4319'], ['Rose and plum', '#ffd9d6', '#5f2a55']],
  marble: [['Carrara and nero', '#efece6', '#26242a'], ['Cream and verde', '#ead9ba', '#274a3b'], ['White and rosso', '#f1ede8', '#74302a']],
  ceramic: [['Bone and cobalt', '#eee5d3', '#23407c'], ['Oat and terracotta', '#e8dcc3', '#a5492b'], ['White and charcoal', '#f0eee9', '#35363a']],
};

/** [name, finish, light, dark, frame, trim] */
export const BOARD_PRESETS = [
  ['Walnut and maple', 'wood', '#b98a55', '#663b22', '#1f120b', '#b8924a'],
  ['Black and brass', 'metal', '#c39a52', '#54432f', '#0a0806', '#c79a45'],
  ['Rosewood', 'wood', '#d9a877', '#6b2a1a', '#2a0f09', '#a9753f'],
  ['Marble', 'marble', '#e7e1d6', '#4a4a50', '#17171a', '#b8924a'],
  ['Tournament', 'plastic', '#eae4cd', '#3f6b4b', '#20261f', '#8d8a7c'],
  ['Black lacquer', 'gloss', '#e9d9b4', '#141212', '#050505', '#d1a24a'],
  ['Slate', 'ceramic', '#b9bdc0', '#4d565e', '#1d2125', '#8a9097'],
  ['Glass', 'frosted', '#dfe9ec', '#4e6670', '#12181b', '#a9b7bd'],
];

export const SHAPES = { staunton: 'Staunton', modern: 'Modern' };

/** [id, name, bg, text, accent, accent2] */
export const THEMES = [
  ['brass', 'Black and brass', '#000000', '#f4ead5', '#e0b354', '#a9753f'],
  ['silver', 'Black and silver', '#000000', '#f2f3f4', '#c9ced4', '#7f8892'],
  ['mahogany', 'Mahogany', '#1d0b08', '#f6e5d3', '#e39a5c', '#a4502e'],
  ['green', 'Club green', '#071a13', '#efe9d2', '#d9bd6a', '#6f8f63'],
  ['midnight', 'Midnight', '#070d1f', '#e8ecf7', '#9db8f2', '#5d74ad'],
  ['daylight', 'Daylight', '#ffffff', '#1c1711', '#85571a', '#b98a45'],
];
