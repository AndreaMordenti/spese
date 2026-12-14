# Riascolta ogni frase con Whisper e segnala quelle in cui la voce ha detto altro.
# Uso: python scripts/controlla-voce.py   (ambiente con mlx-whisper)
import json, hashlib, os, subprocess, re, difflib, sys
import numpy as np, soundfile as sf, mlx_whisper
root = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'); tmp = os.environ.get('MED_TMP', '/tmp')
src = json.load(open(os.path.join(root, 'scripts', 'meditazione-testi.json')))
cid = lambda t: hashlib.sha1(t.encode()).hexdigest()[:10]
texts = {}
for lst in src['comuni'].values():
    for t in lst: texts[cid(t)] = t
for s in src['sessioni'].values():
    for t in s['guida'] + s['richiami']: texts[cid(t)] = t
norm = lambda t: re.sub(r'[^a-zàèéìòù ]', ' ', t.lower().replace("'", ' ')).split()
bad = []
for k, t in texts.items():
    m = os.path.join(root, 'med', k + '.m4a')
    if not os.path.exists(m): continue
    w = os.path.join(tmp, 'qa.wav'); subprocess.run(['afconvert', '-f', 'WAVE', '-d', 'LEI16@16000', '-c', '1', m, w], check=True)
    a, _ = sf.read(w, dtype='float32')
    got = mlx_whisper.transcribe(a, path_or_hf_repo='mlx-community/whisper-large-v3-turbo', language='it')['text']
    r = difflib.SequenceMatcher(None, norm(t), norm(got)).ratio()
    if r < 0.86: bad.append(k); print(round(r, 2), k, '|', t, '|', got.strip(), flush=True)
print('DA RIFARE', ' '.join(bad))
