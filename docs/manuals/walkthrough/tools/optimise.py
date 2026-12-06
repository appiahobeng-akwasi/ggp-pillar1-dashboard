# Turns the screenshots capture.ts wrote (PNG) into the files the guide uses: JPEG, at most 1920
# pixels wide, full colour. The browser puts a JPEG into the PDF as it is, which keeps the PDF a
# size people can email. Run after capture.ts:  python3 docs/manuals/walkthrough/tools/optimise.py
import glob, os
from PIL import Image

# GUIDE_LANG=fr works on the French edition's screenshots, in shots-fr.
here = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "shots-fr" if os.environ.get("GUIDE_LANG") == "fr" else "shots")
total = 0
for path in sorted(glob.glob(os.path.join(here, "*.png"))):
    image = Image.open(path).convert("RGB")
    if image.width > 1920:
        image = image.resize((1920, round(image.height * 1920 / image.width)), Image.LANCZOS)
    target = path[:-4] + ".jpg"
    image.save(target, quality=88, subsampling=0, optimize=True)
    os.remove(path)
    total += os.path.getsize(target)
print(f"{len(glob.glob(os.path.join(here, '*.jpg')))} screenshots, {total / 1e6:.1f} MB written this run")
