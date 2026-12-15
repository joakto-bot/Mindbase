# Mindbase Rust comparison on Windows

Historical results. The experimental builds and benchmark scripts were retired on 2026-12-15.

Measured on 2026-12-15 on a Ryzen 7 5800HS with VSCodium 1.143.17232. The two desktop configurations use the same Electron UI and Node services. Rust mode adds the development build of mindbase-host for supervision and on-demand search. Neither run includes build time.

## Desktop

Run `python bench/tools/rust-compare.py` from Mindbase with Python and psutil installed, both projects built and the bundled extension up to date. Each launch uses a new temporary profile and the same project seeded from src (77 files, 799500 bytes). The hidden window uses normal rendering with background throttling disabled. Timing ends when the project webview has the desktop bridge and a visible chat input, polled every 50 ms. Memory is the sum of unique resident memory (USS) across the process tree three seconds later. Shared pages are excluded. No model is invoked.

| Run | Mode | Seconds | MiB USS | Rust supervisor MiB |
|---|---|---:|---:|---:|
| 1 | Standard | 11.789 | 814.2 | 0 |
| 2 | Rust | 10.429 | 889.8 | 0.5 |
| 3 | Rust | 10.806 | 900.5 | 0.5 |
| 4 | Standard | 10.416 | 812.8 | 0 |
| 5 | Rust | 10.618 | 875.2 | 0.5 |
| 6 | Standard | 10.440 | 897.3 | 0 |
| 7 | Standard | 10.709 | 964.2 | 0 |
| 8 | Rust | 10.307 | 835.6 | 0.5 |

Median startup was 10.5745 s standard and 10.5235 s Rust (51 ms shorter, 0.48%). Median memory was 855.75 and 882.50 MiB respectively (26.75 MiB higher, 3.13%). Both differences are within run-to-run variation. Four runs per mode, OS caching, background work and the polling interval limit interpretation. These results do not establish a speed or memory benefit.

## Search and standalone editor

Run `python bench/tools/rust-search.py`. Each executable had one warm-up per query followed by 20 timed invocations per query in alternating order. Times include process startup and JSON output. Both commands produced identical sorted file, line and UTF-16 column tuples. The two JSON formats differ. The baseline uses VSCodium's bundled ripgrep, itself written in Rust. This measures the two command paths, independent of the UI or AI filename ranking.

| Query | Matches | ripgrep median | mindbase-host debug median |
|---|---:|---:|---:|
| mbDesktop | 44 | 82.85 ms | 142.32 ms |
| NO_RESULT_7b0dc834 | 0 | 81.53 ms | 134.18 ms |

The debug helper took 72% and 65% longer respectively. No release-build conclusion follows.

The standalone debug editor opened Cargo.toml in the same fixture with the manifest added, rendered a hidden frame and exited. Five whole-process durations were 4.223, 2.071, 2.030, 2.145 and 2.080 s. Sampled peak USS at approximately 15 ms intervals was 93.4, 93.9, 93.4, 96.5 and 93.9 MiB. Medians were 2.080 s and 93.9 MiB. The editor omits the Mindbase services and VSCodium. These figures cannot estimate savings for a complete migration.
