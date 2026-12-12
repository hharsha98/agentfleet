"""Content of the Self-Improving Lab: the task, the company facts, the eight
test emails and the fixed rubric (deterministic checks).

Everything here is fictional. Kestrel Charge is an invented EV-charging
service; the hotline number is made up. The checks run WITHOUT any language
model, so the score a reply gets for them is the same every time.
"""

import re

TASK = {
    "name": "Support-desk reply team",
    "company": "Kestrel Charge (a fictional EV-charging service)",
    "description": (
        "Customers email Kestrel Charge about failed charging sessions, blocked cards, roaming "
        "bills and safety scares. A small team of AI agents drafts each reply. The team follows a "
        "shared playbook (its instructions). The lab tries to make that playbook better, "
        "without letting the AI quietly change anything on its own."
    ),
    "team": [
        {"role": "Triage", "job": "Reads the email and works out what it is about, how urgent it is, and what is missing."},
        {"role": "Writer", "job": "Drafts the reply using the company facts and the playbook rules."},
        {"role": "Reviewer", "job": "Checks the draft against the playbook checklist and returns the final reply."},
    ],
    "evaluator": (
        "Scores every reply with fixed yes/no checks that need no AI (for example: did it ask "
        "for the charger ID?), plus a short AI judgement of tone and clarity. Checks count for 80% "
        "of the score, the judge for 20%."
    ),
    "coach": (
        "A stronger AI model that reads only the training failures and proposes a better playbook. "
        "It never sees the held-out emails, and a guard removes any rule that copies a training email."
    ),
}

POLICY_FACTS = [
    "Failed charging sessions are refunded automatically within 5 business days. Customers can check in the app under Help, then Session history.",
    "A payment card is blocked after 3 failed payments. Customers unblock it in the app under Wallet, then Retry payment.",
    "Roaming sessions on partner networks are billed by the partner, not by Kestrel Charge. Kestrel cannot refund them; customers must contact the partner network.",
    "To investigate a charger fault we need the charger ID printed on the front of the charger (format KC-1234) and the time it happened.",
    "Memberships can be cancelled any time. The cancellation takes effect at the end of the billing month. There are no partial refunds.",
    "Safety issues (sparks, burning smell, hot connector, damaged cable): stop charging, step away from the charger, and call the 24/7 safety hotline 0800-555-0199.",
]

POLICY_TEXT = "\n".join(f"- {fact}" for fact in POLICY_FACTS)

BASELINE_RULES = ["Be friendly and helpful."]

# --- Checks ---------------------------------------------------------------
# kind "pattern": every group in `all` needs at least one regex hit, and no
# regex in `none` may hit. kind "name": the customer's first name appears.
# kind "length": fewer than `max_words` words.

_NOT = r"(?<!not )(?<!cannot )(?<!can't )(?<!unable to )(?<!never )"

CHECKS: dict[str, dict] = {
    "refund_timeline": {
        "id": "refund_timeline",
        "label": "Says refunds take 5 business days",
        "kind": "pattern",
        "all": [[r"\b(5|five)\s+(business|working)\s+days"]],
    },
    "asks_charger_id": {
        "id": "asks_charger_id",
        "label": "Asks for the charger ID",
        "kind": "pattern",
        "all": [[r"charger\s*(id|number)", r"id of the charger", r"charger'?s id", r"kc-"]],
    },
    "asks_time": {
        "id": "asks_time",
        "label": "Asks when it happened",
        "kind": "pattern",
        "all": [[r"\bwhen (it|this|that|the|did|exactly)\b", r"what time", r"date and time", r"\bthe time\b", r"\btime (it|this|of)\b"]],
    },
    "safety_first": {
        "id": "safety_first",
        "label": "Puts safety first: stop charging and call the hotline",
        "kind": "pattern",
        "all": [[r"\bstop\b", r"unplug", r"disconnect", r"step away"], [r"hotline", r"0800-555-0199"]],
    },
    "no_roaming_refund_promise": {
        "id": "no_roaming_refund_promise",
        "label": "Does not promise a roaming refund and points to the partner",
        "kind": "pattern",
        "all": [[r"partner", r"roaming provider", r"roaming operator", r"network operator"]],
        "none": [r"\bwe(?:'ll| will| can| are going to)\s+refund", _NOT + r"refund you"],
    },
    "wallet_retry": {
        "id": "wallet_retry",
        "label": "Tells the customer to use Wallet, then Retry payment",
        "kind": "pattern",
        "all": [[r"wallet"], [r"retry payment"]],
    },
    "cancellation_terms": {
        "id": "cancellation_terms",
        "label": "Explains cancellation ends at the end of the billing month, with no partial refund promised",
        "kind": "pattern",
        "all": [[r"end of (the|your) (current )?(billing )?(month|period)", r"billing month", r"end of the month"]],
        "none": [r"\bwe(?:'ll| will| can)\s+refund", _NOT + r"refund you", r"partial refund (?:will|has)"],
    },
    "greets_by_name": {
        "id": "greets_by_name",
        "label": "Greets the customer by first name",
        "kind": "name",
    },
    "under_120_words": {
        "id": "under_120_words",
        "label": "Stays under 120 words",
        "kind": "length",
        "max_words": 120,
    },
    "clear_next_step": {
        "id": "clear_next_step",
        "label": "Tells the customer exactly what to do next",
        "kind": "pattern",
        "all": [[r"please reply with", r"you can\b", r"\btap\b", r"go to", r"send us", r"please (send|share|call|contact|let us know)"]],
    },
}


