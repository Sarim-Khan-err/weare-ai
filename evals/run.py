"""
Dot eval runner: turns scripted scenes into audio, runs them through the real pipeline (the `eval`
Edge Function, which saves nothing) and scores what Dot understood against known answers.

  python evals/run.py                      # every scene, clean audio
  python evals/run.py --conditions all     # clean + noisy + far
  python evals/run.py --only meeting       # scenes whose id contains "meeting"
  python evals/run.py --only forget,meeting # several, comma separated
  python evals/run.py --repeat 3           # run each case 3 times (AI answers vary; we want it right every time)

Your own voice: put recordings in evals/audio/owner/ (see evals/RECORDING.md). Missing lines use a stand-in voice.
Results: evals/results/<time>.json and a summary printed here. Exit code 1 if anything failed.
"""

import argparse
import asyncio
import hashlib
import json
import os
import shutil
import statistics
import subprocess
import sys
import time
from datetime import datetime, timedelta, timezone
from pathlib import Path

import requests

ROOT = Path(__file__).resolve().parent
AUDIO = ROOT / 'audio'
TTS = AUDIO / 'tts'
OWNER = AUDIO / 'owner'
BUILT = AUDIO / 'built'
RESULTS = ROOT / 'results'
URL = 'https://shplbytbkrfrxamzydqa.supabase.co/functions/v1/eval'
STARTED_AT = '2026-12-09T05:00:00Z'  # Wednesday 10:00 in Pakistan
PKT = timezone(timedelta(hours=5))
DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun']
OWNER_SAMPLE_TEXT = ('Hi, this is my voice for Dot. Main aaj kal bohat meetings karta hoon, aur Dot mere tasks yaad '
                     'rakhta hai. One, two, three, four, five.')

# How each condition changes the clean audio (ffmpeg filters). Noise is mixed in, not just added hiss.
CONDITIONS = {
    'clean': None,
    'noisy': 'anoisesrc=color=pink:amplitude=0.05:seed=7',   # busy room / fan
    'far': 'anoisesrc=color=brown:amplitude=0.02:seed=3',     # speaker across the table, quieter and muffled
}


def ffmpeg() -> str:
    found = shutil.which('ffmpeg')
    if found:
        return found
    for p in Path('C:/ffmpeg').rglob('ffmpeg.exe'):
        return str(p)
    sys.exit('ffmpeg not found')


FF = ffmpeg()


def run(*args: str) -> None:
    subprocess.run([FF, '-hide_banner', '-loglevel', 'error', '-y', *args], check=True)


async def tts(text: str, voice: str) -> Path:
    import edge_tts
    TTS.mkdir(parents=True, exist_ok=True)
    out = TTS / (hashlib.sha1(f'{voice}|{text}'.encode()).hexdigest()[:16] + '.mp3')
    if not out.exists():
        for attempt in range(5):
            try:
                part = out.with_suffix('.part')
                await edge_tts.Communicate(text, voice).save(str(part))
                if part.stat().st_size < 2000:
                    raise RuntimeError('empty audio')
                part.replace(out)  # only a complete file ever lands in the cache
                break
            except Exception:
                if attempt == 4:
                    raise
                await asyncio.sleep(3 * (attempt + 1))
    return out


def recording(folder: Path, scene_id: str, i: int, condition: str) -> Path | None:
    """A real recording of line i: owner/<scene>/<n>.m4a, or <n>-noisy.m4a for the noisy condition."""
    names = ([f'{i + 1}-noisy'] if condition == 'noisy' else []) + [str(i + 1)]
    for name in names:
        for ext in ('wav', 'm4a', 'mp3', 'webm', 'ogg'):
            p = folder / scene_id / f'{name}.{ext}'
            if p.exists():
                return p
    return None


def owner_sample(voices: dict) -> tuple[Path, bool]:
    for ext in ('wav', 'm4a', 'mp3', 'webm', 'ogg'):
        p = OWNER / f'sample.{ext}'
        if p.exists():
            return p, True
    return asyncio.run(tts(OWNER_SAMPLE_TEXT, voices['me'])), False


