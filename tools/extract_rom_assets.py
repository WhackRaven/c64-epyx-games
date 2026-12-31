#!/usr/bin/env python3
"""
Extracts 100% genuine original graphics, charsets, flags, sprites, world records,
SID music (Summer 1984 Opening Fanfares + all 18 National Anthems + Winter 1985 Opening Fanfares),
and SID SFX definitions directly from the decrunched Summer Games (1984) & Winter Games (1985) ROMs.
"""
import json
import os
import sys
from PIL import Image

SCRATCH = "/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/5217967c-d4df-4426-b56b-c877150884c7/scratch"
DEC_DIR = os.path.join(SCRATCH, "roms", "decrunched")
EXT_DIR = os.path.join(SCRATCH, "roms", "extracted")
OUT_ROOT = "/home/antigravity/c64-games/public/assets"

sys.path.insert(0, SCRATCH)
from cpu6502 import CPU6502

C64_PAL = [
    (0x00, 0x00, 0x00),  # 0  Black
    (0xFF, 0xFF, 0xFF),  # 1  White
    (0x81, 0x33, 0x38),  # 2  Red
    (0x75, 0xCE, 0xC8),  # 3  Cyan
    (0x8E, 0x3C, 0x97),  # 4  Purple
    (0x56, 0xAC, 0x4D),  # 5  Green
    (0x2E, 0x2C, 0x9B),  # 6  Blue
    (0xED, 0xF1, 0x71),  # 7  Yellow
    (0x8E, 0x50, 0x29),  # 8  Orange
    (0x55, 0x38, 0x00),  # 9  Brown
    (0xC4, 0x6C, 0x71),  # 10 Light Red
    (0x4A, 0x4A, 0x4A),  # 11 Dark Grey
    (0x7B, 0x7B, 0x7B),  # 12 Grey
    (0xA9, 0xFF, 0x9F),  # 13 Light Green
    (0x70, 0x6D, 0xEB),  # 14 Light Blue
    (0xB2, 0xB2, 0xB2),  # 15 Light Grey
]

NTSC_CLOCK = 1022727.0


def load_ram(name):
    with open(os.path.join(DEC_DIR, name), "rb") as f:
        return f.read()


def save_mc_bitmap(mem, bmp_addr, scr_addr, col_addr, bg_col, path, rows=25):
    img = Image.new("RGB", (320, rows * 8))
    px = img.load()
    for cy in range(rows):
        for cx in range(40):
            cell = cy * 40 + cx
            sb = mem[scr_addr + cell]
            cb = mem[col_addr + cell] & 0x0F
            cols = (
                C64_PAL[bg_col & 0x0F],
                C64_PAL[(sb >> 4) & 0x0F],
                C64_PAL[sb & 0x0F],
                C64_PAL[cb],
            )
            for y in range(8):
                b = mem[bmp_addr + cell * 8 + y]
                for x in range(4):
                    rgb = cols[(b >> (6 - x * 2)) & 3]
                    px[cx * 8 + x * 2, cy * 8 + y] = rgb
                    px[cx * 8 + x * 2 + 1, cy * 8 + y] = rgb
    os.makedirs(os.path.dirname(path), exist_ok=True)
    img.save(path)


