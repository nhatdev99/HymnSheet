#!/usr/bin/env python3
"""
Extracts a clean, SoundFont 2.01-compliant subset containing only the 3 hymn
instruments from FluidR3_GM.sf2 (MIT License by Frank Wen):
  - Bank 0, Preset 0 : Acoustic Grand Piano (Yamaha Grand Piano)
  - Bank 0, Preset 19: Church Organ
  - Bank 0, Preset 24: Acoustic Guitar (Nylon String Guitar)

Supports:
  --downsample 2 : 2x linear decimation for samples >= 32 kHz (e.g. 44.1->22.05 kHz, 32->16 kHz)
  --mono         : folds stereo linked sample pairs into centered mono (halves stereo Piano size)
"""

import argparse
import os
import struct


GEN_START_ADDR_OFFSET = 0
GEN_END_ADDR_OFFSET = 1
GEN_START_LOOP_OFFSET = 2
GEN_END_LOOP_OFFSET = 3
GEN_START_ADDR_COARSE = 4
GEN_END_ADDR_COARSE = 12
GEN_PAN = 17
GEN_INSTRUMENT = 41
GEN_START_LOOP_COARSE = 45
GEN_END_LOOP_COARSE = 50
GEN_SAMPLE_ID = 53
GEN_SAMPLE_MODES = 54


def read_chunks(data, start, end):
    pos = start
    chunks = {}
    while pos + 8 <= end:
        cid = data[pos : pos + 4]
        size = struct.unpack_from("<I", data, pos + 4)[0]
        cstart = pos + 8
        cend = cstart + size
        if cid == b"LIST":
            ltype = data[cstart : cstart + 4]
            chunks[ltype] = read_chunks(data, cstart + 4, cend)
        else:
            chunks[cid] = (cstart, size)
        pos = cend + (size & 1)
    return chunks


def unpack_records(data, loc, fmt):
    start, size = loc
    rec_size = struct.calcsize(fmt)
    assert size % rec_size == 0, f"Chunk size {size} not divisible by {rec_size}"
    count = size // rec_size
    return [struct.unpack_from(fmt, data, start + i * rec_size) for i in range(count)]


def pack_chunk(cid, payload):
    pad = b"\x00" if (len(payload) & 1) else b""
    return cid + struct.pack("<I", len(payload)) + payload + pad


def pack_list(ltype, body):
    return pack_chunk(b"LIST", ltype + body)


def downsample_2x_pcm16(raw_bytes):
    n_samples = len(raw_bytes) // 2
    if n_samples < 8:
        return raw_bytes
    samples = struct.unpack(f"<{n_samples}h", raw_bytes)
    out = [((samples[i] + samples[i + 1]) >> 1) for i in range(0, n_samples - 1, 2)]
    return struct.pack(f"<{len(out)}h", *out)


def fold_stereo_pcm16(left_bytes, right_bytes):
    n = min(len(left_bytes), len(right_bytes)) // 2
    if n <= 0:
        return left_bytes
    left = struct.unpack(f"<{n}h", left_bytes[: n * 2])
    right = struct.unpack(f"<{n}h", right_bytes[: n * 2])
    out = [((left[i] + right[i]) >> 1) for i in range(n)]
    return struct.pack(f"<{n}h", *out)