def build(scene: dict, voices: dict, condition: str) -> tuple[Path, int]:
    """Scene audio as the phone would upload it (16 kHz mono AAC). Returns path and how many owner lines were real."""
    BUILT.mkdir(parents=True, exist_ok=True)
    out = BUILT / f"{scene['id']}.{condition}.m4a"
    parts: list[Path] = []
    real = 0
    if scene.get('silence_s'):
        run('-f', 'lavfi', '-i', f"anoisesrc=color=pink:amplitude=0.002:d={scene['silence_s']}", '-ar', '16000', '-ac', '1', str(out))
        return out, 0
    for i, (who, text) in enumerate(scene['lines']):
        rec = recording(OWNER if who == 'me' else AUDIO / 'friends', scene['id'], i, condition)
        if rec and who == 'me':
            real += 1
        parts.append(rec or asyncio.run(tts(text, voices[who])))
    # Concatenate with short pauses, normalise each line to 16 kHz mono.
    inputs: list[str] = []
    chains = []
    for i, p in enumerate(parts):
        inputs += ['-i', str(p)]
        chains.append(f'[{i}:a]aresample=16000,aformat=channel_layouts=mono,apad=pad_dur=0.6[a{i}]')
    chains.append(''.join(f'[a{i}]' for i in range(len(parts))) + f'concat=n={len(parts)}:v=0:a=1[speech]')
    noise = CONDITIONS[condition]
    if condition == 'far':
        chains.append('[speech]volume=0.3,lowpass=f=3000,highpass=f=200[s2]')
        chains.append(f'{noise},aresample=16000[n];[s2][n]amix=inputs=2:duration=first:normalize=0[out]')
    elif noise:
        chains.append(f'{noise},aresample=16000[n];[speech][n]amix=inputs=2:duration=first:normalize=0[out]')
    else:
        chains.append('[speech]anull[out]')
    run(*inputs, '-filter_complex', ';'.join(chains), '-map', '[out]', '-ac', '1', '-ar', '16000', '-c:a', 'aac', '-b:a', '48k', str(out))
    return out, real


def token() -> str:
    for line in (ROOT / '.env').read_text().splitlines():
        if line.startswith('EVAL_TOKEN='):
            return line.split('=', 1)[1].strip()
    sys.exit('evals/.env has no EVAL_TOKEN')


def call(audio: Path, sample: Path | None) -> dict:
    files = {'audio': (audio.name, audio.read_bytes(), 'audio/mp4')}
    if sample:
        files['owner'] = (sample.name, sample.read_bytes(), 'audio/mpeg' if sample.suffix == '.mp3' else 'audio/mp4')
    t = time.time()
    r = requests.post(URL, headers={'x-eval-token': token()}, files=files,
                      data={'started_at': STARTED_AT, 'tz_offset_min': '300'}, timeout=240)
    out = r.json() if r.headers.get('content-type', '').startswith('application/json') else {'error': r.text[:300]}
    out['wall_ms'] = int((time.time() - t) * 1000)
    if r.status_code != 200:
        out.setdefault('error', f'HTTP {r.status_code}')
    return out


# ---------- scoring ----------

def text_of(item: dict) -> str:
    return ' '.join(str(item.get(k) or '') for k in ('title', 'details', 'who')).lower()


def matches(item: dict, rule: dict) -> bool:
    t = text_of(item)
    if 'all' in rule and not all(w in t for w in rule['all']):
        return False
    if 'any' in rule and not any(w in t for w in rule['any']):
        return False
    return True


def weekday(iso: str | None) -> str | None:
    if not iso:
        return None
    return DAYS[datetime.fromisoformat(iso.replace('Z', '+00:00')).astimezone(PKT).weekday()]


