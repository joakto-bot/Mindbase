---
name: judge-qa-prep
description: Prepare answers for judge questions after a demo: technical depth, originality, scalability, business, ethics. Use right before judging rounds.
metadata:
  pack: hackathon
  version: 1
---
# Judge Q&A prep

List likely questions, write a 2–3 sentence answer for each, and decide who answers which area.

## Usual questions
- **What exactly is live and what is mocked?** Be precise and proud: "The analysis is live on the real API; the email step is simulated."
- **What was the hardest technical part?** Have one concrete story with a number (latency cut from 9 s to 1.2 s by…).
- **How is this different from <obvious competitor>?** One sharp difference, ideally the wow moment.
- **How would it scale / what breaks at 10k users?** Name the bottleneck and the fix.
- **Who pays?** One customer type and price idea.
- **Privacy / safety / bias?** Where data lives, what you do not store, human review where it matters.
- **What did you build during the event vs before?** Be honest; many rules require it.
- **How did you use <sponsor>'s tech?** Show it in the code or UI.

## Format
Write `QA.md`: question, answer, owner. Rehearse aloud once. Answers ≤ 20 seconds; offer to show code if they want depth.
