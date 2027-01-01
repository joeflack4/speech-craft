"""Makes the cat people of the `semi` style: villagers-dev/semi-<who>.glb. See make.py, whose source and rules are the same.

    python tools/villagers/semi_make.py [out folder] [cat-woman ...]
"""
import os
import sys
import zlib

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from make import OUT


def main():
    import semi_people
    args = sys.argv[1:]
    out = OUT
    if args and args[0] not in semi_people.PEOPLE:
        out = args.pop(0)
    os.makedirs(out, exist_ok=True)
    for name in args or semi_people.PEOPLE:
        np.random.seed(zlib.crc32(name.encode()))
        semi_people.build(name).write(os.path.join(out, f'semi-{name}.glb'))


if __name__ == '__main__':
    main()
