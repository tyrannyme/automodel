"""Make the cuts of Instrument Sans that the page of a pack needs.

    python automodel/window/fonts/fonts.py InstrumentSans[wdth,wght].ttf

The source is fonts/variable/InstrumentSans[wdth,wght].ttf of github.com/Instrument/instrument-sans
at commit 7fa22308a3d0c94ee2b3cd537a1196b65db34a3e. The window can't set letters closer together, so
a cut that needs it carries it. Only the letters of Latin alphabets and a few signs stay.
"""
import hashlib, os, sys
from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer

# name: weight, how much closer the letters stand in thousandths of the size, digits of one width
CUTS = {"read": (450, 0, True), "count": (600, 20, True)}
KEEP = [*range(0x20, 0x7f), *range(0xa0, 0x180), *map(ord, "–—‘’‚“”„•…‰‹›€™←↑→↓−")]
HERE = os.path.dirname(os.path.abspath(__file__))
assert hashlib.sha256(open(sys.argv[1], "rb").read()).hexdigest() == "b24f1812584816958afcf22e22d08e44318c5e51651e25d2438efdde389b33b1"

for cut, (weight, closer, even) in CUTS.items():
    font = instancer.instantiateVariableFont(TTFont(sys.argv[1]), {"wdth": 100, "wght": weight}, inplace=True)
    gsub, wider = font["GSUB"].table, {}
    for f in gsub.FeatureList.FeatureRecord:
        if f.FeatureTag == "tnum" and even:
            for i in f.Feature.LookupListIndex:
                for s in gsub.LookupList.Lookup[i].SubTable: wider.update(getattr(s, "ExtSubTable", s).mapping)
    for s in font["cmap"].tables:
        if s.isUnicode(): s.cmap = {c: wider.get(g, g) for c, g in s.cmap.items()}
    o = subset.Options(layout_features=["kern", "locl", "mark", "ccmp"] + ([] if closer else ["liga"]), hinting=False, name_IDs=["*"])
    s = subset.Subsetter(o); s.populate(unicodes=KEEP); s.subset(font)
    for g, (wide, left) in list(font["hmtx"].metrics.items()):
        if wide and closer: font["hmtx"][g] = (wide - closer, left)
    for n in font["name"].names:
        if n.nameID in (1, 4, 16): n.string = f"Instrument Sans {cut.capitalize()}"
        if n.nameID == 6: n.string = f"InstrumentSans-{cut.capitalize()}"
    font["head"].modified = font["head"].created; font.recalcTimestamp = False
    font.save(os.path.join(HERE, f"{cut}.ttf"))
