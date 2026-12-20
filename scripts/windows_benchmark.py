"""Measure a Windows release CLI, including process startup and JSON output."""
import ctypes
from ctypes import wintypes
import json
import os
from pathlib import Path
import subprocess
import tempfile
import time


def run(root, cache, command, *args):
    start = time.perf_counter()
    with subprocess.Popen(
        ["target/release/strata.exe", command, root, *args],
        env={**os.environ, "LOCALAPPDATA": str(cache)},
        stdout=subprocess.PIPE,
    ) as proc:
        output, _ = proc.communicate()
        elapsed = round((time.perf_counter() - start) * 1000, 2)
        if proc.returncode:
            raise RuntimeError(command)
        # PROCESS_MEMORY_COUNTERS on Windows x64. PeakWorkingSetSize is
        # the first SIZE_T after two DWORDs.
        counters = (ctypes.c_size_t * 10)()
        if not ctypes.windll.psapi.GetProcessMemoryInfo(
            wintypes.HANDLE(int(proc._handle)), ctypes.byref(counters), ctypes.sizeof(counters)
        ):
            raise ctypes.WinError()
    result = json.loads(output)
    assert result["schema"] == 2 and result["coverage"]["indexed"] == 1000
    if command == "search":
        assert result["hits"][0]["symbol"]["name"] == args[0]
    print(command, *args, elapsed, round(counters[1] / 1048576, 2))
    return elapsed


def fixture():
    with tempfile.TemporaryDirectory() as temp:
        root = Path(temp) / "source"
        root.mkdir()
        for i in range(1000):
            (root / f"unit{i:04}.rs").write_bytes(
                f"pub fn item{i:04}() -> u32 {{ {i} }}\n".encode()
            )
        print("bytes", sum(path.stat().st_size for path in root.iterdir()))
        cache = Path(temp) / "data"
        run(root, cache, "scan")
        times = [run(root, cache, "search", f"item{i:04}")
                 for i in (0, 249, 500, 749, 999) * 4]
        print("warm p95", sorted(times)[18])
        with (root / "unit0500.rs").open("ab") as changed:
            changed.write(b"pub fn mutation() {}\n")
        run(root, cache, "refresh")
        run(root, cache, "search", "mutation")


if __name__ == "__main__":
    for _ in range(3):
        fixture()
