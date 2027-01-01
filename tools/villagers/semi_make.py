"""Makes the cat people of the `semi` style: villagers-dev/semi-<who>.glb, and a light one of each for a headset,
semi-<who>-light.glb. See make.py, whose source and rules are the same.

    python tools/villagers/semi_make.py [out folder] [cat-woman ...]
"""
import os
import sys
import zlib

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from make import OUT


def main():
    import semi_light
    import semi_people
    args = sys.argv[1:]
    out = OUT
    if args and args[0] not in semi_people.PEOPLE:
        out = args.pop(0)
    os.makedirs(out, exist_ok=True)
    for name in args or semi_people.PEOPLE:
        np.random.seed(zlib.crc32(name.encode()))
        person = semi_people.build(name)
        person.write(os.path.join(out, f'semi-{name}.glb'))
        semi_light.light(person).write(os.path.join(out, f'semi-{name}-light.glb'))


if __name__ == '__main__':
    main()
