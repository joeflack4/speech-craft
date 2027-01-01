"""The villager test room's speech service (docs/villager-room.md). Only on this computer: it listens on 127.0.0.1.

  GET  /health                      {"ready": bool, "voices": ["102", ...]}
  POST /speak {voice, text, speed}  a WAV of the line in that voice
  POST /warm  {items: [{voice, text}, ...]}  makes lines ahead of time, behind whatever is asked for now

A voice is a number. Its reference clip and the clip's exact words are <clips>/<number>.wav and .txt, looked for each
time. Made lines are kept in <cache>. The model is loaded from what is already on disk; nothing is downloaded.
Heavy libraries are only loaded when the first line is made, so that the checks run with any Python.
"""
import argparse, glob, hashlib, json, os, re, subprocess, sys, threading, time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

VOICE = re.compile(r'[0-9]{1,6}\Z')
MAX_TEXT = 300
MAX_BODY = 40_000
MODEL = 'models--Qwen--Qwen3-TTS-12Hz-1.7B-Base'
SEED = 7


class Refused(Exception):
    def __init__(self, status, why):
        super().__init__(why)
        self.status = status


def checked(voice, text, speed=1.0):
    """The three things a caller gives, or Refused. A voice is digits only, so that no path gets in."""
    if not isinstance(voice, str) or not VOICE.match(voice):
        raise Refused(400, 'not a voice')
    if not isinstance(text, str) or not text.strip() or len(text) > MAX_TEXT:
        raise Refused(400, 'text must be 1 to %d characters' % MAX_TEXT)
    if isinstance(speed, bool) or not isinstance(speed, (int, float)):
        raise Refused(400, 'not a speed')
    return voice, ' '.join(text.split()), round(min(1.5, max(0.7, float(speed))), 2)


class Speech:
    def __init__(self, clips, cache):
        self.clips, self.cache = clips, cache
        self.gpu = threading.Lock()
        self.model = None
        self.prompts = {}
        self.waiting = 0  # Lines somebody is waiting for now. Warming stands aside.
        self.queue = []
        self.new = threading.Condition()
        os.makedirs(os.path.join(cache, 'tmp'), exist_ok=True)

    def clip(self, voice):
        wav, txt = (os.path.join(self.clips, voice + end) for end in ('.wav', '.txt'))
        return (wav, txt) if os.path.isfile(wav) and os.path.isfile(txt) else None

    def voices(self):
        names = [os.path.basename(p)[:-4] for p in glob.glob(os.path.join(glob.escape(self.clips), '*.wav'))]
        return sorted(n for n in names if VOICE.match(n) and self.clip(n))

    def stamp(self, voice):
        """Changes when the clip or its words do, so that a new clip makes new lines."""
        pair = self.clip(voice)
        if not pair:
            raise Refused(404, 'voice not here yet')
        wav = os.stat(pair[0])
        with open(pair[1], encoding='utf-8') as f:
            words = f.read().strip()
        return pair[0], words, '%d %d %s' % (wav.st_size, wav.st_mtime_ns, words)

    def load(self):
        if self.model:
            return
        import torch
        from qwen_tts import Qwen3TTSModel
        home = os.environ.get('HF_HOME') or os.path.join(os.path.expanduser('~'), '.cache', 'huggingface')
        found = glob.glob(os.path.join(home, 'hub', MODEL, 'snapshots', '*'))
        if not found:
            raise Refused(503, 'the speech model is not on this computer')
        started = time.time()
        self.model = Qwen3TTSModel.from_pretrained(found[0], device_map='cuda:0', dtype=torch.bfloat16, attn_implementation='sdpa')
        print('model loaded in %.1f s' % (time.time() - started), flush=True)

    def raw(self, voice, text):
        """The line as the model says it, made once."""
        wav, words, stamp = self.stamp(voice)
        key = hashlib.sha256(json.dumps([voice, stamp, text, SEED, MODEL]).encode()).hexdigest()[:24]
        path = os.path.join(self.cache, key + '.raw.wav')
        with self.gpu:
            if os.path.isfile(path):
                return key, path
            self.load()
            import numpy as np, soundfile as sf, torch
            if self.prompts.get(voice, (None,))[0] != stamp:
                self.prompts[voice] = (stamp, self.model.create_voice_clone_prompt(ref_audio=wav, ref_text=words))
            started = time.time()
            torch.manual_seed(SEED)
            waves, rate = self.model.generate_voice_clone(
                text=text, language='English', voice_clone_prompt=self.prompts[voice][1],
                # A runaway take stops in time: about 12 codes a second, and a line is short.
                max_new_tokens=min(900, 120 + len(text) * 4))
            x = np.asarray(waves[0], np.float32)
            loud = np.where(np.abs(x) > max(0.005, float(np.abs(x).max()) * 0.02))[0]
            if len(loud):
                x = x[max(0, loud[0] - int(0.03 * rate)):]
            sf.write(path + '.part', x, rate, format='WAV', subtype='FLOAT')
            os.replace(path + '.part', path)
            print('made %s: %.2f s of speech in %.2f s (%d characters)' % (voice, len(x) / rate, time.time() - started, len(text)), flush=True)
        return key, path

    def line(self, voice, text, speed=1.0):
        key, raw = self.raw(voice, text)
        out = os.path.join(self.cache, '%s-%d.wav' % (key, round(speed * 100)))
        if not os.path.isfile(out):
            part = '%s.%d.part' % (out, threading.get_ident())
            chain = ('atempo=%.2f,' % speed if speed != 1 else '') + 'loudnorm=I=-16:TP=-1.5,aresample=48000'
            subprocess.run(['ffmpeg', '-nostdin', '-v', 'error', '-y', '-i', raw, '-af', chain, '-ac', '1', '-c:a', 'pcm_s16le', '-f', 'wav', part],
                           check=True, timeout=60, creationflags=getattr(subprocess, 'CREATE_NO_WINDOW', 0))
            os.replace(part, out)
        with open(out, 'rb') as f:
            return f.read()

    def speak(self, voice, text, speed):
        with self.new:
            self.waiting += 1
        try:
            return self.line(voice, text, speed)
        finally:
            with self.new:
                self.waiting -= 1
                self.new.notify_all()

    def warm(self, items):
        jobs = []
        for item in items[:200]:
            try:
                voice, text, _ = checked(item.get('voice'), item.get('text'))
                jobs.append((voice, text))
            except (Refused, AttributeError):
                pass
        with self.new:
            self.queue = jobs
            self.new.notify_all()
        return len(jobs)

    def warmer(self):
        while True:
            with self.new:
                while not self.queue or self.waiting:
                    self.new.wait()
                voice, text = self.queue.pop(0)
            try:
                if self.clip(voice):
                    self.line(voice, text)
            except Exception as error:  # Warming is only a help: on with the next.
                print('could not warm %s: %s' % (voice, type(error).__name__), flush=True)


