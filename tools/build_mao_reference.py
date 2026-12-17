"""Extract the supplied Mao reference and prepare a rig-sized, alpha sprite."""
from pathlib import Path
import argparse
from PIL import Image, ImageDraw, ImageOps

ROOT = Path(__file__).resolve().parents[1]


def build(source):
    image = Image.open(source).convert('RGB')
    image=image.convert('RGBA')
    sprite = ImageOps.mirror(image.crop((900,90,1195,998)))
    sprite = sprite.resize((226,695), Image.Resampling.LANCZOS)
    canvas = Image.new('RGBA',(520,695))
    canvas.alpha_composite(sprite,(155,0))
    # A close outline removes the pale paper fringe without color
    # keying (the reference's skin and underskirt share the paper's colors).
    edge=[(282,3),(296,4),(305,10),(308,19),(302,28),(295,31),
          (304,45),(310,68),(308,92),(304,116),(310,140),
          (323,165),(344,184),(345,190),(330,187),(329,215),
          (330,255),(330,292),(330,329),(319,339),(314,350),
          (320,378),(331,416),(342,445),(354,472),(344,476),
          (353,520),(364,561),(378,600),(366,609),(369,633),
          (344,637),(324,637),(307,651),(324,660),(326,682),
          (312,689),(280,692),(247,690),(238,686),(220,691),
          (190,693),(161,688),(161,681),(181,670),(197,658),
          (202,638),(183,637),(185,622),(175,609),(173,590),
          (176,540),(177,490),(174,475),(163,469),(167,453),
          (171,417),(169,402),(169,369),(171,337),(170,328),
          (173,298),(180,270),(186,238),(190,210),(195,180),
          (203,158),(216,145),(234,133),(238,122),(226,116),
          (221,108),(219,97),(212,91),(210,81),(212,67),
          (213,53),(220,40),(232,29),(249,21),(267,20),
          (268,12),(274,6)]
    close=Image.new('L',(1560,2085))
    ImageDraw.Draw(close).polygon([(x*3,y*3) for x,y in edge],fill=255)
    canvas.putalpha(close.resize(canvas.size,Image.Resampling.LANCZOS))
    out = ROOT/'public/assets/room/actors/mao-side-reference.webp'
    out.parent.mkdir(parents=True,exist_ok=True)
    canvas.save(out,lossless=True)
    (ROOT/'output/imagegen').mkdir(parents=True,exist_ok=True)
    review = Image.new('RGBA',canvas.size,'#e6e0d3')
    review.alpha_composite(canvas)
    review.convert('RGB').save(ROOT/'output/imagegen/mao-reference-review.png')
    print(out)


if __name__ == '__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('source')
    build(parser.parse_args().source)
