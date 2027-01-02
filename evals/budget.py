"""Daily limit for test questions. Tests share the prepaid AI credit with the live chat, and have used it up before.

Every test answer is added to evals/results/budget.jsonl (one line each, this computer only). Units are the "cost_eq" units of run_evals.py
(input-equivalent tokens, about US$2 a million on the main model). A day is a local calendar day.
  - at most 1 full question set (FULL questions or more) a day,
  - at most DAY_UNITS a day, which is one full set plus about twenty single questions (about US$12; raised from 4.5M on 2 Jan 2027),
  - everything stops at the first sign that the AI credit or a limit has run out.
Going over needs the user's yes, then: EVAL_OVER_LIMIT=1.
"""
import datetime, json, os, sys, threading, time

DAY_UNITS, FULL, EACH = 6_000_000, 30, 100_000  # EACH: average units of a question in the full set, used only to judge a run before it starts
LEDGER = os.environ.get("EVAL_LEDGER") or os.path.join(os.path.dirname(os.path.abspath(__file__)), "results", "budget.jsonl")
OVER = os.environ.get("EVAL_OVER_LIMIT") == "1"
STOP = threading.Event()
why = ""
_lock = threading.Lock()


def _today():
    return datetime.date.today().isoformat()


def used():
    """(units used today, full sets started today)"""
    units = full = 0
    if os.path.exists(LEDGER):
        for line in open(LEDGER, encoding="utf-8"):
            if line.strip():
                r = json.loads(line)
                if r["day"] == _today():
                    units += r.get("units", 0)
                    full += r.get("full", 0)
    return units, full


def _write(**r):
    with _lock:
        os.makedirs(os.path.dirname(LEDGER), exist_ok=True)
        with open(LEDGER, "a", encoding="utf-8") as f:
            f.write(json.dumps({"day": _today(), "time": time.strftime("%H:%M:%S"), **r}) + "\n")


def start(questions, label):
    units, full = used()
    print(f"Test budget today: {units:,.0f} of {DAY_UNITS:,} units used, {full} full set(s).", flush=True)
    problem = ("a full question set already ran today" if questions >= FULL and full else
               f"{questions} questions would go over today's limit" if units + questions * EACH > DAY_UNITS else "")
    if problem and not OVER:
        sys.exit(f"NOT RUN: {problem}. Ask the user first; with their yes, set EVAL_OVER_LIMIT=1.")
    if questions >= FULL:
        _write(full=1, label=label)


def add(units, label):
    _write(units=round(units), label=label)
    if used()[0] >= DAY_UNITS and not OVER:
        stop("today's test limit is reached")


def stop(reason):
    global why
    if not STOP.is_set():
        why = reason
        print(f"STOPPING: {reason}. Questions not yet started are skipped.", flush=True)
        STOP.set()


def old_script():
    """For the older test scripts, which do not count what they use: they run only with the user's yes."""
    if not OVER:
        sys.exit("NOT RUN: this older script does not count towards the daily test limit. Ask the user first; with their yes, set EVAL_OVER_LIMIT=1.")
