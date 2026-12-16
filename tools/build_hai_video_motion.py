"""Extract the idle pose and looping gaits from the 24 fps Kling source."""
import argparse
from pathlib import Path
import subprocess

from PIL import Image, ImageChops


ROOT = Path(__file__).resolve().parents[1]
FFMPEG = ROOT / 'ffmpeg-9.1-full_build/bin/ffmpeg.exe'
ACTORS = ROOT / 'public/assets/room/actors'
FRAMES = {
    'hai': (24, *range(89, 114), *range(208, 228)),
    'zi': (24, *range(103, 131), *range(259, 275)),
}
WIDTH, HEIGHT = 520, 695
COLUMNS = 6


def extract(source, frames):
    selection = '+'.join(f'eq(n,{frame})' for frame in frames)
    raw = subprocess.check_output([
        str(FFMPEG), '-v', 'error', '-i', str(source), '-vf',
        f"select='{selection}',crop=670:660:305:35,format=rgb24",
        '-an', '-fps_mode', 'passthrough', '-f', 'rawvideo', 'pipe:1',
    ])
    size = 670 * 660 * 3
    if len(raw) != size * len(frames):
        raise ValueError('Expected the complete 1280x720 Kling source at 24 fps')
    for offset in range(0, len(raw), size):
        yield Image.frombytes('RGB', (670, 660), raw[offset:offset + size])


def remove_background(frame):
    background = Image.new('RGB', frame.size, frame.getpixel((8, 330)))
    red, green, blue = ImageChops.difference(frame, background).split()
    difference = ImageChops.lighter(ImageChops.lighter(red, green), blue)
    alpha = difference.point([max(0, min(255, round((value - 10) * 255 / 22))) for value in range(256)])
    frame.putalpha(alpha)
    return frame


def make_sprite(frame, center, ground, scale):
    return frame.transform(
        (WIDTH, HEIGHT), Image.Transform.AFFINE,
        (1 / scale, 0, center - WIDTH / (2 * scale), 0, 1 / scale, ground - (HEIGHT - 2) / scale),
        Image.Resampling.BICUBIC,
    )


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('source', type=Path)
    parser.add_argument('--role', choices=FRAMES, default='hai')
    args = parser.parse_args()
    still, *frames = map(remove_background, extract(args.source, FRAMES[args.role]))
    left, top, right, _ = still.getbbox()
    center = (left + right) / 2
    bounds = [frame.getbbox() for frame in [still, *frames]]
    ground = max(box[3] for box in bounds)
    half_width = max(max(center - box[0], box[2] - center) for box in bounds)
    scale = min((WIDTH / 2 - 4) / half_width, (HEIGHT - 8) / (ground - min(box[1] for box in bounds)))
    idle = make_sprite(still, center, ground, scale)
    atlas = Image.new('RGBA', (WIDTH * COLUMNS, HEIGHT * 8))
    for index, frame in enumerate(frames):
        atlas.paste(make_sprite(frame, center, ground, scale),
                    (index % COLUMNS * WIDTH, index // COLUMNS * HEIGHT))
    idle.save(ACTORS / f'{args.role}-video-idle.webp', quality=90, method=6)
    atlas.save(ACTORS / f'{args.role}-video-gaits.webp', quality=88, method=6)


if __name__ == '__main__':
    main()