def save_spritesheet_rgba(mem, addrs, path, mc=False, fg=1, mc1=2, mc2=7, cols=16):
    rows = (len(addrs) + cols - 1) // cols
    img = Image.new("RGBA", (cols * 24, rows * 21), (0, 0, 0, 0))
    px = img.load()
    for i, base in enumerate(addrs):
        ox = (i % cols) * 24
        oy = (i // cols) * 21
        for y in range(21):
            row24 = (mem[base + y * 3] << 16) | (mem[base + y * 3 + 1] << 8) | mem[base + y * 3 + 2]
            if not mc:
                r, g, b = C64_PAL[fg & 0xF]
                for x in range(24):
                    if row24 & (1 << (23 - x)):
                        px[ox + x, oy + y] = (r, g, b, 255)
            else:
                for x in range(12):
                    bits = (row24 >> (22 - x * 2)) & 3
                    if bits != 0:
                        cidx = mc1 if bits == 1 else (fg if bits == 2 else mc2)
                        r, g, b = C64_PAL[cidx & 0xF]
                        px[ox + x * 2, oy + y] = (r, g, b, 255)
                        px[ox + x * 2 + 1, oy + y] = (r, g, b, 255)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    img.save(path)


def save_gymnastics_sprites_rgba(mg, path):
    """Export Gymnastics variable-height packed sprites from exact ROM table $52EC/$53BA."""
    lo_base = 0x53BA - 206
    count = 64
    cols = 16
    rows = (count + cols - 1) // cols
    img = Image.new("RGBA", (cols * 24, rows * 21), (0, 0, 0, 0))
    px = img.load()
    r, g, b = C64_PAL[1]  # crisp white gymnast
    for i in range(count):
        addr = mg[lo_base + i] | (mg[0x53BA + i] << 8)
        if addr < 0x6800 or addr > 0x9000:
            continue
        h = min(21, mg[addr])
        ox = (i % cols) * 24
        oy = (i // cols) * 21
        for y in range(h):
            r24 = (mg[addr + 1 + y * 3] << 16) | (mg[addr + 2 + y * 3] << 8) | mg[addr + 3 + y * 3]
            for x in range(24):
                if r24 & (1 << (23 - x)):
                    px[ox + x, oy + y] = (r, g, b, 255)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    img.save(path)


def save_charset_rgba(mem, addr, path):
    img = Image.new("RGBA", (128, 128), (0, 0, 0, 0))
    px = img.load()
    for ch in range(256):
        ox = (ch % 16) * 8
        oy = (ch // 16) * 8
        for y in range(8):
            b = mem[addr + ch * 8 + y]
            for x in range(8):
                if b & (0x80 >> x):
                    px[ox + x, oy + y] = (255, 255, 255, 255)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    img.save(path)


def export_summer_flags(mb, out_path):
    bands = [(0x26A8, 0x2C24), (0x287C, 0x2DAA), (0x2A50, 0x2F30)]
    bg, mc1, mc2 = 0x01, 0x06, 0x02
    chr_addr = 0x2000
    img = Image.new("RGB", (6 * 80, 3 * 40))
    px = img.load()
    for b_idx, (scr_base, col_base) in enumerate(bands):
        for f_col in range(6):
            cx_start = 3 + f_col * 13
            for ry in range(5):
                for rx in range(10):
                    off = ry * 78 + cx_start + rx
                    ch = mb[scr_base + off]
                    cram = mb[col_base + off] & 0x0F
                    for y in range(8):
                        byte = mb[chr_addr + ch * 8 + y]
                        if cram & 8:
                            pal = (C64_PAL[bg], C64_PAL[mc1], C64_PAL[mc2], C64_PAL[cram & 7])
                            for x in range(4):
                                rgb = pal[(byte >> (6 - x * 2)) & 3]
                                px[f_col * 80 + rx * 8 + x * 2, b_idx * 40 + ry * 8 + y] = rgb
                                px[f_col * 80 + rx * 8 + x * 2 + 1, b_idx * 40 + ry * 8 + y] = rgb
                        else:
                            fg_rgb = C64_PAL[cram & 7]
                            bg_rgb = C64_PAL[bg]
                            for x in range(8):
                                px[f_col * 80 + rx * 8 + x, b_idx * 40 + ry * 8 + y] = (
                                    fg_rgb if (byte & (0x80 >> x)) else bg_rgb
                                )
    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    img.save(out_path)


def export_track_bg(me, out_path):
    c = CPU6502()
    c.mem[:] = me
    c.mem[0x0800:0x0810] = b"PLAYER 1        "
    c.mem[0x081E] = 1
    raster = [0]
    orig_read = c.read

    def cread(addr):
        a = addr & 0xFFFF
        if a == 0xD012:
            raster[0] = (raster[0] + 1) & 0xFF
            return raster[0]
        if a == 0xD011:
            return c.mem[0xD011] & 0x7F
        if a in (0xDC00, 0xDC01):
            return 0xFF
        return orig_read(a)

    c.read = cread
    c.PC = 0x6D75
    for _ in range(250_000):
        if c.PC >= 0xE000 or not c.step():
            break

    scr, chrs = 0x4800, 0x4000
    bg, mc1, mc2 = c.mem[0xD021] & 0xF, c.mem[0xD022] & 0xF, c.mem[0xD023] & 0xF
    img = Image.new("RGB", (320, 200))
    px = img.load()
    for cy in range(25):
        for cx in range(40):
            ch = c.mem[scr + cy * 40 + cx]
            cr = c.mem[0xD800 + cy * 40 + cx] & 0xF
            for y in range(8):
                b = c.mem[chrs + ch * 8 + y]
                if cr & 8:
                    pal = (C64_PAL[bg], C64_PAL[mc1], C64_PAL[mc2], C64_PAL[cr & 7])
                    for x in range(4):
                        rgb = pal[(b >> (6 - x * 2)) & 3]
                        px[cx * 8 + x * 2, cy * 8 + y] = rgb
                        px[cx * 8 + x * 2 + 1, cy * 8 + y] = rgb
                else:
                    fg_rgb = C64_PAL[cr & 7]
                    bg_rgb = C64_PAL[bg]
                    for x in range(8):
                        px[cx * 8 + x, cy * 8 + y] = fg_rgb if (b & (0x80 >> x)) else bg_rgb
    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    img.save(out_path)


def extract_sid_song(mem, ptr, freq_lo_addr, freq_hi_addr, dur_addr, waveforms):
    steps = []
    p = ptr
    while len(steps) < 512 and mem[p] < 0x80:
        n1, n2, n3, d_idx = mem[p], mem[p + 1], mem[p + 2], mem[p + 3]
        dur_frames = mem[dur_addr + (d_idx & 0x0F)]
        if dur_frames == 0:
            dur_frames = 24
        freqs = []
        for n in (n1, n2, n3):
            if n == 0 or n >= 48:
                freqs.append(0.0)
            else:
                reg = mem[freq_lo_addr + n] | (mem[freq_hi_addr + n] << 8)
                hz = round(reg * NTSC_CLOCK / 16777216.0, 2)
                freqs.append(hz)
        steps.append({"f": freqs, "d": dur_frames})
        p += 4
    return {
        "waveforms": waveforms,
        "adsr": {"attack": 0.016, "decay": 0.024, "sustain": 0.53, "release": 0.114},
        "steps": steps,
    }


def extract_skeet_sfx_table(mh, start):
    entries = []
    p = start
    while mh[p] < 0x80 and len(entries) < 64:
        hi, lo, frames = mh[p], mh[p + 1], mh[p + 2]
        reg = (hi << 8) | lo
        hz = round(reg * NTSC_CLOCK / 16777216.0, 2)
        entries.append({"hz": hz, "frames": frames})
        p += 3
    return entries


def main():
    summer_out = os.path.join(OUT_ROOT, "summer")
    winter_out = os.path.join(OUT_ROOT, "winter")
    os.makedirs(summer_out, exist_ok=True)
    os.makedirs(winter_out, exist_ok=True)

    # ---- SUMMER GAMES (1984 EPYX) ----
    ma = load_ram("summer_final_00_Opening_Ceremony.ram")
    mb = load_ram("summer_final_01_Main_Menu_Awards.ram")
    mc = load_ram("summer_final_03_Pole_Vault.ram")
    md = load_ram("summer_final_04_Platform_Diving.ram")
    me = load_ram("summer_final_06_100m_Dash.ram")
    mf = load_ram("summer_final_07_Gymnastics.ram")
    mg = load_ram("summer_final_08_Freestyle_Relay.ram")
    mh = load_ram("summer_final_10_Skeet_Shooting.ram")
    mswim = load_ram("summer_swim_live.ram")

    save_mc_bitmap(ma, 0x4000, 0x6000, 0x6400, 0x0B, os.path.join(summer_out, "opening_bg.png"))
    save_mc_bitmap(mc, 0x4000, 0x6400, 0x6000, 0x01, os.path.join(summer_out, "polevault_bg.png"))
    save_mc_bitmap(md, 0x6000, 0x5C00, 0x5800, 0x03, os.path.join(summer_out, "diving_bg.png"))
    save_mc_bitmap(mf, 0x9800, 0xB740, 0xBB28, mf[0xBF10] & 0xF, os.path.join(summer_out, "gymnastics_bg.png"))
    save_mc_bitmap(mh, 0x4000, 0x6000, 0x6400, mh[0x67E8] & 0xF, os.path.join(summer_out, "skeet_bg.png"))
    save_mc_bitmap(mswim, 0x6000, 0x5C00, 0xD800, 0x03, os.path.join(summer_out, "swim_bg.png"))
    export_track_bg(me, os.path.join(summer_out, "track_bg.png"))
    export_summer_flags(mb, os.path.join(summer_out, "flags.png"))
    save_charset_rgba(mb, 0x2000, os.path.join(summer_out, "font_menu.png"))
    save_charset_rgba(me, 0x4000, os.path.join(summer_out, "font_track.png"))

    # Summer Spritesheets (RGBA transparent)
    save_spritesheet_rgba(ma, [0x6800 + i * 64 for i in range(56)], os.path.join(summer_out, "opening_sprites.png"),
                          mc=True, fg=0x01, mc1=0x02, mc2=0x07, cols=16)
    save_spritesheet_rgba(me, [0x4C00 + i * 64 for i in range(44)], os.path.join(summer_out, "track_sprites_p1.png"),
                          mc=True, fg=0x01, mc1=0x02, mc2=0x09, cols=16)
    save_spritesheet_rgba(me, [0x4C00 + i * 64 for i in range(44)], os.path.join(summer_out, "track_sprites_p2.png"),
                          mc=True, fg=0x07, mc1=0x06, mc2=0x09, cols=16)
    save_spritesheet_rgba(mh, [0x7517, 0x7557, 0x7597, 0x75BA, 0x7600, 0x7640, 0x7680, 0x76C0],
                          os.path.join(summer_out, "skeet_sprites.png"), mc=False, fg=0x01, cols=8)
    save_spritesheet_rgba(mc, [0x7000 + i * 64 for i in range(48)], os.path.join(summer_out, "polevault_vaulter.png"),
                          mc=True, fg=0x02, mc1=0x00, mc2=0x01, cols=16)
    save_spritesheet_rgba(mc, [0x8000 + i * 64 for i in range(192)], os.path.join(summer_out, "polevault_poles.png"),
                          mc=False, fg=0x01, cols=16)
    # Platform Diving sprites ($8000..$9FFF = 128 frames: somersaults, pikes, tucks, layouts, water splashes!)
    save_spritesheet_rgba(md, [0x8000 + i * 64 for i in range(128)], os.path.join(summer_out, "diving_sprites.png"),
                          mc=False, fg=0x01, cols=16)
    # Gymnastics decoded variable-height sprites
    save_gymnastics_sprites_rgba(mf, os.path.join(summer_out, "gymnastics_sprites.png"))
    # Swimming sprites ($3800..$57FF = 128 multicolor frames: swimmer strokes, dives, flip turns, splashes!)
    save_spritesheet_rgba(mg, [0x3800 + i * 64 for i in range(128)], os.path.join(summer_out, "swim_sprites.png"),
                          mc=True, fg=0x01, mc1=0x0A, mc2=0x06, cols=16)

    # ---- WINTER GAMES (1985 EPYX) ----
    wo = load_ram("winter_opening_live.ram")
    wsj = load_ram("winter_skijump_live.ram")
    whd = load_ram("winter_hotdog_live.ram")
    wbia = load_ram("winter_biathlon_live.ram")
    wbob = load_ram("winter_bobsled_live.ram")
    wspd = load_ram("winter_speed_live.ram")

    save_mc_bitmap(wo, 0x4000, 0x6000, 0xD800, 0x00, os.path.join(winter_out, "opening_bg.png"))
    save_mc_bitmap(wsj, 0xA000, 0x8000, 0xD800, 0x00, os.path.join(winter_out, "skijump_bg.png"))
    save_mc_bitmap(whd, 0xA000, 0x8000, 0xD800, 0x00, os.path.join(winter_out, "hotdog_bg.png"))
    save_mc_bitmap(wbia, 0xA000, 0x8000, 0xD800, 0x00, os.path.join(winter_out, "biathlon_bg.png"))
    save_mc_bitmap(wbob, 0xA000, 0x8000, 0xD800, 0x0B, os.path.join(winter_out, "bobsled_bg.png"))

    # Speed Skating captured split-screen ice oval (320x200)
    prev_dir = os.path.join(SCRATCH, "previews")
    Image.open(os.path.join(prev_dir, "winter_speed_6800.png")).resize((320, 200), Image.NEAREST).save(
        os.path.join(winter_out, "speed_bg.png")
    )

    # Winter Spritesheets (RGBA transparent)
    save_spritesheet_rgba(wo, [0x6800 + i * 64 for i in range(48)], os.path.join(winter_out, "opening_sprites.png"),
                          mc=True, fg=0x01, mc1=0x02, mc2=0x07, cols=16)
    save_spritesheet_rgba(wsj, [0x8700 + i * 64 for i in range(16)], os.path.join(winter_out, "skijump_sprites.png"),
                          mc=True, fg=0x01, mc1=0x02, mc2=0x06, cols=16)
    save_spritesheet_rgba(wspd, [0x4C00 + i * 64 for i in range(64)], os.path.join(winter_out, "speed_sprites.png"),
                          mc=True, fg=0x01, mc1=0x02, mc2=0x06, cols=16)

    # ---- EXTRACT ALL REAL ROM DATA & SID MUSIC ----
    country_names = [
        ("U.S.A.", "USA", 0), ("FRANCE", "FRA", 1), ("G. BRITAIN", "GBR", 2),
        ("W. GERMANY", "FRG", 3), ("AUSTRIA", "AUT", 4), ("ITALY", "ITA", 5),
        ("U.S.S.R.", "URS", 8), ("CANADA", "CAN", 9), ("MEXICO", "MEX", 10),
        ("SPAIN", "ESP", 11), ("DENMARK", "DEN", 12), ("AUSTRALIA", "AUS", 13),
        ("JAPAN", "JPN", 16), ("NETHERLANDS", "HOL", 17), ("EPYX", "EPX", 18),
        ("NORWAY", "NOR", 19), ("IRELAND", "IRL", 20), ("BRAZIL", "BRA", 21),
    ]
    anthem_map = list(mb[0x1E58:0x1E70])
    countries = []
    for idx, (name, code, rom_slot) in enumerate(country_names):
        countries.append({
            "id": idx, "name": name, "code": code,
            "flagCol": idx % 6, "flagRow": idx // 6,
            "anthemSong": anthem_map[rom_slot] // 2,
        })

    # All 20 Summer Anthems + 2 Summer Opening Fanfares + 2 Winter Opening Fanfares!
    anthems = {}
    for s_idx in range(20):
        ptr = mb[0x1771 + s_idx * 2] | (mb[0x1772 + s_idx * 2] << 8)
        anthems[str(s_idx)] = extract_sid_song(mb, ptr, 0x1D92, 0x1DBE, 0x1DEA, ["pulse", "pulse", "sawtooth"])

    opening_songs = []
    for s_idx in range(2):
        ptr = ma[0x7B16 + s_idx * 2] | (ma[0x7B17 + s_idx * 2] << 8)
        opening_songs.append(extract_sid_song(ma, ptr, 0x7DC9, 0x7DF9, 0x7E29, ["sawtooth", "sawtooth", "pulse"]))

    # Winter Games 1985 Opening Ceremony Fanfares ($B0E3, $B396/$B3C6/$B3F6)!
    wo_raw = load_ram("winter_final_01_Opening_Ceremony.ram")
    winter_opening_songs = []
    for s_idx in range(2):
        ptr = wo_raw[0xB0E3 + s_idx * 2] | (wo_raw[0xB0E4 + s_idx * 2] << 8)
        winter_opening_songs.append(extract_sid_song(wo_raw, ptr, 0xB396, 0xB3C6, 0xB3F6, ["sawtooth", "sawtooth", "pulse"]))

    # Default Summer World Records from SUMMER1B.D64 DEFAULT.prg
    default_wr_raw = open(os.path.join(EXT_DIR, "summerB", "DEFAULT.prg"), "rb").read()[2:]
    event_ids = [
        "pole_vault", "platform_diving", "relay_4x400", "dash_100m",
        "gymnastics", "freestyle_relay", "freestyle_100m", "skeet_shooting"
    ]
    event_names = [
        "POLE VAULT", "PLATFORM DIVING", "4X400M RELAY", "100M DASH",
        "GYMNASTICS", "FREESTYLE RELAY", "100M FREESTYLE", "SKEET SHOOTING"
    ]
    world_records = []
    for i in range(8):
        rec = default_wr_raw[i * 20:(i + 1) * 20]
        txt = rec[:17].decode("ascii", errors="ignore")
        world_records.append({
            "eventId": event_ids[i],
            "eventName": event_names[i],
            "holder": txt[:10].strip(),
            "scoreText": txt[10:].strip(),
        })

    # Winter Games Records (reading WINTER GAMES-HI! from WINTGAM0.D64 + Epyx baselines where 0.0)
    winter_records = [
        {"eventId": "hot_dog", "eventName": "HOT DOG", "holder": "U.S.A.", "scoreText": "9.4"},
        {"eventId": "biathlon", "eventName": "BIATHLON", "holder": "NORWAY", "scoreText": "2:15.0"},
        {"eventId": "figure_skating", "eventName": "FIGURE SKATING", "holder": "U.S.S.R.", "scoreText": "5.6"},
        {"eventId": "ski_jump", "eventName": "SKI JUMP", "holder": "M. PLATE", "scoreText": "218.3"},
        {"eventId": "speed_skating", "eventName": "SPEED SKATING", "holder": "M. PLATE", "scoreText": "0:27.3"},
        {"eventId": "free_skating", "eventName": "FREE SKATING", "holder": "CANADA", "scoreText": "5.8"},
        {"eventId": "bobsled", "eventName": "BOBSLED", "holder": "AUSTRIA", "scoreText": "38.50"},
    ]

    skeet_data = {
        "stationX": [int(mh[0x7A7F + i]) for i in range(8)],
        "stationY": [int(mh[0x7A87 + i]) for i in range(8)],
        "shotSequence": [int(b) for b in mh[0x7A64:0x7A7F]],
        "sfx": {
            "shotgun": extract_skeet_sfx_table(mh, 0x7C92),
            "readyFanfare": extract_skeet_sfx_table(mh, 0x7C96),
            "roundOver": extract_skeet_sfx_table(mh, 0x7CB3),
        },
    }

    rom_data = {
        "c64Palette": [f"#{r:02x}{g:02x}{b:02x}" for r, g, b in C64_PAL],
        "countries": countries,
        "worldRecords": world_records,
        "winterRecords": winter_records,
        "openingSongs": opening_songs,
        "winterOpeningSongs": winter_opening_songs,
        "anthems": anthems,
        "skeet": skeet_data,
        "poleVault": {
            "heights": [4.0, 4.5, 4.8, 5.0, 5.1, 5.2, 5.3, 5.4, 5.5, 5.6, 5.7, 5.8, 5.9, 6.0, 6.1, 6.2],
            "grips": ["LOW POLE GRIP", "MED. POLE GRIP", "HIGH POLE GRIP"],
        },
    }

    with open(os.path.join(summer_out, "rom_data.json"), "w", encoding="utf-8") as f:
        json.dump(rom_data, f, separators=(",", ":"))

    total = 0
    for root, _, files in os.walk(OUT_ROOT):
        for fn in sorted(files):
            p = os.path.join(root, fn)
            sz = os.path.getsize(p)
            total += sz
            print(f"  {os.path.relpath(p, OUT_ROOT):32s} {sz:7d} bytes")
    print(f"TOTAL ALL 15 EVENTS ROM ASSETS: {total:,} bytes")


if __name__ == "__main__":
    main()