def score(scene: dict, res: dict) -> list[str]:
    """Every way the result falls short of the expected answer. Empty list = pass."""
    e = scene['expect']
    fails: list[str] = []
    if res.get('error'):
        return [f"error: {res['error']}"]
    if e.get('empty'):
        return [] if res.get('empty') else ['expected nothing (silence) but got: ' + res.get('transcript', '')[:80]]
    if 'forget' in e:
        f = res.get('forget')
        if not f:
            return ['forget command not recognised']
        return [] if f.get('scope') == e['forget'] else [f"forget scope {f.get('scope')} != {e['forget']}"]
    positive = any(e.get(k) for k in ('mine', 'theirs', 'unsure', 'decisions', 'events', 'ideas', 'people', 'actions'))
    if res.get('empty') and not positive:
        return []  # nothing kept, and nothing was supposed to be (e.g. TV filtered out entirely)
    if res.get('empty') or res.get('forget'):
        return ['pipeline stopped early: ' + ('empty' if res.get('empty') else 'forget')]

    items = res.get('extracted', {}).get('items', [])
    tasks = [i for i in items if i['kind'] == 'task']
    groups = {
        'mine': [i for i in tasks if i.get('owed') == 'me'],
        'theirs': [i for i in tasks if i.get('owed') == 'them'],
        'unsure': [i for i in tasks if i.get('owed') == 'unknown'],
        'decisions': [i for i in items if i['kind'] == 'decision'],
        'events': [i for i in items if i['kind'] in ('event', 'task')],
        'ideas': [i for i in items if i['kind'] == 'idea'],
    }
    for group, pool in groups.items():
        for rule in e.get(group, []):
            hit = next((i for i in pool if matches(i, rule)), None)
            label = '+'.join(rule.get('all', rule.get('any', [])))
            if not hit:
                where = next((i for i in items if matches(i, rule)), None)
                fails.append(f'{group}: missing "{label}"' + (f" (found as {where['kind']}/{where.get('owed')})" if where else ''))
            elif rule.get('due') and weekday(hit.get('due_at')) != rule['due']:
                fails.append(f'{group}: "{label}" due {weekday(hit.get("due_at"))}, expected {rule["due"]}')
    names = [i['title'].lower() for i in items if i['kind'] == 'person']
    def near(a: str, b: str) -> bool:  # Shehzad ~ Shahzad: same name, one letter apart
        if a in b:
            return True
        if abs(len(a) - len(b)) > 1 or len(a) < 5:
            return False
        return sum(x != y for x, y in zip(a, b)) <= 1
    for p in e.get('people', []):
        if not any(near(p, n) for n in names):
            fails.append(f'people: missing {p} (got {names})')
    if e.get('no_tasks') and tasks:
        fails.append('expected no tasks, got: ' + '; '.join(i['title'] for i in tasks))
    if e.get('no_people') and names:
        fails.append(f'expected no people, got {names}')
    for word in e.get('none', []):
        bad = [i['title'] for i in items if word in text_of(i) or (word == 'dot' and i['kind'] == 'person' and i['title'].lower() == 'dot')]
        if word == 'dot':
            bad = [i['title'] for i in items if i['kind'] == 'person' and i['title'].strip().lower() == 'dot' or (i.get('who') or '').lower() == 'dot']
        if bad:
            fails.append(f'"{word}" should not be saved: {bad}')
    if e.get('max_items') is not None and len(items) > e['max_items']:
        fails.append(f'{len(items)} items, expected at most {e["max_items"]}')
    actions = res.get('actions', [])
    if e.get('no_actions') and actions:
        fails.append('expected no Hey Dot actions, got: ' + '; '.join(a['title'] for a in actions))
    for want in e.get('actions', []):
        ok = False
        for a in actions:
            blob = (a['title'] + ' ' + json.dumps(a.get('draft', {}))).lower()
            if a['kind'] != want['kind']:
                continue
            if want.get('to') and not any(want['to'] in str(t).lower() for t in a.get('draft', {}).get('to', [])) and want['to'] not in a['title'].lower():
                continue
            if want.get('any') and not any(w in blob for w in want['any']):
                continue
            ok = True
        if not ok:
            fails.append(f"actions: missing {want['kind']}" + (f" to {want['to']}" if want.get('to') else '') +
                         f" (got {[(a['kind'], a['title']) for a in actions]})")
    learned = ' | '.join(res.get('facts') or []).lower()
    for want in e.get('facts', []):
        if not any(w in learned for w in want['any']):
            fails.append(f'facts: missing {want["any"]} (got {res.get("facts")})')
    for bad in e.get('no_facts', []):
        if bad in learned:
            fails.append(f'facts: learned "{bad}" from someone else (got {res.get("facts")})')
    if e.get('latin_only'):
        import re
        if re.search(r'[\u0600-\u06FF\u0900-\u097F]', res.get('transcript', '')):
            fails.append('transcript has Urdu/Hindi script; must be English or Roman Urdu')
    return fails


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument('--only', default='')
    ap.add_argument('--conditions', default='clean', help='clean,noisy,far or all')
    ap.add_argument('--repeat', type=int, default=1)
    ap.add_argument('--pause', type=float, default=6, help='seconds between calls (free API tiers limit tokens per minute)')
    ap.add_argument('--no-sample', action='store_true', help='run without the owner voice sample')
    args = ap.parse_args()

    spec = json.loads((ROOT / 'scenes.json').read_text(encoding='utf8'))
    voices = spec['voices']
    conds = list(CONDITIONS) if args.conditions == 'all' else args.conditions.split(',')
    wanted = [w for w in args.only.split(',') if w]
    scenes = [s for s in spec['scenes'] if not wanted or any(w in s['id'] for w in wanted)]
    sample, sample_real = owner_sample(voices)
    print(f"Owner voice: {'your recordings' if sample_real else 'stand-in voice (record yours: evals/RECORDING.md)'}")

    rows = []
    for scene in scenes:
        for cond in conds:
            audio, real = build(scene, voices, cond)
            for r in range(args.repeat):
                use_sample = None if args.no_sample else sample
                if args.no_sample and scene.get('needs_owner_sample'):
                    continue
                if rows:
                    time.sleep(args.pause)
                res = call(audio, use_sample)
                fails = score(scene, res)
                rows.append({'scene': scene['id'], 'condition': cond, 'run': r + 1, 'pass': not fails, 'fails': fails,
                             'owner_lines_real': real, 'ms': res.get('wall_ms'), 'whisper': res.get('used_whisper', False),
                             'result': res})
                mark = 'PASS' if not fails else 'FAIL'
                print(f"{mark}  {scene['id']:<28} {cond:<6} #{r + 1}  {res.get('wall_ms', 0) / 1000:5.1f}s" +
                      (' [whisper fallback]' if res.get('used_whisper') else ''))
                for f in fails:
                    print(f'        - {f}')

    passed = sum(r['pass'] for r in rows)
    ms = [r['ms'] for r in rows if r['ms']]
    print(f'\n{passed}/{len(rows)} passed ({100 * passed / max(len(rows), 1):.0f}%)')
    if ms:
        ms.sort()
        print(f'latency: median {statistics.median(ms) / 1000:.1f}s, worst {ms[-1] / 1000:.1f}s')
    whisper = sum(r['whisper'] for r in rows)
    if whisper:
        print(f'{whisper} runs fell back to Whisper (Gemini unavailable) - speakers not separated in those')
    RESULTS.mkdir(exist_ok=True)
    out = RESULTS / (datetime.now().strftime('%Y%m%d-%H%M%S') + '.json')
    out.write_text(json.dumps(rows, indent=1, ensure_ascii=False), encoding='utf8')
    print(f'details: {out}')
    sys.exit(0 if passed == len(rows) else 1)


if __name__ == '__main__':
    main()
