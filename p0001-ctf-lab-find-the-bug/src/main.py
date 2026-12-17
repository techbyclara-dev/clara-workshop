"""CTF Lab: Find the Bug - Orchestrator

Runs the complete CTF workflow: fuzz the vulnerable toy program,
verify the crash, apply the patch, confirm the fix, and
generate a findings report.

Usage:
    python main.py              # Run interactive CTF lab
    python main.py --frames DIR # Render workflow as PNG frames
"""

import sys
import os

from vulnerable import process as vulnerable_process
from patched import process as patched_process
from fuzzer import fuzz
from report import generate_report


def render_frame(text, output_dir, index):
    """Render text as a PNG frame using Pillow."""
    from PIL import Image, ImageDraw, ImageFont

    img = Image.new("RGB", (640, 480), color=(30, 30, 40))
    draw = ImageDraw.Draw(img)

    try:
        font = ImageFont.load_default()
    except Exception:
        font = None

    lines = text.split("\n")
    y = 20
    for line in lines:
        draw.text((20, y), line, fill=(200, 200, 220), font=font)
        y += 18

    path = os.path.join(output_dir, f"frame_{index:03d}.png")
    img.save(path)
    return path


def run_ctf_lab():
    """Execute the full CTF workflow and return findings."""
    print("CTF Lab: Find the Bug")
    print("=" * 40)
    print()

    # Step 1: Fuzz the vulnerable program to discover the bug
    print("Step 1: Fuzzing vulnerable program...")
    fuzz_result = fuzz(vulnerable_process, max_iterations=1000)

    if not fuzz_result['crashed']:
        print("  Fuzzer did not find a crash within 1000 iterations.")
        return None

    print("  Found crash at iteration {}!".format(fuzz_result['iteration']))
    print("  Crash input: {}".format(fuzz_result['input']))
    print()

    # Step 2: Verify the crash is real
    print("Step 2: Verifying crash...")
    try:
        vulnerable_process(fuzz_result['input'])
        print("  ERROR: Vulnerable program did not crash!")
    except IndexError as e:
        print("  Confirmed: IndexError - {}".format(e))
    print()

    # Step 3: Verify the patch fixes the bug
    print("Step 3: Testing patched version...")
    try:
        result = patched_process(fuzz_result['input'])
        print("  Patched program handled input successfully.")
        print("  Result: {}".format(result))
    except Exception as e:
        print("  ERROR: Patched program still crashes: {}".format(e))
    print()

    # Step 4: Generate findings report
    print("Step 4: Generating findings report...")
    findings = {
        'vulnerability': 'off-by-one array indexing',
        'crash_input': fuzz_result['input'],
        'iteration_found': fuzz_result['iteration'],
        'patched': True
    }
    report = generate_report(findings)
    print()
    print(report)
    print()
    print("CTF Lab complete!")

    return findings


def render_ctf_frames(output_dir):
    """Render the CTF workflow as a sequence of PNG frames."""
    os.makedirs(output_dir, exist_ok=True)
    frame_index = 0

    # Frame 1: Title
    path = render_frame("CTF Lab: Find the Bug\n\nFuzzing toy vulnerable program...",
                        output_dir, frame_index)
    frame_index += 1

    # Run fuzzing
    fuzz_result = fuzz(vulnerable_process, max_iterations=1000)

    if fuzz_result['crashed']:
        # Frame 2: Crash found
        text = "Step 1: Fuzzing\n\nFound crash at iteration {}!\nCrash input: {}".format(
            fuzz_result['iteration'], fuzz_result['input'])
        path = render_frame(text, output_dir, frame_index)
        frame_index += 1

        # Frame 3: Verify crash
        try:
            vulnerable_process(fuzz_result['input'])
            verify_text = "Step 2: Verify Crash\n\nERROR: Did not crash!"
        except IndexError as e:
            verify_text = "Step 2: Verify Crash\n\nConfirmed: IndexError - {}".format(e)
        path = render_frame(verify_text, output_dir, frame_index)
        frame_index += 1

        # Frame 4: Test patch
        try:
            result = patched_process(fuzz_result['input'])
            patch_text = "Step 3: Test Patch\n\nPatched program handled input.\nResult: {}".format(result)
        except Exception as e:
            patch_text = "Step 3: Test Patch\n\nERROR: Still crashes: {}".format(e)
        path = render_frame(patch_text, output_dir, frame_index)
        frame_index += 1

        # Frame 5: Report
        findings = {
            'vulnerability': 'off-by-one array indexing',
            'crash_input': fuzz_result['input'],
            'iteration_found': fuzz_result['iteration'],
            'patched': True
        }
        report = generate_report(findings)
        path = render_frame(report, output_dir, frame_index)
        frame_index += 1

    print("Rendered {} frames to {}".format(frame_index, output_dir))
    return frame_index


if __name__ == "__main__":
    if len(sys.argv) > 1 and sys.argv[1] == "--frames":
        if len(sys.argv) < 3:
            print("Usage: python main.py --frames DIR")
            sys.exit(1)
        render_ctf_frames(sys.argv[2])
    else:
        run_ctf_lab()
