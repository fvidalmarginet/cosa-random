#!/bin/sh
# Codec2 1.2.0, LGPL 2.1, David Rowe and contributors.
# Run from codec/ with Zig 0.13.0 and a host C compiler.
set -eu
dest=$PWD
work=$(mktemp -d)
tar xzf source.tar.gz -C "$work"
cd "$work/src"
mkdir -p codec2
touch codec2/version.h
cc generate_codebook.c -lm -o generate
./generate lsp_cbjmv codebook/lspjmv[123].txt > codebookjmv.c
./generate ge_cb codebook/gecb.txt > codebookge.c
zig cc -target wasm32-wasi -mexec-model=reactor -O3 -g0 -DNDEBUG -I. \
 -DCODEC2_MODE_EN_DEFAULT=0 -DCODEC2_MODE_1200_EN=1 \
 -Wl,--export=codec2_create -Wl,--export=codec2_destroy \
 -Wl,--export=codec2_encode -Wl,--export=codec2_decode \
 -Wl,--export=malloc -Wl,--export=free -Wl,-z,stack-size=524288 \
 lpc.c nlp.c postfilter.c sine.c codec2.c codec2_fft.c kiss_fft.c kiss_fftr.c \
 interp.c lsp.c mbest.c phase.c quantise.c pack.c codebookjmv.c codebookge.c \
 -o "$dest/voice.wasm"
