#!/usr/bin/env python3
"""Exercise the actual activation script with a loopback web root and a missing public JS file."""
import hashlib
import http.server
import os
from pathlib import Path
import subprocess
import tarfile
import tempfile
import threading
import time


class Site(http.server.SimpleHTTPRequestHandler):
    failed_assets = 0

    def log_message(self, *_):
        pass

    def do_GET(self):
        if self.path == '/assets/broken.js':
            Site.failed_assets += 1
            self.send_error(503)
            return
        super().do_GET()


def rehearsal():
    with tempfile.TemporaryDirectory(prefix='ablakin-rollback-') as name:
        work = Path(name).resolve()
        deploy, web = work/'releases-test', work/'www'
        deploy.mkdir()
        web.mkdir()
        (web/'index.html').write_text('prior site')
        script = work/'activate.sh'
        text = Path(__file__).with_name('frontend-deploy.sh').read_text()
        script.write_text(text.replace('/opt/ablaki-frontend-test', str(deploy)).replace('/var/code/ablaki-front', str(web)))
        # The test VPS runs Python 3.6. Requests are sequential in this fixture.
        original_dir = os.getcwd()
        site = http.server.HTTPServer(('127.0.0.1',0), Site)
        os.chdir(str(web))
        threading.Thread(target=site.serve_forever, daemon=True).start()
        try:
            def activate(sha, asset, base=''):
                src = work/sha
                (src/'assets').mkdir(parents=True)
                (src/'index.html').write_text(f'<script type="module" src="/assets/{asset}.js"></script>')
                (src/'assets'/f'{asset}.js').write_text(f'console.log("{asset}")')
                (src/'deploy-version.txt').write_text(sha+'\n')
                # SHA markers have identical length. Reproduce same-second timestamps too.
                for file in [src/'index.html', src/'deploy-version.txt']:
                    os.utime(str(file), (1000000000, 1000000000))
                incoming = deploy/'incoming'/sha
                incoming.mkdir(parents=True)
                archive = incoming/f'{sha}.tar.gz'
                with tarfile.open(archive, 'w:gz') as package:
                    package.add(src, arcname='.')
                Path(str(archive)+'.sha256').write_text(hashlib.sha256(archive.read_bytes()).hexdigest()+'  '+archive.name+'\n')
                return subprocess.run(['bash', str(script), '--target','test','--deploy-root',str(deploy),'--web-root',str(web),
                                       '--sha',sha,'--base',base,'--archive',str(archive),'--healthcheck-url',
                                       f'http://127.0.0.1:{site.server_port}'], universal_newlines=True,
                                      stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=100)
            old, new = 'a'*40, 'b'*40
            first = activate(old, 'good')
            if first.returncode:
                raise RuntimeError(first.stderr)
            start = time.monotonic()
            failed = activate(new, 'broken', old)
            if not failed.returncode or 'Rolling back' not in failed.stdout or Site.failed_assets != 1:
                raise RuntimeError('Expected automatic rollback: '+failed.stdout+failed.stderr)
            if (web/'deploy-version.txt').read_text().strip() != old or (deploy/'releases'/'.current').read_text().strip() != old:
                raise RuntimeError('Active version marker was not restored')
            if (web/'assets/broken.js').exists() or (web/'assets/good.js').read_text() != 'console.log("good")':
                raise RuntimeError('Restored asset content differs')
            print(f'PASS isolated test-host rollback in {time.monotonic()-start:.2f}s; previous version and assets restored')
        finally:
            site.shutdown()
            site.server_close()
            os.chdir(original_dir)


if __name__ == '__main__':
    rehearsal()
