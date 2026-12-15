"""Windows, Python 3 + psutil. Run from Mindbase after building both projects."""
from pathlib import Path
import os, shutil, subprocess, tempfile, time
import psutil

root = Path.cwd()
exe = root / 'node_modules/electron/dist/electron.exe'
rust = root.parent / 'mindbase-rust/target/debug'
env = dict(os.environ)
env.pop('ELECTRON_RUN_AS_NODE', None)

def memory(pid):
    p = psutil.Process(pid)
    total = host = 0
    for child in [p] + p.children(recursive=True):
        try:
            size = child.memory_full_info().uss
            total += size
            if child.name() == 'mindbase-host.exe':
                host += size
        except psutil.NoSuchProcess:
            pass
    return round(total / 2**20, 1), round(host / 2**20, 1)

def desktop(mode, folder):
    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as profile:
        start = time.perf_counter()
        proc = subprocess.Popen([exe, 'bench/tools/rust-start.mjs', folder],
            env=dict(env, MINDBASE_RUST=mode, BENCH_PROFILE=profile),
            creationflags=subprocess.CREATE_NO_WINDOW, stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT)
        lines = []
        for line in proc.stdout:
            if line.strip() == b'BENCH_READY':
                elapsed = time.perf_counter() - start
                time.sleep(3)
                total, host = memory(proc.pid)
                assert bool(host) == (mode == '1')
                print(mode, round(elapsed, 3), total, host, flush=True)
                break
            lines.append(line)
        else:
            raise RuntimeError(lines[-8:])
        proc.communicate(timeout=20)
        assert proc.returncode == 0

if __name__ == '__main__':
    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as fixture:
        folder = Path(fixture)
        shutil.copytree(root / 'src', folder / 'src')
        print('files', sum(p.is_file() for p in folder.rglob('*')), flush=True)
        for mode in '01101001':
            desktop(mode, folder)
