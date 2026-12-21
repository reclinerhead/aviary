"""Paint the Hairy Woodpecker, male and female. Run from the repo root with Pillow.

The Hairy is the Downy Woodpecker's near twin, so its two paintings come
from the Downy's generator with the Hairy's own marks switched on: plain
white outer tail feathers, smaller tufts at the base of a longer bill and
a longer black spur at the shoulder. See downy_woodpecker.py for the atlas.
"""
from downy_woodpecker import paint

if __name__ == "__main__":
    paint(False, hairy=True)
    paint(True, hairy=True)
