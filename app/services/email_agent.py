"""
AI Email Agent helpers: demo CRM leads, request validation and demo responses.

app/data/email_agent/samples.json holds the demo CRM (leads with their full
history), the default sender and the preset prompts. The browser builds the
request body for POST /crm/generate-email from it (or from what the user typed);
`prepare` validates that body before it is sent and saved.

app/data/email_agent/demo/<preset>.json are real API responses for the presets,
returned in demo mode (no API URL configured).
"""
import copy
import json
from functools import lru_cache

from app.config import APP_DIR

DATA_DIR = APP_DIR / "data" / "email_agent"
DEMO_DIR = DATA_DIR / "demo"

EMAIL_TYPES = ("general", "customized")
LENGTHS = ("short", "medium", "detailed")
LEAD_FIELDS = ("email_receiver", "company", "contact_email", "designation")
SENDER_FIELDS = ("name", "title", "company", "email", "phone", "website")
CRM_LISTS = ("previous_emails", "previous_call_transcripts", "previous_messages",
             "previous_tasks", "previous_followups", "previous_notes")

MAX_PROMPT = 4_000
MAX_SHORT = 200            # name, tone, language, ...
MAX_ITEMS = 200            # CRM records across all lists
MAX_TEXT = 20_000          # characters in one CRM record
MAX_INFOS = 20


class InvalidEmailRequest(ValueError):
    pass


@lru_cache(maxsize=1)
def samples() -> dict:
    return json.loads((DATA_DIR / "samples.json").read_text(encoding="utf-8"))


def sample_data() -> dict:
    """Demo CRM for the input panel (copy, so callers can't change the cache)."""
    data = copy.deepcopy(samples())
    data.pop("_about", None)
    return data


def _text(value, name: str, limit: int = MAX_SHORT, required: bool = False) -> str:
    text = str(value or "").strip()
    if required and not text:
        raise InvalidEmailRequest(f"'{name}' is required.")
    if len(text) > limit:
        raise InvalidEmailRequest(f"'{name}' is longer than {limit:,} characters.")
    return text


def _block(raw, fields: tuple[str, ...], name: str) -> dict:
    if raw is None:
        raw = {}
    if not isinstance(raw, dict):
        raise InvalidEmailRequest(f"'{name}' must be an object.")
    return {f: v for f in fields if (v := _text(raw.get(f), f"{name}.{f}"))}


def validate(body) -> dict:
    """Clean a request body for POST /crm/generate-email (the API validates the rest)."""
    if not isinstance(body, dict):
        raise InvalidEmailRequest("The email request must be a JSON object.")
    email_type = str(body.get("email_type") or "general").strip().lower()
    if email_type not in EMAIL_TYPES:
        raise InvalidEmailRequest("'email_type' must be 'general' or 'customized'.")
    length = str(body.get("email_length") or "medium").strip().lower()
    if length not in LENGTHS:
        raise InvalidEmailRequest("'email_length' must be short, medium or detailed.")

    infos = body.get("additional_infos") or []
    if not isinstance(infos, list):
        raise InvalidEmailRequest("'additional_infos' must be a list.")
    infos = [t for t in (_text(i, "additional_infos", 500) for i in infos) if t][:MAX_INFOS]

    out = {
        "email_type": email_type,
        "email_prompt": _text(body.get("email_prompt"), "What should the email say", MAX_PROMPT, required=True),
        "language": _text(body.get("language"), "language") or "English",
        "email_tone": _text(body.get("email_tone"), "email_tone") or "professional",
        "email_length": length,
        "lead_infos": _block(body.get("lead_infos"), LEAD_FIELDS, "lead_infos"),
        "sender_info": _block(body.get("sender_info"), SENDER_FIELDS, "sender_info"),
        "additional_infos": infos,
    }
    if not out["lead_infos"].get("email_receiver"):
        raise InvalidEmailRequest("Add the recipient's name.")
    if not out["sender_info"].get("name"):
        raise InvalidEmailRequest("Add your name (sender) so the email can be signed.")

    if email_type == "customized":
        details = body.get("lead_details") or {}
        if not isinstance(details, dict):
            raise InvalidEmailRequest("'lead_details' must be an object.")
        out["lead_details"] = details
        total = 0
        for key in CRM_LISTS:
            items = body.get(key) or []
            if not isinstance(items, list) or not all(isinstance(i, (dict, str)) for i in items):
                raise InvalidEmailRequest(f"'{key}' must be a list of objects or strings.")
            if any(len(json.dumps(i, ensure_ascii=False)) > MAX_TEXT for i in items):
                raise InvalidEmailRequest(f"A record in '{key}' is longer than {MAX_TEXT:,} characters.")
            out[key] = items
            total += len(items)
        if total == 0 and not details:
            raise InvalidEmailRequest("A customized email needs the lead's CRM data: pick a CRM lead "
                                      "or switch to a general email.")
        if total > MAX_ITEMS:
            raise InvalidEmailRequest(f"Too many CRM records ({total}); send at most {MAX_ITEMS}.")
    return out


def prepare(params: dict, live: bool) -> dict:
    """Browser params -> what is sent and saved: {lead, preset, body}.

    params: {"lead": "<demo lead id>" | "custom" | "", "preset": "<preset id>" | "", "body": {...}}
    """
    body = validate(params.get("body"))
    lead = _text(params.get("lead"), "lead", 40)
    preset = _text(params.get("preset"), "preset", 60)
    if not live and preset and not (DEMO_DIR / f"{preset}.json").is_file():
        preset = ""
    return {"lead": lead, "preset": preset, "body": body}


# ------------------------------------------------------------------ demo mode
def demo_response(params: dict) -> dict:
    """A saved real response for the preset, or a simple template built from the request."""
    preset = params.get("preset") or ""
    path = DEMO_DIR / f"{preset}.json"
    if preset and path.is_file():
        return json.loads(path.read_text(encoding="utf-8"))
    return _template_email(params.get("body") or {})


def _template_email(body: dict) -> dict:
    lead, sender = body.get("lead_infos") or {}, body.get("sender_info") or {}
    first = (lead.get("email_receiver") or "there").split()[0]
    prompt = str(body.get("email_prompt") or "").strip().rstrip(".")
    infos = body.get("additional_infos") or []
    sig = "\n".join(filter(None, [
        sender.get("name"),
        " | ".join(filter(None, [sender.get("title"), sender.get("company")])),
        " | ".join(filter(None, [sender.get("phone"), sender.get("email")])),
    ]))
    paras = [f"I'm writing regarding the following: {prompt[:1].lower() + prompt[1:]}."]
    if infos:
        paras.append(" ".join(str(i).rstrip(".") + "." for i in infos))
    email = {
        "subject": (prompt[:60] + ("…" if len(prompt) > 60 else "")) or "Quick note",
        "greeting": f"Hi {first},",
        "body": "\n\n".join(paras),
        "call_to_action": "Please let me know if you have any questions.",
        "closing": "Best regards,",
        "signature": sig,
        "crm_points_used": [p for p in [prompt, *infos] if p],
    }
    email["full_email"] = "\n\n".join([email["greeting"], email["body"], email["call_to_action"],
                                       email["closing"] + "\n" + sig])
    return {
        "status": "success", "email_type": body.get("email_type", "general"),
        "evaluation": "approved", "evaluation_score": 7,
        "evaluation_feedback": "Demo mode: this is a simple template, not an AI-written email. "
                               "Connect the live API (EMAIL_AGENT_API_URL) for real drafts.",
        "evaluation_attempts": 1, "lead_analysis": {}, "generated_email": email,
        "openai_api_metadata": [],
    }
