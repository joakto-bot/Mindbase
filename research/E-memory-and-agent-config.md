# E. Persistent memory and agent configuration (digest, 2026-12-10)

Digest of the report "Pamięć trwała i konfiguracja agentów AI" that the user shared on 2026-12-10: studies from 2024–2026 on memory for LLM agents and on agent setup (lessons, skills, instruction files, reviewers, context, number of agents). Many are preprints. The report itself warns that the papers reached it as automatic summaries, so check an exact number in the paper before relying on it, and that retractions were not checked. The full original text is at the end of this file.

## Main conclusions

- **Memory helps when it is short, current and well chosen.** Having it is not enough. The best results came from a short list of lessons instead of the full history, 2–3 well-written skills, a separate reviewer and trimming the context. Automatically generated instructions and skills usually did not help.
- **Long history hurts.** GPT-4o answered 87.0% correctly with only the needed fragments and 60.6% with the whole ~115k-token history (Wu 2024). Recalling facts from a week of chats: best memory system 71.8 points, best model with the full history 27.5 (Uddin 2026).
- **Memory does not always win.** On tasks spread over many sessions, memory systems reached 12–14% success, plain retrieval (RAG) 17–20%, long-context models 9–19% (He 2026). The "over 80% with memory vs 45% without" figure that a survey (Du 2026) attributes to this study is not in the study's results table.
- **The most common failure is stale memory.** 16 of 25 analysed recommendation errors came from old information that was never forgotten (Uddin 2026). Memory can also be poisoned: a malicious entry from one session can act much later (Ding 2026).

## What worked in the studies

| Change | Result | Source |
| --- | --- | --- |
| A well-chosen summary of a past solution (~217 tokens instead of a ~25,600-token log) | 34.3% of tasks vs 26.3% without memory; 22.2% when the agent picked the summaries itself | Zhu 2026, 99 tasks, one agent |
| Memory with 12 lessons | +5.6 pp; tools +3.3; changing only the system prompt −2.3; the full setup +7.3 (gains do not add up) | Lin 2026, preprint, 89 tasks |
| Appending small entries instead of rewriting (ACE) | average 42.4 → 59.4; one full rewrite shrank the context 18,282 → 122 tokens and dropped 66.7 → 57.1, below no memory | Zhang 2025; needs reliable feedback such as tests |
| Loading few entries for action tasks | distilled strategies 32.1% vs 22.4%; 5 entries instead of 1 cost ~7 points (for factual questions more entries help) | Huang 2026 |
| Human-curated skills | pass rate 33.9% → 50.5%; 2–3 skills +19.0 pp, 4 or more +10.1 pp; skills the model wrote itself −8 to −11.5 pp (confounded) | Li 2026, preprint |
| AGENTS.md / CLAUDE.md | generated files −0.5 / −1.8 pp, human-written +2.4 pp, none significant; generated files cost 20–23% more | Gloaguen 2026; write only what the README lacks |
| A separate reviewer in a fresh context | +3.9 to +9.5 pp at 1.00–1.25× the cost; visual tasks +13–24 points in blind human rating; instructions and reminders alone −3.2 on average | Zhang 2026, preprint, 31 terminal + 18 visual tasks, reviewer a different model |
| Context management | at 32k tokens a 550B model went 6.4% → 55.6%; at 128k only +2.7 on average; cheapest: cut old tool results first, summarise later; an explicit plan +11.6 pp for a 30B model | Fan 2026, preprint |
| Several agents | central coordination +80.8% on financial analysis; every multi-agent variant −39 to −70% on step-by-step planning | Kim 2025, preprint |

## What it means for Mindbase

