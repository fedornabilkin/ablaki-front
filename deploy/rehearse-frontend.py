#!/usr/bin/env python3
"""Exercise rollback and lazy loading across consecutive releases on loopback."""
import hashlib
import http.client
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
    fail_once = None

    def log_message(self, *_):
        pass

    def do_GET(self):
        if self.path == Site.fail_once:
            Site.fail_once = None
            self.send_error(503)
            return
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
            def activate(sha, asset, base='', version=None, conflict=False):
                src = work/('changed' if asset == 'different' else sha)
                (src/'assets').mkdir(parents=True, exist_ok=True)
                (src/'index.html').write_text(f'<script type="module" src="/assets/{asset}.js"></script>')
                (src/'assets'/f'{asset}.js').write_text(f'console.log("{asset}")')
                (src/'assets'/f'world-{asset}.css').write_text(f'/* {asset} */')
                if '-' in asset:
                    for suffix in ['js', 'css', 'webp', 'woff2']:
                        (src/'assets'/f'lazy-{asset}.{suffix}').write_text(f'{sha}.{suffix}')
                if conflict:
                    (src/'assets'/'lazy-map-Vite0001.webp').write_text('different bytes')
                (src/'deploy-version.txt').write_text((version or sha)+'\n')
                # SHA markers have identical length. Reproduce same-second timestamps too.
                for file in [src/'index.html', src/'deploy-version.txt']:
                    os.utime(str(file), (1000000000, 1000000000))
                incoming = deploy/'incoming'/sha
                incoming.mkdir(parents=True, exist_ok=True)
                archive = incoming/f'{sha}.tar.gz'
                with tarfile.open(archive, 'w:gz') as package:
                    package.add(src, arcname='.')
                Path(str(archive)+'.sha256').write_text(hashlib.sha256(archive.read_bytes()).hexdigest()+'  '+archive.name+'\n')
                manifest = ''.join(hashlib.sha256(f.read_bytes()).hexdigest()+'  ./'+str(f.relative_to(src))+'\n'
                                   for f in sorted(src.rglob('*')) if f.is_file())
                Path(str(archive)+'.files.sha256').write_text(manifest)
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

            # A tab opened on the prior release may visit the map for the first time after activation.
            second = activate('c'*40, 'second', old)
            if second.returncode:
                raise RuntimeError(second.stderr)
            for path, content in [('good.js', b'console.log("good")'), ('world-good.css', b'/* good */')]:
                client = http.client.HTTPConnection('127.0.0.1', site.server_port, timeout=5)
                client.request('GET', '/assets/'+path)
                response = client.getresponse()
                if response.status != 200 or response.read() != content:
                    raise RuntimeError('Previously opened tab lost '+path)
                client.close()
            third = activate('d'*40, 'third', 'c'*40)
            if third.returncode:
                raise RuntimeError(third.stderr)
            if (web/'assets/good.js').exists() or (web/'assets/world-good.css').exists() or not (web/'assets/second.js').is_file():
                raise RuntimeError('Expected only current and previous bundles in the public directory')
            print('PASS previous lazy bundles remain available for one release')

            def verify(active, *kept):
                if (deploy/'releases'/'.current').read_text().strip() != active:
                    raise RuntimeError('Wrong current SHA')
                for name in ['index.html', 'deploy-version.txt']:
                    if (web/name).read_bytes() != (work/active/name).read_bytes():
                        raise RuntimeError('Wrong published '+name)
                for revision in kept:
                    for expected in (work/revision/'assets').iterdir():
                        client = http.client.HTTPConnection('127.0.0.1', site.server_port, timeout=5)
                        client.request('GET', '/assets/'+expected.name)
                        response = client.getresponse()
                        if response.status != 200 or response.read() != expected.read_bytes():
                            raise RuntimeError('Lost or replaced '+expected.name)
                        client.close()

            def publish(revision, entry, parent, **options):
                result = activate(revision, entry, parent, **options)
                if result.returncode:
                    raise RuntimeError(result.stdout+result.stderr)

            a, b, c, d = [digit*40 for digit in '1234']
            x, y, z, t = ['map-Vite000'+digit for digit in '1234']
            publish(a, x, 'd'*40)
            publish(b, y, a)
            verify(b, a, b)
            for result in [activate('5'*40, 'bad', a), activate('6'*40, 'bad', b, version=a),
                           activate('7'*40, 'bad', b, conflict=True)]:
                if not result.returncode or 'Publishing frontend' in result.stdout:
                    raise RuntimeError('Stale base, bad SHA or hash collision accepted')
            if (deploy/'releases'/('6'*40+'.ready')).exists():
                raise RuntimeError('Wrong version registered as ready')
            replaced = activate(a, 'different', b)
            if not replaced.returncode or 'Cached release differs from CI manifest' not in replaced.stderr:
                raise RuntimeError('Same SHA reused for a different build')
            verify(b, a, b)
            print('PASS rejected stale base, mismatched SHA and conflicting immutable bytes')

            Site.fail_once = '/assets/'+z+'.js'
            failure = activate(c, z, b)
            if not failure.returncode or 'Rolling back' not in failure.stdout or Site.fail_once:
                raise RuntimeError('Missing automatic rollback')
            verify(b, a, b, c)
            publish(b, y, b)
            verify(b, a, b)
            publish(a, x, b)
            verify(a, b, a)
            publish(b, y, a)
            publish(c, z, b)
            verify(c, a, b, c)
            publish(d, t, c)
            verify(d, b, c, d)
            if any((web/'assets'/f.name).exists() for f in (work/a/'assets').iterdir()):
                raise RuntimeError('Reserve grew beyond three versions')
            print('PASS old tabs, automatic rollback, same SHA, manual return and bounded asset reserve')
        finally:
            site.shutdown()
            site.server_close()
            os.chdir(original_dir)


if __name__ == '__main__':
    rehearsal()
