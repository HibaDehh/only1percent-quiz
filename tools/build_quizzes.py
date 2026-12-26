# Rebuilds quizzes.json: tonight's quiz, then the new pack, then the rest of the old ones.
import json, random, sys
sys.path.insert(0, 'tools')
from new_quizzes import NEW
old = json.load(open('quizzes.json'))
if len(old) != 30: sys.exit('quizzes.json already rebuilt')
rng = random.Random(2026)
new = []
for cat, hook, qs in NEW:
    assert len(qs) == 5, hook
    items = []
    targets = [0, 1, 2, 0, 1, 2]; rng.shuffle(targets); targets = targets[:5]   # every quiz mixes A, B and C
    for (q, opts, reveal, img), t in zip(qs, targets):
        assert len(opts) == 3 and len(set(opts)) == 3, q
        wrong = opts[1:]; rng.shuffle(wrong)
        shuffled = wrong[:]; shuffled.insert(t, opts[0])
        items.append({"question": q, "options": shuffled, "answer_index": shuffled.index(opts[0]), "reveal": reveal, "image_prompt": img})
    new.append({"category": cat, "hook": hook, "questions": items})
seq = [old[16]] + new + old[17:] + old[:16]
json.dump(seq, open('quizzes.json', 'w'), indent=1, ensure_ascii=False)
from collections import Counter
print(len(seq), 'quizzes;', 'answer positions', Counter(q['answer_index'] for z in new for q in z['questions']))
