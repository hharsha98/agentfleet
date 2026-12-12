"""Guardrails sandbox: pure-function prompt-injection scan + PII masking.

Mounted at /api/v1/guardrails — see app/main.py. No DB, no LLM: this just
exposes services/guardrails.py over HTTP for the web "try it" panel and is
trivially unit-testable (see tests/test_guardrails.py).
"""

from typing import Literal

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field

from app.auth import current_user
from app.models import User
from app.services.guardrails import injection_spans, mask_pii, pii_spans, scan_tool_output

router = APIRouter()


class GuardrailScanIn(BaseModel):
    text: str = Field(min_length=1, max_length=20000)


class PiiResult(BaseModel):
    masked: str
    replacements: int


class GuardrailMatch(BaseModel):
    kind: Literal["injection", "pii"]
    rule: str
    start: int = Field(description="Start offset: Python str index (code points), not bytes or UTF-16 units")
    end: int = Field(description="End offset (exclusive): Python str index (code points)")


class GuardrailScanOut(BaseModel):
    injection_flags: list[str]
    pii: PiiResult
    matches: list[GuardrailMatch] = Field(
        default=[],
        description="Every match in the original text, sorted by start. Offsets are "
        "Python str indices (code points); spans may overlap.",
    )


@router.post("/scan", response_model=GuardrailScanOut)
async def scan(
    payload: GuardrailScanIn, user: User = Depends(current_user)
) -> GuardrailScanOut:
    flags = scan_tool_output(payload.text)
    masked, replacements = mask_pii(payload.text)
    matches = [
        GuardrailMatch(kind="injection", rule=label, start=start, end=end)
        for label, start, end in injection_spans(payload.text)
    ] + [
        GuardrailMatch(kind="pii", rule=token, start=start, end=end)
        for token, start, end in pii_spans(payload.text)
    ]
    matches.sort(key=lambda m: (m.start, m.end))
    return GuardrailScanOut(
        injection_flags=flags,
        pii=PiiResult(masked=masked, replacements=replacements),
        matches=matches,
    )