- **Stale memory is the main risk.** Already in place: `memory_supersede` closes the old note with `valid_to` and a link, search skips outdated notes, and the Freshness layout in the Memory tab lists old, well-linked notes to review first.
- **Append, do not rewrite.** `memory_update` keeps the previous version and `memory_supersede` never overwrites, which matches ACE. "Clean up memory with Claude" must stay a list of proposals per note; merging many notes into one short summary is exactly the case where ACE lost points.
- **Few entries per task.** The brief has a fixed token budget. Open question: whether 1–2 best lessons beat a longer brief for action tasks.
- **Skills.** Auto-pick allows up to 8 skills and 4 plugins per task (`server/autopick.mjs`, "prefer fewer"); the study saw 2–3 beat 4 or more. Learned skills (`server/skilllearn.mjs`) are written by a model, the kind that lowered results in Li 2026, so they need a with/without comparison.
- **Instruction files.** Keep the CLAUDE.md files and the rules Mindbase injects short: commands, unusual tools, hard rules; nothing the README already says. Token Usage in Settings shows what they cost.
- **Reviewer.** Goal 4 already plans a reviewer agent with a checklist; this is the most repeatable gain in the report. For GUI work the reviewer should get screenshots (goal 5).
- **Context.** Trimming old tool results before summarising matters most for small windows and local models (goal 6).
- **One agent by default.** Autopilot runs one pipeline (spec, plan, implement, test, review, fix); several agents only for independent parts, with one coordinator.
- **Measure every change.** 10 typical tasks, with and without one change, 3 runs each; keep only clear wins, since a few points on so small a sample can be chance. This is the goal-1 benchmark and the goal-6 rule "keep only changes that improve the benchmark".

## Done in Mindbase (2026-12-10)

- The Memory tab was redone: a subtle palette where colour means the memory space, and 15 layouts in 2D and 3D. The Freshness layout shows each note's age per branch and a "Review first" list.
- `docs/MEMORY-RESEARCH.md` got a section on these studies, and its outdated "no embeddings yet" line was replaced.

## Next (backlog for goals 4 and 6)

1. Lessons: a `lesson` tag or type (situation, what worked, date, source), saved only when a test or a result confirms it; the brief loads the 1–2 that fit an action task.
2. A monthly stale-memory review: the "Review first" candidates go to "Clean up memory with Claude" as proposals per note.
3. Auto-pick: try a cap of 3 skills instead of 8 and compare on the benchmark.
4. Learned skills: compare with and without on the benchmark before keeping them on by default.
5. A reviewer in a fresh context (goal 4), with screenshots for GUI work (goal 5).
6. Context: drop old tool results before summarising (goal 6).

## Source report (as shared, Polish)

### Pamięć trwała i konfiguracja agentów AI

Pamięć trwała pomaga wtedy, gdy jest krótka, aktualna i dobrze wybierana. Sama jej obecność nie gwarantuje poprawy. Z badań z lat 2024–2026 najlepiej wypadają: krótka lista lekcji zamiast pełnej historii, 2–3 dobrze napisane skille, osobny recenzent wyników i przycinanie kontekstu. Automatycznie wygenerowane instrukcje i skille zwykle nie pomagają.

Zakres: chodzi o pamięć agentów AI opartych na modelach językowych, nie o sprzętową pamięć persistent memory (np. Intel Optane).

#### Pamięć trwała

##### Zasada działania

