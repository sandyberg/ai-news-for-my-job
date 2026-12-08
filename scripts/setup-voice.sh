#!/bin/zsh
# Set up the Kokoro voice for the audio briefing: an open-weight TTS model that runs locally (Apple Silicon or
# any recent CPU). Creates .tts/ (Python 3.12 venv + ~350 MB of model files), all gitignored. Needs uv (brew install uv).
set -e
cd "${0:A:h}/.."
uv venv -q --python 3.12 .tts
uv pip install -q --python .tts/bin/python kokoro-onnx==0.4.9 soundfile
mkdir -p .tts/models
for f in kokoro-v1.0.onnx voices-v1.0.bin; do
  [ -s .tts/models/$f ] || curl -sSLf -o .tts/models/$f https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0/$f
done
echo "Kokoro ready. Voices include af_heart, af_bella, am_michael, bm_george; set \"kokoroVoice\" under \"audio\" in profile.json."