def serve(speech, port):
    class Handler(BaseHTTPRequestHandler):
        def send(self, status, body, kind='application/json'):
            self.send_response(status)
            self.send_header('Content-Type', kind)
            self.send_header('Content-Length', str(len(body)))
            self.end_headers()
            self.wfile.write(body)

        def say(self, status, data):
            self.send(status, json.dumps(data).encode())

        def handle_one(self, work):
            # Only this computer's own programs: another name in Host is a web page trying its way in.
            if self.headers.get('Host', '').split(':')[0] not in ('127.0.0.1', 'localhost'):
                return self.say(403, {'message': 'not here'})
            try:
                work()
            except Refused as error:
                self.say(error.status, {'message': str(error)})
            except (ConnectionError, BrokenPipeError):
                pass
            except Exception as error:
                print('failed: %r' % error, file=sys.stderr, flush=True)
                self.say(500, {'message': 'could not make that'})

        def do_GET(self):
            def work():
                if self.path != '/health':
                    raise Refused(404, 'nothing here')
                self.say(200, {'ready': speech.model is not None, 'voices': speech.voices()})
            self.handle_one(work)

        def do_POST(self):
            def work():
                size = int(self.headers.get('Content-Length') or 0)
                if self.headers.get('Content-Type') != 'application/json' or not 0 < size <= MAX_BODY:
                    raise Refused(400, 'needs a small JSON body')
                try:
                    body = json.loads(self.rfile.read(size))
                    assert isinstance(body, dict)
                except (ValueError, AssertionError):
                    raise Refused(400, 'needs a small JSON body')
                if self.path == '/speak':
                    wanted = checked(body.get('voice'), body.get('text'), body.get('speed', 1))
                    self.send(200, speech.speak(*wanted), 'audio/wav')
                elif self.path == '/warm' and isinstance(body.get('items'), list):
                    self.say(200, {'queued': speech.warm(body['items'])})
                else:
                    raise Refused(404, 'nothing here')
            self.handle_one(work)

        def log_message(self, *args):
            pass

    server = ThreadingHTTPServer(('127.0.0.1', port), Handler)
    threading.Thread(target=speech.warmer, daemon=True).start()
    return server


def gone_with(pid):
    """Ends this program, and so frees the graphics card, when the one that started it has gone."""
    def watch():
        if os.name == 'nt':
            import ctypes
            kernel = ctypes.windll.kernel32
            handle = kernel.OpenProcess(0x00100000, False, pid)  # SYNCHRONIZE
            if handle:
                kernel.WaitForSingleObject(handle, 0xFFFFFFFF)
        else:
            while os.getppid() == pid:
                time.sleep(1)
        os._exit(0)
    threading.Thread(target=watch, daemon=True).start()


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('--clips', required=True)
    parser.add_argument('--cache', required=True)
    parser.add_argument('--port', type=int, default=0)
    parser.add_argument('--parent', type=int, help='stop when this process does')
    args = parser.parse_args()
    speech = Speech(args.clips, args.cache)
    temp = os.path.join(args.cache, 'tmp')
    os.environ.update(HF_HUB_OFFLINE='1', TRANSFORMERS_OFFLINE='1', TMP=temp, TEMP=temp, TRANSFORMERS_VERBOSITY='error')
    server = serve(speech, args.port)
    if args.parent:
        gone_with(args.parent)
    print('listening on %d' % server.server_address[1], flush=True)
    server.serve_forever()


if __name__ == '__main__':
    main()
