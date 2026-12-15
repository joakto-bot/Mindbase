"""Compare standalone binaries. Run from Mindbase after rust-compare.py."""
import json, shutil, statistics, subprocess, tempfile, time
from pathlib import Path
import psutil

root = Path.cwd()
rust = root.parent / 'mindbase-rust/target/debug'
rg = root / 'build/vscodium/node_modules/@vscode/ripgrep-universal/bin/win32-x64/rg.exe'
hidden = subprocess.CREATE_NO_WINDOW

def search(folder, query, engine):
    args = ([rust / 'mindbase-host.exe', 'search', folder, query] if engine == 'host'
            else [rg, '--no-config', '--json', '-F', '--', query, folder])
    start = time.perf_counter()
    result = subprocess.run(args, creationflags=hidden, capture_output=True, timeout=30)
    elapsed = (time.perf_counter() - start) * 1000
    assert result.returncode == 0 or (engine == 'rg' and result.returncode == 1), result.stderr
    rows = [json.loads(line) for line in result.stdout.splitlines()]
    if engine == 'host':
        hits = [(path, line, col) for path, line, col, _ in rows]
    else:
        hits = []
        for row in rows:
            if row['type'] != 'match':
                continue
            data = row['data']
            path = str(Path(data['path']['text']).relative_to(folder))
            for hit in data['submatches']:
                prefix = data['lines']['text'].encode()[:hit['start']].decode()
                hits.append((path, data['line_number'] - 1, len(prefix.encode('utf-16-le')) // 2))
    return elapsed, sorted(hits)

def native(folder):
    start = time.perf_counter()
    proc = subprocess.Popen([rust / 'mindbase-rust.exe', folder, '--smoke'], creationflags=hidden)
    process = psutil.Process(proc.pid)
    peak = 0
    while proc.poll() is None:
        try:
            peak = max(peak, process.memory_full_info().uss)
        except (psutil.NoSuchProcess, psutil.AccessDenied):
            break
        time.sleep(.015)
    assert proc.wait(timeout=15) == 0
    print('native', round(time.perf_counter()-start, 3), round(peak/2**20, 1))

with tempfile.TemporaryDirectory() as tmp:
    folder = Path(tmp)
    shutil.copytree(root / 'src', folder / 'src')
    for query in ('mbDesktop', 'NO_RESULT_7b0dc834'):
        values = {'rg': [], 'host': []}
        expected = search(folder, query, 'rg')[1]
        assert search(folder, query, 'host')[1] == expected
        for i in range(20):
            for engine in (['host', 'rg'] if i % 2 else ['rg', 'host']):
                ms, hits = search(folder, query, engine)
                assert hits == expected
                values[engine].append(ms)
        print(query, len(expected), {k:round(statistics.median(v), 2) for k,v in values.items()}, flush=True)
    shutil.copyfile(rust.parents[1] / 'Cargo.toml', folder / 'Cargo.toml')
    for _ in range(5):
        native(folder)