def extract_sf2(src_path, dst_path, wanted_presets, downsample_factor=1, fold_mono=False):
    with open(src_path, "rb") as f:
        data = f.read()

    assert data[:4] == b"RIFF" and data[8:12] == b"sfbk", "Not a valid SF2 file"
    root = read_chunks(data, 12, len(data))
    pdta = root[b"pdta"]
    sdta = root[b"sdta"]

    phdrs = unpack_records(data, pdta[b"phdr"], "<20sHHHIII")
    pbags = unpack_records(data, pdta[b"pbag"], "<HH")
    pmods = unpack_records(data, pdta[b"pmod"], "<HHhHH")
    pgens = unpack_records(data, pdta[b"pgen"], "<HH")

    insts = unpack_records(data, pdta[b"inst"], "<20sH")
    ibags = unpack_records(data, pdta[b"ibag"], "<HH")
    imods = unpack_records(data, pdta[b"imod"], "<HHhHH")
    igens = unpack_records(data, pdta[b"igen"], "<HH")

    shdrs = unpack_records(data, pdta[b"shdr"], "<20sIIIIIBbHH")
    smpl_start, _ = sdta[b"smpl"]

    # 1. Select requested presets (exclude EOP terminal record)
    selected_presets = []
    for i in range(len(phdrs) - 1):
        name, preset, bank, pbag_ndx, lib, genre, morph = phdrs[i]
        if (bank, preset) in wanted_presets:
            bag_start = pbag_ndx
            bag_end = phdrs[i + 1][3]
            selected_presets.append((i, name, preset, bank, bag_start, bag_end, lib, genre, morph))

    if len(selected_presets) != len(wanted_presets):
        found = {(p[3], p[2]) for p in selected_presets}
        missing = set(wanted_presets) - found
        raise RuntimeError(f"Missing presets in source SF2: {missing}")

    # Sort presets strictly ascending by (bank, preset) for SoundFont 2.01 / Apple AUSampler compliance
    selected_presets.sort(key=lambda p: (p[3], p[2]))

    # 2. Collect referenced instruments
    used_inst_ids = []
    used_inst_set = set()
    for _, _, _, _, bag_start, bag_end, _, _, _ in selected_presets:
        for b in range(bag_start, bag_end):
            g_start = pbags[b][0]
            g_end = pbags[b + 1][0]
            for g in range(g_start, g_end):
                oper, amount = pgens[g]
                if oper == GEN_INSTRUMENT and amount not in used_inst_set:
                    used_inst_set.add(amount)
                    used_inst_ids.append(amount)

    inst_remap = {old_id: new_id for new_id, old_id in enumerate(used_inst_ids)}

    # 3. Collect referenced samples (and record stereo fold pairs when --mono)
    # Build lookup for FluidR3_GM (L)/(R) pairs whose sampleLink may be 0
    stereo_left_to_right = {}
    stereo_right_to_left = {}
    if fold_mono:
        name_to_sid = {}
        for sid in range(len(shdrs) - 1):
            nm = shdrs[sid][0].split(b"\x00", 1)[0]
            name_to_sid[(nm, shdrs[sid][9])] = sid
        for sid in range(len(shdrs) - 1):
            stype = shdrs[sid][9]
            slink = shdrs[sid][8]
            if stype == 4:
                partner = None
                if slink > 0 and slink < len(shdrs) - 1 and shdrs[slink][9] == 2:
                    partner = slink
                else:
                    nm = shdrs[sid][0].split(b"\x00", 1)[0]
                    if nm.endswith(b"(L)"):
                        r_nm = nm[:-3] + b"(R)"
                        partner = name_to_sid.get((r_nm, 2))
                if partner is not None:
                    stereo_left_to_right[sid] = partner
                    stereo_right_to_left[partner] = sid

    used_sample_ids = []
    used_sample_set = set()
    stereo_partner_for_fold = {}  # kept_sid -> partner_sid to average into mono
    dropped_right_sids = set()

    def add_sample(sid):
        if sid in used_sample_set or sid >= len(shdrs) - 1:
            return
        if fold_mono and sid in stereo_right_to_left:
            dropped_right_sids.add(sid)
            add_sample(stereo_right_to_left[sid])
            return
        used_sample_set.add(sid)
        used_sample_ids.append(sid)
        if fold_mono and sid in stereo_left_to_right:
            partner = stereo_left_to_right[sid]
            stereo_partner_for_fold[sid] = partner
            dropped_right_sids.add(partner)
        elif not fold_mono:
            stype = shdrs[sid][9]
            slink = shdrs[sid][8]
            if stype in (2, 4) and slink > 0 and slink < len(shdrs) - 1:
                add_sample(slink)

    for inst_id in used_inst_ids:
        ib_start = insts[inst_id][1]
        ib_end = insts[inst_id + 1][1]
        for b in range(ib_start, ib_end):
            g_start = ibags[b][0]
            g_end = ibags[b + 1][0]
            for g in range(g_start, g_end):
                oper, amount = igens[g]
                if oper == GEN_SAMPLE_ID:
                    add_sample(amount)

    sample_remap = {old_id: new_id for new_id, old_id in enumerate(used_sample_ids)}

    # 4. Rebuild smpl + shdr chunks (with 46-sample zero padding required by SF2 spec)
    new_smpl_parts = []
    new_shdrs = []
    sample_cursor = 0
    zero_pad_46 = b"\x00\x00" * 46

    for old_sid in used_sample_ids:
        (
            name,
            start,
            end,
            start_loop,
            end_loop,
            sample_rate,
            orig_pitch,
            pitch_corr,
            sample_link,
            sample_type,
        ) = shdrs[old_sid]

        raw = data[smpl_start + start * 2 : smpl_start + end * 2]
        loop_s = max(0, start_loop - start)
        loop_e = max(0, end_loop - start)
        sr = sample_rate
        out_type = sample_type
        out_link = sample_link

        if fold_mono and old_sid in stereo_partner_for_fold:
            partner_sid = stereo_partner_for_fold[old_sid]
            p_start, p_end = shdrs[partner_sid][1], shdrs[partner_sid][2]
            p_raw = data[smpl_start + p_start * 2 : smpl_start + p_end * 2]
            raw = fold_stereo_pcm16(raw, p_raw)
            out_type = 1  # monoSample
            out_link = 0

        if downsample_factor == 2 and sr >= 32000 and len(raw) >= 16:
            raw = downsample_2x_pcm16(raw)
            loop_s //= 2
            loop_e //= 2
            sr //= 2

        n_frames = len(raw) // 2
        new_start = sample_cursor
        new_end = new_start + n_frames
        new_loop_s = min(new_end - 1, new_start + loop_s)
        new_loop_e = min(new_end, max(new_loop_s, new_start + loop_e))
        new_link = sample_remap.get(out_link, 0) if out_type in (2, 4) else 0

        new_smpl_parts.append(raw)
        new_smpl_parts.append(zero_pad_46)
        sample_cursor = new_end + 46

        new_shdrs.append(
            struct.pack(
                "<20sIIIIIBbHH",
                name,
                new_start,
                new_end,
                new_loop_s,
                new_loop_e,
                sr,
                orig_pitch,
                pitch_corr,
                new_link,
                out_type,
            )
        )

    # Terminal EOS record
    new_shdrs.append(struct.pack("<20sIIIIIBbHH", b"EOS".ljust(20, b"\x00"), 0, 0, 0, 0, 0, 0, 0, 0, 0))

    # 5. Rebuild inst / ibag / imod / igen
    new_insts = []
    new_ibags = []
    new_imods = []
    new_igens = []

    for old_iid in used_inst_ids:
        iname, ib_start = insts[old_iid]
        ib_end = insts[old_iid + 1][1]
        new_insts.append(struct.pack("<20sH", iname, len(new_ibags)))
        for b in range(ib_start, ib_end):
            g_start, m_start = ibags[b]
            g_end, m_end = ibags[b + 1]

            # If folding stereo to mono, skip duplicate right-channel instrument zones
            zone_sample_id = None
            for g in range(g_start, g_end):
                if igens[g][0] == GEN_SAMPLE_ID:
                    zone_sample_id = igens[g][1]
                    break
            if fold_mono and zone_sample_id is not None and zone_sample_id in dropped_right_sids:
                continue

            folded_this_zone = fold_mono and zone_sample_id in stereo_partner_for_fold

            new_ibags.append(struct.pack("<HH", len(new_igens), len(new_imods)))
            for m in range(m_start, m_end):
                new_imods.append(struct.pack("<HHhHH", *imods[m]))
            for g in range(g_start, g_end):
                oper, amount = igens[g]
                if folded_this_zone and oper == GEN_PAN:
                    # Center folded mono piano zone instead of hard-left pan
                    amount = 0
                elif oper == GEN_SAMPLE_ID:
                    amount = sample_remap[amount]
                elif downsample_factor == 2 and oper in (
                    GEN_START_ADDR_OFFSET,
                    GEN_END_ADDR_OFFSET,
                    GEN_START_LOOP_OFFSET,
                    GEN_END_LOOP_OFFSET,
                    GEN_START_ADDR_COARSE,
                    GEN_END_ADDR_COARSE,
                    GEN_START_LOOP_COARSE,
                    GEN_END_LOOP_COARSE,
                ):
                    signed_val = struct.unpack("<h", struct.pack("<H", amount))[0]
                    amount = struct.unpack("<H", struct.pack("<h", int(signed_val / 2)))[0]
                new_igens.append(struct.pack("<HH", oper, amount))

    new_insts.append(struct.pack("<20sH", b"EOI".ljust(20, b"\x00"), len(new_ibags)))
    new_ibags.append(struct.pack("<HH", len(new_igens), len(new_imods)))
    new_imods.append(struct.pack("<HHhHH", 0, 0, 0, 0, 0))
    new_igens.append(struct.pack("<HH", 0, 0))

    # 6. Rebuild phdr / pbag / pmod / pgen
    new_phdrs = []
    new_pbags = []
    new_pmods = []
    new_pgens = []

    for _, name, preset, bank, bag_start, bag_end, lib, genre, morph in selected_presets:
        new_phdrs.append(struct.pack("<20sHHHIII", name, preset, bank, len(new_pbags), lib, genre, morph))
        for b in range(bag_start, bag_end):
            g_start, m_start = pbags[b]
            g_end, m_end = pbags[b + 1]
            new_pbags.append(struct.pack("<HH", len(new_pgens), len(new_pmods)))
            for m in range(m_start, m_end):
                new_pmods.append(struct.pack("<HHhHH", *pmods[m]))
            for g in range(g_start, g_end):
                oper, amount = pgens[g]
                if oper == GEN_INSTRUMENT:
                    amount = inst_remap[amount]
                new_pgens.append(struct.pack("<HH", oper, amount))

    new_phdrs.append(struct.pack("<20sHHHIII", b"EOP".ljust(20, b"\x00"), 0, 0, len(new_pbags), 0, 0, 0))
    new_pbags.append(struct.pack("<HH", len(new_pgens), len(new_pmods)))
    new_pmods.append(struct.pack("<HHhHH", 0, 0, 0, 0, 0))
    new_pgens.append(struct.pack("<HH", 0, 0))

    # 7. Assemble INFO, sdta, pdta lists
    def zstr(s):
        b = s.encode("ascii") + b"\x00"
        return b if len(b) % 2 == 0 else b + b"\x00"

    info_body = b"".join(
        [
            pack_chunk(b"ifil", struct.pack("<HH", 2, 1)),
            pack_chunk(b"isng", zstr("EMU8000")),
            pack_chunk(b"INAM", zstr("HymnSheet Instruments (FluidR3 GM Subset)")),
            pack_chunk(b"ICOP", zstr("FluidR3 GM by Frank Wen (MIT License) - Subset for HymnSheet")),
            pack_chunk(b"ISFT", zstr("HymnSheet SF2 Extractor")),
        ]
    )

    smpl_bytes = b"".join(new_smpl_parts)
    sdta_body = pack_chunk(b"smpl", smpl_bytes)

    pdta_body = b"".join(
        [
            pack_chunk(b"phdr", b"".join(new_phdrs)),
            pack_chunk(b"pbag", b"".join(new_pbags)),
            pack_chunk(b"pmod", b"".join(new_pmods)),
            pack_chunk(b"pgen", b"".join(new_pgens)),
            pack_chunk(b"inst", b"".join(new_insts)),
            pack_chunk(b"ibag", b"".join(new_ibags)),
            pack_chunk(b"imod", b"".join(new_imods)),
            pack_chunk(b"igen", b"".join(new_igens)),
            pack_chunk(b"shdr", b"".join(new_shdrs)),
        ]
    )

    body = b"sfbk" + pack_list(b"INFO", info_body) + pack_list(b"sdta", sdta_body) + pack_list(b"pdta", pdta_body)
    os.makedirs(os.path.dirname(dst_path), exist_ok=True)
    with open(dst_path, "wb") as out:
        out.write(b"RIFF" + struct.pack("<I", len(body)) + body)

    size_mb = os.path.getsize(dst_path) / (1024 * 1024)
    print(
        f"Wrote {dst_path}: {size_mb:.2f} MB | "
        f"{len(selected_presets)} presets, {len(used_inst_ids)} instruments, {len(used_sample_ids)} samples "
        f"(downsample={downsample_factor}x, mono={fold_mono})"
    )
    for _, name, preset, bank, *_ in selected_presets:
        clean_name = name.split(b"\x00", 1)[0].decode("ascii", errors="replace")
        print(f"  - Bank {bank}, Preset {preset}: {clean_name}")
    return size_mb


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--src", default="/usr/share/sounds/sf2/FluidR3_GM.sf2")
    parser.add_argument(
        "--dst",
        default="modules/hymnsheet-audio/ios/Resources/hymnsheet-instruments.sf2",
    )
    parser.add_argument("--downsample", type=int, default=2, choices=[1, 2])
    parser.add_argument("--mono", action="store_true", default=True)
    args = parser.parse_args()

    wanted = [(0, 0), (0, 19), (0, 24)]
    extract_sf2(args.src, args.dst, wanted, downsample_factor=args.downsample, fold_mono=args.mono)


if __name__ == "__main__":
    main()