Okno kontekstu znika po zakończeniu wywołania modelu, a pamięć trwała to stan, który agent zachowuje między sesjami i dołącza, gdy jest potrzebny ([Ding 2026](https://doi.org/10.48550/arXiv.2606.30306), preprint). Przegląd wyróżnia surowe zapisy zdarzeń, fakty, preferencje, umiejętności (procedury) oraz stan sterujący, np. uprawnienia i listy zadań. Cykl pracy to: obserwacja, zapis, weryfikacja, porządkowanie, wyszukanie, użycie, a potem aktualizacja, zapominanie i cofanie zmian. Wagi modelu się nie zmieniają, więc nie jest to trening.

##### Zalety

Główna zaleta to brak powtarzania pracy i dopasowanie do użytkownika lub projektu bez trenowania modelu ([Ding 2026](https://doi.org/10.48550/arXiv.2606.30306)). Druga zaleta jest mierzalna: model gubi się w bardzo długiej historii. GPT-4o miał 87,0% poprawnych odpowiedzi, gdy dostał tylko potrzebne fragmenty, i 60,6%, gdy dostał całą historię ok. 115 tys. tokenów ([Wu 2024](https://doi.org/10.48550/arXiv.2410.10813)). W przypominaniu faktów z tygodnia rozmów najlepszy system pamięci zdobył 71,8 pkt, a najlepszy model z pełną historią 27,5 pkt ([Uddin 2026](https://doi.org/10.48550/arXiv.2604.20006)).

##### Ograniczenia

Pamięć nie wygrywa zawsze. W zadaniach rozłożonych na wiele sesji systemy pamięci miały średnio 12–14% sukcesu, proste wyszukiwanie (RAG) 17–20%, a modele z długim kontekstem 9–19% ([He 2026](https://doi.org/10.48550/arXiv.2602.16313)). W obiegu jest też liczba „ponad 80% z pamięcią wobec 45% bez niej”, przypisywana temu badaniu w przeglądzie [Du 2026](https://doi.org/10.48550/arXiv.2603.07670) (nie czytana w całości). W tabeli wyników samego badania jej nie ma.

Najczęstszy błąd to nieaktualna pamięć. Wśród 25 zbadanych błędów w rekomendacjach 16 wynikało z tego, że stara informacja nie została zapomniana ([Uddin 2026](https://doi.org/10.48550/arXiv.2604.20006)). Dochodzi ryzyko zatrucia pamięci: złośliwy wpis z jednej sesji może zadziałać dużo później ([Ding 2026](https://doi.org/10.48550/arXiv.2606.30306)).

#### Konfiguracje sprawdzone w badaniach

##### Lekcje z poprzednich zadań

Krótkie, trafne lekcje pomagają, a źle dobrane szkodzą. Agent programujący z dobrze dobranym streszczeniem wcześniejszego rozwiązania rozwiązał 34,3% zadań wobec 26,3% bez pamięci, ale gdy sam wybierał streszczenia, spadł do 22,2% ([Zhu 2026](https://doi.org/10.48550/arXiv.2602.08316); 99 zadań, jeden agent). Streszczenie miało średnio ok. 217 tokenów, pełny zapis ok. 25 600.

W innym badaniu samo dodanie pamięci z 12 lekcjami dało +5,6 pkt proc., narzędzia +3,3, a sama zmiana promptu systemowego −2,3 ([Lin 2026](https://doi.org/10.48550/arXiv.2604.25850), preprint; 89 zadań).

##### Sposób zapisu

Dopisywanie małych wpisów jest bezpieczniejsze niż przepisywanie całości. Metoda ACE podniosła średni wynik w zadaniach agentowych z 42,4 do 59,4. W opisanym przypadku pełnego przepisania kontekst skurczył się z 18 282 do 122 tokenów, a wynik spadł z 66,7 do 57,1, czyli poniżej wersji bez pamięci ([Zhang 2025](https://doi.org/10.48550/arXiv.2510.04618)). Metoda wymaga wiarygodnej informacji zwrotnej, np. czy kod przeszedł testy.

Przy działaniu w środowisku lepiej wczytać mało wpisów. Wydestylowane strategie dały 32,1% sukcesu wobec 22,4% bez pamięci, a zwiększenie liczby wczytanych wpisów z 1 do 5 obniżyło wynik o ok. 7 punktów ([Huang 2026](https://doi.org/10.48550/arXiv.2608.15008)). Przy odpowiadaniu na pytania o fakty jest odwrotnie: więcej wpisów pomaga.

##### Skille i pliki instrukcji

Skille przygotowane przez ludzi działają, a pisane przez model bez kontroli nie. Wybrane skille podniosły średnią zdawalność z 33,9% do 50,5%. Zestaw 2–3 skilli dał +19,0 pkt proc., a 4 i więcej +10,1. Skille wygenerowane przez sam model obniżyły wynik o 8–11,5 pkt proc., choć autorzy zaznaczają, że to porównanie jest obciążone innymi czynnikami ([Li 2026](https://doi.org/10.48550/arXiv.2602.12670), preprint).

Pliki AGENTS.md i CLAUDE.md nie dają pewnej poprawy. Wygenerowane automatycznie zmieniły wynik o −0,5 i −1,8 pkt proc., napisane przez ludzi o +2,4, i żadna z tych różnic względem braku pliku nie była istotna statystycznie. Koszt przy plikach generowanych wzrósł o ok. 20–23% ([Gloaguen 2026](https://doi.org/10.48550/arXiv.2602.11988), wersja z września 2026). Autorzy radzą wpisywać tylko to, czego nie ma w README.

##### Weryfikacja wyników

Osobny recenzent w świeżym kontekście jest najbardziej powtarzalnym ulepszeniem. Dał od +3,9 do +9,5 pkt proc. przy koszcie 1,00–1,25× ([Zhang 2026](https://doi.org/10.48550/arXiv.2610.34577), preprint). W zadaniach wizualnych recenzent zwiększył przewagę w ślepej ocenie ludzi o 13–24 punkty, a same instrukcje i przypomnienia wypadły średnio na minus (−3,2). Próby były małe: 31 zadań terminalowych i 18 wizualnych. Recenzentem był inny model niż wykonawca, więc nie wiadomo, ile daje sama niezależność.

##### Kontekst, plan i liczba agentów

Zarządzanie kontekstem jest najważniejsze przy małym oknie. Przy 32 tys. tokenów model 550B przeszedł z 6,4% do 55,6%, a przy 128 tys. średni zysk wynosił już tylko 2,7 punktu. Najtaniej wychodziło najpierw wycinanie starych wyników narzędzi, a dopiero potem streszczanie. Jawny plan pomógł modelowi 30B (+11,6 pkt proc.), a większym głównie obniżył koszt ([Fan 2026](https://doi.org/10.48550/arXiv.2609.20804), preprint).

Wielu agentów opłaca się tylko w zadaniach, które da się podzielić. Centralna koordynacja poprawiła analizę finansową o 80,8%, a w planowaniu krok po kroku każdy wariant wieloagentowy pogorszył wynik o 39–70% ([Kim 2025](https://doi.org/10.48550/arXiv.2512.08296), preprint).

#### Co wypróbować

To wnioski z powyższych badań, a nie gotowy zestaw sprawdzony w całości.

1. **Plik lekcji.** 10–15 krótkich wpisów: sytuacja, co zadziałało, data, źródło. Tylko rzeczy potwierdzone testem lub wynikiem.
2. **Dopisywanie zamiast przepisywania.** Nowa informacja zastępuje konkretny stary wpis. Raz w miesiącu usuń nieaktualne.
3. **Mało wpisów na zadanie.** Przy działaniu wczytuj 1–2 najbardziej pasujące lekcje, przy pytaniach o fakty więcej.
4. **2–3 skille na zadanie.** Krótkie, sprawdzone przez Ciebie. Skilla napisanego przez AI najpierw porównaj z wersją bez niego.
5. **Osobny recenzent.** Nowa sesja dostaje tylko wymagania i wynik (przy GUI także zrzuty ekranu), szuka błędów i zwraca listę poprawek.
6. **Krótki CLAUDE.md lub AGENTS.md.** Polecenia, nietypowe narzędzia i twarde zakazy. Bez ogólnego opisu projektu.
7. **Model lokalny.** Przycinanie starych wyników narzędzi i jawny plan, bo małe modele i małe okna zyskują na tym najwięcej.
8. **Jeden agent domyślnie.** Kilku tylko do niezależnych części, z jednym koordynatorem.

**Jak to sprawdzić:** weź 10 własnych, typowych zadań. Wykonaj je bez zmiany i z jedną zmianą, po 3 razy. Zapisz wynik, czas i koszt. Zostaw tylko to, co wyraźnie pomaga, bo różnica kilku punktów przy tak małej próbie może być przypadkiem.

#### Otwarte pytania

Nie ma badania, które sprawdza wszystkie te zmiany razem, a zyski się nie sumują: pełna konfiguracja w badaniu Lin i in. dała +7,3 pkt proc., choć suma jej części byłaby większa. Większość testów dotyczy programowania w Pythonie i zadań terminalowych, więc wpływ na projektowanie GUI czy analizę sprzętu trzeba zmierzyć samemu.

Coverage: Prace, które przeczytałem, dotarły do mnie jako automatyczne streszczenie ich treści, a nie sam tekst, więc dokładną liczbę sprawdź w pracy, zanim jej użyjesz. Nie dało się sprawdzić, czy któraś z prac została wycofana. Może brakować preprintów z ostatnich tygodni; mogę przeszukać arXiv bezpośrednio, jeśli ich potrzebujesz.
