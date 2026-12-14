# Genera l'audio delle meditazioni con VoxCPM2 (mlx-audio) e scrive meditazione-dati.js.
# Uso: python scripts/genera-voce.py   (dentro un ambiente con mlx-audio; solo Mac Apple Silicon)
# La voce di riferimento sta in privato/voci/ e non va su GitHub.
import json, hashlib, os, subprocess, sys, gc, time
root = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
src = json.load(open(os.path.join(root, 'scripts', 'meditazione-testi.json')))
out = os.path.join(root, 'med'); os.makedirs(out, exist_ok=True)
tmp = os.environ.get('MED_TMP', '/tmp'); ref = os.path.join(root, 'privato', 'voci', 'voxcpm2-donna-lenta.wav')
cid = lambda t: hashlib.sha1(t.encode()).hexdigest()[:10]
texts = {}
for lst in src['comuni'].values():
    for t in lst: texts[cid(t)] = t
for s in src['sessioni'].values():
    for t in s['guida'] + s['richiami']: texts[cid(t)] = t
todo = [k for k in texts if not os.path.exists(os.path.join(out, k + '.m4a'))]
print(len(texts), 'frasi,', len(todo), 'da generare', flush=True)
if todo:
    import numpy as np, soundfile as sf, mlx.core as mx
    from mlx_audio.tts.utils import load
    model = load('mlx-community/VoxCPM2-8bit')
    for n, k in enumerate(todo):
        t0 = time.time()
        r = next(model.generate(text=texts[k], ref_audio=ref)); a = np.array(r.audio).astype('float32'); sr = r.sample_rate
        loud = np.where(np.abs(a) > 0.012)[0]
        if len(loud): a = a[max(0, loud[0] - int(.12 * sr)):min(len(a), loud[-1] + int(.25 * sr))]
        w = os.path.join(tmp, k + '.wav'); sf.write(w, a, sr)
        subprocess.run(['afconvert', '-f', 'm4af', '-d', 'aac', '-b', '48000', w, os.path.join(out, k + '.m4a')], check=True); os.remove(w)
        print(n + 1, '/', len(todo), k, round(len(a) / sr, 1), 's in', round(time.time() - t0, 1), flush=True)
        del r, a; gc.collect(); mx.clear_cache()
def dur(k):
    o = subprocess.run(['afinfo', os.path.join(out, k + '.m4a')], capture_output=True, text=True).stdout
    return round(float(o.split('estimated duration: ')[1].split()[0]), 2)
D = {k: dur(k) for k in texts}
clip = lambda t: [cid(t), D[cid(t)]]
data = {'comuni': {k: [clip(t) for t in v] for k, v in src['comuni'].items()}, 'sessioni': {}}
for k, s in src['sessioni'].items():
    data['sessioni'][k] = {**{x: s[x] for x in s if x not in ('guida', 'richiami')}, 'guida': [clip(t) for t in s['guida']], 'richiami': [clip(t) for t in s['richiami']]}
open(os.path.join(root, 'meditazione-dati.js'), 'w').write('// Generato da scripts/genera-voce.py: non modificare a mano.\nconst MED = ' + json.dumps(data, ensure_ascii=False, separators=(',', ':')) + ';\n')
print('FINE', len(D), 'frasi,', round(sum(D.values()) / 60, 1), 'minuti di voce')
