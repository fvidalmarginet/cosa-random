"""Recover ECHO RS images from pixels only. Requires Pillow and reedsolo."""
import re
import sys
import zlib
from pathlib import Path

from PIL import Image
from reedsolo import RSCodec, ReedSolomonError

codec = RSCodec(32)


def repair(section, length):
    blocks = (length + 222) // 223
    data = section[:length]
    parity = section[length:length + 32 * blocks]
    if len(parity) != 32 * blocks:
        raise ValueError("Bloc incomplet")
    result = bytearray(length)
    for j in range(blocks):
        result[j::blocks] = codec.decode(data[j::blocks] + parity[j::blocks])[0]
    return bytes(result)


def decode(image):
    gray = image.convert("L")
    w, h = gray.size
    # Try valid aspect ratios, even if the calibration row is damaged.
    for n in range(112, 345, 8):
        stride = n // 8
        top = 1 + (765 + stride - 1) // stride
        footer = (77 + stride - 1) // stride
        rows = top + n + footer
        if abs(h - w * rows / n) > 2:
            continue
        pixels = gray.load()
        grid = bytearray(rows * stride)
        for r in range(rows):
            y = int((r + .5) * h / rows)
            for c in range(n):
                if pixels[int((c + .5) * w / n), y] < 128:
                    grid[r * stride + c // 8] |= 128 >> (c % 8)
        try:
            header = repair(grid[stride:], 669)
            match = re.search(rb'Audio L=(\d+) bytes.*audio\.(webm|ogg|mp4|c2)\. CRC32=([0-9a-f]{8})', header)
            if not match or not 1 <= int(match[1]) <= 12800:
                continue
            start = top * stride
            audio = repair(grid[start:start + n * stride], int(match[1]))
            if zlib.crc32(audio) == int(match[3], 16):
                return audio, match[2].decode()
        except ReedSolomonError:
            continue
    raise ValueError("Format desconegut o massa errors de lectura")


if __name__ == "__main__":
    with Image.open(sys.argv[1]) as image:
        audio, ext = decode(image)
    with Path("audio." + ext).open("xb") as output:
        output.write(audio)
