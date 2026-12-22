"""시험 PC 전용. 실제 Ollama가 실행 중이면 포트를 빌리지 않고 실패한다."""
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path
from tempfile import TemporaryDirectory
from threading import Thread, Event
import os, http.client, json, secrets, shutil, socket, subprocess, sys, time

first = Event()
class Local(BaseHTTPRequestHandler):
    def log_message(self,*args):
        pass

    def do_GET(self):
        assert self.path == '/_matrix/client/v3/account/whoami'
        self.send_response(200)
        self.send_header('Content-Type','application/json')
        self.end_headers()
        self.wfile.write(b'{"user_id":"@synthetic:example.test"}')

    def do_POST(self):
        assert self.path == '/api/chat'
        data=json.loads(self.rfile.read(int(self.headers['Content-Length'])))
        assert data['stream'] and 'A.X-4.0-Light' in data['model']
        self.send_response(200)
        self.send_header('Content-Type','application/x-ndjson')
        self.end_headers()
        self.wfile.write(b'{"message":{"content":"Hello"},"done":false}\n')
        self.wfile.flush()
        if first.wait(5):
            self.wfile.write(b'{"message":{"content":"!"},"done":true}\n')

with TemporaryDirectory() as tmp, HTTPServer(('127.0.0.1',11434),Local) as server:
    root=Path(tmp)
    target=root/'a/b/talk-api'
    shutil.copytree(Path(__file__).resolve().parents[1]/'talk-api', target,
                    ignore=lambda _, files: [f for f in files if f not in {'ai.php','AiHandler.php','Desk.php','LocalHttp.php','CloudAi.php','AxChat.php'}])
    (root/'talk-api-config.php').write_text("""<?php
    return ['origin'=>'https://example.test','serverName'=>'example.test',
      'synapse'=>'http://127.0.0.1:11434','handleDir'=>__DIR__.'/handles',
      'ai'=>['dir'=>__DIR__.'/rate','localAx'=>true,'url'=>'http://127.0.0.1:11434/api/chat',
      'model'=>'hf.co/Ghiwook/A.X-4.0-Light-Q4_K_M-GGUF:Q4_K_M']];
    """)
    with socket.socket() as sock:
        sock.bind(('127.0.0.1',0))
        port=sock.getsockname()[1]
    Thread(target=server.serve_forever,daemon=True).start()
    php=subprocess.Popen([sys.argv[1],'-S',f'127.0.0.1:{port}','ai.php'],cwd=target,
                         stderr=subprocess.DEVNULL,env={k:v for k,v in os.environ.items() if k.upper()!='TALK_API_CONFIG'})
    try:
        for _ in range(80):
            if php.poll() is not None:
                raise RuntimeError('PHP start')
            try:
                con=http.client.HTTPConnection('127.0.0.1',port,timeout=7)
                con.connect()
                break
            except ConnectionRefusedError:
                time.sleep(.05)
        con.request('POST','/ai.php',json.dumps({'kind':'chat','messages':[{'role':'user','text':'Hello'}]}),
                    {'Origin':'https://example.test','Authorization':'Bearer '+secrets.token_hex(20),
                     'Content-Type':'application/json','Accept':'application/x-ndjson'})
        r=con.getresponse()
        assert r.status==200 and 'application/x-ndjson' in r.getheader('Content-Type'), r.status
        assert json.loads(r.readline())=={'delta':'Hello'}
        first.set()
        assert json.loads(r.readline())=={'delta':'!'}
        assert json.loads(r.readline())=={'done':True}
        print('HTTP stream OK')
    finally:
        first.set()
        php.terminate()
        php.wait()
        server.shutdown()
