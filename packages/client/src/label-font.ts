/**
 * Our own blocky lettering for the names on item labels, 5 pixels wide. Each character is one row after another, top
 * first, as a base 32 digit (16 is the left pixel). Rows 8 and 9 hang below the line.
 */
const GLYPHS: Record<string, string> = {
  A: 'ehhvhhh', B: 'uhhuhhu', C: 'ehggghe', D: 'uhhhhhu', E: 'vgguggv', F: 'vgguggg', G: 'ehgnhhf', H: 'hhhvhhh', I: 'e44444e', J: '72222ic',
  K: 'hikokih', L: 'ggggggv', M: 'hrllhhh', N: 'hhpljhh', O: 'ehhhhhe', P: 'uhhuggg', Q: 'ehhhlid', R: 'uhhukih', S: 'fgge11u', T: 'v444444',
  U: 'hhhhhhe', V: 'hhhhha4', W: 'hhhllla', X: 'hha4ahh', Y: 'hha4444', Z: 'v1248gv',
  a: '00e1fhf', b: 'ggmphhu', c: '00eggge', d: '11djhhf', e: '00ehvge', f: '698s888', g: '00fhhf11e', h: 'ggmphhh', i: '40c444e', j: '206222iic',
  k: 'ggikoki', l: 'c44444e', m: '00qllll', n: '00mphhh', o: '00ehhhe', p: '00uhhuggg', q: '00fhhf111', r: '00mpggg', s: '00fge1u', t: '88s8896',
  u: '00hhhjd', v: '00hhha4', w: '00hhlla', x: '00ha4ah', y: '00hhhf11e', z: '00v248v',
  0: 'ehjlphe', 1: '4c4444e', 2: 'eh1248v', 3: 'v2421he', 4: '26aiv22', 5: 'vgu11he', 6: '68guhhe', 7: 'v124888', 8: 'ehhehhe', 9: 'ehhf12c',
  "'": '4480000', '-': '000v000', '+': '044v440', '.': '00000cc', ',': '0000cc48', ':': '0cc0cc0', '(': '2488842', ')': '8422248',
  '!': '4444404', '?': 'eh12404', '/': '0124800', '×': '00ha4ah', ' ': '0000000',
};
const SVG = 'http://www.w3.org/2000/svg';
const SCALE = 2;

/** The words as a picture, or undefined if a character has no shape here. */
export function lettering(text: string): SVGSVGElement | undefined {
  const rows = [...text].map((c) => GLYPHS[c]);
  if (rows.some((r) => !r)) return;
  let path = '';
  let x = 0;
  rows.forEach((glyph, i) => {
    const narrow = text[i] === ' ' ? 3 : 5;
    [...glyph].forEach((digit, y) => {
      const bits = parseInt(digit, 32);
      for (let col = 0; col < 5; col++) if (bits & (16 >> col)) path += `M${x + col} ${y}h1v1h-1z`;
    });
    x += narrow + 1;
  });
  const svg = document.createElementNS(SVG, 'svg');
  const width = Math.max(1, x - 1);
  svg.setAttribute('viewBox', `0 0 ${width + 1} 10`);
  svg.setAttribute('width', String((width + 1) * SCALE));
  svg.setAttribute('height', String(10 * SCALE));
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('shape-rendering', 'crispEdges');
  // A shadow one pixel down and right, then the letters.
  for (const [cls, at] of [['shade', 'translate(1 1)'], ['ink', '']]) {
    const shape = document.createElementNS(SVG, 'path');
    shape.setAttribute('d', path);
    shape.setAttribute('class', cls);
    shape.setAttribute('transform', at);
    svg.append(shape);
  }
  return svg;
}
