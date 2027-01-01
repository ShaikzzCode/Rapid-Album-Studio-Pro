#!/usr/bin/env python3
"""
Studio-grade Background Removal using rembg (BiRefNet / ISNet) with alpha matting.
Writes an 8-bit grayscale alpha matte PNG while leaving original RGB untouched.
Usage: python3 scripts/remove_bg.py <input_image_path> <output_mask_path> [model_name]
"""
import sys
import os

def main():
    if len(sys.argv) < 3:
        print("Usage: remove_bg.py <input> <output_mask> [model]", file=sys.stderr)
        sys.exit(2)

    input_path = sys.argv[1]
    output_mask_path = sys.argv[2]
    model_name = sys.argv[3] if len(sys.argv) >= 4 else "birefnet-general"
    use_matting = (sys.argv[4].lower() != "false") if len(sys.argv) >= 5 else True

    if not os.path.isfile(input_path):
        print(f"Input not found: {input_path}", file=sys.stderr)
        sys.exit(3)

    try:
        from rembg import remove, new_session
        from PIL import Image
    except ImportError as e:
        print(f"rembg_not_installed: {e}", file=sys.stderr)
        sys.exit(10)

    try:
        with Image.open(input_path) as img:
            img = img.convert("RGBA")
            orig_w, orig_h = img.size
            work_img = img
            if not use_matting and max(orig_w, orig_h) > 1024:
                scale = 1024.0 / float(max(orig_w, orig_h))
                work_img = img.resize(
                    (max(16, int(round(orig_w * scale))), max(16, int(round(orig_h * scale)))),
                    Image.LANCZOS,
                )
            session = None
            candidates = (
                ("isnet-general-use", model_name, "u2netp", "u2net")
                if not use_matting
                else (model_name, "isnet-general-use", "u2net")
            )
            for candidate in candidates:
                try:
                    session = new_session(candidate)
                    model_used = candidate
                    break
                except Exception:
                    continue
            if session is None:
                session = new_session()
                model_used = "default"

            cutout = remove(
                work_img,
                session=session,
                alpha_matting=use_matting,
                alpha_matting_foreground_threshold=240,
                alpha_matting_background_threshold=10,
                alpha_matting_erode_size=8,
                only_mask=True,
            )
            cutout = cutout.convert("L")
            if cutout.size != (orig_w, orig_h):
                cutout = cutout.resize((orig_w, orig_h), Image.LANCZOS)
            cutout.save(output_mask_path, "PNG")
            print(f"OK:{model_used}")
    except Exception as e:
        print(f"rembg_error: {e}", file=sys.stderr)
        sys.exit(1)

if __name__ == "__main__":
    main()
