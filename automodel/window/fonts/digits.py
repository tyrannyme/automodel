"""Write the digits that stand on the pictures of remarks, in the bold cut of the look.

    python automodel/window/fonts/digits.py > automodel/window/digits.blood

Each is 15 by 18 dots, one hex digit a dot: how much of it the letter covers.
"""
import os
from PIL import Image, ImageDraw, ImageFont

font = ImageFont.truetype(os.path.join(os.path.dirname(__file__), "../../pkg/look/fonts/text-700.ttf"), 24)
print("// Made by fonts/digits.py: the digits of the look's bold cut, 15 by 18 dots each, one hex digit a dot.\nnamespace automodel.window\n")
print("const DIGIT_W: u64 = 15; const DIGIT_H: u64 = 18\nconst DIGITS: [str; 10] = [")
for d in "0123456789":
    cell = Image.new("L", (15, 18)); ImageDraw.Draw(cell).text((0, -6), d, 255, font)
    print(f'    "{"".join("%x" % round(v / 17) for v in cell.tobytes())}"')
print("]")