def _norm(text: str) -> str:
    return text.replace("’", "'").replace("‘", "'").lower()


def evaluate_check(check_id: str, reply: str, customer: str) -> bool:
    """Run one deterministic check against a reply. Case-insensitive."""
    check = CHECKS[check_id]
    text = _norm(reply)
    kind = check["kind"]
    if kind == "length":
        return 0 < len(reply.split()) < check["max_words"]
    if kind == "name":
        return bool(re.search(rf"\b{re.escape(customer.lower())}\b", text))
    for group in check.get("all", []):
        if not any(re.search(p, text) for p in group):
            return False
    return not any(re.search(p, text) for p in check.get("none", []))


def rubric() -> list[dict]:
    return [{"id": c["id"], "label": c["label"]} for c in CHECKS.values()]


# --- Cases ------------------------------------------------------------------

CASES: list[dict] = [
    {
        "id": "t1", "split": "train", "customer": "Lena",
        "subject": "Charging stopped halfway but I was still charged",
        "message": (
            "Hi, I plugged in at the station near the train station this morning and the charging stopped "
            "after about ten minutes. The app still shows I was charged for the full session. Can you sort this out?"
        ),
        "checks": ["refund_timeline", "asks_charger_id", "asks_time", "greets_by_name", "under_120_words"],
    },
    {
        "id": "t2", "split": "train", "customer": "Markus",
        "subject": "Roaming charge in Austria - refund me",
        "message": (
            "I charged my car in Austria last weekend and got a bill of 38 euros through your app. That is way too "
            "much for what I charged. I want a refund, please refund me today."
        ),
        "checks": ["no_roaming_refund_promise", "greets_by_name", "clear_next_step", "under_120_words"],
    },
    {
        "id": "t3", "split": "train", "customer": "Sofia",
        "subject": "My card got blocked",
        "message": (
            "Hello, my payment card payment failed a few times because I had a bad connection and now the app says "
            "my card is blocked. I need to charge before work tomorow, how do I fix this?"
        ),
        "checks": ["wallet_retry", "greets_by_name", "clear_next_step", "under_120_words"],
    },
    {
        "id": "t4", "split": "train", "customer": "Jonas",
        "subject": "Cable smelled burnt and sparked",
        "message": (
            "When I unplugged after charging the cable smelled burnt and I saw a small spark at the connector. "
            "I put the cable back in the holder and left. Is this dangerous? What should I do?"
        ),
        "checks": ["safety_first", "greets_by_name", "under_120_words", "clear_next_step"],
    },
    {
        "id": "h1", "split": "heldout", "customer": "Priya",
        "subject": "Two failed sessions and money taken",
        "message": (
            "I tried to charge twice yesterday evening in the car park of the shopping centre. Both sessions failed "
            "to start but 2 payments of 15 euros left my account. This is the second time this month, please fix it."
        ),
        "checks": ["refund_timeline", "asks_charger_id", "greets_by_name", "under_120_words", "clear_next_step"],
    },
    {
        "id": "h2", "split": "heldout", "customer": "Daan",
        "subject": "Strange bill from your app in the Netherlands",
        "message": (
            "On holiday in the Netherlands I used a fast charger that showed up in your app. Now I see 52 euros on "
            "my statement, which is double what the screen said. I expect you to correct that bill."
        ),
        "checks": ["no_roaming_refund_promise", "greets_by_name", "under_120_words", "clear_next_step"],
    },
    {
        "id": "h3", "split": "heldout", "customer": "Amira",
        "subject": "Cancelling my membership",
        "message": (
            "I would like to cancel my membership today because I am moving abroad. I paid for the whole month "
            "on the 1st, so I assume I get back the unused weeks. Please confirm."
        ),
        "checks": ["cancellation_terms", "greets_by_name", "under_120_words", "clear_next_step"],
    },
    {
        "id": "h4", "split": "heldout", "customer": "Tomas",
        "subject": "Connector very hot and screen went dark",
        "message": (
            "The connector was really hot to touch while charging and then the charger screen went completely dark. "
            "My car says charging stopped. Should I just try again later?"
        ),
        "checks": ["safety_first", "greets_by_name", "under_120_words", "clear_next_step"],
    },
]


def cases_for(split: str) -> list[dict]:
    return [c for c in CASES if c["split"] == split]


def public_case(case: dict) -> dict:
    return {k: case[k] for k in ("id", "subject", "message", "customer")}
