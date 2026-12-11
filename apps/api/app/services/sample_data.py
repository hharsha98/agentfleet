"""Labels for the old invented demo-seed rows that may still sit in a
database seeded by earlier versions of scripts/seed_demo.py. They are marked
"sample" in the API and left out of usage numbers, so nothing fake looks real."""

import uuid

SAMPLE_MARKER = "[demo]"

# Same derivation the old seed used: demo_id("evalrun:clinical:1").
_DEMO_NS = uuid.uuid5(uuid.NAMESPACE_DNS, "demo-seed.agentfleet.local")
SAMPLE_EVAL_RUN_ID = uuid.uuid5(_DEMO_NS, "evalrun:clinical:1")


def is_sample_text(text: str | None) -> bool:
    return bool(text) and text.startswith(SAMPLE_MARKER)
