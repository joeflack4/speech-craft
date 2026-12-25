/** The little pictures of the garden mod's plants, 16 by 16, for the hotbar, the bag and the hand. */

/** x, y, width, height and colour. Later ones lie on top. */
type Part = [number, number, number, number, string];

const LEAF = '#3fae6a';
const DARK = '#24794c';
const ART: Record<string, Part[]> = {
  dewcup: [
    [7, 11, 2, 4, DARK], [3, 14, 4, 2, LEAF], [9, 14, 4, 2, LEAF],
    [2, 5, 2, 5, LEAF], [12, 5, 2, 5, LEAF], [3, 9, 10, 2, LEAF], [5, 11, 6, 1, DARK],
    [4, 7, 8, 2, '#5fd0b4'], [5, 5, 3, 3, '#8ef6e4'], [9, 4, 3, 3, '#8ef6e4'], [6, 5, 1, 1, '#ffffff'], [10, 4, 1, 1, '#ffffff'],
  ],
  breezebell: [
    [3, 3, 2, 12, DARK], [4, 2, 6, 2, DARK], [5, 14, 5, 2, LEAF], [8, 3, 2, 2, DARK],
    [6, 5, 6, 2, '#8f9cff'], [5, 7, 8, 4, '#8f9cff'], [4, 11, 10, 2, '#b9c3ff'], [6, 7, 1, 3, '#c9d1ff'], [8, 13, 2, 2, '#f0f7ff'],
  ],
  rootknot: [
    [1, 9, 14, 3, '#8a6a45'], [3, 4, 3, 11, '#6e4f31'], [10, 4, 3, 11, '#6e4f31'], [5, 3, 6, 3, '#8a6a45'],
    [6, 8, 4, 7, '#a17f55'], [2, 2, 5, 2, '#6fbf4a'], [9, 3, 5, 2, '#6fbf4a'], [6, 12, 4, 2, '#6fbf4a'], [1, 14, 14, 2, '#6e4f31'],
  ],
  syrupmoss: [
    [1, 11, 14, 4, '#b9842a'], [2, 10, 5, 2, '#d9a63a'], [8, 9, 6, 3, '#d9a63a'], [4, 8, 3, 3, '#f4c65a'], [10, 6, 3, 3, '#f4c65a'],
    [5, 8, 1, 1, '#fff2c4'], [11, 6, 1, 1, '#fff2c4'], [2, 13, 2, 1, '#6fbf4a'], [9, 13, 3, 1, '#6fbf4a'],
  ],
  bangleberry: [
    [7, 9, 2, 6, DARK], [3, 14, 4, 2, LEAF], [9, 14, 4, 2, LEAF],
    [3, 6, 5, 5, '#ff7f6a'], [8, 6, 5, 5, '#f4604f'], [5, 3, 5, 5, '#ff9a85'], [4, 7, 1, 1, '#ffe0d8'], [6, 4, 1, 1, '#ffe0d8'], [9, 7, 1, 1, '#ffe0d8'], [9, 1, 3, 2, LEAF],
  ],
  pinchfern: [
    [7, 10, 2, 5, DARK], [4, 14, 8, 2, LEAF],
    [3, 4, 2, 7, LEAF], [11, 4, 2, 7, LEAF], [4, 10, 8, 2, LEAF], [4, 2, 4, 2, LEAF], [8, 2, 4, 2, LEAF],
    [6, 4, 2, 2, DARK], [8, 4, 2, 2, DARK], [5, 6, 1, 1, '#f4ffd8'], [10, 6, 1, 1, '#f4ffd8'], [5, 8, 1, 1, '#f4ffd8'], [10, 8, 1, 1, '#f4ffd8'],
  ],
};

export function plantPaint(key: string): (x: number, y: number) => string | null {
  const parts = ART[key] ?? [];
  const top = [...parts].reverse();
  return (x, y) => top.find(([px, py, w, h]) => x >= px && x < px + w && y >= py && y < py + h)?.[4] ?? null;
}
