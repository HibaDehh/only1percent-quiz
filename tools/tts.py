# Kokoro voice: python3 tools/tts.py <text.txt> <out.wav>
# Env: KOKORO_DIR (model files), KOKORO_VOICE (default af_heart), VOICE_SPEED (default 1.05)
import os, sys
import soundfile as sf
from kokoro_onnx import Kokoro
d = os.environ.get('KOKORO_DIR', 'kokoro')
k = Kokoro(os.path.join(d, 'kokoro-v1.0.onnx'), os.path.join(d, 'voices-v1.0.bin'))
voice = os.environ.get('KOKORO_VOICE', 'af_heart')
text = open(sys.argv[1], encoding='utf-8').read().strip()
audio, sr = k.create(text, voice=voice, speed=float(os.environ.get('VOICE_SPEED', '1.05')), lang='en-us')
sf.write(sys.argv[2], audio, sr)
